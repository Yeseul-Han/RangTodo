import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CalendarMinus, Copy, Pencil, Repeat, Trash2 } from "lucide-react";

interface Props {
  x: number;
  y: number;
  color: number;
  repeat: boolean;
  onEdit: () => void;
  onDuplicate: () => void;
  onColor: (color: number) => void;
  onToggleRepeat: () => void;
  /** Unset when the task isn't on the timetable (right-click in the list) */
  onUnplace?: () => void;
  onDelete: () => void;
  onClose: () => void;
}

/** Right-click menu for a task (a block on the grid or a row in the list). Positioned at the cursor, nudged to stay inside the window. */
export function BlockMenu(props: Props) {
  const { x, y, color, repeat, onClose } = props;
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const r = ref.current!.getBoundingClientRect();
    setPos({
      left: Math.min(x, window.innerWidth - r.width - 6),
      top: Math.min(y, window.innerHeight - r.height - 6),
    });
  }, [x, y]);

  useEffect(() => {
    const close = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", esc);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", esc);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  return (
    <div ref={ref} className="menu" style={pos}>
      <button className="menu-item" onClick={props.onEdit}>
        <Pencil size={14} /> 편집
      </button>
      <button className="menu-item" onClick={props.onDuplicate}>
        <Copy size={14} /> 복제
      </button>
      <button className={`menu-item ${repeat ? "is-on" : ""}`} onClick={props.onToggleRepeat}>
        <Repeat size={14} /> 매주 반복 {repeat ? "끄기" : "켜기"}
      </button>
      <div className="menu-swatches">
        {[0, 1, 2, 3].map((i) => (
          <button
            key={i}
            className={`swatch swatch-sm ${color === i ? "is-on" : ""}`}
            style={{ background: `var(--b${i})` }}
            onClick={() => props.onColor(i)}
            aria-label={`색 ${i + 1}`}
          />
        ))}
      </div>
      <div className="menu-sep" />
{props.onUnplace && (
              <button className="menu-item" onClick={props.onUnplace}>
        <CalendarMinus size={14} /> 시간표에서 빼기
      </button>
      )}
      <button className="menu-item menu-danger" onClick={props.onDelete}>
        <Trash2 size={14} /> 삭제
      </button>
    </div>
  );
}
