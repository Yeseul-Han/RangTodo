import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CalendarX, Copy, Pencil, RotateCcw, Trash2 } from "lucide-react";
import type { BlockSource } from "../lib/schedule";

interface Props {
  x: number;
  y: number;
  color: number;
  source: BlockSource;
  deleteLabel: string;
  onEdit: () => void;
  onDuplicate: () => void;
  onColor: (color: number) => void;
  onDelete: () => void;
  onSkipWeek: () => void;
  onRevert: () => void;
  onClose: () => void;
}

/** Right-click menu for a block. Positioned at the cursor, nudged to stay inside the window. */
export function BlockMenu(props: Props) {
  const { x, y, color, source, deleteLabel, onEdit, onDuplicate, onColor, onDelete, onSkipWeek, onRevert, onClose } = props;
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
      <button className="menu-item" onClick={onEdit}>
        <Pencil size={14} /> 편집
      </button>
      <button className="menu-item" onClick={onDuplicate}>
        <Copy size={14} /> 복제
      </button>
      <div className="menu-swatches">
        {[0, 1, 2, 3].map((i) => (
          <button
            key={i}
            className={`swatch swatch-sm ${color === i ? "is-on" : ""}`}
            style={{ background: `var(--b${i})` }}
            onClick={() => onColor(i)}
            aria-label={`색 ${i + 1}`}
          />
        ))}
      </div>
      <div className="menu-sep" />
      {source === "changed" && (
        <button className="menu-item" onClick={onRevert}>
          <RotateCcw size={14} /> 기본으로 되돌리기
        </button>
      )}
      {source !== "added" && (
        <button className="menu-item" onClick={onSkipWeek}>
          <CalendarX size={14} /> 이 주만 빼기
        </button>
      )}
      <button className="menu-item menu-danger" onClick={onDelete}>
        <Trash2 size={14} /> {deleteLabel}
      </button>
    </div>
  );
}
