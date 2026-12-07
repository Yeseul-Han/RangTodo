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

export function mondayOf(date: Date) {
  const d = new Date(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  d.setHours(0, 0, 0, 0);
  return d;
}
