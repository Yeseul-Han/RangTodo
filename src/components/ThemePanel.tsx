import { useEffect, useMemo, useRef, useState } from "react";
import { Download, ImagePlus, Save, Search, Trash2, X } from "lucide-react";
import type { ThemeSlot, ThemeSpec } from "../types";
import { BG_PRESETS, averageColor, presetImageUrl, useImageUrl, isPresetImage } from "../lib/backgrounds";
import { saveStickerFile, stickerExt } from "../lib/storage";
import { DEFAULT_VEIL, PRESETS, ROUND_RADIUS, STYLES, STYLE_PRESETS, isRounded, opacityOf, presetSpec, resolvePalette } from "../themes";
import { listFonts, type FontOption } from "../lib/fonts";
import { parsePaletteInput } from "../lib/color";
import type { AskConfirm } from "./ConfirmDialog";

interface Props {
  spec: ThemeSpec;
  slots: ThemeSlot[];
  onChange: (spec: ThemeSpec) => void;
  /** withStickers: also store the current sticker layout */
  onSaveNew: (name: string, withStickers: boolean) => void;
  /** Stickers per view (all of them are saved with a theme, visible or not) */
  stickerCounts: { week: number; day: number };
  onOverwrite: (id: string, withStickers: boolean) => void;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  ask: AskConfirm;
}

function Stripe({ colors }: { colors: string[] }) {
  return (
    <span className="stripe">
      {colors.map((c, i) => (
        <span key={i} style={{ background: c }} />
      ))}
    </span>
  );
}

/** Saved themes are tiny, but past this the list gets hard to use. */
export const MAX_THEME_SLOTS = 30;
/** Saved themes shown in the panel; the rest open in a list. */
const SLOTS_SHOWN = 3;

const styleName = (id: ThemeSpec["style"]) => STYLES.find((s) => s.id === id)?.name ?? id;

/** "스티커 3개" or "주간 2 · 하루 1" */
function stickerLabel(c: { week: number; day: number }) {
  if (!c.week || !c.day) return `${c.week + c.day}개`;
  return `주간 ${c.week} · 하루 ${c.day}`;
}

/** The parts of a look that stay when the palette's own colors are edited. */
const lookOf = (s: ThemeSpec) => ({
  bg: s.bg,
  textColor: s.textColor,
  idle: s.idle,
  radius: s.radius,
  font: s.font,
  image: s.image,
  imageVeil: s.imageVeil,
});
/** A background picture carries its own sheet color and opacity across palette / style changes. */
const imageLook = (s: ThemeSpec) => (s.image ? { image: s.image, imageVeil: s.imageVeil, bg: s.bg, idle: s.idle } : {});

/** Thumbnails of the built-in pictures, painted once */
function usePresetThumbs() {
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    BG_PRESETS.forEach((b) =>
      presetImageUrl(b.id).then((u) => alive && setUrls((cur) => ({ ...cur, [b.id]: u }))),
    );
    return () => {
      alive = false;
    };
  }, []);
  return urls;
}

/** Saved looks first, then style, palette presets, custom colors (pickers, Colorhunt link, HEX), text/background, font. */
export function ThemePanel(props: Props) {
  const { spec, slots, onChange, onSaveNew, onOverwrite, onLoad, onDelete, onClose, ask, stickerCounts } = props;
  const stickerCount = stickerCounts.week + stickerCounts.day;
  const [withStickers, setWithStickers] = useState(true);
  const [fontQuery, setFontQuery] = useState("");
  const [fonts, setFonts] = useState<FontOption[]>([]);
  const [allSlots, setAllSlots] = useState(false);
  const thumbs = usePresetThumbs();
  const ownImage = spec.image && !isPresetImage(spec.image) ? spec.image : undefined;
  const ownUrl = useImageUrl(ownImage);
  const imageRef = useRef<HTMLInputElement>(null);
  const imageCredit = BG_PRESETS.find((b) => spec.image === `preset:${b.id}`)?.credit;

  /** Pictures want to be seen: opacity goes up to at least 90% when one is picked. */
  function setImage(image: string | undefined, bg?: string) {
    if (!image) return onChange({ ...spec, image: undefined, imageVeil: undefined });
    onChange({ ...spec, image, bg: bg ?? spec.bg, textColor: undefined, idle: Math.max(opacityOf(spec), 0.9) });
  }

  async function pickImage(file: File) {
    const ext = stickerExt(file.type);
    if (!ext) return setNotice({ text: "그림 파일(PNG, JPG, GIF, WEBP, BMP)만 쓸 수 있어요.", error: true });
    try {
      const bytes = await file.arrayBuffer();
      const url = URL.createObjectURL(new Blob([bytes], { type: file.type }));
      const avg = await averageColor(url);
      URL.revokeObjectURL(url);
      const name = await saveStickerFile(bytes, ext);
      setImage(name, avg);
    } catch (e) {
      console.error(e);
      setNotice({ text: "사진을 넣지 못했어요.", error: true });
    }
  }
  const palette = resolvePalette(spec);
  const presetBg = PRESETS.find((p) => p.id === spec.presetId)?.bg;
  const rounded = isRounded(spec);
  const opacity = opacityOf(spec);
  const recent = useMemo(() => [...slots].sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0)), [slots]);
  const full = slots.length >= MAX_THEME_SLOTS;

  useEffect(() => {
    let alive = true;
    listFonts().then((f) => alive && setFonts(f));
    return () => {
      alive = false;
    };
  }, []);

  const fontMatches = useMemo(() => {
    const q = fontQuery.trim().toLowerCase();
    if (!q) return [];
    return fonts.filter((f) => f.family.toLowerCase().includes(q) || f.label.toLowerCase().includes(q)).slice(0, 40);
  }, [fonts, fontQuery]);
  const fontLabel = spec.font ? (fonts.find((f) => f.family === spec.font)?.label ?? spec.font) : "기본";
  const ref = useRef<HTMLDivElement>(null);
  const allSlotsRef = useRef(false);
  allSlotsRef.current = allSlots;
  const [paste, setPaste] = useState("");
  const [name, setName] = useState("");
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    const close = (e: Event) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest("[data-theme-toggle], [data-confirm]")) onClose();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("[data-confirm]")) return;
      if (allSlotsRef.current) setAllSlots(false);
      else onClose();
    };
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

  function saveNew() {
    const n = name.trim();
    if (!n || full) return;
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
            ? `저장돼 있던 테마가 지금 테마와 스티커(${stickerLabel(stickerCounts)})로 바뀌어요.`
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

  const slotRow = (s: ThemeSlot) => (
    <div key={s.id} className="slot">
      <Stripe colors={s.spec.colors} />
      <div className="slot-info">
        <div className="slot-name">{s.name}</div>
        <div className="slot-meta">
          {styleName(s.spec.style)}
          {s.stickers?.length ? ` · 스티커 ${s.stickers.length}개` : ""}
        </div>
      </div>
      <button className="chip" onClick={() => onLoad(s.id)} data-tip="이 테마로">
        <Download size={13} /> 불러오기
      </button>
      <button className="chip" onClick={() => act(s.id, "overwrite")} data-tip="지금 테마로 덮어쓰기">
        <Save size={13} />
      </button>
      <button className="chip chip-danger" onClick={() => act(s.id, "delete")} data-tip="삭제">
        <Trash2 size={13} />
      </button>
    </div>
  );

  return (
    <div ref={ref} className="panel theme-panel" onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}>
      <div className="panel-title">테마</div>

      <div className="theme-section">
        <div className="section-head">
          <span className="section-label">내 테마</span>
          {slots.length > SLOTS_SHOWN && (
            <button className="link-btn" onClick={() => setAllSlots(true)}>
              전체 {slots.length}개
            </button>
          )}
        </div>
        {slots.length === 0 && <div className="panel-empty">저장된 테마가 없어요.</div>}
        <div className="slot-list">{recent.slice(0, SLOTS_SHOWN).map(slotRow)}</div>
        <div className="row">
          <input
            className="field"
            placeholder={full ? `${MAX_THEME_SLOTS}개까지 저장돼요` : "새 이름 (예: 시험기간)"}
            value={name}
            disabled={full}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && saveNew()}
          />
          <button className="btn btn-primary" onClick={saveNew} disabled={full}>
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
          스티커도 함께 저장 {stickerCount > 0 ? `(${stickerLabel(stickerCounts)})` : "(스티커 없음)"}
        </label>
      </div>

      <div className="theme-section">
        <div className="section-label">스타일</div>
        <div className="row">
          {STYLES.map((s) => (
            <button
              key={s.id}
              className={`toggle ${spec.style === s.id ? "is-on" : ""}`}
              data-tip={s.tip}
              // Each style starts from its own default palette, corners and opacity; the font stays.
              onClick={() =>
                s.id !== spec.style && onChange({ ...presetSpec(STYLE_PRESETS[s.id][0], s.id), font: spec.font, ...imageLook(spec) })
              }
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>

      <div className="theme-section">
        <div className="section-label">팔레트</div>
        <div className="preset-grid">
          {STYLE_PRESETS[spec.style].map((p) => (
            <button
              key={p.id}
              className={`preset ${spec.presetId === p.id ? "is-on" : ""}`}
              title={p.colors.join(" ")}
              onClick={() =>
                onChange({ ...presetSpec(p, spec.style), idle: spec.idle, radius: spec.radius, font: spec.font, ...imageLook(spec) })
              }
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
      </div>

      <div className="theme-section">
        <div className="section-label">글자 · 배경</div>
        <div className="row">
          <span className="row-label">글자</span>
          <label className="color-pick color-pick-sm" data-tip="글자색" style={{ background: palette.text }}>
            <input type="color" value={palette.text.toLowerCase()} onChange={(e) => onChange({ ...spec, textColor: e.target.value.toUpperCase() })} />
          </label>
          <button className={`toggle ${spec.textColor ? "" : "is-on"}`} onClick={() => onChange({ ...spec, textColor: undefined })} data-tip="잘 보이게 자동">
            자동
          </button>
          <span className="spacer" />
          <span className="row-label">배경</span>
          <label className="color-pick color-pick-sm" data-tip="배경색" style={{ background: palette.surface }}>
            <input type="color" value={palette.surface.toLowerCase()} onChange={(e) => onChange({ ...spec, bg: e.target.value.toUpperCase() })} />
          </label>
          <button className={`toggle ${spec.bg === presetBg ? "is-on" : ""}`} onClick={() => onChange({ ...spec, bg: presetBg })} data-tip="팔레트 기본색">
            기본
          </button>
        </div>
        <label className="slider-row">
          <span>투명도</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(opacity * 100)}
            onChange={(e) => onChange({ ...spec, idle: Number(e.target.value) / 100 })}
          />
          <span className="slider-val">{Math.round(opacity * 100)}%</span>
        </label>
        <div className="row">
          <span className="row-label">모서리</span>
          <button className={`toggle ${rounded ? "" : "is-on"}`} onClick={() => onChange({ ...spec, radius: 0 })}>
            네모
          </button>
          <button className={`toggle ${rounded ? "is-on" : ""}`} onClick={() => onChange({ ...spec, radius: ROUND_RADIUS[spec.style] })}>
            둥글게
          </button>
        </div>
      </div>

      <div className="theme-section">
        <div className="section-label">배경 사진</div>
        <div className="image-grid">
          <button className={`image-pick image-none ${spec.image ? "" : "is-on"}`} onClick={() => setImage(undefined)}>
            없음
          </button>
          {BG_PRESETS.map((b) => (
            <button
              key={b.id}
              className={`image-pick ${spec.image === `preset:${b.id}` ? "is-on" : ""}`}
              style={thumbs[b.id] ? { backgroundImage: `url("${thumbs[b.id]}")` } : undefined}
              onClick={() => setImage(`preset:${b.id}`, b.bg)}
              data-tip={b.name}
            />
          ))}
          {ownImage && (
            <button
              className="image-pick is-on"
              style={ownUrl ? { backgroundImage: `url("${ownUrl}")` } : undefined}
              data-tip="내 사진"
            />
          )}
          <button className="image-pick image-add" onClick={() => imageRef.current?.click()} data-tip="내 사진 고르기">
            <ImagePlus size={15} />
          </button>
          <input
            ref={imageRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,image/bmp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) pickImage(f);
              e.target.value = "";
            }}
          />
        </div>
        {imageCredit && <div className="image-credit">사진: {imageCredit}</div>}
        {spec.image && (
          <label className="slider-row">
            <span>사진 가림</span>
            <input
              type="range"
              min={0}
              max={90}
              value={Math.round((spec.imageVeil ?? DEFAULT_VEIL) * 100)}
              onChange={(e) => onChange({ ...spec, imageVeil: Number(e.target.value) / 100 })}
            />
            <span className="slider-val">{Math.round((spec.imageVeil ?? DEFAULT_VEIL) * 100)}%</span>
          </label>
        )}
      </div>

      <div className="theme-section">
        <div className="section-head">
          <span className="section-label">글꼴</span>
          <span className="font-now" style={{ fontFamily: "var(--font)" }}>
            {fontLabel}
          </span>
          {spec.font && (
            <button className="link-btn" onClick={() => onChange({ ...spec, font: undefined })}>
              기본으로
            </button>
          )}
        </div>
        <div className="search-field">
          <Search size={13} />
          <input
            className="field"
            placeholder={fonts.length ? `글꼴 검색 (${fonts.length}개)` : "글꼴 검색"}
            value={fontQuery}
            onChange={(e) => setFontQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && fontMatches[0]) {
                onChange({ ...spec, font: fontMatches[0].family });
                setFontQuery("");
              }
            }}
          />
        </div>
        {fontQuery.trim() ? (
          <div className="font-list">
            {fontMatches.length === 0 && <div className="panel-empty">찾는 글꼴이 없어요.</div>}
            {fontMatches.map((f) => (
              <button
                key={f.family}
                className={`font-item ${spec.font === f.family ? "is-on" : ""}`}
                style={{ fontFamily: `"${f.family}"` }}
                onClick={() => {
                  onChange({ ...spec, font: f.family });
                  setFontQuery("");
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="font-chips">
            {fonts.slice(0, 8).map((f) => (
              <button
                key={f.family}
                className={`toggle ${spec.font === f.family ? "is-on" : ""}`}
                style={{ fontFamily: `"${f.family}"` }}
                onClick={() => onChange({ ...spec, font: f.family })}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {notice && <div className={notice.error ? "error" : "panel-notice"}>{notice.text}</div>}

      {allSlots && (
        <div className="overlay overlay-fixed" onPointerDown={() => setAllSlots(false)}>
          <div className="dialog slots-dialog" onPointerDown={(e) => e.stopPropagation()}>
            <div className="section-head">
              <span className="panel-title">내 테마 {slots.length}개</span>
              <span className="spacer" />
              <button className="icon-btn" onClick={() => setAllSlots(false)} data-tip="닫기">
                <X size={15} />
              </button>
            </div>
            <div className="slot-list slot-list-all">{recent.map(slotRow)}</div>
            <div className="panel-sub">{MAX_THEME_SLOTS}개까지 저장할 수 있어요.</div>
          </div>
        </div>
      )}
    </div>
  );
}
