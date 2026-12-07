import { invoke } from "@tauri-apps/api/core";
import type { Block, GridSettings } from "../types";

/** Everything persisted to %APPDATA%\com.timetable.widget\state.json. Bump version on breaking changes. */
export interface SavedState {
  version: 1;
  blocks: Block[];
  grid: GridSettings;
  themeId: string;
  locked: boolean;
  pinned: boolean;
}

export async function loadState(): Promise<Partial<SavedState> | null> {
  try {
    const raw = await invoke<string | null>("load_state");
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && typeof data === "object" ? data : null;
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
