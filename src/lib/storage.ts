import { invoke } from "@tauri-apps/api/core";
import type { Block, GridSettings, Sticker, Task, ThemeSlot, ThemeSpec } from "../types";
import { GLASS_THEME, PAPER_THEME } from "../themes";
import { weekKey } from "./tasks";

export type ViewMode = "week" | "day";

/** A named set of weekly routines (e.g. 학기 중, 방학). */
export interface RoutineSlot {
  id: string;
  name: string;
  tasks: Task[];
  savedAt: number;
}

export interface PanelState {
  open: boolean;
  /** List width in the week view (px) */
  width: number;
  /** List width in the day view (px). Unset = the same as the week view's */
  dayWidth?: number;
  /** Timetable folded away: only the list shows (and the window shrinks to it) */
  listOnly?: boolean;
  /** Window width (logical px) before folding, restored when unfolding */
  wideWidth?: number;
  /** Window width (logical px) the fold gave; if the user resized the folded list, unfolding adds the same change */
  foldWidth?: number;
  /** Window size (logical px) the user last gave each view; switching views restores it. Unset = suggested size */
  sizes?: { week?: [number, number]; day?: [number, number] };
  /** List groups the user folded shut (GroupId, or "day-someday" in the day view) */
  collapsed?: string[];
}

/**
 * Everything persisted to %APPDATA%\com.timetable.widget\state.json.
 * Bump `version` on breaking changes and add a step to migrate().
 */
export interface SavedState {
  version: 9;
  tasks: Task[];
  slots: RoutineSlot[];
  grid: GridSettings;
  theme: ThemeSpec;
  themeSlots: ThemeSlot[];
  stickers: Sticker[];
  /** The first-run tutorial was shown (or skipped) */
  tutorialSeen: boolean;
  locked: boolean;
  pinned: boolean;
  view: ViewMode;
  panel: PanelState;
}

const routineFrom = (b: Block): Task => ({
  id: b.id,
  title: b.title,
  memo: b.memo,
  color: b.color,
  repeat: true,
  slot: { day: b.day, start: b.start, end: b.end },
});

/**
 * v1 (2026-12-07): `blocks` = one weekly timetable.
 * v2 (2026-12-07): `schedule` = repeating `base` + per-week overrides; `slots[].base`.
 * v3 (2026-12-07): to-do model. Old timetable blocks become weekly routines; blocks added to the
 *                  current week only become one-offs for this week; other overrides are dropped.
 * v4 (2026-12-07): `themeId` → `theme` (style + 4 colors) and saved `themeSlots`.
 * v5 (2026-12-07): `stickers`; theme slots may carry `stickers` too.
 * v6 (2026-12-07): `tutorialSeen`; ThemeSpec may carry bg / idle / radius / font; panel.dayWidth.
 * v7 (2026-12-07): stickers get `area` (grid / list) + `view` (week / day). Old stickers keep widget
 *                  fractions and no `area`; App converts them once the layout is measured.
 * v8 (2026-12-07): stickers may be `unit: "px"` (fixed size and spot when the window is resized). Older ones
 *                  stay in fractions and App converts each view's stickers once that view is on screen.
 *                  ThemeSpec.radius is now px from a slider (0 = square); ThemeSpec.fontScale.
 * v9 (2026-12-07): grid stickers `unit: "cell"` (stuck to a day and hour); `panel.sizes` per view.
 */
function migrate(raw: Record<string, unknown>): Partial<SavedState> {
  let data = raw as Record<string, any>;
  if (data.version === 1 || (data.version === undefined && Array.isArray(data.blocks))) {
    const { blocks, ...rest } = data;
    data = { ...rest, version: 2, schedule: { base: blocks, weeks: {} } };
  }
  if (data.version === 2) {
    const { schedule, slots, ...rest } = data;
    const key = weekKey(new Date());
    const tasks: Task[] = (schedule?.base ?? []).map(routineFrom);
    for (const b of (schedule?.weeks?.[key]?.added ?? []) as Block[]) {
      tasks.push({ ...routineFrom(b), repeat: false, week: key });
    }
    data = {
      ...rest,
      version: 3,
      tasks,
      slots: (slots ?? []).map((s: any) => ({ id: s.id, name: s.name, savedAt: s.savedAt, tasks: s.base.map(routineFrom) })),
    };
  }
  if (data.version === 3) {
    const { themeId, ...rest } = data;
    data = { ...rest, version: 4, theme: themeId === "paper-default" ? PAPER_THEME : GLASS_THEME, themeSlots: [] };
  }
  if (data.version === 4) {
    data = { ...data, version: 5, stickers: [] };
  }
  if (data.version === 5) {
    data = { ...data, version: 6, tutorialSeen: false };
  }
  if (data.version === 6) {
    // Stickers stay in widget fractions without `area`; see legacySticker() in Stickers.tsx.
    data = { ...data, version: 7 };
  }
  if (data.version === 7) {
    // Nothing to rewrite: px stickers are marked with `unit`, and old radius values were already px.
    data = { ...data, version: 8 };
  }
  if (data.version === 8) {
    // Nothing to rewrite: grid stickers become `unit: "cell"` when their view is shown (App upgradeStickers).
    data = { ...data, version: 9 };
  }
  return data as Partial<SavedState>;
}

/**
 * The saved state, or null when there is none yet (first run). Throws when it exists but could not be
 * read: the caller must then not save, or the example data would overwrite the user's.
 */
export async function loadState(): Promise<Partial<SavedState> | null> {
  const raw = await invoke<string | null>("load_state");
  if (!raw) return null;
  const data = JSON.parse(raw);
  return data && typeof data === "object" ? migrate(data) : null;
}

export async function saveState(state: SavedState) {
  try {
    await invoke("save_state", { json: JSON.stringify(state, null, 2) });
  } catch (e) {
    console.error("saveState failed", e);
  }
}

// ---------- sticker files (see save_sticker / read_sticker in src-tauri/src/lib.rs) ----------

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
};

export const stickerExt = (mime: string) =>
  Object.entries(MIME).find(([, m]) => m === mime)?.[0] ?? null;

/** Copies the image into the app's stickers folder and returns its file name. */
export async function saveStickerFile(bytes: ArrayBuffer, ext: string): Promise<string> {
  const name = `${crypto.randomUUID()}.${ext}`;
  await invoke("save_sticker", new Uint8Array(bytes), { headers: { name } });
  return name;
}

/** Loads a sticker image as an object URL for <img src>. */
export async function readStickerUrl(name: string): Promise<string> {
  const buf = await invoke<ArrayBuffer>("read_sticker", { name });
  const ext = name.split(".").pop()!.toLowerCase();
  return URL.createObjectURL(new Blob([buf], { type: MIME[ext] ?? "image/png" }));
}

export async function pruneStickerFiles(keep: string[]) {
  try {
    await invoke("prune_stickers", { keep });
  } catch (e) {
    console.error("pruneStickers failed", e);
  }
}
