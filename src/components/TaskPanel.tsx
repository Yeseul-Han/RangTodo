import { useRef, useState } from "react";
import { Check, ChevronRight, ListTodo, Repeat, X } from "lucide-react";
import type { Task } from "../types";
import { DAY_NAMES, formatTime } from "../lib/time";
import { GROUP_LABELS, groupTasks, isDone, slotLabel, type GroupId } from "../lib/tasks";

export const PANEL_MIN = 190;

interface Props {
  tasks: Task[];
  weekKey: string;
  todayIdx: number;
  locked: boolean;
  open: boolean;
  width: number;
  /** Largest share of the window the list may take */
  maxRatio: number;
  /** Id of a task currently being dragged out of the list */
  draggingId: string | null;
  onToggleOpen: () => void;
  onResize: (width: number) => void;
  onAdd: (title: string) => void;
  onToggleDone: (id: string, x: number, y: number) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string) => void;
  onClearDone: () => void;
  /** Press on a row: the parent decides whether it becomes a drag onto the grid */
  onRowPointerDown: (id: string, e: React.PointerEvent) => void;
}

const ORDER: GroupId[] = ["missed", "today", "week", "someday", "done"];

export function TaskPanel(props: Props) {
  const { tasks, weekKey: key, todayIdx, locked, open, width } = props;
  const [text, setText] = useState("");
  const resizeRef = useRef<{ pointerId: number; right: number } | null>(null);

  const groups = groupTasks(tasks, key, todayIdx);
  const todayTotal = groups.today.length + groups.done.filter((t) => t.slot?.day === todayIdx).length;
  const todayDone = todayTotal - groups.today.length;
  const pending = tasks.filter((t) => !isDone(t, key)).length;

  if (!open) {
    return (
      <button className="panel-strip" data-task-drop onClick={props.onToggleOpen} title="할일 목록 펼치기">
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
    props.onResize(Math.round(Math.min(Math.max(r.right - e.clientX, PANEL_MIN), window.innerWidth * props.maxRatio)));
  }

  return (
    <aside className="tasks" data-task-drop style={{ width }}>
      <div
        className="tasks-resize"
        onPointerDown={onResizeDown}
        onPointerMove={onResizeMove}
        onPointerUp={() => (resizeRef.current = null)}
        title="끌어서 너비 조절"
      />
      <div className="tasks-head">
        <span className="tasks-title">할일</span>
        {todayTotal > 0 && (
          <span className={`tasks-progress ${todayDone === todayTotal ? "is-complete" : ""}`}>
            오늘 {todayDone}/{todayTotal}
          </span>
        )}
        <span className="spacer" />
        <button className="icon-btn icon-btn-sm" onClick={props.onToggleOpen} title="할일 목록 접기">
          <ChevronRight size={16} />
        </button>
      </div>

      {!locked && (
        <input
          className="field tasks-add"
          placeholder="할일 추가 후 Enter"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
            e.stopPropagation();
          }}
        />
      )}

      <div className="tasks-list">
        {tasks.length === 0 && <div className="tasks-empty">할일을 적고 시간표로 끌어다 놓아 보세요.</div>}
        {ORDER.filter((g) => groups[g].length > 0).map((g) => (
          <section key={g} className={`group group-${g}`}>
            <div className="group-head">
              <span>{GROUP_LABELS[g]}</span>
              <span className="group-count">{groups[g].length}</span>
              {g === "done" && !locked && groups.done.some((t) => !t.repeat) && (
                <button className="group-action" onClick={props.onClearDone} title="끝낸 일회성 할일을 지워요">
                  지우기
                </button>
              )}
            </div>
            {groups[g].map((t) => {
              const done = g === "done";
              return (
                <div
                  key={t.id}
                  className={`task ${done ? "is-done" : ""} ${props.draggingId === t.id ? "is-dragging" : ""}`}
                  style={{ ["--bc" as string]: `var(--b${t.color})` }}
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest("button")) return;
                    props.onRowPointerDown(t.id, e);
                  }}
                  onDoubleClick={() => !locked && props.onEdit(t.id)}
                  title={locked ? undefined : "시간표로 끌어다 놓기 · 더블클릭으로 편집"}
                >
                  <button
                    className={`check ${done ? "is-on" : ""}`}
                    aria-label={done ? "완료 취소" : "완료"}
                    onClick={(e) => props.onToggleDone(t.id, e.clientX, e.clientY)}
                  >
                    <Check size={10} strokeWidth={3.5} />
                  </button>
                  <span className="task-title">{t.title}</span>
                  {t.repeat && <Repeat size={11} className="task-repeat" aria-label="매주 반복" />}
                  {t.slot && <span className="task-slot">{slotLabel(t, key, DAY_NAMES, formatTime)}</span>}
                  {!locked && (
                    <button className="task-del" aria-label="삭제" onClick={() => props.onDelete(t.id)}>
                      <X size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </aside>
  );
}
