export type Tool =
  | "select"
  | "mask"
  | "sticker"
  | "pen"
  | "text"
  | "arrow"
  | "shape"
  | "crop"
  | "base";
export type Item = {
  id: string;
  name: string;
  kind: Tool;
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  alpha: number;
  hidden?: boolean;
  locked?: boolean;
  flip?: boolean;
  img?: HTMLImageElement;
  form: string;
  effect: string;
  color: string;
  size: number;
  strength: number;
  points?: number[];
  text?: string;
};
export type Doc = { w: number; h: number; items: Item[] };
export const uid = () => crypto.randomUUID();
export const defaults = {
  form: "rect",
  effect: "pixel",
  color: "#17191c",
  size: 28,
  strength: 18,
};
export function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
export function path(a: Item) {
  const p = new Path2D(),
    { w, h, points } = a;
  if (points) {
    for (let i = 0; i < points.length; i += 2)
      p.lineTo(points[i] * w, points[i + 1] * h);
    if (points.length === 2) p.lineTo(points[0] * w + 0.01, points[1] * h);
  } else if (a.form === "oval")
    p.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else p.rect(0, 0, w, h);
  return p;
}
function paint(g: CanvasRenderingContext2D, a: Item) {
  const { w, h, size, color, points } = a;
  g.fillStyle = g.strokeStyle = color;
  g.lineWidth = size;
  g.lineCap = g.lineJoin = "round";
  if (a.img) {
    g.drawImage(a.img, 0, 0, w, h);
    return;
  }
  if (a.kind === "text") {
    g.font = '600 100px "Segoe UI",sans-serif';
    g.scale(w / Math.max(1, g.measureText(a.text!).width), h / 125);
    g.fillText(a.text!, 0, 98);
    return;
  }
  const p = path(a);
  if (a.kind === "arrow" && points) {
    const [x, y, u, v] = points;
    const angle = Math.atan2((v - y) * h, (u - x) * w);
    for (const d of [-0.52, 0.52]) {
      p.moveTo(u * w, v * h);
      p.lineTo(
        u * w - 4 * size * Math.cos(angle + d),
        v * h - 4 * size * Math.sin(angle + d),
      );
    }
  }
  if (points || a.kind === "shape") g.stroke(p);
  else g.fill(p);
}
// Reuse scratch surfaces across frames without retaining a bitmap per layer.
const scratch = new Map<string, HTMLCanvasElement>();
function surface(key: string, w: number, h: number) {
  let c = scratch.get(key);
  if (!c) {
    c = canvas(1, 1);
    scratch.set(key, c);
  }
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.resetTransform();
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, w, h);
  return c;
}
function redact(g: CanvasRenderingContext2D, a: Item) {
  // Sample the current composite in image space, including lower annotations.
  const pad = Math.ceil(
    (a.effect === "blur" ? a.strength * 3 : 0) + (a.points ? a.size : 0) + 2,
  );
  const x = Math.max(0, Math.floor(a.x - a.w / 2) - pad),
    y = Math.max(0, Math.floor(a.y - a.h / 2) - pad);
  const w = Math.min(g.canvas.width, Math.ceil(a.x + a.w / 2) + pad) - x,
    h = Math.min(g.canvas.height, Math.ceil(a.y + a.h / 2) + pad) - y;
  if (w <= 0 || h <= 0) return;
  const c = surface("mask", w, h),
    s = c.getContext("2d")!;
  if (a.effect === "pixel") {
    const small = surface("pixel", w / a.strength, h / a.strength),
      t = small.getContext("2d")!;
    t.imageSmoothingQuality = "high";
    t.drawImage(g.canvas, x, y, w, h, 0, 0, small.width, small.height);
    s.imageSmoothingEnabled = false;
    s.drawImage(small, 0, 0, w, h);
  } else {
    s.filter = "blur(" + a.strength + "px)";
    // Extend edge pixels so the original cannot bleed through the blurred border.
    const ext = surface("border", w + 2 * pad, h + 2 * pad),
      e = ext.getContext("2d")!;
    for (const [sx, sw, dx, dw] of [
      [x, 1, 0, pad],
      [x, w, pad, w],
      [x + w - 1, 1, w + pad, pad],
    ])
      for (const [sy, sh, dy, dh] of [
        [y, 1, 0, pad],
        [y, h, pad, h],
        [y + h - 1, 1, h + pad, pad],
      ])
        e.drawImage(g.canvas, sx, sy, sw, sh, dx, dy, dw, dh);
    s.drawImage(ext, -pad, -pad);
    s.filter = "none";
  }
  s.globalCompositeOperation = "destination-in";
  s.translate(a.x - a.w / 2 - x, a.y - a.h / 2 - y);
  if (a.flip) {
    s.translate(a.w, 0);
    s.scale(-1, 1);
  }
  paint(s, a);
  // Replace masked source pixels even when the filtered result contains alpha.
  g.save();
  g.globalCompositeOperation = "destination-out";
  g.translate(a.x - a.w / 2, a.y - a.h / 2);
  if (a.flip) {
    g.translate(a.w, 0);
    g.scale(-1, 1);
  }
  paint(g, a);
  g.restore();
  g.drawImage(c, x, y);
}
export function render(doc: Doc, c = canvas(doc.w, doc.h)) {
  if (!doc.w || !doc.h) return c;
  if (
    !doc.items.some(
      (a) => !a.hidden && a.kind === "mask" && a.effect !== "solid",
    )
  )
    scratch.clear();
  else if (
    !doc.items.some(
      (a) => !a.hidden && a.kind === "mask" && a.effect === "blur",
    )
  )
    scratch.delete("border");
  if (c.width !== doc.w) c.width = doc.w;
  if (c.height !== doc.h) c.height = doc.h;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, c.width, c.height);
  for (const a of doc.items) {
    if (a.hidden) continue;
    if (a.kind === "mask" && a.effect !== "solid") {
      redact(g, a);
      continue;
    }
    g.save();
    g.globalAlpha = a.alpha;
    g.translate(a.x, a.y);
    g.rotate((a.r * Math.PI) / 180);
    g.scale(a.flip ? -1 : 1, 1);
    g.translate(-a.w / 2, -a.h / 2);
    paint(g, a);
    g.restore();
  }
  return c;
}
export function orient(doc: Doc, rotate: boolean): Doc {
  const { w, h } = doc;
  return {
    w: rotate ? h : w,
    h: rotate ? w : h,
    items: doc.items.map((a) => {
      const b = rotate
        ? { ...a, x: h - a.y, y: a.x, r: a.r + 90 }
        : { ...a, x: w - a.x, r: -a.r, flip: !a.flip };
      if (a.kind === "mask" && rotate) {
        b.r = 0;
        b.w = a.h;
        b.h = a.w;
        b.flip = false;
        b.points = a.points?.map((_, i, p) =>
          i % 2 ? (a.flip ? 1 - p[i - 1] : p[i - 1]) : 1 - p[i + 1],
        );
      }
      return b;
    }),
  };
}
export function resize(doc: Doc, w: number, h: number): Doc {
  const dx = w / doc.w,
    dy = h / doc.h;
  return {
    w,
    h,
    items: doc.items.map((a) => ({
      ...a,
      x: a.x * dx,
      y: a.y * dy,
      w: a.w * dx,
      h: a.h * dy,
      size: a.size * Math.sqrt(dx * dy),
    })),
  };
}
