import type { GridSettings } from "../types";

export const DAY_NAMES = ["월", "화", "수", "목", "금", "토", "일"];

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const snapTo = (h: number, step: number) => Math.round(h / step) * step;

/** Show times as "오후 3:00" instead of "15:00" (settings). App sets it before each render. */
let clock12 = false;
export const setClock12 = (on: boolean) => {
  clock12 = on;
};
export const isClock12 = () => clock12;

const split = (h: number) => {
  const total = Math.round(h * 60);
  return { hh: Math.floor(total / 60) % 24, mm: total % 60 };
};
const half = (hh: number) => (hh < 12 ? "오전" : "오후");
const h12 = (hh: number) => (hh % 12 === 0 ? 12 : hh % 12);

/** Stored / typed form, always 24-hour: 9.5 -> "09:30", 25 -> "01:00" */
export function formatHHMM(h: number) {
  const { hh, mm } = split(h);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/** For display: "09:30", or "오전 9:30" in 12-hour mode */
export function formatTime(h: number) {
  if (!clock12) return formatHHMM(h);
  const { hh, mm } = split(h);
  return `${half(hh)} ${h12(hh)}:${String(mm).padStart(2, "0")}`;
}

/** "15:00 – 16:00", or "오후 3:00 – 4:00" (the 오전/오후 is not repeated when it stays the same) */
export function formatRange(a: number, b: number) {
  return formatRangeParts(a, b).join(" ");
}

/** The two halves of a range, ["오전 9:30", "– 10:30"], so a narrow block can break the line between them */
export function formatRangeParts(a: number, b: number): [string, string] {
  if (!clock12) return [formatHHMM(a), `– ${formatHHMM(b)}`];
  const end = formatTime(b);
  return [formatTime(a), `– ${half(split(a).hh) === half(split(b).hh) ? end.slice(3) : end}`];
}

/** Hour ruler label: "09", or { half: "오후" (only at the first row and at noon/midnight), num: "3" } */
export function hourLabel(h: number, first: boolean): { half?: string; num: string } {
  const hh = ((h % 24) + 24) % 24;
  if (!clock12) return { num: String(hh).padStart(2, "0") };
  return { half: first || hh % 12 === 0 ? half(hh) : undefined, num: String(h12(hh)) };
}

/** "HH:MM" -> grid hours. Times earlier than the grid start are read as after midnight (+24). */
export function parseTime(value: string, grid: GridSettings): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const h = Number(m[1]) + Number(m[2]) / 60;
  return h < grid.startHour ? h + 24 : h;
}

/**
 * Loose input → 24-hour "HH:MM", or null. Accepts "9", "930", "0930", "9:30", "9.30",
 * and with 오전/오후 or am/pm before or after: "오후 3", "오후3:30", "3pm", "3:30 PM".
 * Hours 0–23 (1–12 with 오전/오후), minutes 0–59.
 */
export function normalizeTime(raw: string): string | null {
  let v = raw.trim().toLowerCase();
  let pm: boolean | null = null;
  const mark = /(오전|오후|am|pm|a|p)/.exec(v);
  if (mark) {
    pm = mark[1] === "오후" || mark[1].startsWith("p");
    v = v.replace(mark[0], "").trim();
  }
  v = v.replace(/[.\s]+/g, ":");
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
  if (pm !== null) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (pm ? 12 : 0);
  }
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function mondayOf(date: Date) {
  const d = new Date(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  d.setHours(0, 0, 0, 0);
  return d;
}
