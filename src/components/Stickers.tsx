import { useEffect, useLayoutEffect, useRef, useState } from "react";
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

/** Object URLs for sticker files, loaded from the app's stickers folder on demand. */
export function useStickerUrls(files: string[]): Record<string, string> {
  const [, bump] = useState(0);
  const key = files.join("|");
  useEffect(() => {
    let alive = true;
    for (const f of files) {
      if (urlCache.has(f) || pending.has(f)) continue;
      const p = readStickerUrl(f);
      pending.set(f, p);
      p.then((url) => {
        urlCache.set(f, url);
        if (alive) bump((n) => n + 1);
      })
        .catch((e) => console.error("sticker load failed", f, e))
        .finally(() => pending.delete(f));
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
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
}

const MIN_PX = 16;

interface Box {
  cx: number;
  cy: number;
  w: number;
}

/** A sticker's center and width in widget px, or null while its area is hidden. */
export function stickerBox(s: Sticker, g: StickerGeom): Box | null {
  const a = g[s.area ?? "grid"];
  if (!a) return null;
  if (s.unit === "px") return { cx: a.left + s.x, cy: g.top + s.y, w: s.w };
  return { cx: a.left + s.x * a.width, cy: g.top + s.y * g.height, w: s.w * a.width };
}

/**
 * A sticker in fractions (before 7.13) → px from its area's left edge and the content's top,
 * so it keeps its size and spot when the window is resized. Null while its area is hidden.
 */
export function stickerToPx(s: Sticker, g: StickerGeom): Sticker | null {
  if (s.unit === "px") return s;
  const a = g[s.area ?? "grid"];
  if (!s.area || !a) return null;
  return { ...s, unit: "px", x: s.x * a.width, y: s.y * g.height, w: s.w * a.width };
}

/** The area under a point: whichever of grid / list it is closer to. */
function areaAt(g: StickerGeom, x: number): "grid" | "list" {
  if (!g.list) return "grid";
  if (!g.grid) return "list";
  const border = (g.grid.left + g.grid.width + g.list.left) / 2;
  return x >= border ? "list" : "grid";
}

/** Store a box (widget px) as px from the area under its center (its left edge) and the content's top. */
export function placeBox(g: StickerGeom, box: Box): Pick<Sticker, "area" | "x" | "y" | "w" | "unit"> {
  const area = areaAt(g, box.cx);
  const a = g[area]!;
  const cx = clamp(box.cx, 0, g.W);
  const cy = clamp(box.cy, 0, g.H);
  return {
    area,
    unit: "px",
    x: cx - a.left,
    y: cy - g.top,
    w: clamp(box.w, MIN_PX, g.W * 1.5),
  };
}

/** A v6 sticker (fractions of the whole widget) in today's area terms. */
export function legacySticker(s: Sticker, g: StickerGeom): Sticker {
  return { ...s, view: s.view ?? "week", ...placeBox(g, { cx: s.x * g.W, cy: s.y * g.H, w: s.w * g.W }) };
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

/**
 * Share of the sticker covered by blocks. Only the middle of the image counts:
 * images usually have see-through margins, and the box of a rotated sticker is larger than it looks.
 */
function coverage(r: DOMRect, blocks: DOMRect[]) {
  const ix = r.width * 0.2;
  const iy = r.height * 0.2;
  const L = r.left + ix, R = r.right - ix, T = r.top + iy, B = r.bottom - iy;
  const area = (R - L) * (B - T);
  if (area <= 0) return 0;
  let covered = 0;
  for (const b of blocks) {
    const w = Math.min(R, b.right) - Math.max(L, b.left);
    const h = Math.min(B, b.bottom) - Math.max(T, b.top);
    if (w > 0 && h > 0) covered += w * h;
  }
  return covered / area;
}

// ---------- the images ----------

interface LayerProps {
  layer: "front" | "back";
  stickers: Sticker[];
  urls: Record<string, string>;
  geom: StickerGeom | null;
  /** Anything that moves blocks around; overlap is re-checked when it changes */
  watch: unknown;
}

/** Draws one layer of stickers. Never takes clicks: editing happens in StickerFrames. */
export function StickerLayer({ layer, stickers, urls, geom, watch }: LayerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [faded, setFaded] = useState<string>("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const onResize = () => setTick((n) => n + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Front stickers with fadeOnBlocks go see-through while they cover any block.
  useLayoutEffect(() => {
    if (layer !== "front" || !ref.current) return;
    const blocks = [...document.querySelectorAll(".block:not(.is-draft)")].map((el) => el.getBoundingClientRect());
    const ids: string[] = [];
    ref.current.querySelectorAll<HTMLElement>("[data-sticker]").forEach((el) => {
      if (el.dataset.fade !== "1") return;
      const r = el.getBoundingClientRect();
      if (coverage(r, blocks) > 0.15) ids.push(el.dataset.sticker!);
    });
    const next = ids.join(",");
    if (next !== faded) setFaded(next);
  });
  void watch;
  void tick;

  const fadedSet = new Set(faded.split(","));
  return (
    <div ref={ref} className={`sticker-layer sticker-layer-${layer}`} aria-hidden>
      {geom &&
        stickers
          .filter((s) => s.layer === layer)
          .map((s) => {
            const b = stickerBox(s, geom);
            if (!b) return null;
            return (
              <div
                key={s.id}
                className="sticker"
                data-sticker={s.id}
                data-fade={s.fadeOnBlocks ? "1" : "0"}
                style={{ ...boxStyle(b, s), opacity: s.opacity * (fadedSet.has(s.id) ? 0.35 : 1) }}
              >
                {urls[s.file] && (
                  <img src={urls[s.file]} draggable={false} style={{ transform: s.flip ? "scaleX(-1)" : undefined }} alt="" />
                )}
              </div>
            );
          })}
    </div>
  );
}

// ---------- editing frames ----------

interface FramesProps {
  stickers: Sticker[];
  geom: StickerGeom;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Live change while dragging */
  onDraft: (s: Sticker) => void;
  /** Final value when the gesture ends */
  onCommit: (s: Sticker) => void;
}

type Gesture = "move" | "scale" | "rotate";

/**
 * Handles over every sticker while sticker editing is on.
 * Drag = move, corner = resize, top knob = rotate (Shift snaps to 15°),
 * wheel = resize, Shift+wheel = rotate.
 */
export function StickerFrames({ stickers, geom, selectedId, onSelect, onDraft, onCommit }: FramesProps) {
  const ref = useRef<HTMLDivElement>(null);
  const live = useRef<Sticker | null>(null);
  const wheelTimer = useRef<number | undefined>(undefined);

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
        next = { ...s, ...placeBox(geom, { cx: b.cx + ev.clientX - x0, cy: b.cy + ev.clientY - y0, w: b.w }) };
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
      {stickers.map((s) => {
        const b = stickerBox(s, geom);
        if (!b) return null;
        return (
        <div
          key={s.id}
          className={`sticker-frame ${s.id === selectedId ? "is-selected" : ""}`}
          style={boxStyle(b, s)}
          data-sticker-frame
          onPointerDown={(e) => start(e, s, "move")}
          onWheel={(e) => wheel(e, s)}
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
