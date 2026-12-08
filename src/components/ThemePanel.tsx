import { useEffect, useMemo, useRef, useState } from "react";
import { Download, ImagePlus, Minus, Plus, RotateCcw, Save, Search, Trash2, X } from "lucide-react";
import type { ThemeSlot, ThemeSpec } from "../types";
import { BG_PRESETS, averageColor, presetImageUrl, useImageUrl, isPresetImage } from "../lib/backgrounds";
import { saveStickerFile, stickerExt } from "../lib/storage";
import {
  DEFAULT_VEIL,
  FONT_SCALE,
  MAX_RADIUS,
  PRESETS,
  STYLES,
  STYLE_PRESETS,
  fontScaleOf,
  opacityOf,
  presetSpec,
  radiusOf,
  resolvePalette,
} from "../themes";
import { listFonts, type FontOption } from "../lib/fonts";
import { luminance } from "../lib/color";
import type { AskConfirm } from "./ConfirmDialog";
import { RenameableName, Toast, useToast } from "./Toast";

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
  onRename: (id: string, name: string) => void;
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

/** The panel's tabs (7.24: one long scroll had no order). The last one opened comes back next time. */
const THEME_TABS = [
  ["color", "테마"],
  ["back", "배경"],
  ["text", "글자"],
  ["mine", "테마 보관함"],
] as const;
type ThemeTab = (typeof THEME_TABS)[number][0];
let lastTab: ThemeTab = "color";

const styleName = (id: ThemeSpec["style"]) => STYLES.find((s) => s.id === id)?.name ?? id;

/** "스티커 3개" or "주간 2 · 하루 1" */
function stickerLabel(c: { week: number; day: number }) {
  const parts = ([["주간", c.week], ["하루", c.day]] as const).filter(([, n]) => n > 0);
  if (parts.length < 2) return `${c.week + c.day}개`;
  return parts.map(([l, n]) => `${l} ${n}`).join(" · ");
}

/** The parts of a look that stay when the palette's own colors are edited. */
const lookOf = (s: ThemeSpec) => ({
  bg: s.bg,
  textColor: s.textColor,
  outline: s.outline,
  outlineColor: s.outlineColor,
  idle: s.idle,
  radius: s.radius,
  font: s.font,
  fontScale: s.fontScale,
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

/** Style, palette presets, custom colors, text/background/corners, picture, font; saved looks last. */
export function ThemePanel(props: Props) {
  const { spec, slots, onChange, onSaveNew, onOverwrite, onLoad, onDelete, onRename, onClose, ask, stickerCounts } = props;
  const stickerCount = stickerCounts.week + stickerCounts.day;
  const [withStickers, setWithStickers] = useState(true);
  const [fontQuery, setFontQuery] = useState("");
  /** Font field focused: suggestions show under it */
  const [fontOpen, setFontOpen] = useState(false);
  const [fonts, setFonts] = useState<FontOption[]>([]);
  const [allSlots, setAllSlots] = useState(false);
  const [tab, setTab] = useState<ThemeTab>(lastTab);
  const pickTab = (t: ThemeTab) => {
    lastTab = t;
    setTab(t);
  };
  const thumbs = usePresetThumbs();
  const ownImage = spec.image && !isPresetImage(spec.image) ? spec.image : undefined;
  const ownUrl = useImageUrl(ownImage);
  const imageRef = useRef<HTMLInputElement>(null);
  const imageCredit = BG_PRESETS.find((b) => spec.image === `preset:${b.id}`)?.credit;

  /**
   * Pick a background picture. Pictures want to be seen, so opacity goes up to at least 90%; the sheet color
   * is set to one that suits the picture, and text goes back to automatic (it then follows picture + veil).
   * "없음" puts the look back to the palette's own defaults.
   */
  function setImage(image: string | undefined, bg?: string, tone?: string) {
    if (!image) {
      return onChange({
        ...spec,
        image: undefined,
        imageVeil: undefined,
        imageTone: undefined,
        textColor: undefined,
        bg: presetBg,
        idle: undefined,
      });
    }
    onChange({ ...spec, image, imageTone: tone, bg: bg ?? spec.bg, textColor: undefined, idle: Math.max(opacityOf(spec), 0.9) });
  }

  async function pickPreset(id: string, bg: string) {
    try {
      setImage(`preset:${id}`, bg, await averageColor(await presetImageUrl(id)));
    } catch (e) {
      console.error(e);
    }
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
      // Your own photo: a clean white or charcoal sheet, whichever suits its brightness
      setImage(name, luminance(avg) > 0.3 ? "#FFFFFF" : "#17181D", avg);
    } catch (e) {
      console.error(e);
      setNotice({ text: "사진을 넣지 못했어요.", error: true });
    }
  }
  const palette = resolvePalette(spec);
  const presetBg = PRESETS.find((p) => p.id === spec.presetId)?.bg;
  const radius = radiusOf(spec);
  const fontScale = fontScaleOf(spec);
  const opacity = opacityOf(spec);
  const outlineNow = palette.halo ?? spec.outlineColor ?? resolvePalette({ ...spec, outline: "on" }).halo ?? palette.text;

  const bgRow = (
    <div className="row">
      <span className="row-label">배경색</span>
      <label className="color-pick color-pick-sm" data-tip="배경색" style={{ background: palette.surface }}>
        <input type="color" value={palette.surface.toLowerCase()} onChange={(e) => onChange({ ...spec, bg: e.target.value.toUpperCase() })} />
      </label>
      <button className={`toggle ${spec.bg === presetBg ? "is-on" : ""}`} onClick={() => onChange({ ...spec, bg: presetBg })} data-tip="팔레트 기본색">
        기본
      </button>
    </div>
  );

  /** − / + : 10% steps, snapped to whole tens (an old 105% goes to 110% / 100%) */
  function stepFont(dir: 1 | -1) {
    const now = Math.round(fontScale * 100);
    const next = (dir > 0 ? Math.floor(now / 10) + 1 : Math.ceil(now / 10) - 1) / 10;
    const v = Math.min(FONT_SCALE.max, Math.max(FONT_SCALE.min, next));
    onChange({ ...spec, fontScale: v === 1 ? undefined : v });
  }

  /** Back to the palette's own sheet: no picture, default color, opacity and corners */
  function resetBack() {
    ask({
      title: "배경 설정을 처음으로 되돌릴까요?",
      message: "배경 사진을 빼고 배경색·투명도·모서리를 기본으로 돌려요.",
      confirmLabel: "초기화",
      onConfirm: () =>
        onChange({ ...spec, image: undefined, imageVeil: undefined, imageTone: undefined, bg: presetBg, idle: undefined, radius: undefined }),
    });
  }

  /** Back to the default font, size, text color and outline */
  function resetText() {
    ask({
      title: "글자 설정을 처음으로 되돌릴까요?",
      message: "글꼴·글자 크기·글자색·테두리를 기본으로 돌려요.",
      confirmLabel: "초기화",
      onConfirm: () =>
        onChange({ ...spec, font: undefined, fontScale: undefined, textColor: undefined, outline: undefined, outlineColor: undefined }),
    });
  }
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
    // Nothing typed yet: a few suggestions (recommended fonts come first in the list)
    if (!q) return fonts.slice(0, 8);
    return fonts.filter((f) => f.family.toLowerCase().includes(q) || f.label.toLowerCase().includes(q)).slice(0, 40);
  }, [fonts, fontQuery]);
  const fontLabel = spec.font ? (fonts.find((f) => f.family === spec.font)?.label ?? spec.font) : "기본";
  const ref = useRef<HTMLDivElement>(null);
  const allSlotsRef = useRef(false);
  allSlotsRef.current = allSlots;
  const [name, setName] = useState("");
  const { msg: toast, show: setNotice } = useToast();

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

  function pickFont(family: string) {
    onChange({ ...spec, font: family });
    setFontQuery("");
    setFontOpen(false);
  }

  function setColor(i: number, hex: string) {
    const colors = [...spec.colors] as ThemeSpec["colors"];
    colors[i] = hex.toUpperCase();
    onChange({ style: spec.style, colors, ...lookOf(spec) });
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
        },
      });
    }
  }

  const slotRow = (s: ThemeSlot) => (
    <div key={s.id} className="slot">
      <Stripe colors={s.spec.colors} />
      <div className="slot-info">
        <RenameableName name={s.name} onRename={(n) => onRename(s.id, n)} />
        <div className="slot-meta">
          {styleName(s.spec.style)}
          {s.stickers?.length ? ` · 스티커 ${s.stickers.length}개` : ""}
        </div>
      </div>
      <button className="chip tip-left" onClick={() => onLoad(s.id)} data-tip="이 테마 불러오기">
        <Download size={13} /> 불러오기
      </button>
      <button className="chip tip-left" onClick={() => act(s.id, "overwrite")} data-tip="지금 테마로 덮어쓰기">
        <Save size={13} />
      </button>
      <button className="chip chip-danger tip-left" onClick={() => act(s.id, "delete")} data-tip="삭제">
        <Trash2 size={13} />
      </button>
    </div>
  );

  return (
    <div ref={ref} className="panel theme-panel" onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}>
      <div className="panel-title">꾸미기</div>

      <div className="theme-tabs" role="tablist">
        {THEME_TABS.map(([id, label]) => (
          <button key={id} role="tab" className={`theme-tab ${tab === id ? "is-on" : ""}`} onClick={() => pickTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "color" && (
        <>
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
                  s.id !== spec.style &&
                  onChange({ ...presetSpec(STYLE_PRESETS[s.id][0], s.id), font: spec.font, fontScale: spec.fontScale, ...imageLook(spec) })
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
                  onChange({
                    ...presetSpec(p, spec.style),
                    idle: spec.idle,
                    radius: spec.radius,
                    font: spec.font,
                    fontScale: spec.fontScale,
                    ...imageLook(spec),
                  })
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
        </div>
        <div className="theme-section">
          <div className="section-label">배경색 · 투명도 · 모서리</div>
          {bgRow}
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
          <label className="slider-row">
            <span>모서리</span>
            <input
              type="range"
              min={0}
              max={MAX_RADIUS}
              value={radius}
              onChange={(e) => onChange({ ...spec, radius: Number(e.target.value) })}
            />
            <span className="slider-val">{radius === 0 ? "네모" : `${radius}px`}</span>
          </label>
        </div>
        </>
      )}

      {tab === "back" && (
        <>
        <div className="theme-section">
          <div className="section-label">배경색</div>
          {bgRow}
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
                onClick={() => pickPreset(b.id, b.bg)}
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
        <button className="btn reset-btn" onClick={resetBack}>
          <RotateCcw size={13} /> 배경 설정 초기화
        </button>
        </>
      )}

      {tab === "text" && (
        <>
        <div className="theme-section">
          <div className="section-label">색 · 테두리</div>
          <div className="row">
            <span className="row-label">글자색</span>
            <label className="color-pick color-pick-sm" data-tip="글자색" style={{ background: palette.text }}>
              <input type="color" value={palette.text.toLowerCase()} onChange={(e) => onChange({ ...spec, textColor: e.target.value.toUpperCase() })} />
            </label>
            <button className={`toggle ${spec.textColor ? "" : "is-on"}`} onClick={() => onChange({ ...spec, textColor: undefined })} data-tip="잘 보이게 자동">
              자동
            </button>
          </div>
          <div className="row">
            <span className="row-label">글자 테두리</span>
            {([
              [undefined, "자동", "잘 보이게 자동"],
              ["on", "켜기", "늘 테두리"],
              ["off", "끄기", "테두리 없음"],
            ] as const).map(([v, label, tip]) => (
              <button
                key={label}
                className={`toggle ${spec.outline === v ? "is-on" : ""}`}
                onClick={() => onChange({ ...spec, outline: v })}
                data-tip={tip}
              >
                {label}
              </button>
            ))}
          </div>
          {spec.outline !== "off" && (
            <div className="row">
              <span className="row-label">테두리색</span>
              <label className="color-pick color-pick-sm" data-tip="테두리색" style={{ background: outlineNow }}>
                {/* Picking a color means wanting to see it: the outline turns on */}
                <input
                  type="color"
                  value={outlineNow.toLowerCase()}
                  onChange={(e) => onChange({ ...spec, outlineColor: e.target.value.toUpperCase(), outline: "on" })}
                />
              </label>
              <button
                className={`toggle ${spec.outlineColor ? "" : "is-on"}`}
                onClick={() => onChange({ ...spec, outlineColor: undefined })}
                data-tip="잘 보이게 자동"
              >
                자동
              </button>
            </div>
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
              onFocus={() => setFontOpen(true)}
              onBlur={() => setFontOpen(false)}
              onChange={(e) => setFontQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && fontMatches[0]) {
                  pickFont(fontMatches[0].family);
                  (e.target as HTMLInputElement).blur();
                } else if (e.key === "Escape" && (fontOpen || fontQuery)) {
                  e.stopPropagation();
                  setFontQuery("");
                  (e.target as HTMLInputElement).blur();
                }
              }}
            />
          </div>
          {(fontOpen || fontQuery.trim()) && (
            // Keep the field focused while choosing (pointerdown would blur it first)
            <div className="font-list font-drop" onPointerDown={(e) => e.preventDefault()}>
              {!fontQuery.trim() && <div className="font-drop-head">추천 글꼴 · 이름을 쳐서 찾기</div>}
              {fontMatches.length === 0 && <div className="panel-empty">찾는 글꼴이 없어요.</div>}
              {fontMatches.map((f) => (
                <button
                  key={f.family}
                  className={`font-item ${spec.font === f.family ? "is-on" : ""}`}
                  style={{ fontFamily: `"${f.family}"` }}
                  onClick={() => {
                    pickFont(f.family);
                    (document.activeElement as HTMLElement | null)?.blur();
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
          <div className="row size-row">
            <span className="row-label">글자 크기</span>
            <button className="icon-btn size-btn" onClick={() => stepFont(-1)} disabled={fontScale <= FONT_SCALE.min + 0.001} data-tip="작게">
              <Minus size={14} />
            </button>
            <span className="size-val">{Math.round(fontScale * 100)}%</span>
            <button className="icon-btn size-btn" onClick={() => stepFont(1)} disabled={fontScale >= FONT_SCALE.max - 0.001} data-tip="크게">
              <Plus size={14} />
            </button>
            <button
              className="icon-btn size-btn"
              onClick={() => onChange({ ...spec, fontScale: undefined })}
              disabled={fontScale === 1}
              data-tip="100%로"
            >
              <RotateCcw size={13} />
            </button>
          </div>
          </div>
        <button className="btn reset-btn" onClick={resetText}>
          <RotateCcw size={13} /> 글자 설정 초기화
        </button>
        </>
      )}

      {tab === "mine" && (
        <>
        <div className="theme-section">
          <div className="section-head">
            <span className="section-label">저장한 테마</span>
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

        </>
      )}

      <Toast msg={toast} />

      {allSlots && (
        <div className="overlay overlay-fixed" onPointerDown={() => setAllSlots(false)}>
          <div className="dialog slots-dialog" onPointerDown={(e) => e.stopPropagation()}>
            <div className="section-head">
              <span className="panel-title">테마 보관함 {slots.length}개</span>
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
