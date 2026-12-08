import { useEffect, useRef, useState } from "react";
import type { Sticker } from "../types";
import { readStickerUrl } from "../lib/storage";
import { clamp } from "../lib/time";

// ---------- image URLs ----------

const urlCache = new Map<string, string>();
const pending = new Map<string, Promise<string>>();

/** Register an object URL we already have (a freshly added image), so it is not read back from disk. */
export function seedStickerUrl(file: string, url: string) {
  urlCache.set(file, url);
}

/**
 * Object URLs for sticker files, loaded from the app's stickers folder on demand.
 * Keyed on the files still missing from the cache, not on all files: when a dev hot reload replaces this
 * module the cache starts empty, the key changes, and the images load again (12-08: before, stickers stayed
 * as empty boxes until F5). A load that finishes after its effect re-ran still re-renders while mounted.
 */
export function useStickerUrls(files: string[]): Record<string, string> {
  const [, bump] = useState(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const missing = files.filter((f) => !urlCache.has(f)).join("|");
  useEffect(() => {
    for (const f of missing ? missing.split("|") : []) {
      if (urlCache.has(f) || pending.has(f)) continue;
      const p = readStickerUrl(f);
      pending.set(f, p);
      p.then((url) => {
        urlCache.set(f, url);
        if (mounted.current) bump((n) => n + 1);
      })
        .catch((e) => console.error("sticker load failed", f, e))
        .finally(() => pending.delete(f));
    }
  }, [missing]);
  return Object.fromEntries(files.filter((f) => urlCache.has(f)).map((f) => [f, urlCache.get(f)!]));
}

// ---------- shared geometry ----------

export interface Span {
  left: number;
  width: number;
}

/**
 * Where the widget's parts are, in px from the widget's top-left corner.
 * grid / list are null while hidden (list folded, timetable folded).
 */
export interface StickerGeom {
  W: number;
  H: number;
  /** Content area (between top and bottom bars): y fractions are relative to this */
  top: number;
  height: number;
  grid: Span | null;
  list: Span | null;
  /** The day columns' box (widget px; moves when the grid scrolls), for stickers stuck to a time and day */
  cols: { left: number; top: number; width: number; height: number } | null;
  /** First and last hour on the grid */
  hours: [number, number];
  /** Visible part of the grid while it scrolls (widget px); null when it doesn't scroll */
  clip: { top: number; bottom: number } | null;
}

const MIN_PX = 16;

interface Box {
  cx: number;
  cy: number;
  w: number;
  /** Height / width (unrotated) */
  aspect?: number;
}

/** A sticker's center and width in widget px, or null while its area is hidden. */
export function stickerBox(s: Sticker, g: StickerGeom): Box | null {
  const a = g[s.area ?? "grid"];
  if (!a) return null;
  if (s.unit === "cell") {
    const c = g.cols;
    if (!c) return null;
    const [h0, h1] = g.hours;
    return { cx: c.left + s.x * c.width, cy: c.top + ((s.y - h0) / (h1 - h0)) * c.height, w: s.w, aspect: s.aspect };
  }
  if (s.unit === "px") return { cx: a.left + s.x, cy: g.top + s.y, w: s.w, aspect: s.aspect };
  // "rel": wholly on the list, its spot follows the list's size (the picture keeps its size)
  if (s.unit === "rel") return { cx: a.left + s.x * a.width, cy: g.top + s.y * g.height, w: s.w, aspect: s.aspect };
  return { cx: a.left + s.x * a.width, cy: g.top + s.y * g.height, w: s.w * a.width, aspect: s.aspect };
}

/**
 * Store a box (widget px) on an area. On the grid: x = share of the day columns' width, y = the hour
 * at its center, so it stays by the same day and time when the window is resized or the grid scrolls.
 * On the list: px from the list's left edge and the content's top. Width is px either way.
 */
function anchor(g: StickerGeom, area: "grid" | "list", box: Box): Pick<Sticker, "area" | "x" | "y" | "w" | "unit"> | null {
  const a = g[area];
  if (!a) return null;
  const w = clamp(box.w, MIN_PX, g.W * 1.5);
  if (area === "grid" && g.cols) {
    const c = g.cols;
    const [h0, h1] = g.hours;
    return { area, unit: "cell", x: (box.cx - c.left) / c.width, y: h0 + ((box.cy - c.top) / c.height) * (h1 - h0), w };
  }
  if (insideList(g, { ...box, w })) return { area, unit: "rel", x: (box.cx - a.left) / a.width, y: (box.cy - g.top) / g.height, w };
  return { area, unit: "px", x: box.cx - a.left, y: box.cy - g.top, w };
}

/**
 * A box that stays on the list's side, not reaching over the timetable (a little slack; past the window's
 * other edges is fine): its spot then follows the list as the window is resized, which happens a lot while
 * folded (7.25). One reaching over the timetable keeps its px spot, as before.
 */
function insideList(g: StickerGeom, b: Box) {
  const a = g.list;
  if (!a) return false;
  return b.cx - b.w / 2 >= a.left - 24;
}

/**
 * An older sticker (fractions before 7.13, px before 7.14) → today's anchoring on its own area.
 * Null while its area is hidden or it is already current.
 */
export function stickerToCurrent(s: Sticker, g: StickerGeom): Sticker | null {
  if (!s.area || s.unit === "rel" || (s.area === "grid" && s.unit === "cell")) return null;
  // A list sticker in px stays px unless it lies wholly on the list (then it becomes "rel")
  if (s.area === "list" && s.unit === "px") {
    const b = stickerBox(s, g);
    return b && insideList(g, b) ? { ...s, ...anchor(g, "list", b)! } : null;
  }
  if (s.area === "grid" && !g.cols) return null;
  const b = stickerBox(s, g);
  const at = b && anchor(g, s.area, b);
  return at ? { ...s, ...at } : null;
}

/** The area under a point: whichever of grid / list it is closer to. */
function areaAt(g: StickerGeom, x: number): "grid" | "list" {
  if (!g.list) return "grid";
  if (!g.grid) return "list";
  const border = (g.grid.left + g.grid.width + g.list.left) / 2;
  return x >= border ? "list" : "grid";
}

/** Store a box (widget px) on the area under its center. */
export function placeBox(g: StickerGeom, box: Box): Pick<Sticker, "area" | "x" | "y" | "w" | "unit"> {
  const cx = clamp(box.cx, 0, g.W);
  const cy = clamp(box.cy, 0, g.H);
  return anchor(g, areaAt(g, cx), { ...box, cx, cy })!;
}

/**
 * Stuck to a time on a scrolling grid and lying within the day columns: cut where the grid scrolls.
 * One that reaches past the columns (over the list, or a picture with wide see-through margins) is
 * decoration beside the grid: never cut.
 */
function clipsWithGrid(s: Sticker, b: Box | null, g: StickerGeom) {
  if (s.unit !== "cell" || !g.clip || !g.cols || !b) return false;
  const slack = 24;
  return b.cx - b.w / 2 >= g.cols.left - slack && b.cx + b.w / 2 <= g.cols.left + g.cols.width + slack;
}

/** Stuck to a time on a scrolling grid and scrolled out of sight */
function scrolledAway(s: Sticker, b: Box, g: StickerGeom) {
  return clipsWithGrid(s, b, g) && (b.cy < g.clip!.top || b.cy > g.clip!.bottom);
}

/** A v6 sticker (fractions of the whole widget) in today's area terms. */
export function legacySticker(s: Sticker, g: StickerGeom): Sticker {
  return { ...s, view: s.view ?? "week", ...placeBox(g, { cx: s.x * g.W, cy: s.y * g.H, w: s.w * g.W, aspect: s.aspect }) };
}

/** Position a box the size of a sticker (rotation included, flip not). */
function boxStyle(b: Box, s: Sticker): React.CSSProperties {
  return {
    left: b.cx,
    top: b.cy,
    width: b.w,
    aspectRatio: `${1} / ${s.aspect}`,
    transform: `translate(-50%, -50%) rotate(${s.rot}deg)`,
  };
}

// ---------- the images ----------

/** A rectangle in widget px */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Peeking behind stickers: while the mouse is on a block or a to-do that a front sticker really covers
 * (its drawn pixels, not the see-through margin of the picture), the sticker turns see-through.
 * (7.18: tried against cutting a window in the sticker; fading read better and showed the rows around too.)
 */
const PEEK_FADE = 0.18;

/** Alpha of each picture, shrunk to at most 96 px, for "is anything drawn here?" */
const alphaCache = new Map<string, Mask | "loading" | null>();
function alphaMask(url: string): Mask | null {
  const got = alphaCache.get(url);
  if (got !== undefined) return got === "loading" ? null : got;
  alphaCache.set(url, "loading");
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 96 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k));
    const h = Math.max(1, Math.round(img.naturalHeight * k));
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) return alphaCache.set(url, null);
    ctx.drawImage(img, 0, 0, w, h);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const a = new Uint8ClampedArray(w * h);
    for (let i = 0; i < a.length; i++) a[i] = rgba[i * 4 + 3];
    alphaCache.set(url, { w, h, a });
  };
  img.onerror = () => alphaCache.set(url, null);
  img.src = url;
  return null;
}

type Mask = { w: number; h: number; a: Uint8ClampedArray };

/** Alpha of the picture under a point (widget px): -1 when the point is outside the picture. */
function alphaAt(b: Box, s: Sticker, m: Mask, x: number, y: number) {
  const hw = b.w / 2;
  const hh = (b.w * s.aspect) / 2;
  const rad = (s.rot * Math.PI) / 180;
  const dx = x - b.cx;
  const dy = y - b.cy;
  let lx = dx * Math.cos(rad) + dy * Math.sin(rad);
  const ly = -dx * Math.sin(rad) + dy * Math.cos(rad);
  if (s.flip) lx = -lx;
  const u = (lx + hw) / (hw * 2);
  const v = (ly + hh) / (hh * 2);
  if (u < 0 || u >= 1 || v < 0 || v >= 1) return -1;
  return m.a[Math.floor(v * m.h) * m.w + Math.floor(u * m.w)];
}

/** Does the sticker's drawn part cover any of the rect? */
function covers(b: Box, s: Sticker, r: Rect, url?: string) {
  const hw = b.w / 2;
  const hh = (b.w * s.aspect) / 2;
  const rad = (s.rot * Math.PI) / 180;
  // quick reject with the rotated box's bounds
  const ex = Math.abs(hw * Math.cos(rad)) + Math.abs(hh * Math.sin(rad));
  const ey = Math.abs(hw * Math.sin(rad)) + Math.abs(hh * Math.cos(rad));
  if (b.cx + ex < r.left || b.cx - ex > r.left + r.width || b.cy + ey < r.top || b.cy - ey > r.top + r.height) return false;
  const m = url ? alphaMask(url) : null;
  // not measured yet (StickerLayer starts measuring as soon as a sticker shows): leave it be
  if (!m) return false;
  // sample the rect on a grid
  const NX = 8;
  const NY = 4;
  for (let iy = 0; iy <= NY; iy++) {
    for (let ix = 0; ix <= NX; ix++) {
      if (alphaAt(b, s, m, r.left + (r.width * ix) / NX, r.top + (r.height * iy) / NY) > 40) return true;
    }
  }
  return false;
}

/** Inside the sticker's (rotated) box? */
function inBox(b: Box, s: Sticker, x: number, y: number) {
  const rad = (s.rot * Math.PI) / 180;
  const dx = x - b.cx;
  const dy = y - b.cy;
  const lx = dx * Math.cos(rad) + dy * Math.sin(rad);
  const ly = -dx * Math.sin(rad) + dy * Math.cos(rad);
  return Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= (b.w * s.aspect) / 2;
}

/** Drawing order: behind-blocks layer first, then the front one; array order within a layer. */
export function drawOrder(stickers: Sticker[]) {
  return [...stickers.filter((s) => s.layer === "back"), ...stickers.filter((s) => s.layer !== "back")];
}

interface LayerProps {
  layer: "front" | "back";
  stickers: Sticker[];
  urls: Record<string, string>;
  geom: StickerGeom | null;
  /** The block / to-do under the mouse (widget px), front stickers over it fade */
  peek?: Rect | null;
}

/** One sticker image */
function StickerImg({ s, b, url, peek }: { s: Sticker; b: Box; url?: string; peek?: boolean }) {
  return (
    <div
      className={`sticker ${peek ? "is-peek" : ""}`}
      data-sticker={s.id}
      style={{ ...boxStyle(b, s), opacity: peek ? Math.min(s.opacity, PEEK_FADE) : s.opacity }}
    >
      {url && <img src={url} draggable={false} style={{ transform: s.flip ? "scaleX(-1)" : undefined }} alt="" />}
    </div>
  );
}

/**
 * Draws one layer of stickers, later ones on top. Never takes clicks: editing happens in StickerFrames.
 * Stickers stuck to a grid time are cut off at the grid's edges while it scrolls, like the blocks.
 */
export function StickerLayer({ layer, stickers, urls, geom, peek }: LayerProps) {
  if (!geom) return <div className={`sticker-layer sticker-layer-${layer}`} aria-hidden />;
  const mine = stickers.filter((s) => s.layer === layer);
  // measure front pictures early, so peeking knows their shapes before the mouse arrives
  if (layer === "front") mine.forEach((s) => urls[s.file] && alphaMask(urls[s.file]));
  const clip = geom.clip;
  const draw = (s: Sticker) => {
    const b = stickerBox(s, geom);
    if (!b) return null;
    const url = urls[s.file];
    let el = <StickerImg key={s.id} s={s} b={b} url={url} peek={layer === "front" && !!peek && covers(b, s, peek, url)} />;
    if (clip && clipsWithGrid(s, b, geom)) {
      el = (
        <div key={s.id} className="sticker-clip" style={{ clipPath: `inset(${Math.max(0, clip.top)}px 0 ${Math.max(0, geom.H - clip.bottom)}px 0)` }}>
          {el}
        </div>
      );
    }
    return el;
  };
  return (
    <div className={`sticker-layer sticker-layer-${layer}`} aria-hidden>
      {mine.map(draw)}
    </div>
  );
}

// ---------- editing frames ----------

interface FramesProps {
  stickers: Sticker[];
  urls: Record<string, string>;
  geom: StickerGeom;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Live change while dragging */
  onDraft: (s: Sticker) => void;
  /** Final value when the gesture ends */
  onCommit: (s: Sticker) => void;
  /** Right-click: order menu */
  onMenu: (id: string, x: number, y: number) => void;
}

type Gesture = "move" | "scale" | "rotate";

/**
 * Handles over every sticker while sticker editing is on.
 * Drag = move, corner = resize, top knob = rotate (Shift snaps to 15°),
 * wheel = resize, Shift+wheel = rotate.
 */
export function StickerFrames({ stickers, urls, geom, selectedId, onSelect, onDraft, onCommit, onMenu }: FramesProps) {
  const ref = useRef<HTMLDivElement>(null);
  const live = useRef<Sticker | null>(null);
  const wheelTimer = useRef<number | undefined>(undefined);
  const ordered = drawOrder(stickers);

  /**
   * The sticker a click means. Frames are boxes, but pictures often have wide see-through margins:
   * the topmost sticker actually drawn under the point wins, so one in a big picture's margin can
   * still be picked. Only on bare margin does the box count (the selected one first).
   */
  function pick(e: React.MouseEvent, fallback: Sticker) {
    const host = ref.current!.getBoundingClientRect();
    const x = e.clientX - host.left;
    const y = e.clientY - host.top;
    const boxed: Sticker[] = [];
    for (let i = ordered.length - 1; i >= 0; i--) {
      const s = ordered[i];
      const b = stickerBox(s, geom);
      if (!b || scrolledAway(s, b, geom) || !inBox(b, s, x, y)) continue;
      const m = urls[s.file] ? alphaMask(urls[s.file]) : null;
      if (!m || alphaAt(b, s, m, x, y) > 40) return s;
      boxed.push(s);
    }
    return boxed.find((s) => s.id === selectedId) ?? boxed[0] ?? fallback;
  }

  function start(e: React.PointerEvent, s: Sticker, kind: Gesture) {
    if (e.button !== 0) return;
    const b = stickerBox(s, geom);
    if (!b) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect(s.id);
    const host = ref.current!.getBoundingClientRect();
    const cx = host.left + b.cx;
    const cy = host.top + b.cy;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const d0 = Math.max(4, Math.hypot(x0 - cx, y0 - cy));
    const a0 = Math.atan2(y0 - cy, x0 - cx);
    live.current = s;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);

    const move = (ev: PointerEvent) => {
      let next = s;
      if (kind === "move") {
        // Moving across the list border re-attaches the sticker to the other area.
        next = { ...s, ...placeBox(geom, { cx: b.cx + ev.clientX - x0, cy: b.cy + ev.clientY - y0, w: b.w, aspect: b.aspect }) };
      } else if (kind === "scale") {
        const d = Math.hypot(ev.clientX - cx, ev.clientY - cy);
        next = { ...s, ...placeBox(geom, { ...b, w: (b.w * d) / d0 }) };
      } else {
        const a = Math.atan2(ev.clientY - cy, ev.clientX - cx);
        let rot = s.rot + ((a - a0) * 180) / Math.PI;
        if (ev.shiftKey) rot = Math.round(rot / 15) * 15;
        next = { ...s, rot: ((rot % 360) + 540) % 360 - 180 };
      }
      live.current = next;
      onDraft(next);
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
      if (live.current && live.current !== s) onCommit(live.current);
      live.current = null;
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  }

  function wheel(e: React.WheelEvent, s: Sticker) {
    const base = live.current?.id === s.id ? live.current : s;
    const b = stickerBox(base, geom);
    if (!b) return;
    const next = e.shiftKey
      ? { ...base, rot: base.rot + Math.sign(e.deltaY || e.deltaX) * 5 }
      : { ...base, ...placeBox(geom, { ...b, w: b.w * Math.pow(1.1, -Math.sign(e.deltaY)) }) };
    live.current = next;
    onSelect(s.id);
    onDraft(next);
    // Commit once the wheel stops, so a scroll is one undo step.
    window.clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(() => {
      if (live.current) onCommit(live.current);
      live.current = null;
    }, 300);
  }

  return (
    <div ref={ref} className="sticker-frames">
      {ordered.map((s) => {
        const b = stickerBox(s, geom);
        if (!b || scrolledAway(s, b, geom)) return null;
        return (
        <div
          key={s.id}
          className={`sticker-frame ${s.id === selectedId ? "is-selected" : ""}`}
          style={boxStyle(b, s)}
          data-sticker-frame
          onPointerDown={(e) => start(e, pick(e, s), "move")}
          onWheel={(e) => wheel(e, pick(e, s))}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const t = pick(e, s);
            onSelect(t.id);
            onMenu(t.id, e.clientX, e.clientY);
          }}
        >
          {s.id === selectedId && (
            <>
              <span className="sf-rotate" title="돌리기 (Shift: 15°씩)" onPointerDown={(e) => start(e, s, "rotate")} />
              {(["nw", "ne", "sw", "se"] as const).map((c) => (
                <span key={c} className={`sf-corner sf-${c}`} title="크기" onPointerDown={(e) => start(e, s, "scale")} />
              ))}
            </>
          )}
        </div>
        );
      })}
    </div>
  );
}
