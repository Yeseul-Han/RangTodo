import { useState } from "react";
import { normalizeTime } from "../lib/time";

interface Props {
  value: string;
  /** Step for ↑ / ↓, in hours */
  step: number;
  onChange: (v: string) => void;
}

/**
 * Always-24-hour time field. (<input type="time"> follows the OS locale and shows "03:00 PM".)
 * Type "930", "9:30" or "21"; ↑ / ↓ move by the snap step.
 */
export function TimeInput({ value, step, onChange }: Props) {
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  // Follow outside changes (e.g. another field moved this one).
  if (value !== shown) {
    setShown(value);
    setText(value);
  }

  function commit(raw: string) {
    const v = normalizeTime(raw);
    if (v) {
      setText(v);
      setShown(v);
      onChange(v);
    } else {
      setText(raw);
      setShown(raw);
      onChange(raw);
    }
  }

  function nudge(dir: 1 | -1) {
    const v = normalizeTime(text) ?? value;
    const [h, m] = v.split(":").map(Number);
    const mins = (((h * 60 + m + dir * step * 60) % 1440) + 1440) % 1440;
    commit(`${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, "0")}`);
  }

  return (
    <input
      className="field field-time"
      inputMode="numeric"
      placeholder="09:00"
      maxLength={5}
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        const v = normalizeTime(raw) ?? raw;
        setText(raw);
        setShown(v); // our own change: don't let the echo overwrite what is being typed
        onChange(v);
      }}
      onBlur={() => commit(text)}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          nudge(e.key === "ArrowUp" ? 1 : -1);
        }
      }}
    />
  );
}
