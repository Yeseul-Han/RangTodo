import { useState } from "react";
import { formatTime, isClock12, normalizeTime } from "../lib/time";

/** "15:00" → "오후 3:00" in 12-hour mode; anything unparsable stays as typed */
function show(v: string) {
  const n = normalizeTime(v);
  if (!n || !isClock12()) return v;
  const [h, m] = n.split(":").map(Number);
  return formatTime(h + m / 60);
}

interface Props {
  value: string;
  /** Step for ↑ / ↓, in hours */
  step: number;
  onChange: (v: string) => void;
}

/**
 * Time field in the app's own format, not the OS locale (<input type="time"> shows "03:00 PM").
 * The value is always 24-hour "HH:MM"; the text follows the 12/24-hour setting.
 * Type "930", "9:30", "21", "오후 3" or "3pm"; ↑ / ↓ move by the snap step.
 */
export function TimeInput({ value, step, onChange }: Props) {
  const [text, setText] = useState(() => show(value));
  const [shown, setShown] = useState(value);
  // Follow outside changes (e.g. another field moved this one).
  if (value !== shown) {
    setShown(value);
    setText(show(value));
  }

  function commit(raw: string) {
    const v = normalizeTime(raw);
    if (v) {
      setText(show(v));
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
      className={`field field-time ${isClock12() ? "is-12" : ""}`}
      inputMode={isClock12() ? "text" : "numeric"}
      placeholder={isClock12() ? "오전 9:00" : "09:00"}
      maxLength={isClock12() ? 9 : 5}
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
