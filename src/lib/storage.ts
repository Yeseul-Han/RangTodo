import { invoke } from "@tauri-apps/api/core";
import type { Block, GridSettings } from "../types";
import type { Schedule } from "./schedule";

export type ViewMode = "week" | "day";

/** A named copy of the repeating weekly timetable. */
export interface WeekSlot {
  id: string;
  name: string;
  base: Block[];
  savedAt: number;
}

/**
 * Everything persisted to %APPDATA%\com.timetable.widget\state.json.
 * Bump `version` on breaking changes and add a step to migrate().
 */
export interface SavedState {
  version: 2;
  schedule: Schedule;
  slots: WeekSlot[];
  grid: GridSettings;
  themeId: string;
  locked: boolean;
  pinned: boolean;
  view: ViewMode;
}

/** v1 (2026-12-07): a single `blocks` array, which becomes the repeating base. */
function migrate(data: Record<string, unknown>): Partial<SavedState> {
  if (data.version === 1 || (data.version === undefined && Array.isArray(data.blocks))) {
    const { blocks, ...rest } = data;
    return { ...(rest as Partial<SavedState>), version: 2, schedule: { base: blocks as Block[], weeks: {} } };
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
