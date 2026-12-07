import { useRef, useState } from "react";
import { BringToFront, Check, CircleHelp, FlipHorizontal2, ImagePlus, SendToBack, Trash2 } from "lucide-react";
import type { Sticker } from "../types";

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
  ["지우기", "Delete"],
  ["되돌리기", "Ctrl+Z"],
];

export function StickerBar({ selected, count, onAdd, onChange, onDelete, onClearAll, onDone }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [help, setHelp] = useState(false);
  const draft = useRef<Sticker | null>(null);

  const commitSlider = () => {
    if (draft.current) onChange(draft.current, true);
    draft.current = null;
  };

  return (
    <div className="sticker-bar">
      <button className="chip" onClick={() => fileRef.current?.click()} data-tip="이미지 고르기">
        <ImagePlus size={13} /> 이미지 추가
      </button>
      <button className={`icon-btn help-btn ${help ? "is-on" : ""}`} onClick={() => setHelp(!help)} data-tip="도움말">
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
          <label className="chip opacity-chip">
            투명도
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
            title={selected.layer === "front" ? "블록 뒤로 보내기" : "블록 앞으로 가져오기"}
            onClick={() => onChange({ ...selected, layer: selected.layer === "front" ? "back" : "front" }, true)}
          >
            {selected.layer === "front" ? <SendToBack size={13} /> : <BringToFront size={13} />}
            {selected.layer === "front" ? "뒤로" : "앞으로"}
          </button>
          {selected.layer === "front" && (
            <button
              className={`chip ${selected.fadeOnBlocks ? "is-on" : ""}`}
              data-tip="블록을 가리면 흐리게"
              onClick={() => onChange({ ...selected, fadeOnBlocks: !selected.fadeOnBlocks }, true)}
            >
              블록 위 흐리게
            </button>
          )}
          <button className="chip chip-danger" data-tip="삭제" onClick={() => onDelete(selected.id)}>
            <Trash2 size={13} />
          </button>
        </>
      ) : (
        count > 0 && (
          <>
            <span className="bar-sep" />
            <button className="chip chip-danger" onClick={onClearAll} data-tip="이 보기 스티커 전부">
              <Trash2 size={13} /> 전부 지우기
            </button>
          </>
        )
      )}

      <span className="spacer" />
      <button className="btn btn-primary btn-sm" onClick={onDone}>
        <Check size={13} /> 완료
      </button>
    </div>
  );
}
