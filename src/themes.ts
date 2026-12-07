import type { Palette, ThemeSpec, ThemeStyle } from "./types";
import { contrast, ensureContrast, isDark, luminance, mix, toHsl } from "./lib/color";

export interface PalettePreset {
  id: string;
  name: string;
  colors: [string, string, string, string];
  text?: string;
  accent?: string;
}

/** Built-in palettes. The first one is the default look. */
export const PRESETS: PalettePreset[] = [
  { id: "berry", name: "기본", colors: ["#F29BB8", "#5FC7A8", "#8E98F2", "#F2B45C"], text: "#1E2A44", accent: "#E0567F" },
  { id: "paper", name: "종이", colors: ["#D99A55", "#5FA884", "#8F75CC", "#D97878"], text: "#4A3F35", accent: "#D97878" },
  { id: "blossom", name: "벚꽃", colors: ["#FFAFCC", "#FFC8DD", "#CDB4DB", "#A2D2FF"] },
  { id: "spring", name: "봄", colors: ["#B5EAD7", "#E2F0CB", "#FFDAC1", "#FF9AA2"] },
  { id: "mint", name: "민트", colors: ["#A8E6CF", "#DCEDC1", "#FFD3B6", "#FFAAA5"] },
  { id: "candy", name: "사탕", colors: ["#FF99C8", "#FCF6BD", "#D0F4DE", "#A9DEF9"] },
  { id: "lavender", name: "라벤더", colors: ["#957DAD", "#D291BC", "#E0BBE4", "#FEC8D8"] },
  { id: "sunset", name: "노을", colors: ["#F8B195", "#F67280", "#C06C84", "#6C5B7B"] },
  { id: "tangerine", name: "귤", colors: ["#FF7B54", "#FFB26B", "#FFD56F", "#939B62"] },
  { id: "ocean", name: "바다", colors: ["#0077B6", "#00B4D8", "#90E0EF", "#CAF0F8"] },
  { id: "retro", name: "레트로", colors: ["#264653", "#2A9D8F", "#E9C46A", "#F4A261"] },
  { id: "forest", name: "숲", colors: ["#283618", "#606C38", "#DDA15E", "#BC6C25"] },
  { id: "latte", name: "라떼", colors: ["#D4A373", "#CCD5AE", "#E9EDC9", "#FAEDCD"] },
  { id: "night", name: "밤하늘", colors: ["#22223B", "#4A4E69", "#9A8C98", "#C9ADA7"] },
  { id: "teal", name: "청록", colors: ["#00ADB5", "#393E46", "#FFD369", "#EEEEEE"] },
  { id: "mono", name: "흑백", colors: ["#3D3D3D", "#7A7A7A", "#B5B5B5", "#E0E0E0"] },
];

const PAPER_BASE = "#FBF7F0";
const WHITE = "#FFFFFF";

export function presetSpec(p: PalettePreset, style: ThemeStyle): ThemeSpec {
  return { style, colors: [...p.colors], text: p.text, accent: p.accent, presetId: p.id };
}

export const DEFAULT_THEME: ThemeSpec = presetSpec(PRESETS[0], "glass");
export const PAPER_THEME: ThemeSpec = presetSpec(PRESETS[1], "paper");

/**
 * Turn four picked colors into everything the UI needs, keeping text readable:
 * - surface: the custom background if set, else white (glass) or warm paper tinted by the lightest color
 * - text: the darkest color (lightest on a dark background), pushed until contrast ≥ 7 on the surface
 * - sub: text faded toward the surface, but still ≥ 4 contrast
 * - accent: the most vivid color, pushed until ≥ 3 on the surface; onAccent = white or dark for labels on it
 * - blocks: the four colors; ones too close to the surface are pushed a little
 * Hand-tuned preset text/accent only apply on the derived background.
 */
export function resolvePalette(spec: ThemeSpec): Palette {
  const cols = spec.colors;
  const byLum = [...cols].sort((a, b) => luminance(a) - luminance(b));
  const lightest = byLum[3];
  const darkest = byLum[0];

  const surface = spec.bg ?? (spec.style === "paper" ? mix(lightest, PAPER_BASE, 0.1) : mix(lightest, WHITE, 0.05));
  const hints = !spec.bg;
  const dark = isDark(surface);
  const text = (hints && spec.text) || ensureContrast(dark ? lightest : darkest, surface, 7, 0.45);

  let sub = text;
  for (let t = 0.4; t >= 0; t -= 0.05) {
    const c = mix(surface, text, t);
    if (contrast(c, surface) >= 4) {
      sub = c;
      break;
    }
  }

  const vivid = [...cols].sort((a, b) => score(b) - score(a))[0];
  const accent = (hints && spec.accent) || ensureContrast(vivid, dark ? surface : WHITE, 3);
  const onAccent = contrast(WHITE, accent) >= 3 ? WHITE : "#1A1A1A";

  const blocks = cols.map((c) => (contrast(c, surface) < 1.5 ? ensureContrast(c, surface, 1.5) : c)) as Palette["blocks"];

  return { text, sub, accent, surface, blocks, onAccent };
}

/** Background opacity while idle on the desktop, per style, when the theme doesn't set one. */
export const DEFAULT_IDLE: Record<ThemeStyle, number> = { glass: 0.55, paper: 0.85 };
/** Corner radius per style, when the theme doesn't set one. */
export const DEFAULT_RADIUS: Record<ThemeStyle, number> = { glass: 12, paper: 14 };

const BASE_FONT = '"Pretendard", "Segoe UI Variable", "Segoe UI", "Malgun Gothic", sans-serif';

/** How good a color is as a highlight: saturated, not too light or dark. */
function score(hex: string) {
  const [, s, l] = toHsl(hex);
  return s * (1 - Math.abs(l - 0.55) * 1.4);
}

/** Push a theme into CSS variables on <html>. Styles live in App.css keyed by data-style. */
export function applyTheme(spec: ThemeSpec) {
  const root = document.documentElement;
  const p = resolvePalette(spec);
  const set = (k: string, v: string) => root.style.setProperty(k, v);
  root.dataset.style = spec.style;
  root.dataset.dark = isDark(p.surface) ? "1" : "0";
  set("--c-text", p.text);
  set("--c-sub", p.sub);
  set("--c-accent", p.accent);
  set("--c-on-accent", p.onAccent);
  set("--c-surface", p.surface);
  p.blocks.forEach((c, i) => set(`--b${i}`, c));
  set("--idle", `${Math.round((spec.idle ?? DEFAULT_IDLE[spec.style]) * 100)}%`);
  set("--radius", `${spec.radius ?? DEFAULT_RADIUS[spec.style]}px`);
  set("--font", spec.font ? `"${spec.font}", ${BASE_FONT}` : BASE_FONT);
}
