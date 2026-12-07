import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, Trash2 } from "lucide-react";
import type { Sticker } from "../types";

export type StickerOrder = "front" | "forward" | "backward" | "back";

/**
 * Change a sticker's place in the stacking order among the stickers it shares a view and a layer with
 * (later in the list = drawn on top). Blocks are not involved: that is the sticker's layer (블록 앞/뒤).
 */
export function reorderSticker(list: Sticker[], id: string, op: StickerOrder): Sticker[] {
  const s = list.find((x) => x.id === id);
  if (!s) return list;
  const same = (x: Sticker) => (x.view ?? "week") === (s.view ?? "week") && x.layer === s.layer;
  const group = list.filter(same);
  const i = group.indexOf(s);
  const j = op === "front" ? group.length - 1 : op === "back" ? 0 : op === "forward" ? Math.min(i + 1, group.length - 1) : Math.max(i - 1, 0);
  if (i === j) return list;
  const reordered = group.filter((x) => x !== s);
  reordered.splice(j, 0, s);
  // Put the group back into the slots it occupied, so other stickers keep their places
  let k = 0;
  return list.map((x) => (same(x) ? reordered[k++] : x));
}

/** Where a sticker stands in its stacking group, so the menu can grey out moves that do nothing. */
export function stackInfo(list: Sticker[], id: string) {
  const s = list.find((x) => x.id === id);
  const view = (x: Sticker) => (x.view ?? "week") === (s?.view ?? "week");
  const group = list.filter((x) => view(x) && x.layer === s?.layer);
  return {
    i: s ? group.indexOf(s) : 0,
    n: group.length,
    /** A behind-blocks sticker with front stickers in the same view: those stay on top of it whatever its order */
    under: s?.layer === "back" && list.some((x) => view(x) && x.layer !== "back"),
  };
}

interface Props {
  x: number;
  y: number;
  stack: ReturnType<typeof stackInfo>;
  onOrder: (op: StickerOrder) => void;
  onDelete: () => void;
  onClose: () => void;
}

/** Right-click menu on a sticker while decorating: stacking order among stickers, delete. */
export function StickerMenu({ x, y, stack, onOrder, onDelete, onClose }: Props) {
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

  const items: [StickerOrder, string, typeof ArrowUp][] = [
    ["front", "맨 앞으로", ArrowUpToLine],
    ["forward", "앞으로", ArrowUp],
    ["backward", "뒤로", ArrowDown],
    ["back", "맨 뒤로", ArrowDownToLine],
  ];
  return (
    <div ref={ref} className="menu" style={pos} data-sticker-frame>
      {items.map(([op, label, Icon]) => {
        const top = stack.i >= stack.n - 1;
        const bottom = stack.i <= 0;
        const idle = op === "front" || op === "forward" ? top : bottom;
        return (
          <button key={op} className="menu-item" disabled={idle} onClick={() => onOrder(op)}>
            <Icon size={14} /> {label}
          </button>
        );
      })}
      {stack.under && <div className="menu-note">블록 뒤 스티커라서 블록 앞 스티커보다 늘 뒤에 보여요</div>}
      <div className="menu-sep" />
      <button className="menu-item menu-danger" onClick={onDelete}>
        <Trash2 size={14} /> 삭제
      </button>
    </div>
  );
}
