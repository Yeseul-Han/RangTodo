/** 0 = Monday ... 6 = Sunday */
export type DayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Where a task sits on the weekly grid. Hours from midnight; past 24 continues into the next day (25 = 01:00). */
export interface Slot {
  day: DayIndex;
  start: number;
  end: number;
}

/**
 * The single unit of the app: a to-do item, optionally placed on the weekly grid.
 *
 * - repeat = true  → a weekly routine. Stays on the grid every week; its check clears each Monday.
 * - repeat = false → a one-off. Placed for one specific week (`week`); once that week is over,
 *                    it leaves the grid and, if not done, shows in the list as missed.
 */
export interface Task {
  id: string;
  title: string;
  memo?: string;
  /** Index into the theme's block colors */
  color: number;
  repeat: boolean;
  slot?: Slot;
  /** One-offs only: weekKey() of the week the slot belongs to */
  week?: string;
  /** weekKey() of the week it was checked off. Routines count as done only in that week. */
  doneWeek?: string;
}

/** What the grid draws: a positioned box. Built from a Task (see lib/tasks.ts gridItems). */
export interface Block extends Slot {
  id: string;
  title: string;
  memo?: string;
  color: number;
}

export type ThemeStyle = "glass" | "paper";

export interface Palette {
  /** Main text color */
  text: string;
  /** Secondary text (time labels, hints) */
  sub: string;
  /** Highlight (today, active controls) */
  accent: string;
  /** Base surface tint; for paper this is the sheet color */
  surface: string;
  /** Four block colors, Colorhunt-style */
  blocks: [string, string, string, string];
}

/**
 * What the user picks: a style plus four colors (Colorhunt-style).
 * The full Palette (text, sub, accent, surface) is derived from it in themes.ts, with contrast fixed up.
 * `text` / `accent` are optional hand-tuned overrides that only built-in presets carry.
 */
export interface ThemeSpec {
  style: ThemeStyle;
  colors: [string, string, string, string];
  text?: string;
  accent?: string;
  /** Built-in palette this came from, if unchanged */
  presetId?: string;
}

/** A saved look (later also the sticker layout). */
export interface ThemeSlot {
  id: string;
  name: string;
  spec: ThemeSpec;
  savedAt: number;
}

export interface GridSettings {
  startHour: number;
  /** May exceed 24 for after-midnight hours (26 = 02:00 next day) */
  endHour: number;
  /** Snap step in hours (0.25, 0.5, 1) */
  snap: number;
}
