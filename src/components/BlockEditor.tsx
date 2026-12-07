import { useEffect, useRef, useState } from "react";
import type { Block, DayIndex, GridSettings } from "../types";
import { DAY_NAMES, formatTime, parseTime } from "../lib/time";

interface Props {
  block: Block;
  isNew: boolean;
  grid: GridSettings;
  /** Where the change applies, e.g. "매주 반복돼요" */
  note: string;
  deleteLabel: string;
  onSave: (block: Block) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export function BlockEditor({ block, isNew, grid, note, deleteLabel, onSave, onDelete, onClose }: Props) {
  const [title, setTitle] = useState(block.title);
  const [memo, setMemo] = useState(block.memo ?? "");
  const [day, setDay] = useState<DayIndex>(block.day);
  const [start, setStart] = useState(formatTime(block.start));
  const [end, setEnd] = useState(formatTime(block.end));
  const [color, setColor] = useState(block.color);
  const [error, setError] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    titleRef.current?.select();
  }, []);

  function save() {
    const s = parseTime(start, grid);
    let e = parseTime(end, grid);
    if (s === null || e === null) return setError("시간을 확인해 주세요.");
    if (e <= s) e += 24; // e.g. 23:00 – 01:00 crosses midnight
    if (e - s > 24) return setError("일정은 24시간을 넘을 수 없어요.");
    onSave({ ...block, title: title.trim(), memo: memo.trim() || undefined, day, start: s, end: e, color });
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
          placeholder="일정 이름"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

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

        <textarea
          className="field field-memo"
          placeholder="메모"
          rows={2}
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
        />

        <div className="actions">
          {!isNew && (
            <button className="btn btn-danger" onClick={() => onDelete(block.id)}>
              {deleteLabel}
            </button>
          )}
          <span className="spacer" />
          <span className="note">{note}</span>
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
