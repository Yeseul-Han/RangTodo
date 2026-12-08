import { uiZoom } from "../themes";
import { useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, ListTodo, Plus, Repeat, X } from "lucide-react";
import type { Task } from "../types";
import { DAY_NAMES, formatTime } from "../lib/time";
import { GROUP_LABELS, dayTodo, groupTasks, isDone, isPlaced, slotLabel, type GroupId } from "../lib/tasks";

export const PANEL_MIN = 190;

interface Props {
  tasks: Task[];
  weekKey: string;
  todayIdx: number;
  locked: boolean;
  open: boolean;
  /** Timetable folded away: the list takes the whole width */
  fill?: boolean;
  /** Day view: show that day's to-do list instead of the week's groups */
  day: number | null;
  width: number;
  /** Widest the list may be dragged (px) */
  maxWidth: number;
  /** Id of a task currently being dragged out of the list */
  draggingId: string | null;
  onToggleOpen: () => void;
  onResize: (width: number) => void;
  onAdd: (title: string) => void;
  onToggleDone: (id: string, x: number, y: number) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string) => void;
  /** Right-click on a row: the same menu as a block */
  onMenu: (id: string, x: number, y: number) => void;
  /** Remove the done one-offs among these ids */
  onClearDone: (ids: Set<string>) => void;
  /** Folded-shut groups and how to toggle one */
  collapsed: string[];
  onToggleGroup: (id: string) => void;
  /** Press on a row: the parent decides whether it becomes a drag onto the grid */
  onRowPointerDown: (id: string, e: React.PointerEvent) => void;
}

const ORDER: GroupId[] = ["missed", "today", "week", "someday"];

export function TaskPanel(props: Props) {
  const { tasks, weekKey: key, todayIdx, locked, open, width, day } = props;
  const [text, setText] = useState("");
  const resizeRef = useRef<{ pointerId: number; right: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Line the rows up (7.27): every time label gets the width of the longest one, so the days before them
  // and the repeat icons stand in columns and the times end in the same place.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const z = uiZoom();
    const widest = (sel: string) => {
      let w = 0;
      list.querySelectorAll(sel).forEach((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        w = Math.max(w, r.getBoundingClientRect().width / z);
      });
      return w ? `${Math.ceil(w)}px` : "";
    };
    for (const [v, sel] of [["--slot-w", ".slot-time"], ["--time-w", ".task-time"]] as const) {
      const w = widest(sel);
      if (list.style.getPropertyValue(v) !== w) list.style.setProperty(v, w);
    }
  });

  const groups = groupTasks(tasks, key, todayIdx);
  const todo = day === null ? null : dayTodo(tasks, key, todayIdx, day);
  // Progress of today (week view) or of the day shown (day view)
  const todayList = todo ? todo.plan : groups.today;
  const todayTotal = todayList.length;
  const todayDone = todayList.filter((t) => isDone(t, key)).length;
  const dayLabel = day === null ? "오늘" : day === todayIdx ? "오늘" : `${DAY_NAMES[day]}요일`;
  const pending = tasks.filter((t) => !isDone(t, key)).length;

  if (!open) {
    return (
      <button className="panel-strip" data-task-drop onClick={props.onToggleOpen} data-tip="목록 펼치기">
        <ListTodo size={16} />
        {pending > 0 && <span className="strip-count">{pending}</span>}
      </button>
    );
  }

  function submit() {
    const t = text.trim();
    if (!t) return;
    props.onAdd(t);
    setText("");
  }

  function onResizeDown(e: React.PointerEvent) {
    const panel = (e.currentTarget as HTMLElement).parentElement!;
    resizeRef.current = { pointerId: e.pointerId, right: panel.getBoundingClientRect().right };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onResizeMove(e: React.PointerEvent) {
    const r = resizeRef.current;
    if (!r || r.pointerId !== e.pointerId) return;
    // Screen px → the list's own (zoomed) px
    props.onResize(Math.round(Math.min(Math.max((r.right - e.clientX) / uiZoom(), PANEL_MIN), props.maxWidth)));
  }

  function row(t: Task, done: boolean, time?: boolean) {
    return (
      <div
        key={t.id}
        data-task-id={t.id}
        className={`task ${done ? "is-done" : ""} ${props.draggingId === t.id ? "is-dragging" : ""}`}
        style={{
          ["--bc" as string]: `var(--b${t.color})`,
          ["--bk" as string]: `var(--b${t.color}-w)`,
          ["--bk-on" as string]: `var(--b${t.color}-w-on)`,
        }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          props.onRowPointerDown(t.id, e);
        }}
        onDoubleClick={() => !locked && props.onEdit(t.id)}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!locked) props.onMenu(t.id, e.clientX, e.clientY);
        }}
      >
        <button
          className={`check ${done ? "is-on" : ""}`}
          data-task-check={t.id}
          aria-label={done ? "완료 취소" : "완료"}
          onClick={(e) => props.onToggleDone(t.id, e.clientX, e.clientY)}
        >
          <Check size={10} strokeWidth={3.5} />
        </button>
        {time && <span className="task-time">{t.slot ? formatTime(t.slot.start) : ""}</span>}
        <span className="task-title">{t.title}</span>
        {t.repeat && <Repeat size={11} className="task-repeat" aria-label="매주 반복" />}
        {!time && t.slot && (
          // Day and time in their own columns (7.27): days line up on the left, times end on the right
          <span className="task-slot">
            {isPlaced(t, key) ? (
              <>
                <span className="slot-day">{DAY_NAMES[t.slot.day]}</span>
                <span className="slot-time">{formatTime(t.slot.start)}</span>
              </>
            ) : (
              slotLabel(t, key, DAY_NAMES, formatTime)
            )}
          </span>
        )}
        {!locked && (
          <button className="task-del" aria-label="삭제" onClick={() => props.onDelete(t.id)}>
            <X size={12} />
          </button>
        )}
      </div>
    );
  }

  /**
   * One group of rows. With a label the head folds it shut (remembered) and counts done/all; done one-offs
   * can be cleared from the head. Done rows stay in their place, struck through.
   */
  function section(id: string, label: string | null, list: Task[], opts: { time?: boolean; className?: string } = {}) {
    if (list.length === 0) return null;
    const shut = !!label && props.collapsed.includes(id);
    const done = list.filter((t) => isDone(t, key));
    const clearable = done.filter((t) => !t.repeat);
    return (
      <section key={id} className={`group group-${opts.className ?? id} ${shut ? "is-shut" : ""}`}>
        {label && (
          <div className="group-head">
            <button className="group-toggle" onClick={() => props.onToggleGroup(id)} aria-expanded={!shut}>
              {shut ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
              <span>{label}</span>
              <span className="group-count">{done.length ? `${done.length}/${list.length}` : list.length}</span>
            </button>
            {!locked && clearable.length > 0 && (
              <button
                className="group-action"
                data-tip="완료한 일회성 할일 지우기"
                onClick={() => props.onClearDone(new Set(clearable.map((t) => t.id)))}
              >
                완료 지우기
              </button>
            )}
          </div>
        )}
        {!shut && list.map((t) => row(t, isDone(t, key), opts.time))}
      </section>
    );
  }

  return (
    <aside className={`tasks ${props.fill ? "is-fill" : ""} ${todo ? "is-day" : ""}`} data-task-drop style={props.fill ? undefined : { width }}>
      {!props.fill && (
        <div
          className="tasks-resize"
          onPointerDown={onResizeDown}
          onPointerMove={onResizeMove}
          onPointerUp={() => (resizeRef.current = null)}
          title="너비 조절"
        />
      )}
      <div className="tasks-head">
        <span className="tasks-title">{todo ? `${dayLabel} 할일` : "할일"}</span>
        {todayTotal > 0 && (
          <span className={`tasks-progress ${todayDone === todayTotal ? "is-complete" : ""}`}>
            {todo ? "" : "오늘 "}
            {todayDone}/{todayTotal}
          </span>
        )}
        <span className="spacer" />
        {!props.fill && (
          <button className="icon-btn icon-btn-sm" onClick={props.onToggleOpen} data-tip="목록 접기">
            <ChevronRight size={16} />
          </button>
        )}
      </div>

      {!locked && (
        <div className="tasks-add">
          <input
            className="field"
            placeholder="할일 추가하기"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
              e.stopPropagation();
            }}
          />
          <button className="tasks-add-btn" onClick={submit} disabled={!text.trim()} data-tip="추가" aria-label="추가">
            <Plus size={15} strokeWidth={2.5} />
          </button>
        </div>
      )}

      <div className="tasks-list" ref={listRef}>
        {tasks.length === 0 && <div className="tasks-empty">할일을 적고 시간표로 끌어다 놓아 보세요.</div>}
        {todo && (
          <>
            {todo.plan.length === 0 && tasks.length > 0 && (
              <div className="tasks-empty">{dayLabel}은 시간표에 잡힌 일이 없어요.</div>
            )}
            {section("plan", null, todo.plan, { time: true })}
            {section("day-someday", GROUP_LABELS.someday, todo.someday, { className: "someday" })}
          </>
        )}
        {!todo && ORDER.map((g) => section(g, GROUP_LABELS[g], groups[g]))}
      </div>
    </aside>
  );
}
