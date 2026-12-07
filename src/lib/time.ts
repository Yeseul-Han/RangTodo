import type { GridSettings } from "../types";

export const DAY_NAMES = ["월", "화", "수", "목", "금", "토", "일"];

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const snapTo = (h: number, step: number) => Math.round(h / step) * step;

/** 9.5 -> "09:30", 25 -> "01:00" */
export function formatTime(h: number) {
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60) % 24;
  const mm = total % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/** "HH:MM" -> grid hours. Times earlier than the grid start are read as after midnight (+24). */
export function parseTime(value: string, grid: GridSettings): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const h = Number(m[1]) + Number(m[2]) / 60;
  return h < grid.startHour ? h + 24 : h;
}

/**
 * Loose 24-hour input → "HH:MM", or null. Accepts "9", "930", "0930", "9:30", "9.30".
 * Hours 0–23, minutes 0–59.
 */
export function normalizeTime(raw: string): string | null {
  const v = raw.trim().replace(/[.\s]/g, ":");
  let h: number;
  let m: number;
  const colon = /^(\d{1,2}):(\d{1,2})$/.exec(v);
  if (colon) {
    h = Number(colon[1]);
    m = Number(colon[2]);
  } else if (/^\d{1,2}$/.test(v)) {
    h = Number(v);
    m = 0;
  } else if (/^\d{3,4}$/.test(v)) {
    h = Number(v.slice(0, -2));
    m = Number(v.slice(-2));
  } else return null;
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function mondayOf(date: Date) {
  const d = new Date(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  d.setHours(0, 0, 0, 0);
  return d;
}
