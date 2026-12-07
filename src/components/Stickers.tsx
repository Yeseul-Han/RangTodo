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

/** Position a box the size of a sticker (rotation included, flip not). */
function boxStyle(s: Sticker): React.CSSProperties {
  return {
    left: `${s.x * 100}%`,
    top: `${s.y * 100}%`,
    width: `${s.w * 100}%`,
    aspectRatio: `${1} / ${s.aspect}`,
    transform: `translate(-50%, -50%) rotate(${s.rot}deg)`,
  };
}

const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

// ---------- the images ----------

interface LayerProps {
  layer: "front" | "back";
  stickers: Sticker[];
  urls: Record<string, string>;
  /** Anything that moves blocks around; overlap is re-checked when it changes */
  watch: unknown;
}

/** Draws one layer of stickers. Never takes clicks: editing happens in StickerFrames. */
export function StickerLayer({ layer, stickers, urls, watch }: LayerProps) {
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
      if (blocks.some((b) => overlaps(r, b))) ids.push(el.dataset.sticker!);
    });
    const next = ids.join(",");
    if (next !== faded) setFaded(next);
  });
  void watch;
  void tick;

  const fadedSet = new Set(faded.split(","));
  return (
    <div ref={ref} className={`sticker-layer sticker-layer-${layer}`} aria-hidden>
      {stickers
        .filter((s) => s.layer === layer)
        .map((s) => (
          <div
            key={s.id}
            className="sticker"
            data-sticker={s.id}
            data-fade={s.fadeOnBlocks ? "1" : "0"}
            style={{ ...boxStyle(s), opacity: s.opacity * (fadedSet.has(s.id) ? 0.35 : 1) }}
          >
            {urls[s.file] && (
              <img src={urls[s.file]} draggable={false} style={{ transform: s.flip ? "scaleX(-1)" : undefined }} alt="" />
            )}
          </div>
        ))}
    </div>
  );
}

// ---------- editing frames ----------

interface FramesProps {
  stickers: Sticker[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Live change while dragging */
  onDraft: (s: Sticker) => void;
  /** Final value when the gesture ends */
  onCommit: (s: Sticker) => void;
}

type Gesture = "move" | "scale" | "rotate";

const MIN_W = 0.03;
const MAX_W = 1.5;

/**
 * Handles over every sticker while sticker editing is on.
 * Drag = move, corner = resize, top knob = rotate (Shift snaps to 15°),
 * wheel = resize, Shift+wheel = rotate.
 */
export function StickerFrames({ stickers, selectedId, onSelect, onDraft, onCommit }: FramesProps) {
  const ref = useRef<HTMLDivElement>(null);
  const live = useRef<Sticker | null>(null);
  const wheelTimer = useRef<number | undefined>(undefined);

  function start(e: React.PointerEvent, s: Sticker, kind: Gesture) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect(s.id);
    const host = ref.current!.getBoundingClientRect();
    const cx = host.left + s.x * host.width;
    const cy = host.top + s.y * host.height;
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
        next = {
          ...s,
          x: clamp(s.x + (ev.clientX - x0) / host.width, 0, 1),
          y: clamp(s.y + (ev.clientY - y0) / host.height, 0, 1),
        };
      } else if (kind === "scale") {
        const d = Math.hypot(ev.clientX - cx, ev.clientY - cy);
        next = { ...s, w: clamp((s.w * d) / d0, MIN_W, MAX_W) };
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
    const next = e.shiftKey
      ? { ...base, rot: base.rot + Math.sign(e.deltaY || e.deltaX) * 5 }
      : { ...base, w: clamp(base.w * Math.pow(1.1, -Math.sign(e.deltaY)), MIN_W, MAX_W) };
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
      {stickers.map((s) => (
        <div
          key={s.id}
          className={`sticker-frame ${s.id === selectedId ? "is-selected" : ""}`}
          style={boxStyle(s)}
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
      ))}
    </div>
  );
}
