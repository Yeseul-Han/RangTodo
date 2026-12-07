import { useCallback, useEffect, useRef, useState } from "react";

export interface ToastMsg {
  text: string;
  error?: boolean;
}

let seq = 0;

/** A short message that pops up over the widget and goes away by itself. */
export function useToast(ms = 2200) {
  const [msg, setMsg] = useState<(ToastMsg & { id: number }) | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback(
    (m: ToastMsg) => {
      setMsg({ ...m, id: ++seq });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setMsg(null), m.error ? ms * 1.5 : ms);
    },
    [ms],
  );
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { msg, show };
}

export function Toast({ msg }: { msg: (ToastMsg & { id: number }) | null }) {
  if (!msg) return null;
  // key: the same text twice still replays the pop-in
  return (
    <div key={msg.id} className={`toast ${msg.error ? "is-error" : ""}`} role="status">
      {msg.text}
    </div>
  );
}

/**
 * A saved item's name that can be renamed in place: double-click or right-click turns it into a field,
 * Enter / leaving the field saves, Esc cancels.
 */
export function RenameableName({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const start = (e: React.MouseEvent) => {
    e.preventDefault();
    setValue(name);
    setEditing(true);
  };
  const finish = (save: boolean) => {
    const v = value.trim();
    if (save && v && v !== name) onRename(v);
    setEditing(false);
  };
  if (editing) {
    return (
      <input
        className="field slot-rename"
        autoFocus
        value={value}
        maxLength={40}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") finish(true);
          else if (e.key === "Escape") finish(false);
        }}
      />
    );
  }
  return (
    <div className="slot-name" onDoubleClick={start} onContextMenu={start} data-tip="더블클릭: 이름 바꾸기">
      {name}
    </div>
  );
}
