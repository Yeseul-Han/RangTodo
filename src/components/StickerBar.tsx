import { useRef } from "react";
import { BringToFront, Check, FlipHorizontal2, ImagePlus, SendToBack, Trash2 } from "lucide-react";
import type { Sticker } from "../types";

interface Props {
  selected: Sticker | null;
  count: number;
  onAdd: (files: File[]) => void;
  /** commit = false while a slider is being dragged */
  onChange: (s: Sticker, commit: boolean) => void;
  onDelete: (id: string) => void;
  onDone: () => void;
}

/** Bottom bar while sticker editing is on: add images and adjust the selected sticker. */
export function StickerBar({ selected, count, onAdd, onChange, onDelete, onDone }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const draft = useRef<Sticker | null>(null);

  const commitSlider = () => {
    if (draft.current) onChange(draft.current, true);
    draft.current = null;
  };

  return (
    <div className="sticker-bar">
      <button className="chip" onClick={() => fileRef.current?.click()} title="이미지 파일 고르기 (끌어다 놓기, Ctrl+V도 돼요)">
        <ImagePlus size={13} /> 이미지 추가
      </button>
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
          <button className="chip" title="좌우 반전" onClick={() => onChange({ ...selected, flip: !selected.flip }, true)}>
            <FlipHorizontal2 size={13} />
          </button>
          <label className="chip opacity-chip" title="투명도">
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
              title="블록을 가리면 흐리게"
              onClick={() => onChange({ ...selected, fadeOnBlocks: !selected.fadeOnBlocks }, true)}
            >
              블록 위 흐리게
            </button>
          )}
          <button className="chip chip-danger" title="스티커 삭제 (Delete)" onClick={() => onDelete(selected.id)}>
            <Trash2 size={13} />
          </button>
        </>
      ) : (
        <span className="hint">{count ? "스티커를 눌러 고르기 · 휠로 크기, Shift+휠로 회전" : "이미지를 끌어다 놓거나 붙여넣어도 돼요"}</span>
      )}

      <span className="spacer" />
      <button className="btn btn-primary btn-sm" onClick={onDone}>
        <Check size={13} /> 완료
      </button>
    </div>
  );
}
