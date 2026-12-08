import { useMemo, useRef, useState } from "react";
import { BringToFront, Check, CircleHelp, FlipHorizontal2, ImagePlus, SendToBack, Shapes, Trash2 } from "lucide-react";
import type { Sticker } from "../types";
import { BASIC_SHAPES, shapeFile, shapePreview } from "../lib/basicStickers";

/** Colors offered for built-in stickers: the theme's four colors and accent, then white and ink */
function pickerColors(): string[] {
  const css = getComputedStyle(document.documentElement);
  const theme = ["--b0", "--b1", "--b2", "--b3", "--c-accent"].map((v) => css.getPropertyValue(v).trim()).filter(Boolean);
  return [...new Set([...theme, "#FFFFFF", "#2B2B33"].map((c) => c.toUpperCase()))];
}
/** The color last used, kept while the app runs */
let lastColor: string | null = null;

/** Built-in stickers: pick a color, then a shape (7.26) */
function BasicPicker({ onAdd, onClose }: { onAdd: (files: File[]) => void; onClose: () => void }) {
  const colors = useMemo(pickerColors, []);
  const [color, setColor] = useState(lastColor ?? colors[0]);
  const previews = useMemo(() => BASIC_SHAPES.map((s) => shapePreview(s, color)), [color]);
  const pick = (c: string) => {
    lastColor = c;
    setColor(c);
  };
  return (
    <div className="sticker-help basic-picker">
      <div className="basic-colors">
        {colors.map((c) => (
          <button
            key={c}
            className={`swatch ${c === color ? "is-on" : ""}`}
            style={{ background: c }}
            onClick={() => pick(c)}
            aria-label={c}
          />
        ))}
        <label className="swatch swatch-custom" data-tip="다른 색" style={colors.includes(color) ? undefined : { background: color }}>
          <input type="color" value={color.toLowerCase()} onChange={(e) => pick(e.target.value.toUpperCase())} />
        </label>
      </div>
      <div className="basic-shapes">
        {BASIC_SHAPES.map((s, i) => (
          <button
            key={s.id}
            className={`basic-shape ${s.w > s.h * 2 ? "is-wide" : ""}`}
            data-tip={s.name}
            onClick={async () => {
              onAdd([await shapeFile(s, color)]);
              onClose();
            }}
          >
            <img src={previews[i]} alt={s.name} draggable={false} />
          </button>
        ))}
      </div>
    </div>
  );
}

interface Props {
  selected: Sticker | null;
  count: number;
  onAdd: (files: File[]) => void;
  /** commit = false while a slider is being dragged */
  onChange: (s: Sticker, commit: boolean) => void;
  onDelete: (id: string) => void;
  /** Remove every sticker in the current view (asks first) */
  onClearAll: () => void;
  onDone: () => void;
}

/** Bottom bar while sticker editing is on: add images and adjust the selected sticker. */
/** Short how-to behind the ? button */
const HELP: [string, string][] = [
  ["고르기", "클릭"],
  ["옮기기", "끌기"],
  ["크기", "휠 · 모서리"],
  ["회전", "Shift+휠 · 위 손잡이"],
  ["추가", "끌어다 놓기 · Ctrl+V"],
  ["겹친 순서", "우클릭"],
  ["지우기", "Delete"],
  ["되돌리기", "Ctrl+Z"],
  ["잠깐 스티커 모드", "Alt 누르고 있기"],
];

export function StickerBar({ selected, count, onAdd, onChange, onDelete, onClearAll, onDone }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [help, setHelp] = useState(false);
  const [basic, setBasic] = useState(false);
  const draft = useRef<Sticker | null>(null);

  const commitSlider = () => {
    if (draft.current) onChange(draft.current, true);
    draft.current = null;
  };

  return (
    <div className="sticker-bar">
      <button className="chip" onClick={() => fileRef.current?.click()} data-tip="스티커 추가">
        <ImagePlus size={13} /> <span className="sb-label">스티커 추가</span>
      </button>
      <button className={`chip ${basic ? "is-on" : ""}`} onClick={() => (setBasic(!basic), setHelp(false))} data-tip="기본 스티커">
        <Shapes size={13} /> <span className="sb-label">기본 스티커</span>
      </button>
      {basic && <BasicPicker onAdd={onAdd} onClose={() => setBasic(false)} />}
      <button className={`icon-btn help-btn ${help ? "is-on" : ""}`} onClick={() => (setHelp(!help), setBasic(false))} data-tip="도움말">
        <CircleHelp size={15} />
      </button>
      {help && (
        <div className="sticker-help" onPointerDown={() => setHelp(false)}>
          {HELP.map(([what, how]) => (
            <div key={what} className="sticker-help-row">
              <span>{what}</span>
              <span>{how}</span>
            </div>
          ))}
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,image/bmp"
        multiple
        hidden
        onChange={(e) => {
          onAdd([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />

      {selected ? (
        <>
          <span className="bar-sep" />
          <button className="chip" data-tip="좌우 반전" onClick={() => onChange({ ...selected, flip: !selected.flip }, true)}>
            <FlipHorizontal2 size={13} />
          </button>
          <label className="chip opacity-chip" data-tip="투명도">
            <span className="sb-label">투명도</span>
            <input
              type="range"
              min={10}
              max={100}
              value={Math.round(selected.opacity * 100)}
              onChange={(e) => {
                draft.current = { ...selected, opacity: Number(e.target.value) / 100 };
                onChange(draft.current, false);
              }}
              onPointerUp={commitSlider}
              onKeyUp={commitSlider}
              onBlur={commitSlider}
            />
          </label>
          <button
            className="chip"
            data-tip={selected.layer === "front" ? "시간표 블록 뒤에 깔기" : "시간표 블록 위에 올리기"}
            onClick={() => onChange({ ...selected, layer: selected.layer === "front" ? "back" : "front" }, true)}
          >
            {selected.layer === "front" ? <SendToBack size={13} /> : <BringToFront size={13} />}
            <span className="sb-label">{selected.layer === "front" ? "블록 뒤로" : "블록 앞으로"}</span>
          </button>
          <button className="chip chip-danger" data-tip="삭제" onClick={() => onDelete(selected.id)}>
            <Trash2 size={13} />
          </button>
        </>
      ) : null}

      <span className="spacer" />
      {/* Always here (greyed out with no stickers), so it is easy to find */}
      <button className="chip chip-danger" onClick={onClearAll} disabled={count === 0} data-tip="이 보기의 스티커 전부 지우기">
        <Trash2 size={13} /> <span className="sb-label">전부 지우기</span>
      </button>
      <button className="btn btn-primary btn-sm" onClick={onDone}>
        <Check size={13} /> 완료
      </button>
    </div>
  );
}
