import { Fragment, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Check } from "lucide-react";
import type { Block, DayIndex, GridSettings } from "../types";
import { DAY_NAMES, clamp, formatRange, formatRangeParts, formatTime, hourLabel, isClock12, snapTo } from "../lib/time";
import { layoutDay } from "../lib/layout";
import type { GridItem } from "../lib/tasks";

/** Pointer travel (px) before a press counts as a drag rather than a click. */
const DRAG_THRESHOLD = 3;
/** An hour is never shorter than this (px): below it the grid scrolls instead of squashing blocks */
const MIN_HOUR_PX = 28;
/** Blocks shorter than these (px) drop the time line / shrink to one small line */
const SHORT_PX = 34;
const TINY_PX = 20;

export interface Column {
  day: DayIndex;
  date: Date;
}

/** Lets the parent map a screen point to a grid position (for dragging tasks in from the list). */
export interface GridApi {
  pointAt: (clientX: number, clientY: number) => { day: DayIndex; hour: number } | null;
}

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
  items: GridItem[];
  /** Show memos inside blocks (day view has room for them) */
  showMemo: boolean;
  grid: GridSettings;
  locked: boolean;
  selectedId: string | null;
  /** A block shown before it exists: a new one in the editor, or a task being dragged in from the list */
  ghost: Block | null;
  apiRef: RefObject<GridApi | null>;
  onSelect: (id: string | null) => void;
  onChange: (block: Block) => void;
  onCreate: (block: Block) => void;
  onEdit: (id: string) => void;
  onMenu: (id: string, x: number, y: number) => void;
  onToggleDone: (id: string, x: number, y: number) => void;
  /** A block was dragged off the grid and dropped on the task list */
  onDropToList: (id: string) => void;
}

/** Current time as grid hours; after-midnight times map past 24 when the grid extends there. */
function nowHours(grid: GridSettings, now: Date) {
  const h = now.getHours() + now.getMinutes() / 60;
  return h < grid.startHour && h + 24 <= grid.endHour ? h + 24 : h;
}

export function TimeGrid(props: Props) {
  const { columns, items, grid, locked, selectedId, ghost, showMemo } = props;
  const n = columns.length;
  const colsRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [draft, setDraft] = useState<Block | null>(null);
  const [overList, setOverList] = useState(false);
  const [now, setNow] = useState(() => new Date());
  /** Current height of one hour on screen, to decide how much a block can show */
  const [hourPx, setHourPx] = useState(40);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const span = grid.endHour - grid.startHour;
  const pct = (h: number) => `${((h - grid.startHour) / span) * 100}%`;

  useEffect(() => {
    const el = colsRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHourPx(el.clientHeight / span));
    ro.observe(el);
    return () => ro.disconnect();
  }, [span]);

  // ---------- geometry ----------

  function pointToGrid(clientX: number, clientY: number) {
    const r = colsRef.current!.getBoundingClientRect();
    const col = clamp(Math.floor(((clientX - r.left) / r.width) * n), 0, n - 1);
    const day = columns[col].day;
    const hour = grid.startHour + ((clientY - r.top) / r.height) * span;
    return { day, hour };
  }

  props.apiRef.current = {
    pointAt(clientX, clientY) {
      const el = colsRef.current;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
      return pointToGrid(clientX, clientY);
    },
  };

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

  const isOverList = (x: number, y: number) => !!document.elementFromPoint(x, y)?.closest("[data-task-drop]");

  // ---------- pointer handling ----------

  function onPointerDown(e: React.PointerEvent) {
    const target = e.target as HTMLElement;
    // The check circle works even when locked, and never starts a drag.
    if (target.closest("[data-check]")) return;
    if (locked || e.button !== 0) return;
    const blockEl = target.closest<HTMLElement>("[data-block-id]");
    const { day, hour } = pointToGrid(e.clientX, e.clientY);
    let kind: DragKind;
    let origin: Block;
    let anchor = 0;

    if (blockEl) {
      const item = items.find((b) => b.id === blockEl.dataset.blockId);
      if (!item) return;
      const handle = target.closest<HTMLElement>("[data-handle]")?.dataset.handle;
      kind = handle === "top" ? "resize-top" : handle === "bottom" ? "resize-bottom" : "move";
      origin = { id: item.id, day: item.day, start: item.start, end: item.end, title: item.title, color: item.color };
      anchor = hour - item.start;
      props.onSelect(item.id);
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
    if (d.kind === "move") setOverList(isOverList(e.clientX, e.clientY));
  }

  function onPointerUp(e: React.PointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    colsRef.current?.releasePointerCapture(e.pointerId);
    setOverList(false);
    if (!d.moved) return;
    setDraft(null);
    if (d.kind === "move" && isOverList(e.clientX, e.clientY)) {
      props.onDropToList(d.origin.id);
      return;
    }
    const result = computeDraft(d, e.clientX, e.clientY);
    if (d.kind === "create") props.onCreate(result);
    else if (result.day !== d.origin.day || result.start !== d.origin.start || result.end !== d.origin.end) {
      props.onChange(result);
    }
  }

  function onPointerCancel() {
    dragRef.current = null;
    setDraft(null);
    setOverList(false);
  }

  function onClick(e: React.MouseEvent) {
    const check = (e.target as HTMLElement).closest<HTMLElement>("[data-check]");
    if (check) props.onToggleDone(check.dataset.check!, e.clientX, e.clientY);
  }

  function onDoubleClick(e: React.MouseEvent) {
    // Pointer capture (onPointerDown) makes the grid itself the target of the click events,
    // so look up what is really under the mouse (12-08: double-clicking a block made a new block)
    const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    if (locked || under?.closest("[data-check]")) return;
    const blockEl = under?.closest<HTMLElement>("[data-block-id]");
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

  type Shown = Block & Partial<Pick<GridItem, "done" | "missed">> & { isGhost?: boolean };

  const shown = useMemo<Shown[]>(() => {
    let list: Shown[] = draft && !overList ? items.map((b) => (b.id === draft.id ? { ...b, ...draft } : b)) : items;
    if (draft && !overList && !items.some((b) => b.id === draft.id)) list = [...list, { ...draft, isGhost: true }];
    if (ghost) list = [...list, { ...ghost, isGhost: true }];
    return list.filter((b) => b.end > grid.startHour && b.start < grid.endHour);
  }, [items, draft, overList, ghost, grid.startHour, grid.endHour]);

  const slots = useMemo(() => {
    const map = new Map<string, { col: number; cols: number }>();
    for (const c of columns) layoutDay(shown.filter((b) => b.day === c.day)).forEach((v, k) => map.set(k, v));
    return map;
  }, [shown, columns]);

  const nh = nowHours(grid, now);
  // Between midnight and the grid end, "today" in the grid is still yesterday's column.
  const gridToday = new Date(now);
  if (nh >= 24) gridToday.setDate(gridToday.getDate() - 1);
  const todayIdx = columns.findIndex((c) => c.date.toDateString() === gridToday.toDateString());
  const showNow = todayIdx >= 0 && nh >= grid.startHour && nh <= grid.endHour;
  const hours = Array.from({ length: Math.ceil(span) }, (_, i) => grid.startHour + i);

  return (
    <div className={`week ${isClock12() ? "is-12h" : ""}`}>
      <div className="week-head">
        <div className="time-col" />
        {columns.map((c, i) => (
          <div key={c.day} className={`day-head ${i === todayIdx ? "is-today" : ""}`}>
            <span className="day-name">{DAY_NAMES[c.day]}</span>
            <span className="day-date">{c.date.getDate()}</span>
          </div>
        ))}
      </div>

      <div className="week-scroll">
      <div className="week-body" style={{ minHeight: span * MIN_HOUR_PX }}>
        <div className="time-col">
          {hours.map((h, i) => {
            const l = hourLabel(h, i === 0);
            return (
              <div key={h} className="time-label" style={{ top: pct(h) }}>
                {l.half && <span className="time-half">{l.half}</span>}
                {l.num}
              </div>
            );
          })}
        </div>

        <div
          ref={colsRef}
          className={`day-cols ${locked ? "" : "is-editable"}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onClick={onClick}
          onDoubleClick={onDoubleClick}
          onContextMenu={onContextMenu}
        >
          {hours.map((h) => (
            <div key={h} className="hour-line" style={{ top: pct(h) }} />
          ))}
          {columns.map((c, i) => (
            <div
              key={c.day}
              // The day view shows only today: no need to tint it apart (12-08)
              className={`day-col ${i === todayIdx && n > 1 ? "is-today" : ""}`}
              style={{ left: `${(i / n) * 100}%`, width: `${100 / n}%` }}
            >
              {shown
                .filter((b) => b.day === c.day)
                .map((b) => {
                  const slot = slots.get(b.id) ?? { col: 0, cols: 1 };
                  const top = Math.max(b.start, grid.startHour);
                  const bottom = Math.min(b.end, grid.endHour);
                  const cls = [
                    "block",
                    b.id === selectedId && "is-selected",
                    (b.isGhost || b.id === draft?.id) && "is-draft",
                    b.done && "is-done",
                    b.missed && "is-missed",
                    (bottom - top) * hourPx < SHORT_PX && "is-short",
                    (bottom - top) * hourPx < TINY_PX && "is-tiny",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <div
                      key={b.id}
                      data-block-id={b.isGhost ? undefined : b.id}
                      className={cls}
                      style={{
                        top: pct(top),
                        height: `calc(${((bottom - top) / span) * 100}% - 2px)`,
                        left: `calc(${(slot.col / slot.cols) * 100}% + 2px)`,
                        width: `calc(${100 / slot.cols}% - 4px)`,
                        ["--bc" as string]: `var(--b${b.color})`,
                        ["--bt" as string]: `var(--b${b.color}-on)`,
                        ["--bk" as string]: `var(--b${b.color}-k)`,
                        ["--bk-on" as string]: `var(--b${b.color}-k-on)`,
                      }}
                      title={`${b.title || "새 할일"} · ${formatRange(b.start, b.end)}`}
                    >
                      <div className="block-title">{b.title || "새 할일"}</div>
                      <div className="block-time">
                        {/* Two pieces: a narrow block breaks the line between them instead of cutting the time off */}
                        {formatRangeParts(b.start, b.end).map((t, i) => (
                          <span key={i}>{t}</span>
                        ))}
                      </div>
                      {showMemo && b.memo && <div className="block-memo">{b.memo}</div>}
                      {/* Too narrow for text (CSS container query): first letter + check, centered */}
                      <span className="block-fill">
                        <span className="block-initial">{[...(b.title || "새")][0]}</span>
                        {!b.isGhost && (
                          <button
                            className={`check ${b.done ? "is-on" : ""}`}
                            data-check={b.id}
                            aria-label={b.done ? "완료 취소" : "완료"}
                          >
                            <Check size={10} strokeWidth={3.5} />
                          </button>
                        )}
                      </span>
                      {!locked && !b.isGhost && (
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
          {columns.map((c, i) => {
            // Items on this day that fall completely outside the visible hours.
            const day = items.filter((b) => b.day === c.day);
            const above = day.filter((b) => b.end <= grid.startHour);
            const below = day.filter((b) => b.start >= grid.endHour);
            const badge = (list: GridItem[], dir: "up" | "down") =>
              list.length > 0 && (
                <div
                  className={`out-badge out-${dir}`}
                  style={{ left: `${(i / n) * 100}%`, width: `${100 / n}%` }}
                  title={list.map((b) => `${formatTime(b.start)} ${b.title}`).join("\n")}
                  onPointerDown={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                >
                  {dir === "up" ? "▲" : "▼"} {list.length}개 더
                </div>
              );
            return (
              <Fragment key={`out-${c.day}`}>
                {badge(above, "up")}
                {badge(below, "down")}
              </Fragment>
            );
          })}
          {showNow && (
            <div
              className="now-line"
              style={{ top: pct(nh), left: `${(todayIdx / n) * 100}%`, width: `${100 / n}%` }}
            />
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
