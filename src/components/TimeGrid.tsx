import { useEffect, useMemo, useRef, useState } from "react";
import type { Block, DayIndex, GridSettings } from "../types";
import { DAY_NAMES, clamp, formatTime, snapTo } from "../lib/time";
import { layoutDay } from "../lib/layout";
import type { DisplayBlock } from "../lib/schedule";

export interface Column {
  day: DayIndex;
  date: Date;
}

/** Pointer travel (px) before a press counts as a drag rather than a click. */
const DRAG_THRESHOLD = 3;

type DragKind = "move" | "resize-top" | "resize-bottom" | "create";

interface DragState {
  kind: DragKind;
  pointerId: number;
  x0: number;
  y0: number;
  moved: boolean;
  /** The block as it was when the drag began (for create: a seed block) */
  origin: Block;
  /** move: hours between the pointer and the block start; create: anchor hour */
  anchor: number;
}

interface Props {
  /** One entry per visible column: 7 for the week view, 1 for the day view */
  columns: Column[];
  blocks: DisplayBlock[];
  /** Show memos inside blocks (day view has room for them) */
  showMemo: boolean;
  grid: GridSettings;
  locked: boolean;
  selectedId: string | null;
  /** A block being created in the editor, shown before it is saved */
  pending: Block | null;
  onSelect: (id: string | null) => void;
  onChange: (block: Block) => void;
  onCreate: (block: Block) => void;
  onEdit: (id: string) => void;
  onMenu: (id: string, x: number, y: number) => void;
}

/** Current time as grid hours; after-midnight times map past 24 when the grid extends there. */
function nowHours(grid: GridSettings, now: Date) {
  const h = now.getHours() + now.getMinutes() / 60;
  return h < grid.startHour && h + 24 <= grid.endHour ? h + 24 : h;
}

export function TimeGrid(props: Props) {
  const { columns, blocks, grid, locked, selectedId, pending, showMemo } = props;
  const n = columns.length;
  const colsRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [draft, setDraft] = useState<Block | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const span = grid.endHour - grid.startHour;
  const pct = (h: number) => `${((h - grid.startHour) / span) * 100}%`;

  // ---------- geometry ----------

  function pointToGrid(clientX: number, clientY: number) {
    const r = colsRef.current!.getBoundingClientRect();
    const col = clamp(Math.floor(((clientX - r.left) / r.width) * n), 0, n - 1);
    const day = columns[col].day;
    const hour = grid.startHour + ((clientY - r.top) / r.height) * span;
    return { day, hour };
  }

  /** Apply the current pointer position to the drag, returning the updated block. */
  function computeDraft(d: DragState, clientX: number, clientY: number): Block {
    const { day, hour } = pointToGrid(clientX, clientY);
    const { snap, startHour, endHour } = grid;
    const o = d.origin;
    switch (d.kind) {
      case "move": {
        const dur = o.end - o.start;
        const start = clamp(snapTo(hour - d.anchor, snap), startHour, endHour - dur);
        return { ...o, day, start, end: start + dur };
      }
      case "resize-top":
        return { ...o, start: clamp(snapTo(hour, snap), startHour, o.end - snap) };
      case "resize-bottom":
        return { ...o, end: clamp(snapTo(hour, snap), o.start + snap, endHour) };
      case "create": {
        const cur = clamp(snapTo(hour, snap), startHour, endHour);
        let start = Math.min(d.anchor, cur);
        let end = Math.max(d.anchor, cur);
        if (end - start < snap) end = Math.min(start + snap, endHour);
        if (end - start < snap) start = end - snap;
        return { ...o, start, end };
      }
    }
  }

  // ---------- pointer handling ----------

  function onPointerDown(e: React.PointerEvent) {
    if (locked || e.button !== 0) return;
    const target = e.target as HTMLElement;
    const blockEl = target.closest<HTMLElement>("[data-block-id]");
    const { day, hour } = pointToGrid(e.clientX, e.clientY);
    let kind: DragKind;
    let origin: Block;
    let anchor = 0;

    if (blockEl) {
      const block = blocks.find((b) => b.id === blockEl.dataset.blockId);
      if (!block) return;
      const handle = target.closest<HTMLElement>("[data-handle]")?.dataset.handle;
      kind = handle === "top" ? "resize-top" : handle === "bottom" ? "resize-bottom" : "move";
      origin = block;
      anchor = hour - block.start;
      props.onSelect(block.id);
    } else {
      kind = "create";
      anchor = clamp(Math.floor(hour / grid.snap) * grid.snap, grid.startHour, grid.endHour - grid.snap);
      origin = { id: crypto.randomUUID(), day, start: anchor, end: anchor + grid.snap, title: "", color: 0 };
      props.onSelect(null);
    }

    dragRef.current = { kind, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, origin, anchor };
    colsRef.current!.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < DRAG_THRESHOLD) return;
    d.moved = true;
    setDraft(computeDraft(d, e.clientX, e.clientY));
  }

  function onPointerUp(e: React.PointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    colsRef.current?.releasePointerCapture(e.pointerId);
    if (!d.moved) return;
    const result = computeDraft(d, e.clientX, e.clientY);
    setDraft(null);
    if (d.kind === "create") props.onCreate(result);
    else if (result.day !== d.origin.day || result.start !== d.origin.start || result.end !== d.origin.end) {
      props.onChange(result);
    }
  }

  function onPointerCancel() {
    dragRef.current = null;
    setDraft(null);
  }

  function onDoubleClick(e: React.MouseEvent) {
    if (locked) return;
    const blockEl = (e.target as HTMLElement).closest<HTMLElement>("[data-block-id]");
    if (blockEl) {
      props.onEdit(blockEl.dataset.blockId!);
      return;
    }
    // Double-click on empty space: one-hour block starting at the clicked slot.
    const { day, hour } = pointToGrid(e.clientX, e.clientY);
    const start = clamp(Math.floor(hour / grid.snap) * grid.snap, grid.startHour, grid.endHour - 1);
    props.onCreate({ id: crypto.randomUUID(), day, start, end: start + 1, title: "", color: 0 });
  }

  function onContextMenu(e: React.MouseEvent) {
    e.preventDefault();
    if (locked) return;
    const blockEl = (e.target as HTMLElement).closest<HTMLElement>("[data-block-id]");
    if (!blockEl) return;
    props.onSelect(blockEl.dataset.blockId!);
    props.onMenu(blockEl.dataset.blockId!, e.clientX, e.clientY);
  }

  // ---------- render data ----------

  const shown = useMemo<Block[]>(() => {
    let list: Block[] = draft ? blocks.map((b) => (b.id === draft.id ? draft : b)) : blocks;
    if (draft && !blocks.some((b) => b.id === draft.id)) list = [...list, draft];
    if (pending) list = [...list, pending];
    return list.filter((b) => b.end > grid.startHour && b.start < grid.endHour);
  }, [blocks, draft, pending, grid.startHour, grid.endHour]);

  const slots = useMemo(() => {
    const map = new Map<string, { col: number; cols: number }>();
    for (const c of columns) layoutDay(shown.filter((b) => b.day === c.day)).forEach((v, k) => map.set(k, v));
    return map;
  }, [shown, columns]);

  const sourceOf = useMemo(() => new Map(blocks.map((b) => [b.id, b.source])), [blocks]);

  const nh = nowHours(grid, now);
  // Between midnight and the grid end, "today" in the grid is still yesterday's column.
  const gridToday = new Date(now);
  if (nh >= 24) gridToday.setDate(gridToday.getDate() - 1);
  const todayIdx = columns.findIndex((c) => c.date.toDateString() === gridToday.toDateString());
  const showNow = todayIdx >= 0 && nh >= grid.startHour && nh <= grid.endHour;
  const hours = Array.from({ length: Math.ceil(span) }, (_, i) => grid.startHour + i);

  return (
    <div className="week">
      <div className="week-head">
        <div className="time-col" />
        {columns.map((c, i) => (
          <div key={c.day} className={`day-head ${i === todayIdx ? "is-today" : ""}`}>
            <span className="day-name">{DAY_NAMES[c.day]}</span>
            <span className="day-date">{c.date.getDate()}</span>
          </div>
        ))}
      </div>

      <div className="week-body">
        <div className="time-col">
          {hours.map((h) => (
            <div key={h} className="time-label" style={{ top: pct(h) }}>
              {String(h % 24).padStart(2, "0")}
            </div>
          ))}
        </div>

        <div
          ref={colsRef}
          className={`day-cols ${locked ? "" : "is-editable"}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onDoubleClick={onDoubleClick}
          onContextMenu={onContextMenu}
        >
          {hours.map((h) => (
            <div key={h} className="hour-line" style={{ top: pct(h) }} />
          ))}
          {columns.map((c, i) => (
            <div
              key={c.day}
              className={`day-col ${i === todayIdx ? "is-today" : ""}`}
              style={{ left: `${(i / n) * 100}%`, width: `${100 / n}%` }}
            >
              {shown
                .filter((b) => b.day === c.day)
                .map((b) => {
                  const slot = slots.get(b.id) ?? { col: 0, cols: 1 };
                  const top = Math.max(b.start, grid.startHour);
                  const bottom = Math.min(b.end, grid.endHour);
                  const isDraft = b.id === draft?.id || b.id === pending?.id;
                  const src = sourceOf.get(b.id);
                  const isOverride = src === "changed" || src === "added";
                  return (
                    <div
                      key={b.id}
                      data-block-id={b.id}
                      className={`block ${b.id === selectedId ? "is-selected" : ""} ${isDraft ? "is-draft" : ""} ${isOverride ? "is-override" : ""}`}
                      title={isOverride ? "이 주만 바뀐 일정" : undefined}
                      style={{
                        top: pct(top),
                        height: `calc(${((bottom - top) / span) * 100}% - 2px)`,
                        left: `calc(${(slot.col / slot.cols) * 100}% + 2px)`,
                        width: `calc(${100 / slot.cols}% - 4px)`,
                        ["--bc" as string]: `var(--b${b.color})`,
                      }}
                    >
                      <div className="block-title">{b.title || "새 일정"}</div>
                      <div className="block-time">
                        {formatTime(b.start)} – {formatTime(b.end)}
                      </div>
                      {showMemo && b.memo && <div className="block-memo">{b.memo}</div>}
                      {!locked && (
                        <>
                          <div className="handle handle-top" data-handle="top" />
                          <div className="handle handle-bottom" data-handle="bottom" />
                        </>
                      )}
                    </div>
                  );
                })}
            </div>
          ))}
          {showNow && (
            <div
              className="now-line"
              style={{ top: pct(nh), left: `${(todayIdx / n) * 100}%`, width: `${100 / n}%` }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
