/** Small color helpers: hex parsing, HSL, WCAG contrast, and palette input parsing. */

export type RGB = [number, number, number];

export const HEX_RE = /^#[0-9a-f]{6}$/i;

export function normHex(h: string): string {
  let s = h.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split("").map((c) => c + c).join("");
  return `#${s.toUpperCase()}`;
}

export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  return "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Mix a into b; t = share of a (0..1). */
export function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([0, 1, 2].map((i) => x[i] * t + y[i] * (1 - t)) as RGB);
}

export function luminance(hex: string): number {
  const c = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** h 0..360, s 0..1, l 0..1 */
export function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function fromHsl(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex([f(0) * 255, f(8) * 255, f(4) * 255]);
}

/** Lower the lightness (keeping hue) until `color` reaches `min` contrast against `bg`. */
export function darkenUntil(color: string, bg: string, min: number, maxSat = 1): string {
  let [h, s, l] = toHsl(color);
  s = Math.min(s, maxSat);
  let c = fromHsl(h, s, l);
  while (contrast(c, bg) < min && l > 0) {
    l = Math.max(0, l - 0.02);
    c = fromHsl(h, s, l);
  }
  return c;
}

/**
 * Move the lightness (keeping hue) away from the background until `color` reaches `min` contrast:
 * darker on light backgrounds, lighter on dark ones.
 */
export function ensureContrast(color: string, bg: string, min: number, maxSat = 1): string {
  const lighten = luminance(bg) < 0.18;
  let [h, s, l] = toHsl(color);
  s = Math.min(s, maxSat);
  let c = fromHsl(h, s, l);
  while (contrast(c, bg) < min && l > 0 && l < 1) {
    l = lighten ? Math.min(1, l + 0.02) : Math.max(0, l - 0.02);
    c = fromHsl(h, s, l);
  }
  return c;
}

export const isDark = (hex: string) => luminance(hex) < 0.18;

/**
 * Pull hex colors out of whatever the user pasted:
 * a Colorhunt link (colorhunt.co/palette/222831393e4600adb5eeeeee), or codes like "#F8B195, F67280".
 * Returns null unless exactly 4 colors can be found.
 */
export function parsePaletteInput(text: string): string[] | null {
  const hunt = text.match(/palette\/([0-9a-f]{24})\b/i);
  if (hunt) return hunt[1].match(/.{6}/g)!.map(normHex);
  const codes = text.match(/#?\b[0-9a-f]{6}\b/gi);
  if (!codes || codes.length !== 4) return null;
  return codes.map(normHex);
}
