import { useEffect, useState } from "react";
import { readStickerUrl } from "./storage";
import { rgbToHex } from "./color";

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

/** The same color, fully transparent */
function clearOf(color: string) {
  if (color.startsWith("#")) {
    const n = parseInt(color.slice(1, 7), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},0)`;
  }
  return color.replace(/rgba?\(([^,]+),([^,]+),([^,)]+).*\)/, "rgba($1,$2,$3,0)");
}

function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  // Fade to the same color at alpha 0 ("transparent" is black, which leaves a grey ring on light pictures)
  g.addColorStop(1, clearOf(color));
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

/** Puffy cloud: a cluster of soft white blobs, flatter at the bottom */
function cloud(c: CanvasRenderingContext2D, rnd: () => number, x: number, y: number, size: number, alpha: number) {
  for (let i = 0; i < 26; i++) {
    const dx = (rnd() - 0.5) * size * 2.2;
    const dy = -Math.abs(rnd() - 0.5) * size * 0.9 * (1 - Math.abs(dx) / (size * 1.4));
    const r = size * (0.35 + rnd() * 0.45);
    glow(c, x + dx, y + dy, r, "#FFFFFF", alpha);
  }
  // soft grey-blue underside
  glow(c, x, y + size * 0.25, size * 1.1, "rgba(150,175,215,0.5)", alpha * 0.35);
}

/** A wavy line of sea foam across the picture */
function foam(c: CanvasRenderingContext2D, w: number, rnd: () => number, y: number, amp: number, width: number, alpha: number) {
  const phase = rnd() * Math.PI * 2;
  const f1 = 0.004 + rnd() * 0.004;
  c.strokeStyle = `rgba(255,255,255,${alpha})`;
  c.lineWidth = width;
  c.lineCap = "round";
  c.beginPath();
  for (let x = -10; x <= w + 10; x += 8) {
    const yy = y + Math.sin(x * f1 + phase) * amp + Math.sin(x * 0.021 + phase * 2) * amp * 0.3 + (rnd() - 0.5) * 2;
    if (x === -10) c.moveTo(x, yy);
    else c.lineTo(x, yy);
  }
  c.stroke();
}

/** A row of pointed trees standing on `base` */
function treeRow(
  c: CanvasRenderingContext2D, w: number, rnd: () => number, base: number, height: number, gap: number, color: string,
) {
  c.fillStyle = color;
  for (let x = -gap; x < w + gap; x += gap * (0.6 + rnd() * 0.7)) {
    const th = height * (0.7 + rnd() * 0.6);
    const tw = th * (0.28 + rnd() * 0.1);
    const top = base - th;
    c.beginPath();
    c.moveTo(x, top);
    // three tiers of branches
    for (let k = 1; k <= 3; k++) {
      const yk = top + (th * k) / 3.2;
      c.lineTo(x + (tw / 2) * (k / 3) * 1.25, yk);
      c.lineTo(x + (tw / 2) * (k / 3) * 0.7, yk - th * 0.05);
    }
    c.lineTo(x + tw / 2, base);
    c.lineTo(x - tw / 2, base);
    for (let k = 3; k >= 1; k--) {
      const yk = top + (th * k) / 3.2;
      c.lineTo(x - (tw / 2) * (k / 3) * 0.7, yk - th * 0.05);
      c.lineTo(x - (tw / 2) * (k / 3) * 1.25, yk);
    }
    c.closePath();
    c.fill();
  }
  c.fillRect(0, base - 1, w, c.canvas.height - base + 1);
}

export const BG_PRESETS: BackgroundPreset[] = [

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
  {
    id: "beach",
    name: "파도",
    bg: "#BFE3E8",
    paint: (c, w, h, rnd) => {
      // sky, sea, then the shore with waves running up the sand
      vertical(c, w, h, [
        [0, "#8CC8F0"],
        [0.3, "#CDEBFA"],
        [0.32, "#2F86B8"],
        [0.5, "#3BA8C4"],
        [0.62, "#6FD0D0"],
        [0.66, "#D9EFE6"],
        [0.7, "#E9D8B4"],
        [1, "#F3E3C3"],
      ]);
      glow(c, w * 0.7, h * 0.12, h * 0.25, "#FFFFFF", 0.5);
      for (let i = 0; i < 9; i++) foam(c, w, rnd, h * (0.36 + i * 0.03), 3 + i, 1 + i * 0.25, 0.25 + i * 0.03);
      foam(c, w, rnd, h * 0.645, 14, 10, 0.85);
      foam(c, w, rnd, h * 0.665, 18, 5, 0.6);
      foam(c, w, rnd, h * 0.69, 22, 2, 0.35);
      // grains of sand
      for (let i = 0; i < 2500; i++) {
        c.fillStyle = rnd() < 0.5 ? "rgba(180,150,100,0.25)" : "rgba(255,255,255,0.35)";
        c.fillRect(rnd() * w, h * 0.7 + rnd() * h * 0.3, 1.5, 1.5);
      }
    },
  },
  {
    id: "sky",
    name: "맑은 하늘",
    bg: "#CFE6FA",
    paint: (c, w, h, rnd) => {
      vertical(c, w, h, [
        [0, "#2F7FD8"],
        [0.55, "#6FB2EE"],
        [1, "#CFE8FB"],
      ]);
      glow(c, w * 0.18, h * 0.15, h * 0.4, "#FFFFFF", 0.35);
      cloud(c, rnd, w * 0.72, h * 0.32, h * 0.1, 0.55);
      cloud(c, rnd, w * 0.25, h * 0.62, h * 0.13, 0.6);
      cloud(c, rnd, w * 0.85, h * 0.78, h * 0.15, 0.65);
      cloud(c, rnd, w * 0.5, h * 0.92, h * 0.18, 0.7);
    },
  },
  {
    id: "forest",
    name: "숲",
    bg: "#A9C9A0",
    paint: (c, w, h, rnd) => {
      vertical(c, w, h, [
        [0, "#DCEBD2"],
        [0.5, "#A9C9A0"],
        [1, "#5E8A5E"],
      ]);
      glow(c, w * 0.75, h * 0.05, h * 0.6, "#FFF7D6", 0.6);
      // Soft focus (7.27: sharp tree tips looked harsh): the far rows the most blurred, like haze
      const rows: [number, number, number, string, number][] = [
        [0.6, 0.2, 26, "#A8C7A1", 9],
        [0.7, 0.24, 34, "#86AD80", 6],
        [0.82, 0.3, 46, "#628F63", 4],
        [0.96, 0.36, 62, "#40694A", 3],
      ];
      for (const [y, th, n, col, blur] of rows) {
        c.filter = `blur(${blur}px)`;
        treeRow(c, w, rnd, h * y, h * th, n, col);
      }
      c.filter = "none";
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
