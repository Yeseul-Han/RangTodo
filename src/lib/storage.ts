import { invoke } from "@tauri-apps/api/core";
import type { Block, GridSettings, Task, ThemeSlot, ThemeSpec } from "../types";
import { DEFAULT_THEME, PAPER_THEME } from "../themes";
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
  width: number;
}

/**
 * Everything persisted to %APPDATA%\com.timetable.widget\state.json.
 * Bump `version` on breaking changes and add a step to migrate().
 */
export interface SavedState {
  version: 4;
  tasks: Task[];
  slots: RoutineSlot[];
  grid: GridSettings;
  theme: ThemeSpec;
  themeSlots: ThemeSlot[];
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
    data = { ...rest, version: 4, theme: themeId === "paper-default" ? PAPER_THEME : DEFAULT_THEME, themeSlots: [] };
  }
  return data as Partial<SavedState>;
}

export async function loadState(): Promise<Partial<SavedState> | null> {
  try {
    const raw = await invoke<string | null>("load_state");
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && typeof data === "object" ? migrate(data) : null;
  } catch (e) {
    console.error("loadState failed", e);
    return null;
  }
}

export async function saveState(state: SavedState) {
  try {
    await invoke("save_state", { json: JSON.stringify(state, null, 2) });
  } catch (e) {
    console.error("saveState failed", e);
  }
}
