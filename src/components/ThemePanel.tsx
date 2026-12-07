import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Save, Trash2 } from "lucide-react";
import type { ThemeSlot, ThemeSpec, ThemeStyle } from "../types";
import { DEFAULT_IDLE, DEFAULT_RADIUS, PRESETS, presetSpec, resolvePalette } from "../themes";
import { FONT_CHOICES, fontInstalled } from "../lib/fonts";
import { parsePaletteInput } from "../lib/color";
import type { AskConfirm } from "./ConfirmDialog";

interface Props {
  spec: ThemeSpec;
  slots: ThemeSlot[];
  onChange: (spec: ThemeSpec) => void;
  /** withStickers: also store the current sticker layout */
  onSaveNew: (name: string, withStickers: boolean) => void;
  stickerCount: number;
  onOverwrite: (id: string, withStickers: boolean) => void;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  ask: AskConfirm;
}

const STYLES: { id: ThemeStyle; name: string }[] = [
  { id: "glass", name: "Glass" },
  { id: "paper", name: "종이" },
];

function Stripe({ colors }: { colors: string[] }) {
  return (
    <span className="stripe">
      {colors.map((c, i) => (
        <span key={i} style={{ background: c }} />
      ))}
    </span>
  );
}

/** Style, palette presets, custom colors (pickers, Colorhunt link, HEX), and saved looks. */
/** The parts of a look that stay when the palette changes. */
const lookOf = (s: ThemeSpec) => ({ bg: s.bg, idle: s.idle, radius: s.radius, font: s.font });

export function ThemePanel(props: Props) {
  const { spec, slots, onChange, onSaveNew, onOverwrite, onLoad, onDelete, onClose, ask, stickerCount } = props;
  const [withStickers, setWithStickers] = useState(true);
  const [fontText, setFontText] = useState("");
  const fonts = useMemo(() => FONT_CHOICES.filter((f) => fontInstalled(f.family)), []);
  const palette = resolvePalette(spec);
  const ref = useRef<HTMLDivElement>(null);
  const [paste, setPaste] = useState("");
  const [name, setName] = useState("");
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    const close = (e: Event) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest("[data-theme-toggle], [data-confirm]")) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);

  function setColor(i: number, hex: string) {
    const colors = [...spec.colors] as ThemeSpec["colors"];
    colors[i] = hex.toUpperCase();
    onChange({ style: spec.style, colors, ...lookOf(spec) });
  }

  function applyPaste(text = paste) {
    if (!text.trim()) return;
    const colors = parsePaletteInput(text);
    if (!colors) {
      setNotice({ text: "색 4개를 찾지 못했어요. Colorhunt 링크나 #RRGGBB 4개를 넣어 주세요.", error: true });
      return;
    }
    onChange({ style: spec.style, colors: colors as ThemeSpec["colors"], ...lookOf(spec) });
    setPaste("");
    setNotice({ text: "적용했어요" });
  }

  function applyFont() {
    const f = fontText.trim().replace(/^["']|["']$/g, "");
    if (!f) return;
    if (!fontInstalled(f)) {
      setNotice({ text: `"${f}" 글꼴을 이 컴퓨터에서 찾지 못했어요. 설치된 글꼴 이름을 정확히 넣어 주세요.`, error: true });
      return;
    }
    onChange({ ...spec, font: f });
    setFontText("");
    setNotice({ text: `"${f}" 글꼴을 적용했어요` });
  }

  function saveNew() {
    const n = name.trim();
    if (!n) return;
    onSaveNew(n, withStickers && stickerCount > 0);
    setName("");
    setNotice({ text: `"${n}" 저장했어요` });
  }

  function act(id: string, action: "overwrite" | "delete") {
    const slot = slots.find((s) => s.id === id);
    if (!slot) return;
    if (action === "overwrite") {
      ask({
        title: `"${slot.name}"에 덮어쓸까요?`,
        message:
          withStickers && stickerCount > 0
            ? `저장돼 있던 테마가 지금 테마와 스티커 ${stickerCount}개로 바뀌어요.`
            : "저장돼 있던 테마가 지금 테마로 바뀌어요. (스티커는 저장하지 않아요)",
        confirmLabel: "덮어쓰기",
        onConfirm: () => {
          onOverwrite(id, withStickers && stickerCount > 0);
          setNotice({ text: `"${slot.name}"에 지금 테마를 저장했어요` });
        },
      });
    } else {
      ask({
        title: `"${slot.name}" 테마를 정말 삭제하시겠어요?`,
        message: "삭제한 테마는 되돌릴 수 없어요.",
        confirmLabel: "삭제",
        danger: true,
        onConfirm: () => {
          onDelete(id);
          setNotice(null);
        },
      });
    }
  }

  return (
    <div ref={ref} className="panel theme-panel" onKeyDown={(e) => e.stopPropagation()}>
      <div className="panel-title">테마</div>

      <div className="theme-section">
        <div className="section-label">스타일</div>
        <div className="row">
          {STYLES.map((s) => (
            <button
              key={s.id}
              className={`toggle ${spec.style === s.id ? "is-on" : ""}`}
              onClick={() => onChange({ ...spec, style: s.id })}
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>

      <div className="theme-section">
        <div className="section-label">팔레트</div>
        <div className="preset-grid">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              className={`preset ${spec.presetId === p.id ? "is-on" : ""}`}
              title={p.colors.join(" ")}
              onClick={() => onChange({ ...presetSpec(p, spec.style), ...lookOf(spec) })}
            >
              <Stripe colors={p.colors} />
              <span className="preset-name">{p.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="theme-section">
        <div className="section-label">지금 색 · 눌러서 바꾸기</div>
        <div className="row">
          {spec.colors.map((c, i) => (
            <label key={i} className="color-pick" title={c} style={{ background: c }}>
              <input type="color" value={c.toLowerCase()} onChange={(e) => setColor(i, e.target.value)} />
            </label>
          ))}
        </div>
        <div className="row">
          <input
            className="field"
            placeholder="Colorhunt 링크나 색 코드 4개"
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text");
              if (parsePaletteInput(text)) {
                e.preventDefault();
                applyPaste(text);
              }
            }}
            onKeyDown={(e) => e.key === "Enter" && applyPaste()}
          />
          <button className="btn" onClick={() => applyPaste()}>
            적용
          </button>
        </div>
        <div className="panel-sub">글자 색은 잘 보이게 자동으로 맞춰요.</div>
      </div>

      <div className="theme-section">
        <div className="section-label">배경</div>
        <div className="row">
          <label className="color-pick color-pick-sm" title={spec.bg ?? "자동"} style={{ background: palette.surface }}>
            <input type="color" value={palette.surface.toLowerCase()} onChange={(e) => onChange({ ...spec, bg: e.target.value.toUpperCase() })} />
          </label>
          <button className={`toggle ${spec.bg ? "" : "is-on"}`} onClick={() => onChange({ ...spec, bg: undefined })} title="팔레트에 맞춰 자동으로">
            자동
          </button>
          <span className="spacer" />
        </div>
        <label className="slider-row">
          <span>바탕화면에서 투명도</span>
          <input
            type="range"
            min={10}
            max={100}
            value={Math.round((spec.idle ?? DEFAULT_IDLE[spec.style]) * 100)}
            onChange={(e) => onChange({ ...spec, idle: Number(e.target.value) / 100 })}
          />
          <span className="slider-val">{Math.round((spec.idle ?? DEFAULT_IDLE[spec.style]) * 100)}%</span>
        </label>
        <label className="slider-row">
          <span>모서리 둥글기</span>
          <input
            type="range"
            min={0}
            max={28}
            value={spec.radius ?? DEFAULT_RADIUS[spec.style]}
            onChange={(e) => onChange({ ...spec, radius: Number(e.target.value) })}
          />
          <span className="slider-val">{spec.radius ?? DEFAULT_RADIUS[spec.style]}</span>
        </label>
        <div className="panel-sub">클릭해서 쓰는 중이거나 고정했을 때는 항상 불투명해요.</div>
      </div>

      <div className="theme-section">
        <div className="section-label">글꼴</div>
        <select
          className="field"
          value={spec.font && fonts.some((f) => f.family === spec.font) ? spec.font : spec.font ? "__custom" : ""}
          onChange={(e) => {
            const v = e.target.value;
            if (v !== "__custom") onChange({ ...spec, font: v || undefined });
          }}
          style={{ fontFamily: "var(--font)" }}
        >
          <option value="">기본</option>
          {fonts.map((f) => (
            <option key={f.family} value={f.family} style={{ fontFamily: `"${f.family}"` }}>
              {f.label}
            </option>
          ))}
          {spec.font && !fonts.some((f) => f.family === spec.font) && <option value="__custom">{spec.font}</option>}
        </select>
        <div className="row">
          <input
            className="field"
            placeholder="다른 글꼴 이름 직접 입력"
            value={fontText}
            onChange={(e) => setFontText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && applyFont()}
          />
          <button className="btn" onClick={applyFont}>
            적용
          </button>
        </div>
      </div>

      <div className="theme-section">
        <div className="section-label">내 테마</div>
        {slots.length === 0 && <div className="panel-empty">저장된 테마가 없어요.</div>}
        <div className="slot-list">
          {slots.map((s) => (
            <div key={s.id} className="slot">
              <Stripe colors={s.spec.colors} />
              <div className="slot-info">
                <div className="slot-name">{s.name}</div>
                <div className="slot-meta">
                  {s.spec.style === "paper" ? "종이" : "Glass"}
                  {s.stickers?.length ? ` · 스티커 ${s.stickers.length}개` : ""}
                </div>
              </div>
              <button className="chip" onClick={() => onLoad(s.id)} title="이 테마로 바꾸기">
                <Download size={13} /> 불러오기
              </button>
              <button className="chip" onClick={() => act(s.id, "overwrite")} title="지금 테마로 덮어쓰기">
                <Save size={13} /> 덮어쓰기
              </button>
              <button className="chip chip-danger" onClick={() => act(s.id, "delete")} title="삭제">
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
        <div className="row">
          <input
            className="field"
            placeholder="새 이름 (예: 시험기간)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && saveNew()}
          />
          <button className="btn btn-primary" onClick={saveNew}>
            지금 테마 저장
          </button>
        </div>
        <label className={`checkbox ${stickerCount ? "" : "is-disabled"}`}>
          <input
            type="checkbox"
            checked={withStickers && stickerCount > 0}
            disabled={stickerCount === 0}
            onChange={(e) => setWithStickers(e.target.checked)}
          />
          스티커도 함께 저장 {stickerCount > 0 ? `(${stickerCount}개)` : "(지금 스티커 없음)"}
        </label>
      </div>

      {notice && <div className={notice.error ? "error" : "panel-notice"}>{notice.text}</div>}
    </div>
  );
}
