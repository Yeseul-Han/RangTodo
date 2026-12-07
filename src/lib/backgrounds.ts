import { useEffect, useState } from "react";
import { readStickerUrl } from "./storage";
import { rgbToHex } from "./color";
import hubbleStars from "../assets/backgrounds/hubble-stars.jpg";

/**
 * Background pictures behind the widget. Built-in ones are painted on a canvas at runtime
 * (no image files shipped); the user's own pictures are saved like stickers (stickers folder).
 * ThemeSpec.image is "preset:<id>" or a file name in the stickers folder.
 */
export interface BackgroundPreset {
  id: string;
  name: string;
  /** Sheet color that suits the picture (text contrast is computed against it) */
  bg: string;
  /** A real photo shipped with the app (src/assets/backgrounds) ... */
  src?: string;
  /** ... and its credit line, which must stay visible while it is used (CC BY 4.0) */
  credit?: string;
  /** ... or a picture painted at runtime */
  paint?: (c: CanvasRenderingContext2D, w: number, h: number, rnd: () => number) => void;
}

const W = 1600;
const H = 1000;

/** Small seeded random, so a preset looks the same every time */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function vertical(c: CanvasRenderingContext2D, w: number, h: number, stops: [number, string][]) {
  const g = c.createLinearGradient(0, 0, 0, h);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}

function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, "transparent");
  c.globalAlpha = alpha;
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
  c.globalAlpha = 1;
}

/** Stars: many faint, a few bright with a halo. `band` packs extra stars along a diagonal (Milky Way). */
function stars(c: CanvasRenderingContext2D, w: number, h: number, rnd: () => number, n: number, band = 0, maxY = h) {
  for (let i = 0; i < n; i++) {
    let x = rnd() * w;
    let y = rnd() * maxY;
    if (band && rnd() < band) {
      // Near the line from bottom-left to top-right, gaussian-ish spread
      const t = rnd();
      const off = (rnd() + rnd() + rnd() - 1.5) * h * 0.16;
      x = t * w;
      y = h * 0.95 - t * h * 0.85 + off;
    }
    const b = rnd();
    const r = b > 0.995 ? 1.8 : b > 0.97 ? 1.2 : b > 0.85 ? 0.8 : 0.5;
    const tint = rnd();
    const col = tint < 0.15 ? "#BFD4FF" : tint > 0.9 ? "#FFE3C2" : "#FFFFFF";
    c.globalAlpha = 0.35 + b * 0.65;
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    if (r >= 1.2) glow(c, x, y, r * 6, col, 0.25);
  }
  c.globalAlpha = 1;
}

/** Soft clouds of color along the Milky Way band */
function nebula(c: CanvasRenderingContext2D, w: number, h: number, rnd: () => number, colors: string[], n: number, alpha: number) {
  c.globalCompositeOperation = "screen";
  for (let i = 0; i < n; i++) {
    const t = rnd();
    const x = t * w;
    const y = h * 0.95 - t * h * 0.85 + (rnd() - 0.5) * h * 0.25;
    glow(c, x, y, 60 + rnd() * 180, colors[Math.floor(rnd() * colors.length)], alpha * (0.4 + rnd() * 0.6));
  }
  c.globalCompositeOperation = "source-over";
}

function hills(c: CanvasRenderingContext2D, w: number, h: number, rnd: () => number, base: number, amp: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, h);
  let y = base;
  for (let x = 0; x <= w; x += 20) {
    y += (rnd() - 0.5) * amp;
    y = Math.max(base - amp * 3, Math.min(base + amp * 3, y));
    c.lineTo(x, y);
  }
  c.lineTo(w, h);
  c.closePath();
  c.fill();
}

export const BG_PRESETS: BackgroundPreset[] = [
  {
    // https://esahubble.org/images/potw1624a/ — 1920x1200 wallpaper, resized to 1600x1000. CC BY 4.0
    id: "hubble-stars",
    name: "별 (허블 사진)",
    bg: "#0C0B12",
    src: hubbleStars,
    credit: "ESA/Hubble & NASA",
  },
  {
    id: "night",
    name: "밤하늘",
    bg: "#0B1022",
    paint: (c, w, h, rnd) => {
      vertical(c, w, h, [
        [0, "#02040B"],
        [0.6, "#0A1230"],
        [1, "#1A2550"],
      ]);
      stars(c, w, h, rnd, 2600, 0.25);
    },
  },
  {
    id: "galaxy",
    name: "은하수",
    bg: "#0D0B1E",
    paint: (c, w, h, rnd) => {
      vertical(c, w, h, [
        [0, "#03020A"],
        [1, "#0E0A24"],
      ]);
      nebula(c, w, h, rnd, ["#5B3FA8", "#2B5CB8", "#B0507A", "#C98A4B"], 90, 0.22);
      stars(c, w, h, rnd, 4200, 0.55);
      hills(c, w, h, rnd, h * 0.9, 6, "#020205");
    },
  },
  {
    id: "aurora",
    name: "오로라",
    bg: "#071A1F",
    paint: (c, w, h, rnd) => {
      vertical(c, w, h, [
        [0, "#020812"],
        [1, "#06222A"],
      ]);
      stars(c, w, h, rnd, 1400, 0, h * 0.7);
      c.globalCompositeOperation = "screen";
      for (let i = 0; i < 260; i++) {
        const x = (i / 260) * w;
        const top = h * (0.12 + 0.12 * Math.sin(i / 23) + 0.05 * Math.sin(i / 7));
        const len = h * (0.25 + 0.2 * rnd());
        const g = c.createLinearGradient(0, top, 0, top + len);
        const col = rnd() < 0.2 ? "122,90,255" : "60,255,170";
        g.addColorStop(0, `rgba(${col},0)`);
        g.addColorStop(0.7, `rgba(${col},0.10)`);
        g.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = g;
        c.fillRect(x, top, w / 200, len);
      }
      c.globalCompositeOperation = "source-over";
      hills(c, w, h, rnd, h * 0.86, 10, "#01080A");
    },
  },
  {
    id: "dusk",
    name: "노을",
    bg: "#3A2140",
    paint: (c, w, h, rnd) => {
      vertical(c, w, h, [
        [0, "#2B1B48"],
        [0.45, "#A8456B"],
        [0.75, "#F08A5D"],
        [1, "#FFC48A"],
      ]);
      glow(c, w * 0.62, h * 0.8, h * 0.5, "#FFE2A8", 0.7);
      stars(c, w, h, rnd, 160, 0, h * 0.3);
      hills(c, w, h, rnd, h * 0.84, 12, "#3B2140");
      hills(c, w, h, rnd, h * 0.92, 8, "#1E1027");
    },
  },
  {
    id: "mist",
    name: "새벽 안개",
    bg: "#EEF1F6",
    paint: (c, w, h, rnd) => {
      vertical(c, w, h, [
        [0, "#C9D6EA"],
        [0.6, "#F3E6EC"],
        [1, "#FBF4EE"],
      ]);
      glow(c, w * 0.3, h * 0.55, h * 0.45, "#FFFFFF", 0.6);
      hills(c, w, h, rnd, h * 0.66, 10, "rgba(150,160,190,0.35)");
      hills(c, w, h, rnd, h * 0.76, 10, "rgba(120,130,165,0.35)");
      hills(c, w, h, rnd, h * 0.88, 8, "rgba(95,105,140,0.4)");
    },
  },
];

const presetCache = new Map<string, Promise<string>>();

/** Object URL of a built-in picture, painted once per session. */
export function presetImageUrl(id: string): Promise<string> {
  let p = presetCache.get(id);
  if (!p) {
    p = new Promise<string>((resolve, reject) => {
      const preset = BG_PRESETS.find((b) => b.id === id);
      if (preset?.src) return resolve(preset.src);
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!preset?.paint || !ctx) return reject(new Error(`no background ${id}`));
      preset.paint(ctx, W, H, seeded(id.length * 7919 + id.charCodeAt(0)));
      canvas.toBlob((b) => (b ? resolve(URL.createObjectURL(b)) : reject(new Error("toBlob failed"))), "image/jpeg", 0.9);
    });
    presetCache.set(id, p);
  }
  return p;
}

export const isPresetImage = (image: string) => image.startsWith("preset:");

/** URL for ThemeSpec.image (built-in or a saved file), or null while loading / when unset. */
export function imageUrl(image: string): Promise<string> {
  return isPresetImage(image) ? presetImageUrl(image.slice(7)) : readStickerUrl(image);
}

export function useImageUrl(image: string | undefined): string | null {
  const [url, setUrl] = useState<{ image: string; url: string } | null>(null);
  useEffect(() => {
    if (!image) return;
    let alive = true;
    imageUrl(image)
      .then((u) => alive && setUrl({ image, url: u }))
      .catch((e) => console.error("background load failed", image, e));
    return () => {
      alive = false;
    };
  }, [image]);
  return image && url?.image === image ? url.url : null;
}

/** Average color of a picture: the sheet color for the user's own photo, so text contrast fits it. */
export async function averageColor(url: string): Promise<string> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, 24, 24);
  const d = ctx.getImageData(0, 0, 24, 24).data;
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < d.length; i += 4) {
    r += d[i];
    g += d[i + 1];
    b += d[i + 2];
  }
  const n = d.length / 4;
  return rgbToHex([Math.round(r / n), Math.round(g / n), Math.round(b / n)]);
}
