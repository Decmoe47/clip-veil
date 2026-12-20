import React, { useState, useEffect, useRef } from "react";
import { useUpdates, version } from "./updates";
import { createRoot } from "react-dom/client";
import {
  FluentProvider,
  createPresenceComponent,
  motionTokens,
  Slider,
  webDarkTheme,
  webLightTheme,
  Button,
  Tooltip,
  Dropdown,
  Option,
  MenuDivider,
  Input,
  Switch,
  Dialog,
  DialogSurface,
  DialogTitle,
  DialogContent,
  DialogActions,
  DialogBody,
  Menu,
  MenuTrigger,
  MenuPopover,
  MenuList,
  MenuItem,
} from "@fluentui/react-components";
import {
  LocalLanguage20Regular,
  DarkTheme20Regular,
  Toolbox20Regular,
  Image20Regular,
  Keyboard20Regular,
  Desktop20Regular,
  Power20Regular,
  Info20Regular,
  Open16Regular,
  FolderOpen20Regular,
  ClipboardPaste20Regular,
  Copy20Regular,
  Save20Regular,
  ArrowUp16Regular,
  ArrowDown16Regular,
  ChevronDown16Regular,
  ArrowUndo20Regular,
  ArrowRedo20Regular,
  Settings20Regular,
  Cursor20Regular,
  Grid20Regular,
  ImageAdd20Regular,
  Pen20Regular,
  TextT20Regular,
  ArrowUpRight20Regular,
  Shapes20Regular,
  Crop20Regular,
  ArrowRotateClockwise20Regular,
  FlipHorizontal20Regular,
  Resize20Regular,
  Eye20Regular,
  EyeOff20Regular,
  Delete20Regular,
  LockClosed20Regular,
  LockOpen20Regular,
  PanelRight20Regular,
  ZoomIn20Regular,
  ZoomOut20Regular,
  FullScreenMaximize20Regular,
  Star20Regular,
  Star20Filled,
  ImageMultiple20Regular,
  ArrowReset20Regular,
} from "@fluentui/react-icons";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { open, save, ask } from "@tauri-apps/plugin-dialog";
import * as startup from "@tauri-apps/plugin-autostart";
import { Board, type View } from "./Board";
import {
  defaults,
  uid,
  orient,
  resize,
  render,
  type Doc,
  type Tool,
  type Item,
} from "./model";
import "./style.css";
const filters = [
  { name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "bmp"] },
];
const tools: Tool[] = [
  "select",
  "mask",
  "sticker",
  "pen",
  "text",
  "arrow",
  "shape",
  "crop",
];
const icons = [
  Cursor20Regular,
  Grid20Regular,
  ImageAdd20Regular,
  Pen20Regular,
  TextT20Regular,
  ArrowUpRight20Regular,
  Shapes20Regular,
  Crop20Regular,
];
const keys = "VMSBTAUC";
const initial = {
  lang: navigator.language.startsWith("zh") ? "zh" : "en",
  theme: "system",
  auto: true,
  format: "png",
  quality: 92,
  tool: "mask" as Tool,
  ...defaults,
  stroke: 5,
  ink: "#e02b30",
  favorites: [] as string[],
  recent: [] as string[],
};
const blank: Doc = { w: 0, h: 0, items: [] };
type History = { doc: Doc; id: string };
type Asset = { id: string; src: string };
function blob(c: HTMLCanvasElement, type = "png", q = 1) {
  return new Promise<Blob>((ok, no) =>
    c.toBlob(
      (b) => (b ? ok(b) : no(Error("Encoding failed"))),
      "image/" + type,
      q,
    ),
  );
}
async function decode(data: Blob) {
  const img = new Image();
  img.src = URL.createObjectURL(data);
  try {
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(img.src);
  }
}
const flyoutMotion = {
  enter: {
    duration: motionTokens.durationFast,
    easing: motionTokens.curveDecelerateMax,
    keyframes: [
      {
        opacity: 0,
        translate:
          "0 calc(6 * var(--slide-y, var(--fui-positioning-slide-direction-y, -1px)))",
      },
      { opacity: 1, translate: "0 0" },
    ],
  },
  exit: {
    duration: motionTokens.durationFaster,
    easing: motionTokens.curveAccelerateMin,
    keyframes: [
      { opacity: 1, translate: "0 0", pointerEvents: "none" },
      {
        opacity: 0,
        translate:
          "0 calc(3 * var(--slide-y, var(--fui-positioning-slide-direction-y, -1px)))",
        pointerEvents: "none",
      },
    ],
  },
};
const MenuMotion = createPresenceComponent(flyoutMotion);

function SettingDropdown({
  label,
  value,
  values,
  change,
}: {
  label: string;
  value: string;
  values: Record<string, string>;
  change: (v: string) => void;
}) {
  // Dropdown unmounts its portal on blur. Keep it inert until the exit finishes.
  const [phase, setPhase] = useState<"closed" | "open" | "closing">("closed");
  const list = useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (phase === "closed") return;
    const closing = phase === "closing";
    const node = list.current;
    if (!node || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (closing) setPhase("closed");
      return;
    }
    const { keyframes, ...timing } = closing
      ? flyoutMotion.exit
      : flyoutMotion.enter;
    const animation = node.animate(keyframes, { ...timing, fill: "both" });
    if (closing) animation.onfinish = () => setPhase("closed");
    return () => {
      animation.onfinish = null;
      animation.cancel();
    };
  }, [phase]);
  return (
    <Dropdown
      open={phase !== "closed"}
      onOpenChange={(_, d) => setPhase(d.open ? "open" : "closing")}
      listbox={{ ref: list, inert: phase === "closing" }}
      aria-label={label}
      value={values[value]}
      selectedOptions={[value]}
      positioning={{
        position: "below",
        align: "start",
        offset: 4,
        autoSize: "height",
        onPositioningEnd: ({ target, detail }) => {
          if (target instanceof HTMLElement)
            target.style.setProperty(
              "--slide-y",
              detail.placement.startsWith("top") ? "1px" : "-1px",
            );
        },
      }}
      onOptionSelect={(_, d) => {
        if (d.optionValue) change(d.optionValue);
      }}
    >
      {Object.entries(values).map(([v, s]) => (
        <Option key={v} value={v} checkIcon={null}>
          {s}
        </Option>
      ))}
    </Dropdown>
  );
}

function Setting({
  icon,
  title,
  note,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="setting">
      {icon}
      <div>
        {title}
        {note && <div className="setting-note">{note}</div>}
      </div>
      {children}
    </div>
  );
}

function Range({
  label,
  value,
  min,
  max,
  change,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  change: (n: number) => void;
}) {
  return (
    <div className="range">
      <span>{label}</span>
      <Slider
        size="small"
        aria-label={label}
        min={min}
        max={max}
        value={value}
        onChange={(_, d) => change(d.value)}
      />
      <Num label={label} {...{ value, min, max, change }} />
    </div>
  );
}
function Num({
  label,
  value,
  change,
  min = -99999,
  max = 99999,
}: {
  label?: string;
  value: number;
  change: (v: number) => void;
  min?: number;
  max?: number;
}) {
  const [s, set] = useState("");
  useEffect(() => set(String(+value.toFixed(2))), [value]);
  return (
    <Input
      size="small"
      type="number"
      aria-label={label}
      value={s}
      min={min}
      max={max}
      onChange={(_, d) => set(d.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={() => {
        const v = Math.max(min, Math.min(max, Number(s) || 0));
        set(String(v));
        if (v !== +value.toFixed(2)) change(v);
      }}
    />
  );
}
function App({ stored }: { stored: typeof initial }) {
  const updates = useUpdates();
  const [prefs, pref] = useState(stored),
    zh = prefs.lang === "zh",
    t = (c: string, e: string) => (zh ? c : e);
  function set(p: Partial<typeof initial>) {
    pref((old) => ({ ...old, ...p }));
  }
  useEffect(() => {
    if (isTauri()) {
      invoke("save_prefs", { prefs }).catch((error) => alert(String(error)));
    } else {
      localStorage.setItem("prefs", JSON.stringify(prefs));
    }
  }, [prefs]);
  const [dark, theme] = useState(
    matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const [doc, put] = useState(blank),
    [id, select] = useState(""),
    [origin, base] = useState(blank);
  const [tool, useTool] = useState<Tool>(prefs.tool),
    [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  // Fluent clears its pointer target on close, before the exit motion finishes.
  const [menuAnchor, setMenuAnchor] = useState<{
    getBoundingClientRect: () => DOMRect;
  }>();
  const [panel, toggle] = useState(true),
    [modal, setModal] = useState(""),
    [dialogOpen, setDialogOpen] = useState(false),
    [status, msg] = useState(""),
    [space, pan] = useState(false),
    [compare, peek] = useState(false);
  function dialog(next: string) {
    // Keep the current surface intact until Fluent finishes its exit animation.
    if (next) setModal(next);
    setDialogOpen(!!next);
  }
  const [paths, choose] = useState<string[]>([]),
    [assets, library] = useState<Asset[]>([]);
  const [activeHotkey, setActiveHotkey] = useState("");
  const [hotFeedback, setHotFeedback] = useState("");
  const [systemError, setSystemError] = useState("");
  const [hot, key] = useState(""),
    [tray, resident] = useState(true),
    [menu, context] = useState(false),
    [start, boot] = useState(false);
  const [dims, dim] = useState([0, 0]);
  const past = useRef<History[]>([]),
    future = useRef<History[]>([]),
    drag = useRef(""),
    output = useRef(""),
    source = useRef(""),
    asSticker = useRef(false),
    armed = useRef(false),
    pendingHot = useRef(false);
  const item = doc.items.find((a) => a.id === id);
  const saved = useRef(blank);
  const currentDoc = useRef(doc);
  currentDoc.current = doc;
  useEffect(() => {
    let asking = false;
    const off = getCurrentWindow().onCloseRequested(async (e) => {
      if (currentDoc.current === saved.current) return;
      e.preventDefault();
      if (asking) return;
      asking = true;
      try {
        if (
          await ask(
            t(
              "尚未导出当前编辑，确定关闭？",
              "Close without exporting your edits?",
            ),
          )
        )
          await getCurrentWindow().destroy();
      } finally {
        asking = false;
      }
    });
    return () => {
      void off.then((f) => f());
    };
  }, [zh]);
  const names: Record<Tool, string> = {
    select: t("选择", "Select"),
    mask: t("隐私遮挡", "Redact"),
    sticker: t("贴图", "Sticker"),
    pen: t("画笔", "Brush"),
    text: t("文字", "Text"),
    arrow: t("箭头", "Arrow"),
    shape: t("形状", "Shape"),
    crop: t("裁剪", "Crop"),
    base: t("背景", "Background"),
  };
  const fail = (err: unknown) => msg(String(err));
  function fit(d = doc, z?: number) {
    const el = document.getElementById("board");
    if (!el || !d.w) return;
    const k =
      z ??
      Math.max(
        0.01,
        Math.min(1, (el.clientWidth - 56) / d.w, (el.clientHeight - 56) / d.h),
      );
    setView({
      z: k,
      x: (el.clientWidth - d.w * k) / 2,
      y: (el.clientHeight - d.h * k) / 2,
    });
  }
  const sliding = useRef(false),
    lastSlide = useRef<Doc | null>(null);
  function commit(d: Doc, next = id, continuous = false) {
    peek(false);
    if (!continuous || !sliding.current || lastSlide.current !== doc)
      past.current.push({ doc, id });
    lastSlide.current = continuous && sliding.current ? d : null;
    if (past.current.length > 80) past.current.shift();
    future.current = [];
    put(d);
    select(next);
    if (doc.w !== d.w || doc.h !== d.h) fit(d);
  }
  function undo(redo = false) {
    const entry = (redo ? future : past).current.pop();
    if (entry) {
      (redo ? past : future).current.push({ doc, id });
      put(entry.doc);
      select(entry.id);
      if (entry.doc.w !== doc.w || entry.doc.h !== doc.h) fit(entry.doc);
    }
  }
  function patch(p: Partial<Item>, a = item, continuous = false) {
    if (a)
      commit(
        {
          ...doc,
          items: doc.items.map((b) => (b === a ? { ...b, ...p } : b)),
        },
        id,
        continuous,
      );
  }
  function remove() {
    if (item && !item.locked)
      commit({ ...doc, items: doc.items.filter((a) => a !== item) }, "");
  }
  function add(a: Item) {
    commit({ ...doc, items: [...doc.items, a] }, a.id);
  }
  function make(kind: Tool): Item {
    const mask = kind === "mask";
    return {
      id: uid(),
      kind,
      name: names[kind] + " " + doc.items.length,
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      r: 0,
      alpha: 1,
      form: kind === "shape" && prefs.form === "free" ? "rect" : prefs.form,
      effect: prefs.effect,
      strength: prefs.strength,
      color: mask ? prefs.color : prefs.ink,
      size: mask || kind === "text" ? prefs.size : prefs.stroke,
      text: t("文字", "Text"),
    };
  }
  function copyLayer() {
    if (item)
      add({
        ...item,
        id: uid(),
        name: item.name + " +",
        locked: false,
        x: item.x + 12,
        y: item.y + 12,
        kind: item.kind === "base" ? "sticker" : item.kind,
      });
  }
  function pick(k: Tool) {
    if (k === "sticker") {
      void browse(true);
      return;
    }
    useTool(k);
    select("");
    set({ tool: k });
  }
  async function load(data: Blob, sticker: boolean, path = "") {
    const img = await decode(data),
      w = img.naturalWidth,
      h = img.naturalHeight;
    if (sticker && doc.w) {
      const k = Math.min(1, (doc.w * 0.6) / w, (doc.h * 0.6) / h);
      add({
        ...make("sticker"),
        img,
        x: doc.w / 2,
        y: doc.h / 2,
        w: w * k,
        h: h * k,
      });
      useTool("select");
    } else {
      if (
        doc !== saved.current &&
        !(await ask(
          t("替换当前图片并丢弃编辑？", "Replace image and discard edits?"),
        ))
      )
        return;
      const d = {
        w,
        h,
        items: [
          {
            ...make("base"),
            name: names.base,
            img,
            w,
            h,
            x: w / 2,
            y: h / 2,
            locked: true,
          },
        ],
      };
      past.current = [];
      future.current = [];
      output.current = "";
      source.current = path;
      saved.current = d;
      peek(false);
      armed.current = pendingHot.current;
      pendingHot.current = false;
      put(d);
      base(d);
      select("");
      fit(d);
      useTool(prefs.tool);
    }
    msg(path.split(/[\\/]/).pop() || pasteLabel);
  }
  async function read(path: string) {
    return new Blob([await invoke<ArrayBuffer>("read_image", { path })]);
  }
  async function files(list: string[], sticker = false, hot = false) {
    pendingHot.current = hot;
    try {
      const images = list.filter((p) => /\.(png|jpe?g|bmp|webp)$/i.test(p));
      if (!images.length) throw Error(t("没有可用图片", "No supported image"));
      if (images.length > 1) {
        choose(images);
        asSticker.current = sticker;
        dialog("choose");
        return;
      }
      await load(await read(images[0]), sticker, images[0]);
    } catch (e) {
      fail(e);
    }
  }
  async function browse(sticker = false) {
    const p = await open({ filters });
    if (p) await files([p], sticker);
  }
  async function paste(sticker = false, hot = false) {
    if (!sticker) armed.current = false;
    pendingHot.current = hot;
    try {
      const list = await invoke<string[]>("clip_files");
      if (list.length) await files(list, sticker, hot);
      else
        await load(
          new Blob([await invoke<ArrayBuffer>("clip_image")]),
          sticker,
        );
    } catch (e) {
      fail(e);
    }
  }
  async function exportImage(copy = false, as = false) {
    if (!doc.w) return;
    peek(false);
    try {
      let path = as ? "" : output.current;
      if (!copy && !path) {
        const ext = prefs.format;
        path =
          (await save({
            defaultPath: "ClipVeil-" + Date.now() + "." + ext,
            filters: [
              { name: ext.toUpperCase(), extensions: [ext] },
              ...filters,
            ],
          })) || "";
        if (!path) return;
      }
      const ext = copy ? "png" : path.split(".").pop()!.toLowerCase();
      const c = render(doc);
      if (["jpg", "jpeg", "bmp"].includes(ext)) {
        const g = c.getContext("2d")!;
        g.globalCompositeOperation = "destination-over";
        g.fillStyle = "white";
        g.fillRect(0, 0, c.width, c.height);
      }
      const data = await blob(
        c,
        ext === "jpg" ? "jpeg" : ext === "bmp" ? "png" : ext,
        prefs.quality / 100,
      );
      await invoke("output", await data.arrayBuffer(), {
        headers: {
          "x-path": encodeURIComponent(path),
          "x-source": encodeURIComponent(source.current),
          "x-copy": String(copy),
          "x-auto": String(prefs.auto && armed.current),
        },
      });
      saved.current = doc;
      if (!copy) output.current = path;
      else armed.current = false;
      msg(copy ? t("已复制", "Copied") : path);
    } catch (e) {
      fail(e);
    }
  }
  async function refresh() {
    const ids = await invoke<string[]>("assets");
    const list = await Promise.all(
      ids.map(async (id) => ({
        id,
        src: URL.createObjectURL(
          new Blob([await invoke<ArrayBuffer>("asset", { id })]),
        ),
      })),
    );
    library((old) => {
      old.forEach((a) => URL.revokeObjectURL(a.src));
      return list;
    });
  }
  async function importAssets() {
    const paths = await open({ filters, multiple: true });
    if (paths) {
      for (const path of paths)
        await invoke("import_asset", { path, id: uid() });
      await refresh();
    }
  }
  function useAsset(a: Asset) {
    dialog("");
    set({
      recent: [a.id, ...prefs.recent.filter((k) => k !== a.id)].slice(0, 30),
    });
    fetch(a.src)
      .then((r) => r.blob())
      .then((b) => load(b, true))
      .catch(fail);
  }
  const latest = useRef({ files, paste });
  latest.current = { files, paste };
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)"),
      update = () => theme(media.matches);
    media.addEventListener("change", update);
    const incoming = async () => {
      const list = await invoke<string[]>("pending");
      if (list[0] === ":paste") void latest.current.paste(false, true);
      else if (list.length) void latest.current.files(list);
    };
    const subscriptions = [
      listen("incoming", incoming),
      getCurrentWebview().onDragDropEvent((e) => {
        if (e.payload.type === "drop")
          void latest.current.files(e.payload.paths);
      }),
    ];
    Promise.all(subscriptions).then(incoming).catch(fail);
    invoke<[string, boolean, boolean, boolean]>("settings")
      .then(([k, r, m, ok]) => {
        key(k);
        if (ok) setActiveHotkey(k);
        resident(r);
        context(m);
        if (!ok) {
          setHotFeedback(
            t(
              "热键冲突，请更换组合键",
              "Hotkey unavailable. Choose another shortcut.",
            ),
          );
          msg(
            t(
              "热键冲突，请在设置中修改",
              "Hotkey unavailable. Change in Settings.",
            ),
          );
        }
      })
      .catch(fail);
    startup.isEnabled().then(boot).catch(fail);
    return () => {
      media.removeEventListener("change", update);
      subscriptions.forEach((p) => p.then((f) => f()));
    };
  }, []);
  useEffect(() => {
    function down(e: KeyboardEvent) {
      if (
        dialogOpen ||
        (e.target instanceof HTMLInputElement &&
          (e.target.type !== "range" || !e.ctrlKey)) ||
        e.defaultPrevented ||
        (e.target instanceof Element &&
          e.target.closest('[role="menu"],[role="listbox"]'))
      )
        return;
      const k = e.key.toLowerCase(),
        ctrl = e.ctrlKey;
      if (ctrl) {
        if (k === "z") undo(e.shiftKey);
        else if (k === "y") undo(true);
        else if (k === "o") void browse();
        else if (k === "s") void exportImage(false, e.shiftKey);
        else if (k === "v") void paste(e.shiftKey);
        else if (k === "c") void exportImage(true);
        else if (k === "d") copyLayer();
        else if (k === "0") fit();
        else if (k === "1") fit(doc, 1);
        else return;
      } else if (k === " ") pan(true);
      else if (k === "delete") remove();
      else if (k === "escape") select("");
      else if (k.startsWith("arrow") && item && !item.locked) {
        const n = e.shiftKey ? 10 : 1;
        patch({
          x:
            item.x +
            n * (Number(k === "arrowright") - Number(k === "arrowleft")),
          y: item.y + n * (Number(k === "arrowdown") - Number(k === "arrowup")),
        });
      } else if (k.length === 1 && keys.includes(k.toUpperCase()))
        pick(tools[keys.indexOf(k.toUpperCase())]);
      else return;
      e.preventDefault();
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === " ") pan(false);
    };
    const reset = () => {
      pan(false);
      peek(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", reset);
    };
  });
  function btn(
    label: string,
    I: React.ElementType,
    action: () => void,
    disabled = false,
    active = false,
    caption?: string,
  ) {
    return (
      <Tooltip key={label} content={label} relationship="label">
        <Button
          aria-label={label}
          className={active ? "active" : undefined}
          appearance="subtle"
          icon={<I />}
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            action();
          }}
        >
          {caption}
        </Button>
      </Tooltip>
    );
  }
  function row(label: string, child: React.ReactNode) {
    return (
      <label className="row" key={label}>
        <span>{label}</span>
        {child}
      </label>
    );
  }
  function options(
    icon: React.ReactNode,
    label: string,
    value: string,
    values: Record<string, string>,
    change: (v: string) => void,
  ) {
    return (
      <Setting icon={icon} title={label}>
        <SettingDropdown {...{ label, value, values, change }} />
      </Setting>
    );
  }
  const kind = item?.kind ?? tool,
    mask = kind === "mask",
    locked = !!item?.locked;
  const change = (p: Partial<Item>) => {
    if (item) patch(p, item, true);
    if (p.color) set(mask ? { color: p.color } : { ink: p.color });
    if (p.size)
      set(mask || kind === "text" ? { size: p.size } : { stroke: p.size });
    if (p.strength) set({ strength: p.strength });
    if (p.effect) set({ effect: p.effect });
    if (p.form) set({ form: p.form });
  };
  function segments(
    label: string,
    value: string,
    values: Record<string, string>,
    update: (v: string) => void,
  ) {
    return (
      <div className="segments" role="group" aria-label={label}>
        {Object.entries(values).map(([v, title]) => (
          <Button
            key={v}
            size="small"
            appearance="subtle"
            aria-pressed={value === v}
            onClick={() => update(v)}
          >
            {title}
          </Button>
        ))}
      </div>
    );
  }
  const layerIndex = item ? doc.items.indexOf(item) : -1;
  function moveLayer(delta: number) {
    if (!item) return;
    const items = [...doc.items];
    items.splice(layerIndex, 1);
    items.splice(layerIndex + delta, 0, item);
    commit({ ...doc, items });
  }
  const empty = !doc.w,
    openLabel = t("打开图片", "Open image"),
    pasteLabel = t("粘贴", "Paste");
  const titles: Record<string, string> = {
    settings: t("设置", "Settings"),
    library: t("贴图库", "Sticker library"),
    choose: t("选择图片", "Choose image"),
    resize: t("调整尺寸", "Resize"),
  };
  const zoom = (z: number) => fit(doc, Math.min(32, Math.max(0.01, z)));
  function list(ids: string[]) {
    return (
      <div className="assets">
        {ids.map((id) => {
          const a = assets.find((a) => a.id === id);
          if (!a) return null;
          const fav = prefs.favorites.includes(id);
          return (
            <div key={id}>
              <button onClick={() => useAsset(a)}>
                <img src={a.src} />
              </button>
              {btn(
                t("收藏", "Favorite"),
                fav ? Star20Filled : Star20Regular,
                () =>
                  set({
                    favorites: fav
                      ? prefs.favorites.filter((x) => x !== id)
                      : [id, ...prefs.favorites],
                  }),
              )}
            </div>
          );
        })}
      </div>
    );
  }
  const fileMenu = (
    <MenuPopover>
      <MenuList>
        <MenuItem
          icon={<FolderOpen20Regular />}
          secondaryContent="Ctrl+O"
          onClick={() => browse()}
        >
          {openLabel}
        </MenuItem>
        <MenuItem
          icon={<ClipboardPaste20Regular />}
          secondaryContent="Ctrl+V"
          onClick={() => paste()}
        >
          {pasteLabel}
        </MenuItem>
        <MenuItem
          icon={<ImageAdd20Regular />}
          secondaryContent="Ctrl+Shift+V"
          disabled={empty}
          onClick={() => paste(true)}
        >
          {t("粘贴为贴图", "Paste sticker")}
        </MenuItem>
        <MenuDivider />
        <MenuItem
          icon={<Save20Regular />}
          secondaryContent="Ctrl+Shift+S"
          disabled={empty}
          onClick={() => exportImage(false, true)}
        >
          {t("另存为", "Save as")}
        </MenuItem>
      </MenuList>
    </MenuPopover>
  );
  return (
    <FluentProvider
      theme={
        (prefs.theme === "system" ? dark : prefs.theme === "dark")
          ? webDarkTheme
          : webLightTheme
      }
    >
      <main>
        <header>
          <Menu
            surfaceMotion={{
              children: (_, props) => <MenuMotion {...props} />,
            }}
            positioning={{
              position: "below",
              align: "start",
              offset: 4,
              autoSize: "height",
            }}
          >
            <MenuTrigger disableButtonEnhancement>
              <Button
                appearance="subtle"
                icon={<ChevronDown16Regular />}
                iconPosition="after"
              >
                {t("文件", "File")}
              </Button>
            </MenuTrigger>
            {fileMenu}
          </Menu>
          {btn(
            openLabel + " (Ctrl+O)",
            FolderOpen20Regular,
            () => browse(),
            false,
            false,
            t("打开", "Open"),
          )}
          {btn(
            pasteLabel + " (Ctrl+V)",
            ClipboardPaste20Regular,
            () => paste(),
            false,
            false,
            pasteLabel,
          )}
          <i />
          {btn(
            t("撤销", "Undo") + " (Ctrl+Z)",
            ArrowUndo20Regular,
            () => undo(),
            !past.current.length,
          )}
          {btn(
            t("重做", "Redo") + " (Ctrl+Y)",
            ArrowRedo20Regular,
            () => undo(true),
            !future.current.length,
          )}
          {btn(
            t("清除编辑", "Reset"),
            ArrowReset20Regular,
            () => commit(origin, ""),
            empty,
          )}
          {btn(
            t("原图对比", "Compare"),
            Eye20Regular,
            () => peek(!compare),
            empty,
            compare,
          )}
          <i />
          <div className="grow" />
          {btn(
            t("保存", "Save") + " (Ctrl+S)",
            Save20Regular,
            () => exportImage(),
            empty,
            false,
            t("保存", "Save"),
          )}
          <Tooltip content="Ctrl+C" relationship="description">
            <Button
              appearance="primary"
              disabled={empty}
              icon={<Copy20Regular />}
              onClick={() => exportImage(true)}
            >
              {t("复制结果", "Copy result")}
            </Button>
          </Tooltip>
          {btn(titles.settings, Settings20Regular, () => dialog("settings"))}
          {updates.newer && (
            <Button onClick={() => dialog("settings")}>
              {t("新版本", "Update")} v{updates.newer}
            </Button>
          )}
          <Tooltip content={t("面板", "Panel")} relationship="label">
            <Button
              appearance="subtle"
              aria-expanded={panel}
              aria-controls="properties-panel"
              icon={<PanelRight20Regular />}
              onClick={() => toggle(!panel)}
            />
          </Tooltip>
        </header>
        <section>
          <nav>
            {tools.map((k, i) =>
              btn(
                names[k] + " (" + keys[i] + ")",
                icons[i],
                () => pick(k),
                false,
                tool === k,
                k === "mask" ? t("遮挡", "Redact") : names[k],
              ),
            )}
            <i />
            {btn(titles.library, ImageMultiple20Regular, () => {
              dialog("library");
              refresh().catch(fail);
            })}
            {btn(
              t("粘贴为贴图", "Paste sticker") + " (Ctrl+Shift+V)",
              ClipboardPaste20Regular,
              () => paste(true),
              empty,
            )}
          </nav>
          <Menu
            surfaceMotion={{
              children: (_, props) => <MenuMotion {...props} />,
            }}
            openOnContext
            positioning={{
              target: menuAnchor,
              position: "below",
              align: "start",
              offset: 2,
              autoSize: "height",
            }}
          >
            <MenuTrigger disableButtonEnhancement>
              <article
                tabIndex={0}
                aria-label={t("画布", "Canvas")}
                onContextMenu={({ clientX, clientY }) =>
                  setMenuAnchor({
                    getBoundingClientRect: () => new DOMRect(clientX, clientY),
                  })
                }
                onPointerDownCapture={(e) => {
                  if (e.button === 2) e.stopPropagation();
                }}
                onKeyDown={(e) => {
                  if (
                    e.target !== e.currentTarget ||
                    !(
                      e.key === "ContextMenu" ||
                      (e.shiftKey && e.key === "F10")
                    )
                  )
                    return;
                  e.preventDefault();
                  const { left, top, width, height } =
                    e.currentTarget.getBoundingClientRect();
                  e.currentTarget.dispatchEvent(
                    new MouseEvent("contextmenu", {
                      bubbles: true,
                      cancelable: true,
                      clientX: left + width / 2,
                      clientY: top + height / 2,
                    }),
                  );
                }}
              >
                <Board
                  {...{
                    tool,
                    selected: item,
                    view,
                    setView,
                    select,
                    commit,
                    make,
                    space,
                    doc,
                  }}
                  compare={compare ? origin : undefined}
                />
                {empty && (
                  <div className="empty">
                    <ImageMultiple20Regular style={{ fontSize: 44 }} />
                    <strong>{t("拖放图片到此处", "Drop an image here")}</strong>
                    <div>
                      <Button
                        appearance="primary"
                        icon={<FolderOpen20Regular />}
                        onClick={() => browse()}
                      >
                        {openLabel}
                      </Button>
                      <Button
                        icon={<ClipboardPaste20Regular />}
                        onClick={() => paste()}
                      >
                        {pasteLabel}
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            </MenuTrigger>
            {fileMenu}
          </Menu>
          <div className="panel-rail" inert={!panel}>
            <aside id="properties-panel">
              <div className="imageOps">
                <strong>{t("图像", "Image")}</strong>
                <div className="grow" />
                {btn(
                  titles.resize,
                  Resize20Regular,
                  () => {
                    dim([doc.w, doc.h]);
                    dialog("resize");
                  },
                  empty,
                  false,
                  titles.resize,
                )}
                {btn(
                  t("顺时针旋转", "Rotate right"),
                  ArrowRotateClockwise20Regular,
                  () => commit(orient(doc, true)),
                  empty,
                )}
                {btn(
                  t("水平翻转", "Flip horizontal"),
                  FlipHorizontal20Regular,
                  () => commit(orient(doc, false)),
                  empty,
                )}
              </div>
              <h4>
                {t("属性", "Properties")} · {names[kind]}
              </h4>
              <fieldset
                disabled={locked}
                key={id || tool}
                onPointerDownCapture={(e) => {
                  sliding.current =
                    e.target instanceof HTMLInputElement &&
                    e.target.type === "range";
                  lastSlide.current = null;
                }}
                onPointerUp={() => {
                  sliding.current = false;
                }}
                onPointerCancel={() => {
                  sliding.current = false;
                }}
                onBlur={(e) => {
                  if (
                    e.target instanceof HTMLInputElement &&
                    e.target.type === "range"
                  )
                    sliding.current = false;
                }}
              >
                {item && !mask && (
                  <Range
                    label={t("不透明度 %", "Opacity %")}
                    min={0}
                    max={100}
                    value={item.alpha * 100}
                    change={(n) => patch({ alpha: n / 100 }, item, true)}
                  />
                )}
                {mask &&
                  segments(
                    t("效果", "Effect"),
                    item?.effect ?? prefs.effect,
                    {
                      pixel: t("马赛克", "Pixelate"),
                      blur: t("高斯模糊", "Blur"),
                      solid: t("纯色", "Solid"),
                    },
                    (effect) => change({ effect }),
                  )}
                {(mask || kind === "shape") &&
                  !item?.points &&
                  segments(
                    t("形状", "Shape"),
                    item?.form ??
                      (kind === "shape" && prefs.form === "free"
                        ? "rect"
                        : prefs.form),
                    {
                      rect: t("矩形", "Rectangle"),
                      oval: t("椭圆", "Ellipse"),
                      ...(!item && mask ? { free: t("涂抹", "Freehand") } : {}),
                    },
                    (form) => change({ form }),
                  )}
                {mask && (item?.effect ?? prefs.effect) !== "solid" && (
                  <Range
                    label={
                      (item?.effect ?? prefs.effect) === "pixel"
                        ? t("色块 px", "Block px")
                        : t("模糊 px", "Blur px")
                    }
                    min={2}
                    max={128}
                    value={item?.strength ?? prefs.strength}
                    change={(strength) => change({ strength })}
                  />
                )}
                {((mask && (item?.effect ?? prefs.effect) === "solid") ||
                  ["shape", "pen", "text", "arrow"].includes(kind)) &&
                  row(
                    t("颜色", "Color"),
                    <input
                      type="color"
                      value={item?.color ?? (mask ? prefs.color : prefs.ink)}
                      onChange={(e) => change({ color: e.target.value })}
                    />,
                  )}
                {((mask && (item?.form ?? prefs.form) === "free") ||
                  ["shape", "pen", "text", "arrow"].includes(kind)) && (
                  <Range
                    label={
                      kind === "text"
                        ? t("字号", "Font size")
                        : t("粗细", "Width")
                    }
                    min={1}
                    max={500}
                    value={
                      item?.size ??
                      (kind === "text" || mask ? prefs.size : prefs.stroke)
                    }
                    change={(size) =>
                      change(
                        item && kind === "text"
                          ? {
                              size,
                              h: size * 1.4,
                              w: (item.w * size) / item.size,
                            }
                          : { size },
                      )
                    }
                  />
                )}
                {item && kind === "text" && (
                  <Input
                    size="small"
                    aria-label={t("文字内容", "Text content")}
                    key={item.id + item.text}
                    defaultValue={item.text}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    onBlur={(e) => {
                      const text = e.target.value;
                      if (text && text !== item.text)
                        patch({ text, w: item.size * Array.from(text).length });
                    }}
                  />
                )}
                {!item &&
                  kind === "select" &&
                  t("点击对象或选择图层", "Select an object or layer")}
                {!item &&
                  kind === "crop" &&
                  t("拖出保留区域，松开应用", "Drag to crop on release")}
                {item && (
                  <details>
                    <summary>{t("名称与变换", "Name and transform")}</summary>{" "}
                    {item && (
                      <>
                        <Input
                          size="small"
                          aria-label={t("图层名称", "Layer name")}
                          key={item.id + item.name}
                          defaultValue={item.name}
                          onBlur={(e) => {
                            if (e.target.value && e.target.value !== item.name)
                              patch({ name: e.target.value });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                          }}
                        />
                        <div className="grid">
                          {(["x", "y", "w", "h"] as const).map((k) =>
                            row(
                              k.toUpperCase(),
                              <Num
                                value={item[k]}
                                min={k === "w" || k === "h" ? 1 : undefined}
                                change={(v) =>
                                  patch(
                                    kind === "sticker" && k === "w"
                                      ? { w: v, h: (item.h * v) / item.w }
                                      : kind === "sticker" && k === "h"
                                        ? { h: v, w: (item.w * v) / item.h }
                                        : { [k]: v },
                                  )
                                }
                              />,
                            ),
                          )}
                        </div>
                      </>
                    )}
                    {item && !mask && (
                      <>
                        {row(
                          t("旋转 °", "Angle °"),
                          <Num value={item.r} change={(r) => patch({ r })} />,
                        )}
                      </>
                    )}
                  </details>
                )}
              </fieldset>
              <h4>
                {t("图层", "Layers")} <small>{doc.items.length}</small>
                <div className="grow" />
                {btn(
                  t("上移", "Move up"),
                  ArrowUp16Regular,
                  () => moveLayer(1),
                  !item || layerIndex === doc.items.length - 1,
                )}
                {btn(
                  t("下移", "Move down"),
                  ArrowDown16Regular,
                  () => moveLayer(-1),
                  layerIndex < 1,
                )}
                {btn(
                  t("复制图层", "Duplicate") + " (Ctrl+D)",
                  Copy20Regular,
                  copyLayer,
                  !item,
                )}
                {btn(
                  t("删除", "Delete") + " (Del)",
                  Delete20Regular,
                  remove,
                  !item || locked,
                )}
              </h4>
              <div className="layers">
                {[...doc.items].reverse().map((a) => (
                  <div
                    key={a.id}
                    className={"layer " + (id === a.id ? "selected" : "")}
                    onPointerDown={(e) =>
                      (drag.current = (e.target as Element).closest("button")
                        ? ""
                        : a.id)
                    }
                    onPointerUp={() => {
                      const items = [...doc.items],
                        i = items.findIndex((o) => o.id === drag.current),
                        j = items.indexOf(a);
                      drag.current = "";
                      if (i >= 0 && i !== j) {
                        items.splice(j, 0, ...items.splice(i, 1));
                        commit({ ...doc, items }, drag.current);
                      }
                    }}
                    onClick={() => {
                      select(a.id);
                      useTool("select");
                    }}
                  >
                    {btn(
                      t("可见性", "Visibility"),
                      a.hidden ? EyeOff20Regular : Eye20Regular,
                      () => patch({ hidden: !a.hidden }, a),
                    )}
                    {a.img ? (
                      <img
                        draggable={false}
                        ref={(el) => {
                          if (el && !el.dataset.loaded) {
                            const c = document.createElement("canvas");
                            const scale =
                              72 / Math.max(a.img!.width, a.img!.height);
                            c.width = Math.max(1, a.img!.width * scale);
                            c.height = Math.max(1, a.img!.height * scale);
                            c.getContext("2d")!.drawImage(
                              a.img!,
                              0,
                              0,
                              c.width,
                              c.height,
                            );
                            el.src = c.toDataURL();
                            el.dataset.loaded = "1";
                          }
                        }}
                      />
                    ) : (
                      <span
                        className="thumb"
                        style={{ borderBottom: "3px solid " + a.color }}
                      >
                        {React.createElement(icons[tools.indexOf(a.kind)])}
                      </span>
                    )}
                    <Tooltip content={a.name} relationship="description">
                      <span
                        className="grow"
                        style={{ opacity: a.hidden ? 0.55 : 1 }}
                      >
                        {a.name}
                      </span>
                    </Tooltip>
                    {btn(
                      a.locked ? t("解锁", "Unlock") : t("锁定", "Lock"),
                      a.locked ? LockClosed20Regular : LockOpen20Regular,
                      () => patch({ locked: !a.locked }, a),
                    )}
                  </div>
                ))}
              </div>
            </aside>
          </div>
        </section>
        <footer>
          {empty ? "ClipVeil" : doc.w + " × " + doc.h + " px"}
          <i />
          <Tooltip
            content={compare ? t("原图", "Original") : status}
            relationship="description"
          >
            <span className="grow">
              {compare ? t("原图", "Original") : status}
            </span>
          </Tooltip>
          {btn(
            t("适应窗口", "Fit") + " (Ctrl+0)",
            FullScreenMaximize20Regular,
            () => fit(),
          )}
          {btn(t("缩小", "Zoom out"), ZoomOut20Regular, () =>
            zoom(view.z / 1.25),
          )}
          <Slider
            className="zoom"
            aria-label={t("缩放", "Zoom")}
            size="small"
            min={-200}
            max={150}
            value={Math.log10(view.z) * 100}
            onChange={(_, d) => zoom(10 ** (d.value / 100))}
          />
          <Num
            label={t("缩放", "Zoom")}
            value={view.z * 100}
            min={1}
            max={3200}
            change={(n) => zoom(n / 100)}
          />
          %
          {btn(t("放大", "Zoom in"), ZoomIn20Regular, () =>
            zoom(view.z * 1.25),
          )}
          <Button size="small" appearance="subtle" onClick={() => zoom(1)}>
            100%
          </Button>
        </footer>
      </main>
      <Dialog
        open={dialogOpen}
        onOpenChange={(_, d) => {
          if (!d.open) dialog("");
        }}
        surfaceMotion={{
          duration: motionTokens.durationNormal,
          exitDuration: motionTokens.durationFast,
          easing: motionTokens.curveDecelerateMax,
          exitEasing: motionTokens.curveAccelerateMin,
          outScale: 0.97,
          animateOpacity: true,
        }}
      >
        <DialogSurface
          className={modal === "settings" ? "settings" : undefined}
          backdropMotion={{
            duration: motionTokens.durationNormal,
            exitDuration: motionTokens.durationFast,
            easing: motionTokens.curveDecelerateMax,
            exitEasing: motionTokens.curveAccelerateMin,
          }}
        >
          <DialogBody>
            <DialogTitle>{titles[modal]}</DialogTitle>
            <DialogContent>
              {modal === "choose" &&
                paths.map((p) => (
                  <Button
                    key={p}
                    className="file-choice"
                    appearance="subtle"
                    onClick={() => {
                      dialog("");
                      files([p], asSticker.current, pendingHot.current);
                    }}
                  >
                    {p}
                  </Button>
                ))}
              {modal === "resize" &&
                dims.map((v, i) =>
                  row(
                    i ? t("高度", "Height") : t("宽度", "Width"),
                    <Num
                      min={1}
                      max={16384}
                      value={v}
                      change={(n) =>
                        dim(
                          i
                            ? [dims[0], Math.round(n)]
                            : [Math.round(n), dims[1]],
                        )
                      }
                    />,
                  ),
                )}
              {modal === "library" && (
                <>
                  <Button onClick={() => importAssets().catch(fail)}>
                    {t("导入", "Import")}
                  </Button>
                  <h4>{t("收藏", "Favorites")}</h4>
                  {list(prefs.favorites)}
                  <h4>{t("最近", "Recent")}</h4>
                  {list(prefs.recent)}
                  <h4>{t("全部", "All")}</h4>
                  {list(assets.map((a) => a.id))}
                </>
              )}
              {modal === "settings" && (
                <>
                  <h3>{t("常规", "General")}</h3>
                  <div className="settings-group">
                    {options(
                      <LocalLanguage20Regular />,
                      t("语言", "Language"),
                      prefs.lang,
                      { zh: "简体中文", en: "English" },
                      (lang) => set({ lang }),
                    )}
                    {options(
                      <DarkTheme20Regular />,
                      t("主题", "Theme"),
                      prefs.theme,
                      {
                        system: t("跟随系统", "System"),
                        light: t("浅色", "Light"),
                        dark: t("深色", "Dark"),
                      },
                      (theme) => set({ theme }),
                    )}
                    {options(
                      <Toolbox20Regular />,
                      t("启动工具", "Startup tool"),
                      prefs.tool,
                      Object.fromEntries(
                        tools
                          .filter((k) => k !== "sticker")
                          .map((k) => [k, names[k]]),
                      ),
                      (tool) => set({ tool: tool as Tool }),
                    )}
                  </div>
                  <h3>{t("导出", "Export")}</h3>
                  <div className="settings-group">
                    {options(
                      <Image20Regular />,
                      t("默认格式", "Default format"),
                      prefs.format,
                      { png: "PNG", jpg: "JPEG", webp: "WebP", bmp: "BMP" },
                      (format) => set({ format }),
                    )}
                    <div className="setting-child">
                      <Range
                        label={t("JPEG / WebP 质量", "JPEG / WebP quality")}
                        value={prefs.quality}
                        min={1}
                        max={100}
                        change={(quality) => set({ quality })}
                      />
                    </div>
                  </div>
                  <h3>{t("快捷键", "Shortcuts")}</h3>
                  <details className="settings-group">
                    <summary>
                      <Keyboard20Regular />
                      {t("全局热键", "Global hotkey")}
                      <span>{activeHotkey || t("设置热键", "Set hotkey")}</span>
                      <ChevronDown16Regular />
                    </summary>
                    <div className="hot-editor">
                      <Input
                        aria-label={t("全局热键", "Global hotkey")}
                        placeholder="Ctrl+Alt+V"
                        value={hot}
                        onChange={(_, d) => {
                          key(d.value);
                          setHotFeedback("");
                        }}
                      />
                      <Button
                        disabled={!hot.trim() || hot === activeHotkey}
                        onClick={() =>
                          invoke("hotkey", { key: hot })
                            .then(() => {
                              setActiveHotkey(hot);
                              setHotFeedback(
                                t("已应用", "Applied") + " · " + hot,
                              );
                            })
                            .catch((e) => setHotFeedback(String(e)))
                        }
                      >
                        {t("应用", "Apply")}
                      </Button>
                    </div>
                    <Setting
                      icon={<ClipboardPaste20Regular />}
                      title={t("编辑后自动粘贴", "Auto-paste after editing")}
                      note={t(
                        "用热键打开编辑器时，复制后自动粘贴。",
                        "When opened via hotkey, paste automatically after copying.",
                      )}
                    >
                      <Switch
                        aria-label={t(
                          "编辑后自动粘贴",
                          "Auto-paste after editing",
                        )}
                        checked={prefs.auto}
                        onChange={(_, d) => set({ auto: d.checked })}
                      />
                    </Setting>
                  </details>
                  <div role="status">{hotFeedback}</div>
                  <h3>{t("系统集成", "System integration")}</h3>
                  <div className="settings-group">
                    <Setting
                      icon={<Desktop20Regular />}
                      title={t("关闭到系统托盘", "Close to system tray")}
                      note={t(
                        "关闭窗口会丢弃当前编辑。",
                        "Closing the window discards your edits.",
                      )}
                    >
                      <Switch
                        aria-label={t("关闭到系统托盘", "Close to system tray")}
                        checked={tray}
                        onChange={(_, d) =>
                          invoke("tray_mode", { value: d.checked })
                            .then(() => resident(d.checked))
                            .then(() => setSystemError(""))
                            .catch((e) => setSystemError(String(e)))
                        }
                      />
                    </Setting>
                    <Setting
                      icon={<FolderOpen20Regular />}
                      title={t(
                        "资源管理器传统菜单",
                        "Classic File Explorer menu",
                      )}
                    >
                      <Switch
                        aria-label={t(
                          "资源管理器传统菜单",
                          "Classic File Explorer menu",
                        )}
                        checked={menu}
                        onChange={(_, d) =>
                          invoke("shell_menu", { value: d.checked })
                            .then(() => context(d.checked))
                            .then(() => setSystemError(""))
                            .catch((e) => setSystemError(String(e)))
                        }
                      />
                    </Setting>
                    <Setting
                      icon={<Power20Regular />}
                      title={t("开机自启", "Start at login")}
                    >
                      <Switch
                        aria-label={t("开机自启", "Start at login")}
                        checked={start}
                        onChange={(_, d) =>
                          (d.checked ? startup.enable() : startup.disable())
                            .then(() => boot(d.checked))
                            .then(() => setSystemError(""))
                            .catch((e) => setSystemError(String(e)))
                        }
                      />
                    </Setting>
                  </div>
                  <div role="alert">{systemError}</div>
                  <h3>{t("关于", "About")}</h3>
                  <div className="settings-group">
                    <Setting
                      icon={<Info20Regular />}
                      title="ClipVeil"
                      note={"v" + version}
                    >
                      <div className="update-actions">
                        <Button disabled={updates.busy} onClick={updates.check}>
                          {updates.busy
                            ? t("检查中…", "Checking…")
                            : t("检查更新", "Check for updates")}
                        </Button>
                        <Button
                          appearance="transparent"
                          icon={<Open16Regular />}
                          iconPosition="after"
                          onClick={() =>
                            invoke("open_downloads").catch((e) =>
                              setSystemError(String(e)),
                            )
                          }
                        >
                          {t("下载页", "Downloads")}
                        </Button>
                      </div>
                    </Setting>
                    <div role="status">
                      {updates.failed
                        ? t(
                            "检查失败，请稍后重试",
                            "Check failed. Try again later.",
                          )
                        : updates.newer
                          ? t("可下载新版本", "Update available") +
                            " v" +
                            updates.newer
                          : updates.checked &&
                            t("暂无新版本", "No newer release")}
                    </div>
                  </div>
                </>
              )}
            </DialogContent>
            <DialogActions>
              <Button
                appearance="primary"
                onClick={() => {
                  if (modal === "resize") commit(resize(doc, dims[0], dims[1]));
                  dialog("");
                }}
              >
                {t("确定", "OK")}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </FluentProvider>
  );
}
async function start() {
  const saved = isTauri()
    ? await invoke<typeof initial | null>("load_prefs")
    : null;
  const stored = {
    ...initial,
    ...(saved ?? JSON.parse(localStorage.getItem("prefs") || "{}")),
  };
  window.addEventListener("contextmenu", (event) => event.preventDefault());
  createRoot(document.getElementById("root")!).render(<App stored={stored} />);
}
start().catch((error) => alert(String(error)));
