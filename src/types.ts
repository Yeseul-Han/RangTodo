/** 0 = Monday ... 6 = Sunday */
export type DayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Block {
  id: string;
  day: DayIndex;
  /** Hours from midnight, e.g. 9.5 = 09:30. Values past 24 continue into the next day (25 = 01:00). */
  start: number;
  end: number;
  title: string;
  memo?: string;
  /** Index into the theme's block colors */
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

export interface Theme {
  id: string;
  name: string;
  style: ThemeStyle;
  palette: Palette;
}

export interface GridSettings {
  startHour: number;
  /** May exceed 24 for after-midnight hours (26 = 02:00 next day) */
  endHour: number;
  /** Snap step in hours (0.25, 0.5, 1) */
  snap: number;
}
