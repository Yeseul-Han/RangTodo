import { useEffect, useRef, useState } from "react";
import { Download, Save, Trash2 } from "lucide-react";
import type { ThemeSlot, ThemeSpec, ThemeStyle } from "../types";
import { PRESETS, presetSpec } from "../themes";
import { parsePaletteInput } from "../lib/color";

interface Props {
  spec: ThemeSpec;
  slots: ThemeSlot[];
  onChange: (spec: ThemeSpec) => void;
  onSaveNew: (name: string) => void;
  onOverwrite: (id: string) => void;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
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
export function ThemePanel({ spec, slots, onChange, onSaveNew, onOverwrite, onLoad, onDelete, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [paste, setPaste] = useState("");
  const [name, setName] = useState("");
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; action: "overwrite" | "delete" } | null>(null);

  useEffect(() => {
    const close = (e: Event) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest("[data-theme-toggle]")) onClose();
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
    onChange({ style: spec.style, colors });
  }

  function applyPaste(text = paste) {
    if (!text.trim()) return;
    const colors = parsePaletteInput(text);
    if (!colors) {
      setNotice({ text: "색 4개를 찾지 못했어요. Colorhunt 링크나 #RRGGBB 4개를 넣어 주세요.", error: true });
      return;
    }
    onChange({ style: spec.style, colors: colors as ThemeSpec["colors"] });
    setPaste("");
    setNotice({ text: "적용했어요" });
  }

  function saveNew() {
    const n = name.trim();
    if (!n) return;
    onSaveNew(n);
    setName("");
    setNotice({ text: `"${n}" 저장했어요` });
  }

  function act(id: string, action: "overwrite" | "delete") {
    if (confirm?.id !== id || confirm.action !== action) {
      setConfirm({ id, action });
      return;
    }
    setConfirm(null);
    const slot = slots.find((s) => s.id === id);
    if (action === "overwrite") {
      onOverwrite(id);
      setNotice({ text: `"${slot?.name}"에 지금 테마를 저장했어요` });
    } else {
      onDelete(id);
      setNotice(null);
    }
  }

  return (
    <div ref={ref} className="panel theme-panel" onKeyDown={(e) => e.stopPropagation()}>
      <div className="panel-title">꾸미기</div>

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
              onClick={() => onChange(presetSpec(p, spec.style))}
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
                <Save size={13} /> {confirm?.id === s.id && confirm.action === "overwrite" ? "한 번 더" : "덮어쓰기"}
              </button>
              <button className="chip chip-danger" onClick={() => act(s.id, "delete")} title="삭제">
                {confirm?.id === s.id && confirm.action === "delete" ? "한 번 더" : <Trash2 size={13} />}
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
      </div>

      {notice && <div className={notice.error ? "error" : "panel-notice"}>{notice.text}</div>}
    </div>
  );
}
