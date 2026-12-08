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

/** "paper" is shown as 기본 since 7.26 (id kept for saved themes); "diary" is the paper-notebook style (노트, was 종이) */
export type ThemeStyle = "glass" | "paper" | "diary" | "pop";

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
  /** Text color that reads on top of the accent (button labels) */
  onAccent: string;
  /** What the widget's text sits on: surface, or the photo under the surface-color veil */
  backdrop: string;
  /** Text in popups (panels, dialogs, menus, fields, tooltips), which are solid surface */
  popText: string;
  popSub: string;
  /** Text inside blocks (glass/paper; pop blocks use --bN-on) */
  blockText: string;
  blockSub: string;
  /**
   * Block colors for lines and check circles, pushed to 3:1 against what they sit on:
   * list rows on the widget's backdrop, blocks on the block's own fill (7.22: a gray color vanished on a gray block)
   */
  listInk: [string, string, string, string];
  blockInk: [string, string, string, string];
  /** Outline color for widget text when no color reads well enough on the backdrop; null = not needed */
  halo: string | null;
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
  /** Custom background color; unset = derived from the palette and style */
  bg?: string;
  /** Text color the user picked, used as is (no contrast push); unset = automatic */
  textColor?: string;
  /** Outline around the widget's text: unset = automatic (only where it is needed), "on" = always, "off" = never */
  outline?: "on" | "off";
  /** Outline color the user picked; unset = from the palette (the darkest/lightest color, readable against the text) */
  outlineColor?: string;
  /** Background opacity, 0–1; unset = the style's default */
  idle?: number;
  /** Corner radius in px (0 = square); unset = the style's default */
  radius?: number;
  /** Text size, 1 = normal (0.8–1.5); unset = 1 */
  fontScale?: number;
  /** Font family name; unset = the default stack */
  font?: string;
  /** Background picture: "preset:<id>" (lib/backgrounds) or a file in the stickers folder; unset = plain color */
  image?: string;
  /** How much of the sheet color covers the picture, 0–0.9; unset = 0.3 */
  imageVeil?: number;
  /** Average color of the picture, so automatic text can account for it */
  imageTone?: string;
}

/**
 * A user image placed on the widget, collage-style.
 * Position and size are fractions of the widget so the layout stretches with the window.
 */
export interface Sticker {
  id: string;
  /** File name in the app's stickers folder ("<id>.png") */
  file: string;
  /**
   * Which part of the widget the sticker is stuck to. x and w are fractions of that area's width,
   * y is a fraction of the content area's height (the part between the top and bottom bars).
   * So a sticker stays on "its" spot of the grid or the list when the window or the list is resized.
   * Missing = an old (v6) sticker in widget fractions, converted once the layout is measured.
   */
  area?: "grid" | "list";
  /**
   * "cell" (7.14~, grid stickers): x = share of the day columns' width, y = the hour at the center (9.5 = 09:30),
   * w = px; the sticker stays by that day and time when the window is resized or the grid scrolls.
   * "px" (7.13~, list stickers): x = px from the area's left edge, y = px from the content area's top, w = px, so a sticker
   * keeps its size and spot when the window is resized. Missing = fractions as described above (converted
   * to px the first time its view is shown).
   * "rel" (7.25~, list stickers not reaching over the timetable): x = share of the list's width, y = share of the
   * content height, w = px; the spot follows the list as the window is resized, the picture keeps its size.
   */
  unit?: "px" | "cell" | "rel";
  /**
   * The layout this sticker belongs to: week view or day view, each with its own stickers. Missing = week.
   * ("fold" was the folded list's own layout in 7.15–7.23; App moves those to the week view on load.)
   */
  view?: StickerView;
  /** Center */
  x: number;
  y: number;
  /** Width */
  w: number;
  /** Image height / width */
  aspect: number;
  /** Degrees, clockwise */
  rot: number;
  flip: boolean;
  /** 0.1..1 */
  opacity: number;
  /** back = behind blocks and text, front = on top of everything */
  layer: "front" | "back";
  /** No longer used (7.14: the sticker's own opacity does the job). Kept so older saves still load. */
  fadeOnBlocks?: boolean;
}

/** A saved look: style, colors and sticker layout. */
export interface ThemeSlot {
  id: string;
  name: string;
  spec: ThemeSpec;
  /** Missing in slots saved before stickers existed: loading such a slot keeps the current stickers */
  stickers?: Sticker[];
  savedAt: number;
}

export interface GridSettings {
  startHour: number;
  /** May exceed 24 for after-midnight hours (26 = 02:00 next day) */
  endHour: number;
  /** Snap step in hours (0.25, 0.5, 1) */
  snap: number;
  /** Show times as 오전/오후 1–12 instead of 0–23 (display only; stored times are unchanged) */
  clock12?: boolean;
}

/** Sticker layouts: week view, day view, folded list */
export type StickerView = "week" | "day" | "fold";
