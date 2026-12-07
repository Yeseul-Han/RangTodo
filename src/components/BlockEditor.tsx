import { useEffect, useRef, useState } from "react";
import { Repeat } from "lucide-react";
import type { DayIndex, GridSettings, Task } from "../types";
import { DAY_NAMES, formatTime, parseTime } from "../lib/time";

interface Props {
  task: Task;
  isNew: boolean;
  grid: GridSettings;
  onSave: (task: Task) => void;
  onDelete: (id: string) => void;
  /** Take it off the grid (it stays in the list) */
  onUnplace: (id: string) => void;
  onClose: () => void;
}

/** Edit dialog for a task. Time fields appear only for tasks placed on the grid. */
export function BlockEditor({ task, isNew, grid, onSave, onDelete, onUnplace, onClose }: Props) {
  const [title, setTitle] = useState(task.title);
  const [memo, setMemo] = useState(task.memo ?? "");
  const [repeat, setRepeat] = useState(task.repeat);
  const [day, setDay] = useState<DayIndex>(task.slot?.day ?? 0);
  const [start, setStart] = useState(task.slot ? formatTime(task.slot.start) : "");
  const [end, setEnd] = useState(task.slot ? formatTime(task.slot.end) : "");
  const [color, setColor] = useState(task.color);
  const [error, setError] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    titleRef.current?.select();
  }, []);

  function save() {
    const next: Task = { ...task, title: title.trim(), memo: memo.trim() || undefined, repeat, color };
    if (task.slot) {
      const s = parseTime(start, grid);
      let e = parseTime(end, grid);
      if (s === null || e === null) return setError("시간을 확인해 주세요.");
      if (e <= s) e += 24; // e.g. 23:00 – 01:00 crosses midnight
      if (e - s > 24) return setError("24시간을 넘을 수 없어요.");
      next.slot = { day, start: s, end: e };
    }
    onSave(next);
  }

  function onKeyDown(ev: React.KeyboardEvent) {
    if (ev.key === "Escape") onClose();
    // Enter saves from single-line fields; the memo keeps Enter for new lines.
    if (ev.key === "Enter" && !(ev.target instanceof HTMLTextAreaElement)) save();
    ev.stopPropagation();
  }

  return (
    <div className="overlay" onPointerDown={onClose}>
      <div className="dialog" onPointerDown={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
        <input
          ref={titleRef}
          className="field field-title"
          placeholder="할일 이름"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

        {task.slot && (
          <>
            <div className="row">
              <select className="field" value={day} onChange={(e) => setDay(Number(e.target.value) as DayIndex)}>
                {DAY_NAMES.map((n, i) => (
                  <option key={n} value={i}>
                    {n}요일
                  </option>
                ))}
              </select>
              <input
                className="field"
                type="time"
                step={grid.snap * 3600}
                value={start}
                onChange={(e) => (setStart(e.target.value), setError(""))}
              />
              <span className="dash">–</span>
              <input
                className="field"
                type="time"
                step={grid.snap * 3600}
                value={end}
                onChange={(e) => (setEnd(e.target.value), setError(""))}
              />
            </div>
            {error && <div className="error">{error}</div>}
          </>
        )}

        <div className="row row-between">
          <div className="swatches">
            {[0, 1, 2, 3].map((i) => (
              <button
                key={i}
                className={`swatch ${color === i ? "is-on" : ""}`}
                style={{ background: `var(--b${i})` }}
                onClick={() => setColor(i)}
                aria-label={`색 ${i + 1}`}
              />
            ))}
          </div>
          <button
            className={`toggle ${repeat ? "is-on" : ""}`}
            onClick={() => setRepeat((r) => !r)}
            title="켜면 매주 이 자리에 남고, 체크는 매주 월요일에 풀려요"
          >
            <Repeat size={13} /> 매주 반복
          </button>
        </div>

        <textarea
          className="field field-memo"
          placeholder="메모"
          rows={2}
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
        />

        <div className="actions">
          {!isNew && (
            <button className="btn btn-danger" onClick={() => onDelete(task.id)}>
              삭제
            </button>
          )}
          {!isNew && task.slot && (
            <button className="btn btn-ghost" onClick={() => onUnplace(task.id)} title="할일 목록에는 남아요">
              시간표에서 빼기
            </button>
          )}
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            취소
          </button>
          <button className="btn btn-primary" onClick={save}>
            {isNew ? "추가" : "저장"}
          </button>
        </div>
      </div>
    </div>
  );
}
