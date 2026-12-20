import { useLayoutEffect, useRef, useState } from "react";
import Konva from "konva";
import {
  Stage,
  Layer,
  Group,
  Image,
  Rect,
  Transformer,
  Circle,
} from "react-konva";
import { canvas, render, type Item, type Doc, type Tool } from "./model";
export type View = { x: number; y: number; z: number };
type Point = { x: number; y: number };
type Drag = {
  start: Point;
  pan?: View;
  a?: Item;
  angle?: number;
  pts?: number[];
};
export function Board({
  doc,
  tool,
  selected,
  view,
  setView,
  select,
  commit,
  make,
  space,
  compare,
}: {
  doc: Doc;
  tool: Tool;
  selected?: Item;
  view: View;
  setView: (v: View) => void;
  select: (id: string) => void;
  commit: (d: Doc, id?: string) => void;
  make: (t: Tool) => Item;
  space: boolean;
  compare?: Doc;
}) {
  const host = useRef<HTMLDivElement>(null),
    tr = useRef<Konva.Transformer>(null),
    stage = useRef<Konva.Stage>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [buffer] = useState(() => canvas(1, 1));
  const [preview, show] = useState<Item>();
  const drag = useRef<Drag | undefined>(undefined);
  const { z, x, y } = view;
  const current = preview ?? selected;
  const merge = (a: Item) => ({
    ...doc,
    items: doc.items.some((b) => a.id === b.id)
      ? doc.items.map((b) => (a.id === b.id ? a : b))
      : [...doc.items, a],
  });
  const displayed =
    compare ?? (preview && preview.kind !== "crop" ? merge(preview) : doc);
  useLayoutEffect(() => {
    const el = host.current!,
      ro = new ResizeObserver(() =>
        setSize({ width: el.clientWidth, height: el.clientHeight }),
      );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    render(displayed, buffer);
    stage.current?.getLayers()[0].batchDraw();
  }, [doc, preview, compare, buffer]);
  const editable =
    current &&
    !current.hidden &&
    !current.locked &&
    !compare &&
    current.kind !== "crop"
      ? current
      : undefined;
  useLayoutEffect(() => {
    const node = stage.current?.findOne(".picked");
    tr.current?.nodes(node ? [node] : []);
  }, [editable?.id, doc, preview?.id]);
  const point = () => stage.current!.getPointerPosition()!;
  const local = () => ({ x: (point().x - x) / z, y: (point().y - y) / z });
  function down(e: Konva.KonvaEventObject<PointerEvent>) {
    if (compare) return;
    if (space || e.evt.button === 1) {
      drag.current = { start: point(), pan: view };
      return;
    }
    if (e.evt.button !== 0 || e.target !== stage.current) return;
    const start = local();
    if (tool === "select" || tool === "sticker") {
      select("");
      return;
    }
    if (start.x < 0 || start.x > doc.w || start.y < 0 || start.y > doc.h)
      return;
    const a = make(tool);
    if (tool === "text") {
      a.x = start.x;
      a.y = start.y;
      a.w = a.size * 3;
      a.h = a.size * 1.4;
      commit(merge(a), a.id);
      return;
    }
    drag.current = { start, a, pts: [start.x, start.y] };
    select("");
  }
  function move() {
    const d = drag.current;
    if (!d) return;
    const { start, pan, a, pts } = d;
    if (pan) {
      setView({
        ...pan,
        x: pan.x + point().x - start.x,
        y: pan.y + point().y - start.y,
      });
      return;
    }
    if (!a) return;
    const p = local();
    if (d.angle !== undefined) {
      show({
        ...a,
        r: a.r + ((Math.atan2(p.y - a.y, p.x - a.x) - d.angle) * 180) / Math.PI,
      });
      return;
    }
    p.x = Math.max(0, Math.min(doc.w, p.x));
    p.y = Math.max(0, Math.min(doc.h, p.y));
    const free = a.kind === "pen" || (a.kind === "mask" && a.form === "free");
    if (free) pts!.push(p.x, p.y);
    const raw = free ? pts! : [start.x, start.y, p.x, p.y];
    let l = Infinity,
      t = Infinity,
      r = -Infinity,
      b = -Infinity;
    for (let i = 0; i < raw.length; i += 2) {
      l = Math.min(l, raw[i]);
      r = Math.max(r, raw[i]);
      t = Math.min(t, raw[i + 1]);
      b = Math.max(b, raw[i + 1]);
    }
    const pad = free || a.kind === "arrow" ? a.size / 2 : 0;
    const w = Math.max(1, r - l + 2 * pad),
      h = Math.max(1, b - t + 2 * pad);
    show({
      ...a,
      x: (l + r) / 2,
      y: (t + b) / 2,
      w,
      h,
      points:
        free || a.kind === "arrow"
          ? raw.map((v, i) => (i % 2 ? (v - t + pad) / h : (v - l + pad) / w))
          : undefined,
    });
  }
  function end() {
    if (!drag.current) return;
    drag.current = undefined;
    if (!preview) return;
    if (preview.kind === "crop") {
      const dx = Math.round(preview.x - preview.w / 2),
        dy = Math.round(preview.y - preview.h / 2);
      commit(
        {
          w: Math.round(preview.w),
          h: Math.round(preview.h),
          items: doc.items.map((a) => ({ ...a, x: a.x - dx, y: a.y - dy })),
        },
        "",
      );
    } else commit(merge(preview), preview.id);
    show(undefined);
  }
  const sticker = editable?.kind === "sticker" || editable?.kind === "base";
  return (
    <div
      ref={host}
      id="board"
      style={{
        cursor: space ? "grab" : tool === "select" ? "default" : "crosshair",
      }}
      onPointerDown={(e) => {
        if (e.isTrusted) (e.target as Element).setPointerCapture(e.pointerId);
      }}
      onPointerCancel={() => {
        drag.current = undefined;
        show(undefined);
      }}
    >
      <Stage
        ref={stage}
        {...size}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onWheel={(e) => {
          e.evt.preventDefault();
          const k = Math.min(
            32,
            Math.max(0.01, z * Math.exp(-e.evt.deltaY * 0.0015)),
          );
          setView({
            z: k,
            x: point().x - local().x * k,
            y: point().y - local().y * k,
          });
        }}
      >
        <Layer listening={false}>
          <Group x={x} y={y} scaleX={z} scaleY={z}>
            <Rect width={displayed.w} height={displayed.h} fill="white" />
            <Image image={buffer} width={displayed.w} height={displayed.h} />
          </Group>
        </Layer>
        <Layer listening={!space && !compare}>
          <Group x={x} y={y} scaleX={z} scaleY={z}>
            {doc.items
              .filter((a) => !a.hidden && !a.locked)
              .map((a) => {
                const picked = a.id === editable?.id;
                const v = picked ? editable! : a;
                function update(n: Konva.Node, finish = false) {
                  const b = {
                    ...a,
                    x: n.x(),
                    y: n.y(),
                    w: n.width() * n.scaleX(),
                    h: n.height() * n.scaleY(),
                    r: n.rotation(),
                  };
                  if (finish) {
                    n.scale({ x: 1, y: 1 });
                    n.size({ width: b.w, height: b.h });
                    n.offset({ x: b.w / 2, y: b.h / 2 });
                    commit(merge(b), b.id);
                    show(undefined);
                  } else show(b);
                }
                return (
                  <Rect
                    key={a.id}
                    name={picked ? "picked" : ""}
                    x={a.x}
                    y={a.y}
                    width={a.w}
                    height={a.h}
                    offsetX={a.w / 2}
                    offsetY={a.h / 2}
                    rotation={v.r}
                    fill="transparent"
                    listening={tool === "select" || picked}
                    draggable
                    onPointerDown={(e) => {
                      e.cancelBubble = true;
                      select(a.id);
                    }}
                    onDragMove={(e) => update(e.target)}
                    onDragEnd={(e) => update(e.target, true)}
                    onTransform={(e) => update(e.target)}
                    onTransformEnd={(e) => update(e.target, true)}
                  />
                );
              })}
            {preview?.kind === "crop" && (
              <Rect
                x={preview.x - preview.w / 2}
                y={preview.y - preview.h / 2}
                width={preview.w}
                height={preview.h}
                stroke="#0078d4"
                strokeWidth={2 / z}
                dash={[6 / z, 3 / z]}
                listening={false}
              />
            )}
            {sticker && editable && (
              <Group x={editable.x} y={editable.y} rotation={editable.r}>
                {[-1, 1].flatMap((i) =>
                  [-1, 1].map((j) => (
                    <Circle
                      key={i + "," + j}
                      x={i * (editable.w / 2 + 10 / z)}
                      y={j * (editable.h / 2 + 10 / z)}
                      radius={10 / z}
                      fill="transparent"
                      onMouseEnter={() =>
                        (host.current!.style.cursor =
                          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Cpath d='M20 12A8 8 0 1 0 12 20 M15 7L20 13L23 6' fill='none' stroke='black' stroke-width='2'/%3E%3C/svg%3E\") 12 12, grab")
                      }
                      onMouseLeave={() => (host.current!.style.cursor = "")}
                      onPointerDown={(e) => {
                        e.cancelBubble = true;
                        const start = local();
                        drag.current = {
                          start,
                          a: editable,
                          angle: Math.atan2(
                            start.y - editable.y,
                            start.x - editable.x,
                          ),
                        };
                      }}
                    />
                  )),
                )}
              </Group>
            )}
          </Group>
          <Transformer
            ref={tr}
            rotateEnabled={false}
            keepRatio={sticker}
            shiftBehavior="none"
            flipEnabled={false}
            enabledAnchors={
              sticker
                ? ["top-left", "top-right", "bottom-left", "bottom-right"]
                : undefined
            }
            anchorSize={8}
            borderStroke="#0078d4"
            anchorCornerRadius={1}
            boundBoxFunc={(old, b) =>
              Math.abs(b.width) < 2 || Math.abs(b.height) < 2 ? old : b
            }
          />
        </Layer>
      </Stage>
    </div>
  );
}
