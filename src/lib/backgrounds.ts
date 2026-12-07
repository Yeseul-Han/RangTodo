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

/** Mix two #rrggbb colors (t = 0 → a, 1 → b) */
function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

/**
 * Cumulus cloud, painted on its own canvas: many soft puffs piled into a dome (so the edges are fluffy,
 * not round), a few crisper puffs on top for the cauliflower look, the bottom faded flat, then shaded
 * blue-grey underneath and lit from the upper left.
 */
function cumulus(c: CanvasRenderingContext2D, rnd: () => number, x: number, y: number, width: number, alpha = 1) {
  const W = Math.ceil(width * 1.3);
  const H = Math.ceil(width * 0.75);
  const off = document.createElement("canvas");
  off.width = W;
  off.height = H;
  const o = off.getContext("2d")!;
  const base = H * 0.8;
  const cx = W / 2;
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  /** Height of the dome above the base at x (0 at the ends) */
  // a few towers of different heights, so no two clouds share an outline
  const bumps = Array.from({ length: 2 + Math.floor(rnd() * 3) }, () => ({
    at: cx + (rnd() - 0.5) * width * 0.7,
    hgt: width * (0.14 + rnd() * 0.24),
    wid: width * (0.12 + rnd() * 0.16),
  }));
  const dome = (px: number) => {
    const t = (px - cx) / (width * 0.5);
    const body = Math.max(0, 1 - t * t) * width * 0.12;
    const towers = bumps.reduce((m, b) => Math.max(m, b.hgt * Math.exp(-(((px - b.at) / b.wid) ** 2))), 0);
    return Math.abs(t) > 1 ? 0 : body + towers;
  };
  const tops: [number, number, number][] = [];
  for (let i = 0; i < 260; i++) {
    const px = cx + gauss() * width * 0.48;
    const top = dome(px);
    const py = base - rnd() * top;
    const r = width * (0.035 + rnd() * 0.07);
    glow(o, px, py, r * 1.6, "#FFFFFF", 0.32);
    if (py < base - top * 0.75 && r > width * 0.06 && Math.abs(px - cx) < width * 0.4) tops.push([px, py, r]);
  }
  o.filter = `blur(${Math.max(1, width * 0.006)}px)`;
  o.fillStyle = "#FFFFFF";
  for (const [px, py, r] of tops.slice(0, 40)) {
    o.globalAlpha = 0.7;
    o.beginPath();
    o.arc(px, py, r * 0.9, 0, Math.PI * 2);
    o.fill();
  }
  o.globalAlpha = 1;
  o.filter = "none";
  // fade the bottom out flat
  o.globalCompositeOperation = "destination-out";
  const cut = o.createLinearGradient(0, base - width * 0.015, 0, base + width * 0.025);
  cut.addColorStop(0, "rgba(0,0,0,0)");
  cut.addColorStop(1, "rgba(0,0,0,1)");
  o.fillStyle = cut;
  o.fillRect(0, 0, W, H);
  // shade underneath, light on top
  o.globalCompositeOperation = "source-atop";
  const g = o.createLinearGradient(0, base - width * 0.35, 0, base);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.6, "rgba(206,219,238,0.45)");
  g.addColorStop(1, "rgba(168,188,218,0.6)");
  o.fillStyle = g;
  o.fillRect(0, 0, W, H);
  glow(o, cx - width * 0.15, base - width * 0.3, width * 0.35, "#FFFFFF", 0.6);
  o.globalCompositeOperation = "source-over";
  c.globalAlpha = alpha;
  c.drawImage(off, x - W / 2, y - base);
  c.globalAlpha = 1;
}

/** Thin, high wisps of cloud */
function cirrus(c: CanvasRenderingContext2D, rnd: () => number, x: number, y: number, len: number) {
  c.save();
  c.filter = "blur(6px)";
  for (let i = 0; i < 26; i++) {
    const t = rnd();
    c.fillStyle = `rgba(255,255,255,${0.08 + rnd() * 0.14})`;
    c.beginPath();
    c.ellipse(x + t * len, y - t * len * 0.08 + (rnd() - 0.5) * len * 0.06, len * (0.08 + rnd() * 0.12), len * 0.012 + rnd() * 6, -0.08, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/**
 * Seen from above: sand on the lower left, the sea coming in from the upper right. The water's edge is
 * a scalloped line of foam with lacy foam behind it and a darker band of wet sand in front.
 */
function shore(c: CanvasRenderingContext2D, w: number, h: number, rnd: () => number) {
  // shoreline from top-left to bottom-right; N points out to sea (up-right)
  const p0 = { x: -w * 0.05, y: h * 0.02 };
  const p1 = { x: w * 0.98, y: h * 1.12 };
  const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const D = { x: (p1.x - p0.x) / len, y: (p1.y - p0.y) / len };
  const N = { x: D.y, y: -D.x };
  const at = (t: number, s: number) => ({ x: p0.x + D.x * t * len + N.x * s, y: p0.y + D.y * t * len + N.y * s });
  // scallops bulging onto the sand
  const lobes = 4 + rnd() * 1.5;
  const ph = rnd() * Math.PI;
  const ph2 = rnd() * Math.PI * 2;
  const edge = (t: number) => {
    // uneven scallops: their width wanders (warped t) and so does their depth
    const tw = t + 0.035 * Math.sin(t * 11 + ph2) + 0.02 * Math.sin(t * 23 + ph);
    const depth = h * (0.065 + 0.03 * Math.sin(t * 4.3 + ph2) + 0.015 * Math.sin(t * 13 + ph));
    return (
      -Math.pow(Math.abs(Math.sin(tw * lobes * Math.PI + ph)), 0.6) * depth -
      Math.sin(t * 2.3 + ph) * h * 0.03 +
      Math.sin(t * 90 + ph2) * 2.5 + Math.sin(t * 57 + ph) * 2
    );
  };
  const STEPS = 240;
  const line = (shift: number) => Array.from({ length: STEPS + 1 }, (_, i) => at(i / STEPS, edge(i / STEPS) + shift));
  const poly = (pts: { x: number; y: number }[], far: number) => {
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    const e1 = at(1, far);
    const e0 = at(0, far);
    c.lineTo(e1.x, e1.y);
    c.lineTo(e0.x, e0.y);
    c.closePath();
  };
  const toSea = (s: number) => {
    const a = at(0.5, 0);
    const b = at(0.5, s);
    return c.createLinearGradient(a.x, a.y, b.x, b.y);
  };

  // dry sand, then wet sand just short of the water
  vertical(c, w, h, [
    [0, "#EEDDBA"],
    [1, "#F3E4C6"],
  ]);
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = rnd() < 0.5 ? "rgba(170,140,95,0.22)" : "rgba(255,255,255,0.35)";
    c.fillRect(rnd() * w, rnd() * h, 1.4, 1.4);
  }
  c.filter = "blur(10px)";
  c.fillStyle = "rgba(196,172,128,0.45)";
  poly(line(-h * 0.045), w * 2);
  c.fill();
  c.filter = "none";

  // the water: clear and turquoise at the edge, deep teal out at sea
  const water = toSea(w * 0.8);
  water.addColorStop(0, "#8ED6D2");
  water.addColorStop(0.12, "#4FB8C6");
  water.addColorStop(0.35, "#2F94B6");
  water.addColorStop(1, "#155E86");
  c.fillStyle = water;
  poly(line(0), w * 2);
  c.fill();
  // sand showing through the shallow water
  c.globalAlpha = 0.45;
  const shallow = toSea(h * 0.25);
  shallow.addColorStop(0, "rgba(238,221,186,0.9)");
  shallow.addColorStop(1, "rgba(238,221,186,0)");
  c.fillStyle = shallow;
  poly(line(0), h * 0.3);
  c.fill();
  c.globalAlpha = 1;

  // lacy foam: rings of bubbles, thick near the edge, thinning out to sea
  c.lineCap = "round";
  for (let i = 0; i < 4200; i++) {
    const t = rnd();
    const depth = Math.pow(rnd(), 2.2) * h * 0.4;
    const p = at(t, edge(t) + depth + 6);
    const r = 2 + rnd() * 10 * (1 - depth / (h * 0.45));
    c.strokeStyle = `rgba(255,255,255,${(0.75 - depth / (h * 0.6)) * (0.35 + rnd() * 0.5)})`;
    c.lineWidth = 0.8 + rnd() * 2.2;
    c.beginPath();
    c.ellipse(p.x, p.y, r * 1.6, r, Math.atan2(D.y, D.x) + (rnd() - 0.5) * 0.6, rnd() * 6, rnd() * 6 + 2.5);
    c.stroke();
  }
  // soft light patches where the water is shallow and moving
  for (let i = 0; i < 70; i++) {
    const t = rnd();
    const p = at(t, edge(t) + rnd() * h * 0.45);
    glow(c, p.x, p.y, 30 + rnd() * 90, "#E8FFFB", 0.08 + rnd() * 0.08);
  }

  // the edge itself: a thin wet shadow on the sand, then a thick roll of white foam
  c.filter = "blur(3px)";
  c.strokeStyle = "rgba(120,100,70,0.35)";
  c.lineWidth = 4;
  c.beginPath();
  line(-6).forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.stroke();
  c.filter = "blur(5px)";
  const band = toSea(h * 0.13);
  band.addColorStop(0, "rgba(255,255,255,0.95)");
  band.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = band;
  c.beginPath();
  const inner = line(0);
  const outer = line(h * 0.12).reverse();
  [...inner, ...outer].forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.closePath();
  c.fill();
  c.filter = "blur(1.5px)";
  c.strokeStyle = "#FFFFFF";
  c.lineWidth = 7;
  c.beginPath();
  line(3).forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.stroke();
  c.filter = "none";
}

/**
 * Walking in the woods at eye level: a path running off between trunks into misty light, far trunks
 * pale, near ones dark and wide, leaves overhead and sunbeams slanting through.
 */
function woods(c: CanvasRenderingContext2D, w: number, h: number, rnd: () => number) {
  const horizon = h * 0.6;
  const vx = w * 0.55;
  vertical(c, w, h, [
    [0, "#E4EED3"],
    [0.45, "#BFD8AE"],
    [0.6, "#A6C493"],
    [0.61, "#8EAF72"],
    [1, "#4E6B37"],
  ]);
  glow(c, vx, horizon - h * 0.08, h * 0.45, "#FFF6D8", 0.8);

  // the path, widening towards us
  c.filter = "blur(6px)";
  const path = c.createLinearGradient(0, horizon, 0, h);
  path.addColorStop(0, "#D9CFA8");
  path.addColorStop(1, "#B19A6E");
  c.fillStyle = path;
  c.beginPath();
  c.moveTo(vx - w * 0.01, horizon);
  c.lineTo(vx + w * 0.01, horizon);
  c.bezierCurveTo(vx + w * 0.04, horizon + h * 0.15, vx + w * 0.3, h * 0.85, vx + w * 0.34, h + 10);
  c.lineTo(vx - w * 0.3, h + 10);
  c.bezierCurveTo(vx - w * 0.24, h * 0.85, vx - w * 0.05, horizon + h * 0.15, vx - w * 0.01, horizon);
  c.fill();
  c.filter = "none";

  // trunks, far to near: paler and thinner far away, standing lower (nearer) further down
  const fog = "#C3D6B6";
  const bark = "#2E281F";
  const layers = [
    { n: 46, d: 0.05 },
    { n: 30, d: 0.25 },
    { n: 16, d: 0.5 },
    { n: 8, d: 0.78 },
    { n: 4, d: 1 },
  ];
  for (const { n, d } of layers) {
    for (let i = 0; i < n; i++) {
      const base = horizon + d * (h - horizon) * (0.75 + rnd() * 0.3);
      const tw = 3 + d * d * 110 * (0.6 + rnd() * 0.6);
      let x = rnd() * w;
      // keep the path (which widens with depth) clear
      const pathHalf = w * (0.015 + d * 0.3);
      if (Math.abs(x - vx) < pathHalf + tw) x = x < vx ? vx - pathHalf - tw - rnd() * w * 0.05 : vx + pathHalf + tw + rnd() * w * 0.05;
      const col = mix(fog, bark, Math.min(1, d * 1.05 + 0.05));
      const g = c.createLinearGradient(x - tw / 2, 0, x + tw / 2, 0);
      g.addColorStop(0, col);
      g.addColorStop(0.7, col);
      g.addColorStop(1, mix(fog, "#6E6A50", d * 0.7)); // lit edge facing the light
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(x - tw * 0.45, -10);
      c.lineTo(x + tw * 0.45, -10);
      c.lineTo(x + tw * 0.55, base);
      c.quadraticCurveTo(x + tw * 0.9, base + tw * 0.15, x + tw, base + tw * 0.1);
      c.lineTo(x - tw, base + tw * 0.1);
      c.quadraticCurveTo(x - tw * 0.9, base + tw * 0.15, x - tw * 0.55, base);
      c.closePath();
      c.fill();
      if (d >= 0.5) {
        // bark: faint vertical grooves
        c.strokeStyle = "rgba(0,0,0,0.18)";
        c.lineWidth = 1 + d * 1.5;
        for (let k = 0; k < tw / 7; k++) {
          const bx = x - tw * 0.4 + rnd() * tw * 0.8;
          c.beginPath();
          c.moveTo(bx, rnd() * base * 0.3);
          c.lineTo(bx + (rnd() - 0.5) * 4, base - rnd() * base * 0.2);
          c.stroke();
        }
      }
    }
    // mist between the layers
    if (d < 1) {
      const m = c.createLinearGradient(0, horizon - h * 0.5, 0, horizon + h * 0.25);
      m.addColorStop(0, "rgba(228,238,214,0)");
      m.addColorStop(0.65, "rgba(228,238,214,0.3)");
      m.addColorStop(1, "rgba(228,238,214,0)");
      c.fillStyle = m;
      c.fillRect(0, 0, w, h);
    }
  }

  // leaves overhead: clusters of small leaves, the far ones soft, the near ones crisp
  const leaves = (n: number, cx: number, cy: number, spread: number, size: number, colors: string[], blur: number) => {
    c.filter = blur ? `blur(${blur}px)` : "none";
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.pow(rnd(), 0.7) * spread;
      const lx = cx + Math.cos(a) * d * 1.3;
      const ly = cy + Math.sin(a) * d * 0.8;
      const r = size * (0.5 + rnd() * 0.7);
      c.globalAlpha = 0.75 + rnd() * 0.25;
      c.fillStyle = colors[Math.floor(rnd() * colors.length)];
      c.beginPath();
      c.ellipse(lx, ly, r, r * 0.45, rnd() * Math.PI, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    c.filter = "none";
  };
  const far = ["#7FA66A", "#8DB477", "#6E9A5C"];
  const near = ["#2F5427", "#3D6A31", "#4E7F3B", "#62944A", "#86B060"];
  for (let i = 0; i < 40; i++) leaves(90, rnd() * w, rnd() * h * 0.22, 40 + rnd() * 50, 7, far, 3);
  for (let i = 0; i < 55; i++) {
    const side = rnd() < 0.5 ? rnd() * w * 0.32 : w - rnd() * w * 0.32;
    const x = rnd() < 0.6 ? side : rnd() * w;
    leaves(140, x, Math.pow(rnd(), 1.5) * h * 0.3 - 10, 50 + rnd() * 70, 11, near, 0);
  }
  // undergrowth along both sides of the path: ferns and low leaves
  for (let i = 0; i < 70; i++) {
    const right = rnd() < 0.5;
    const y = horizon + h * 0.08 + rnd() * (h - horizon);
    const edgeX = w * (0.08 + ((y - horizon) / (h - horizon)) * 0.3);
    const x = right ? vx + edgeX + rnd() * w * 0.3 : vx - edgeX - rnd() * w * 0.3;
    const sz = 3 + ((y - horizon) / (h - horizon)) * 9;
    leaves(60, x, y, sz * 7, sz, ["#3E6A30", "#55853D", "#6F9C4C", "#89B35F"], y < horizon + h * 0.15 ? 2 : 0);
  }
  // grass blades at the path's edges
  c.lineCap = "round";
  for (let i = 0; i < 900; i++) {
    const y = horizon + h * 0.05 + rnd() * (h - horizon);
    const k = (y - horizon) / (h - horizon);
    const right = rnd() < 0.5;
    const x = vx + (right ? 1 : -1) * w * (0.02 + k * 0.29) + (rnd() - 0.5) * w * 0.06 * (0.3 + k);
    const len = 4 + k * 26 * (0.5 + rnd());
    c.strokeStyle = rnd() < 0.5 ? "#5F8C43" : "#7DA656";
    c.lineWidth = 0.6 + k * 1.6;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + (rnd() - 0.5) * len * 0.6, y - len * 0.6, x + (rnd() - 0.5) * len, y - len);
    c.stroke();
  }

  // sunbeams slanting down from the upper right
  c.globalCompositeOperation = "screen";
  c.filter = "blur(18px)";
  for (let i = 0; i < 6; i++) {
    const x0 = w * (0.45 + rnd() * 0.5);
    const spread = w * (0.02 + rnd() * 0.05);
    const g = c.createLinearGradient(x0, 0, x0 - w * 0.3, h);
    g.addColorStop(0, "rgba(255,240,190,0.35)");
    g.addColorStop(1, "rgba(255,240,190,0)");
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x0, -20);
    c.lineTo(x0 + spread, -20);
    c.lineTo(x0 - w * 0.32 + spread * 3, h);
    c.lineTo(x0 - w * 0.32, h);
    c.closePath();
    c.fill();
  }
  c.filter = "none";
  c.globalCompositeOperation = "source-over";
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
    paint: shore,
  },
  {
    id: "sky",
    name: "맑은 하늘",
    bg: "#CFE6FA",
    paint: (c, w, h, rnd) => {
      vertical(c, w, h, [
        [0, "#2A78D4"],
        [0.55, "#62A8EC"],
        [1, "#CBE6FB"],
      ]);
      glow(c, w * 0.15, h * 0.1, h * 0.45, "#FFFFFF", 0.3);
      cirrus(c, rnd, w * 0.08, h * 0.16, w * 0.35);
      cirrus(c, rnd, w * 0.55, h * 0.1, w * 0.3);
      cumulus(c, rnd, w * 0.78, h * 0.42, w * 0.22, 0.95);
      cumulus(c, rnd, w * 0.22, h * 0.66, w * 0.3, 1);
      cumulus(c, rnd, w * 0.6, h * 0.86, w * 0.4, 1);
      cumulus(c, rnd, w * 0.95, h * 0.95, w * 0.3, 1);
    },
  },
  {
    id: "forest",
    name: "숲",
    bg: "#A9C493",
    paint: woods,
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
