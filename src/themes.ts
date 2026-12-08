import type { Palette, ThemeSpec, ThemeStyle } from "./types";
import { contrast, ensureContrast, isDark, luminance, mix, toHsl } from "./lib/color";

export interface PalettePreset {
  id: string;
  name: string;
  colors: [string, string, string, string];
  /** Sheet / glass color; unset = derived from the colors */
  bg?: string;
  text?: string;
  accent?: string;
}

export interface StyleInfo {
  id: ThemeStyle;
  name: string;
  /** Hover description in the theme panel */
  tip: string;
}

export const STYLES: StyleInfo[] = [
  // id "paper" is the plain style, named 기본 since 7.26 (the id stays so saved themes keep working)
  { id: "paper", name: "기본", tip: "깔끔한 단색 바탕과 또렷한 글자" },
  { id: "glass", name: "유리", tip: "비치는 유리판과 가는 선" },
  { id: "diary", name: "노트", tip: "줄노트와 포스트잇 블록" },
  { id: "pop", name: "팝", tip: "선명한 색 블록과 굵은 테두리" },
];

/**
 * Palettes per style: what reads well on see-through glass is not what suits paper or pop.
 * The first palette of each style is its default (picked when switching to the style).
 */
export const STYLE_PRESETS: Record<ThemeStyle, PalettePreset[]> = {
  glass: [
    { id: "berry", name: "기본", colors: ["#F29BB8", "#5FC7A8", "#8E98F2", "#F2B45C"], text: "#141B2E", accent: "#D63F6C" },
    { id: "ocean", name: "바다", colors: ["#0077B6", "#00B4D8", "#90E0EF", "#CAF0F8"] },
    { id: "teal", name: "청록", colors: ["#00ADB5", "#393E46", "#FFD369", "#EEEEEE"] },
    { id: "sunset", name: "노을", colors: ["#F8B195", "#F67280", "#C06C84", "#6C5B7B"] },
    { id: "lavender", name: "라벤더", colors: ["#957DAD", "#D291BC", "#E0BBE4", "#FEC8D8"] },
    { id: "mono", name: "흑백", colors: ["#3D3D3D", "#7A7A7A", "#B5B5B5", "#E0E0E0"] },
    { id: "midnight", name: "심야", colors: ["#7AA2F7", "#9ECE6A", "#E0AF68", "#BB9AF7"], bg: "#1B1D24" },
    { id: "graphite", name: "흑연", colors: ["#E6E6E6", "#5EEAD4", "#F472B6", "#FACC15"], bg: "#24262B" },
  ],
  paper: [
    { id: "paper-white", name: "화이트", colors: ["#4C6EF5", "#12B886", "#FA5252", "#FAB005"], bg: "#FFFFFF", accent: "#3B5BDB" },
    { id: "paper", name: "크림", colors: ["#D99A55", "#5FA884", "#8F75CC", "#D97878"], bg: "#FBF7F0" },
    { id: "paper-gray", name: "그레이", colors: ["#5C7CFA", "#20C997", "#FF922B", "#845EF7"], bg: "#F3F4F6", accent: "#4263EB" },
    { id: "paper-sky", name: "하늘", colors: ["#1C7ED6", "#7048E8", "#F76707", "#0CA678"], bg: "#EEF4FB" },
    { id: "paper-mint", name: "민트", colors: ["#2B8A3E", "#1098AD", "#E8590C", "#AE3EC9"], bg: "#EEF7F2" },
    { id: "paper-pink", name: "분홍", colors: ["#D6336C", "#7950F2", "#F59F00", "#0CA678"], bg: "#FDF0F3" },
    { id: "paper-forest", name: "숲", colors: ["#283618", "#606C38", "#DDA15E", "#BC6C25"], bg: "#F2F3EA" },
    { id: "paper-ink", name: "다크", colors: ["#74C0FC", "#63E6BE", "#FFA8A8", "#FFE066"], bg: "#22252B" },
  ],
  // Colors are the sticky notes' colors; bg is the page, accent the pen's ink
  diary: [
    { id: "diary", name: "다이어리", colors: ["#FFE066", "#FFA8A8", "#A5D8FF", "#B2F2BB"], bg: "#FDFBF4", text: "#2B2B33", accent: "#3F63A8" },
    { id: "diary-kraft", name: "크라프트", colors: ["#E9C46A", "#F4A261", "#90BE6D", "#A2D2FF"], bg: "#EFE4CF", accent: "#8B5E34" },
    { id: "diary-blossom", name: "벚꽃", colors: ["#FFC8DD", "#FFAFCC", "#CDB4DB", "#BDE0FE"], bg: "#FFF9FB", accent: "#C2185B" },
    { id: "diary-pencil", name: "연필", colors: ["#E9ECEF", "#FFD6A5", "#CAFFBF", "#BDB2FF"], bg: "#FAFAF7", accent: "#4A4A4A" },
    { id: "diary-mint", name: "민트 노트", colors: ["#C7F9CC", "#FFF3B0", "#9BF6FF", "#FFD6E0"], bg: "#F6FBF7", accent: "#2D6A4F" },
    { id: "diary-vintage", name: "빈티지", colors: ["#E6CCB2", "#DDB892", "#B7B7A4", "#F2E8CF"], bg: "#F5EFE6", accent: "#7F5539" },
  ],
  pop: [
    { id: "pop", name: "팝", colors: ["#FF5C8A", "#FFC93C", "#3EC1D3", "#7A5CFA"], bg: "#FFFFFF", text: "#1A1530", accent: "#E8386D" },
    { id: "pop-retro", name: "레트로", colors: ["#264653", "#2A9D8F", "#E9C46A", "#F4A261"], bg: "#FFF8EC" },
    { id: "pop-candy", name: "사탕", colors: ["#FF7AB6", "#FFD23F", "#3BCEAC", "#5E60CE"], bg: "#FFFDF7" },
    { id: "pop-tangerine", name: "귤", colors: ["#FF7B54", "#FFB26B", "#FFD56F", "#939B62"], bg: "#FFFFFF" },
    { id: "pop-sea", name: "바다", colors: ["#0077B6", "#00B4D8", "#FFB703", "#FB8500"], bg: "#FFFFFF" },
    { id: "pop-black", name: "블랙", colors: ["#FF6B6B", "#FFD93D", "#6BCB77", "#4D96FF"], bg: "#17171C" },
  ],
};

/** Every palette, for looking one up by id. */
export const PRESETS: PalettePreset[] = Object.values(STYLE_PRESETS).flat();

const PAPER_BASE = "#FBF7F0";
const WHITE = "#FFFFFF";
const INK = "#0A0A0C";

/** A palette applied to a style. Keeps nothing else: callers add font etc. */
export function presetSpec(p: PalettePreset, style: ThemeStyle): ThemeSpec {
  return { style, colors: [...p.colors], bg: p.bg, text: p.text, accent: p.accent, presetId: p.id };
}

/** First run (7.27: "기본" style; was glass) */
export const DEFAULT_THEME: ThemeSpec = presetSpec(STYLE_PRESETS.paper[0], "paper");
/** What old saves (v3) without a paper theme meant: glass */
export const GLASS_THEME: ThemeSpec = presetSpec(STYLE_PRESETS.glass[0], "glass");
export const PAPER_THEME: ThemeSpec = presetSpec(STYLE_PRESETS.paper[1], "paper");

/**
 * Contrast targets per style (WCAG: text ≥ 4.5, UI parts like check circles ≥ 3 — every style must meet these).
 * - text / sub: main and secondary text. Glass sits over any wallpaper, so it asks for more.
 * - ink: colored check circles and block lines against what they sit on. Grays always get 3.5;
 *   this is the floor for colored ones. 노트 (pastel notes on pale paper) needs the full 3 (12-08:
 *   its pastel circles vanished); the others keep 1.4 so yellow stays yellow (7.22 decision).
 */
const CONTRAST: Record<ThemeStyle, { text: number; sub: number; ink: number }> = {
  glass: { text: 15, sub: 8, ink: 1.4 },
  paper: { text: 13, sub: 7, ink: 1.4 },
  diary: { text: 13, sub: 7, ink: 3 },
  pop: { text: 9, sub: 4.5, ink: 1.4 },
};
/** The accent is also text (today's date, links), so it gets the text minimum */
const ACCENT_CONTRAST = 4.5;
/** 노트 sticky notes: the block color mixed into this paper (App.css `:root[data-style="diary"] .block`) */
export const NOTE_PAPER = "#FFFDF4";
const NOTE_MIX = 0.62;

/**
 * Turn four picked colors into everything the UI needs, keeping text readable:
 * - surface: the custom background if set, else white (glass) or warm paper tinted by the lightest color
 * - text: the darkest color (lightest on a dark background), pushed until contrast ≥ 7 on the surface
 * - sub: text faded toward the surface, but still ≥ 4 contrast
 * - accent: the most vivid color, pushed until ≥ 3 on the surface; onAccent = white or dark for labels on it
 * - blocks: the four colors; ones too close to the surface are pushed a little
 * Hand-tuned preset text/accent only apply on the derived background.
 */
export function resolvePalette(spec: ThemeSpec, under?: Under): Palette {
  const cols = spec.colors;
  const byLum = [...cols].sort((a, b) => luminance(a) - luminance(b));
  const lightest = byLum[3];
  const darkest = byLum[0];

  const surface = spec.bg ?? (spec.style === "glass" ? mix(lightest, WHITE, 0.05) : mix(lightest, PAPER_BASE, 0.1));
  // Hand-tuned preset colors only fit the background they were tuned on.
  const preset = PRESETS.find((p) => p.id === spec.presetId);
  const hints = (spec.bg ?? undefined) === preset?.bg;
  const need = CONTRAST[spec.style];

  // What the widget's own text actually sits on: the sheet color, or a photo seen through the sheet-color veil.
  const veil = spec.imageVeil ?? DEFAULT_VEIL;
  // With a see-through sheet and no picture, `under` is what is really on screen behind the widget (measured).
  const backdrop = spec.image && spec.imageTone ? mix(surface, spec.imageTone, veil) : (under?.tone ?? surface);

  /** Readable text for a background: the palette's darkest (or lightest) color pushed to the style's contrast */
  const autoText = (bg: string) => {
    if (hints && spec.text && contrast(spec.text, bg) >= need.text) return spec.text;
    const c = ensureContrast(isDark(bg) ? lightest : darkest, bg, need.text, 0.45);
    // Unreachable target (mid-tone background): plain white or black, whichever reads better
    if (contrast(c, bg) >= need.text) return c;
    const best = contrast(WHITE, bg) >= contrast(INK, bg) ? WHITE : INK;
    return contrast(best, bg) > contrast(c, bg) ? best : c;
  };
  /** Secondary text: faded toward the background. Auto colors keep ≥ need.sub; a picked color is just softened. */
  const subOf = (text: string, bg: string, picked: boolean) => {
    if (picked) return mix(text, bg, 0.68);
    for (let t = 0.4; t >= 0; t -= 0.05) {
      const c = mix(bg, text, t);
      if (contrast(c, bg) >= need.sub) return c;
    }
    return text;
  };
  /** A picked color where it reads (≥ 4.5), else automatic */
  const pickedOr = (bg: string) => (spec.textColor && contrast(spec.textColor, bg) >= 4.5 ? spec.textColor : undefined);

  // On the widget: the user's color as is, else automatic against the backdrop
  const text = spec.textColor ?? autoText(backdrop);
  const sub = subOf(text, backdrop, !!spec.textColor);
  // Popups (panels, dialogs, menus, fields, tooltips) are solid sheet color
  const popPicked = pickedOr(surface);
  const popText = popPicked ?? autoText(surface);
  const popSub = subOf(popText, surface, !!popPicked);
  // Notes keep their own colors (shadow and glue strip set them apart); other styles push colors off the sheet
  const blocks = cols.map((c) =>
    spec.style !== "diary" && contrast(c, surface) < 1.5 ? ensureContrast(c, surface, 1.5) : c,
  ) as Palette["blocks"];
  // Inside blocks: glass blocks are a sheet-color film over the backdrop; paper blocks are close to the sheet;
  // 노트 blocks are the note colors, so text is fitted to the darkest note
  const blockBg =
    spec.style === "glass"
      ? mix(surface, backdrop, 0.62)
      : spec.style === "diary"
        ? blocks.map((c) => mix(c, NOTE_PAPER, NOTE_MIX)).sort((a, b) => luminance(a) - luminance(b))[0]
        : surface;
  const blockPicked = pickedOr(blockBg);
  const blockText = blockPicked ?? (contrast(text, blockBg) >= need.text ? text : autoText(blockBg));
  const blockSub = subOf(blockText, blockBg, !!blockPicked);

  // The most vivid color once it reads as text: a yellow darkened to brown loses to a blue that barely changed
  const readable = (c: string) => ensureContrast(c, surface, ACCENT_CONTRAST);
  const accent = hints && spec.accent ? readable(spec.accent) : cols.map(readable).sort((a, b) => score(b) - score(a))[0];
  const onAccent = contrast(WHITE, accent) >= 3 ? WHITE : "#1A1A1A";

  // A gray has only its lightness to stand out with; a vivid color reads by hue at a lower contrast,
  // and keeps its look (yellow stays yellow) unless it nearly matches the background.
  const inkOn = (bg: string) =>
    blocks.map((c) => {
      const min = toHsl(c)[1] < 0.3 ? 3.5 : need.ink;
      return contrast(c, bg) < min ? ensureContrast(c, bg, min) : c;
    }) as Palette["blocks"];
  const listInk = inkOn(backdrop);
  const blockInk = inkOn(blockBg);

  // A mid-tone backdrop (e.g. a gray-ish photo) caps contrast near 4.6 for any color:
  // then the widget text gets an outline in the opposite tone.
  // (A color the user picked only gets one when it really doesn't read, below 4.5.)
  // A busy desktop behind (light and dark patches) also gets the outline: one color can't read on both.
  // Outline color from the palette (7.23): its darkest color under light text, its lightest under dark text,
  // pushed until it stands apart from the text
  const outlineColor = spec.outlineColor ?? ensureContrast(isDark(text) ? lightest : darkest, text, 4.5);
  const needed = contrast(text, backdrop) < (spec.textColor ? 4.5 : 7) || (under?.busy && !spec.image);
  const halo = spec.outline === "off" ? null : spec.outline === "on" || needed ? outlineColor : null;

  return { text, sub, accent, surface, blocks, listInk, blockInk, onAccent, backdrop, popText, popSub, blockText, blockSub, halo };
}

/** Background opacity per style when the theme doesn't set one. Glass starts at 30% (7.26; was fully clear). */
export const DEFAULT_IDLE: Record<ThemeStyle, number> = { glass: 0.3, paper: 1, diary: 1, pop: 1 };
/** The opacity in use (the user can change it in every style). */
export const opacityOf = (spec: ThemeSpec) => spec.idle ?? DEFAULT_IDLE[spec.style];
/** Sheet color over a background picture, so text stays readable */
export const DEFAULT_VEIL = 0.3;
/** Default corner radius (px) per style. Glass and 노트 (7.27) default to square corners. */
export const DEFAULT_RADIUS: Record<ThemeStyle, number> = { glass: 0, paper: 16, diary: 0, pop: 16 };
/** Largest corner radius on the slider */
export const MAX_RADIUS = 40;
/** Corner radius in px (the slider's value) */
export const radiusOf = (spec: ThemeSpec) => spec.radius ?? DEFAULT_RADIUS[spec.style];
/** Text size range (1 = normal); the − / + buttons step 10% (7.27) */
export const FONT_SCALE = { min: 0.8, max: 1.5, step: 0.1 };
export const fontScaleOf = (spec: ThemeSpec) => spec.fontScale ?? 1;
/** The zoom of the widget's bars and content right now (screen px = CSS px × zoom inside them) */
export const uiZoom = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--zoom")) || 1;

/** What is measured behind a see-through widget (App samples the screen): average color, and whether it is patchy */
export interface Under {
  tone: string;
  busy: boolean;
}

const BASE_FONT = '"Pretendard", "Segoe UI Variable", "Segoe UI", "Malgun Gothic", sans-serif';

/** How good a color is as a highlight: saturated, not too light or dark. */
function score(hex: string) {
  const [, s, l] = toHsl(hex);
  return s * (1 - Math.abs(l - 0.55) * 1.4);
}

/** Push a theme into CSS variables on <html>. Styles live in App.css keyed by data-style. */
export function applyTheme(spec: ThemeSpec, under?: Under) {
  const root = document.documentElement;
  const p = resolvePalette(spec, under);
  const set = (k: string, v: string) => root.style.setProperty(k, v);
  root.dataset.style = spec.style;
  root.dataset.dark = isDark(p.surface) ? "1" : "0";
  set("--c-text", p.text);
  set("--c-sub", p.sub);
  set("--c-accent", p.accent);
  set("--c-on-accent", p.onAccent);
  set("--c-surface", p.surface);
  // Soft glow behind text on a see-through widget: the opposite tone of the text
  set("--halo", p.halo ?? (isDark(p.text) ? mix(p.surface, WHITE, 0.6) : mix(p.surface, INK, 0.6)));
  set("--outline", p.halo ?? p.backdrop);
  root.dataset.halo = p.halo ? "1" : "0";
  // "off": no outline and no soft glow either
  root.dataset.outline = spec.outline ?? "auto";
  set("--pop-text", p.popText);
  set("--pop-sub", p.popSub);
  set("--block-text", p.blockText);
  set("--block-sub", p.blockSub);
  p.blocks.forEach((c, i) => {
    set(`--b${i}`, c);
    // Text on a solid block of this color (pop style)
    set(`--b${i}-on`, contrast("#FFFFFF", c) >= 4.5 ? "#FFFFFF" : "#16161A");
  });
  // Lines and check circles: on the list (widget backdrop) and inside blocks, with the check mark's color
  const ink = (name: string, list: string[]) =>
    list.forEach((c, i) => {
      set(`--b${i}-${name}`, c);
      set(`--b${i}-${name}-on`, contrast("#FFFFFF", c) >= contrast("#16161A", c) ? "#FFFFFF" : "#16161A");
    });
  ink("w", p.listInk);
  ink("k", p.blockInk);
  // 1% floor: a fully clear window could let clicks on empty areas fall through to the desktop
  set("--idle", `${Math.max(1, Math.round(opacityOf(spec) * 100))}%`);
  const r = radiusOf(spec);
  root.dataset.sharp = r <= 2 ? "1" : "0";
  set("--radius", `${r}px`);
  // Buttons, fields and blocks follow the window's corners, a little tighter (0 = fully square)
  set("--ctl-radius", `${r === 0 ? 0 : Math.round(Math.min(15, Math.max(2, r * 0.55)))}px`);
  set("--block-r", `${r === 0 ? 0 : Math.round(Math.min(10, Math.max(2, r * 0.4)))}px`);
  // Text size: the widget's bars and content are zoomed as a whole (icons, padding and all, so nothing gets
  // cut off); popups only scale their text (--fs), since they are placed at mouse / screen coordinates.
  set("--fs", String(fontScaleOf(spec)));
  set("--zoom", String(fontScaleOf(spec)));
  set("--font", spec.font ? `"${spec.font}", ${BASE_FONT}` : BASE_FONT);
  set("--veil", `${Math.round((spec.imageVeil ?? DEFAULT_VEIL) * 100)}%`);
}
