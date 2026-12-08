/**
 * Built-in stickers (7.26): simple shapes drawn with canvas in a color the user picks, so there are no image
 * files to ship and any color costs nothing. The result is a PNG File that goes through the normal
 * "add sticker" path (saved in the stickers folder like any other image).
 */

export interface BasicShape {
  id: string;
  name: string;
  /** Canvas size in px (drawn at this size, shown smaller) */
  w: number;
  h: number;
  draw: (ctx: CanvasRenderingContext2D, color: string, w: number, h: number) => void;
}

const SHADOW = "rgba(30, 25, 20, 0.22)";

/** Strip with torn (zigzag) ends, like a piece of masking tape */
function tapePath(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const pad = 6;
  const top = pad;
  const bottom = h - pad;
  const tooth = 9;
  const n = Math.round((bottom - top) / tooth);
  const step = (bottom - top) / n;
  ctx.beginPath();
  ctx.moveTo(pad + tooth, top);
  ctx.lineTo(w - pad - tooth, top);
  for (let i = 0; i < n; i++) {
    ctx.lineTo(w - pad, top + step * (i + 0.5));
    ctx.lineTo(w - pad - tooth, top + step * (i + 1));
  }
  ctx.lineTo(pad + tooth, bottom);
  for (let i = n - 1; i >= 0; i--) {
    ctx.lineTo(pad, top + step * (i + 0.5));
    ctx.lineTo(pad + tooth, top + step * i);
  }
  ctx.closePath();
}

function tape(stripes: boolean) {
  return (ctx: CanvasRenderingContext2D, color: string, w: number, h: number) => {
    tapePath(ctx, w, h);
    ctx.save();
    ctx.clip();
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    if (stripes) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
      for (let x = -h; x < w + h; x += 44) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + 18, h);
        ctx.lineTo(x + 18 + h, 0);
        ctx.lineTo(x + h, 0);
        ctx.closePath();
        ctx.fill();
      }
    }
    // paper grain: faint lengthwise lines
    ctx.fillStyle = "rgba(255, 255, 255, 0.10)";
    for (let y = 10; y < h; y += 7) ctx.fillRect(0, y, w, 1);
    ctx.restore();
  };
}

/** A shape with a white die-cut edge and a soft shadow, like a vinyl sticker */
function dieCut(path: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, edge = 0.05) {
  return (ctx: CanvasRenderingContext2D, color: string, w: number, h: number) => {
    path(ctx, w, h);
    ctx.save();
    ctx.shadowColor = SHADOW;
    ctx.shadowBlur = w * 0.04;
    ctx.shadowOffsetY = w * 0.012;
    ctx.lineJoin = "round";
    ctx.lineWidth = w * edge * 2;
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = color;
    ctx.fill();
    // a little shine
    ctx.save();
    ctx.clip();
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255, 255, 255, 0.28)");
    g.addColorStop(0.45, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  };
}

function starPath(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const cx = w / 2;
  const cy = h * 0.53;
  const R = w * 0.38;
  const r = R * 0.48;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r : R;
    ctx[i ? "lineTo" : "moveTo"](cx + rad * Math.cos(a), cy + rad * Math.sin(a));
  }
  ctx.closePath();
}

function heartPath(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const s = w * 0.78;
  const x = (w - s) / 2;
  const y = h * 0.2;
  ctx.beginPath();
  ctx.moveTo(x + s / 2, y + s * 0.28);
  ctx.bezierCurveTo(x + s / 2, y, x, y, x, y + s * 0.3);
  ctx.bezierCurveTo(x, y + s * 0.58, x + s * 0.3, y + s * 0.72, x + s / 2, y + s * 0.9);
  ctx.bezierCurveTo(x + s * 0.7, y + s * 0.72, x + s, y + s * 0.58, x + s, y + s * 0.3);
  ctx.bezierCurveTo(x + s, y, x + s / 2, y, x + s / 2, y + s * 0.28);
  ctx.closePath();
}

function dotPath(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, w * 0.38, 0, Math.PI * 2);
}

/** Four-pointed twinkle with curved sides */
function sparkle(ctx: CanvasRenderingContext2D, color: string, w: number, h: number) {
  const cx = w / 2;
  const cy = h / 2;
  const R = w * 0.44;
  ctx.beginPath();
  ctx.moveTo(cx, cy - R);
  ctx.quadraticCurveTo(cx, cy, cx + R, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + R);
  ctx.quadraticCurveTo(cx, cy, cx - R, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - R);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  // a small twin
  const r = R * 0.32;
  const x = cx + R * 0.62;
  const y = cy - R * 0.62;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.closePath();
  ctx.fill();
}

/** A hand-drawn check mark */
function check(ctx: CanvasRenderingContext2D, color: string, w: number, h: number) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = w * 0.11;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(w * 0.18, h * 0.52);
  ctx.quadraticCurveTo(w * 0.3, h * 0.6, w * 0.4, h * 0.76);
  ctx.quadraticCurveTo(w * 0.55, h * 0.4, w * 0.84, h * 0.2);
  ctx.stroke();
}

export const BASIC_SHAPES: BasicShape[] = [
  { id: "tape", name: "마스킹 테이프", w: 640, h: 150, draw: tape(false) },
  { id: "tape-stripe", name: "줄무늬 테이프", w: 640, h: 150, draw: tape(true) },
  { id: "star", name: "별", w: 320, h: 320, draw: dieCut(starPath) },
  { id: "heart", name: "하트", w: 320, h: 320, draw: dieCut(heartPath) },
  { id: "dot", name: "동그라미", w: 320, h: 320, draw: dieCut(dotPath, 0.04) },
  { id: "sparkle", name: "반짝", w: 320, h: 320, draw: sparkle },
  { id: "check", name: "체크", w: 320, h: 320, draw: check },
];

function render(shape: BasicShape, color: string, scale = 1) {
  const cv = document.createElement("canvas");
  cv.width = Math.round(shape.w * scale);
  cv.height = Math.round(shape.h * scale);
  const ctx = cv.getContext("2d")!;
  ctx.scale(scale, scale);
  shape.draw(ctx, color, shape.w, shape.h);
  return cv;
}

/** Small picture for the picker */
export function shapePreview(shape: BasicShape, color: string): string {
  return render(shape, color, 0.2).toDataURL("image/png");
}

/** The sticker as a PNG file, ready for the normal add-sticker path */
export async function shapeFile(shape: BasicShape, color: string): Promise<File> {
  const cv = render(shape, color);
  const blob = await new Promise<Blob>((ok, fail) => cv.toBlob((b) => (b ? ok(b) : fail(new Error("toBlob"))), "image/png"));
  return new File([blob], `${shape.id}.png`, { type: "image/png" });
}
