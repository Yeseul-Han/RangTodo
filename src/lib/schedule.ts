/**
 * Schedule model: one repeating weekly timetable ("base") plus per-week overrides.
 *
 * A week override can
 *   - change a base block for that week only   (edits[id] = block)
 *   - remove a base block for that week only   (edits[id] = null)
 *   - add blocks that exist only in that week  (added)
 *
 * All functions are pure and return a new Schedule, so they plug straight into undo history.
 */
import type { Block } from "../types";
import { mondayOf } from "./time";

export type BlockSource = "base" | "changed" | "added";
export interface DisplayBlock extends Block {
  source: BlockSource;
}

export interface WeekOverride {
  edits: Record<string, Block | null>;
  added: Block[];
}

export interface Schedule {
  base: Block[];
  /** Keyed by weekKey() of the week's Monday */
  weeks: Record<string, WeekOverride>;
}

/** "all" edits the repeating timetable; "week" edits only the week being viewed. */
export type EditScope = "all" | "week";

export const EMPTY_SCHEDULE: Schedule = { base: [], weeks: {} };

const pad = (n: number) => String(n).padStart(2, "0");

/** Local-date key of the Monday of the week containing `date`, e.g. "2026-12-07". */
export function weekKey(date: Date) {
  const m = mondayOf(date);
  return `${m.getFullYear()}-${pad(m.getMonth() + 1)}-${pad(m.getDate())}`;
}

function strip(b: Block): Block {
  const { source: _source, ...rest } = b as DisplayBlock;
  return rest;
}

/** Blocks as they appear in one week, each tagged with where it comes from. */
export function resolveWeek(s: Schedule, key: string): DisplayBlock[] {
  const o = s.weeks[key];
  const out: DisplayBlock[] = [];
  for (const b of s.base) {
    if (o && b.id in o.edits) {
      const e = o.edits[b.id];
      if (e) out.push({ ...e, source: "changed" });
    } else {
      out.push({ ...b, source: "base" });
    }
  }
  if (o) for (const b of o.added) out.push({ ...b, source: "added" });
  return out;
}

function sourceOf(s: Schedule, key: string, id: string): BlockSource | null {
  const o = s.weeks[key];
  if (o?.added.some((b) => b.id === id)) return "added";
  if (o && id in o.edits) return "changed";
  if (s.base.some((b) => b.id === id)) return "base";
  return null;
}

/** Apply fn to one week's override, dropping the override entirely when it becomes empty. */
function withWeek(s: Schedule, key: string, fn: (o: WeekOverride) => WeekOverride): Schedule {
  const next = fn(s.weeks[key] ?? { edits: {}, added: [] });
  const weeks = { ...s.weeks };
  if (Object.keys(next.edits).length === 0 && next.added.length === 0) delete weeks[key];
  else weeks[key] = next;
  return { ...s, weeks };
}

function withoutEdit(o: WeekOverride, id: string): WeekOverride {
  const { [id]: _removed, ...edits } = o.edits;
  return { ...o, edits };
}

export function updateBlock(s: Schedule, key: string, block: Block, scope: EditScope): Schedule {
  const b = strip(block);
  const src = sourceOf(s, key, b.id);
  if (src === "added") return withWeek(s, key, (o) => ({ ...o, added: o.added.map((x) => (x.id === b.id ? b : x)) }));
  // A block already changed for this week stays a this-week change, whatever the scope:
  // editing the base instead would be invisible here.
  if (src === "changed" || (src === "base" && scope === "week")) {
    return withWeek(s, key, (o) => ({ ...o, edits: { ...o.edits, [b.id]: b } }));
  }
  if (src === "base") return { ...s, base: s.base.map((x) => (x.id === b.id ? b : x)) };
  return s;
}

export function createBlock(s: Schedule, key: string, block: Block, scope: EditScope): Schedule {
  const b = strip(block);
  return scope === "week"
    ? withWeek(s, key, (o) => ({ ...o, added: [...o.added, b] }))
    : { ...s, base: [...s.base, b] };
}

/** Hide a repeating block in this week only. */
export function skipThisWeek(s: Schedule, key: string, id: string): Schedule {
  return withWeek(s, key, (o) => ({ ...o, edits: { ...o.edits, [id]: null } }));
}

export function deleteBlock(s: Schedule, key: string, id: string, scope: EditScope): Schedule {
  const src = sourceOf(s, key, id);
  if (src === "added") return withWeek(s, key, (o) => ({ ...o, added: o.added.filter((x) => x.id !== id) }));
  if (scope === "week") return skipThisWeek(s, key, id);
  // Every week: remove from the base and drop all per-week edits of it.
  const weeks: Record<string, WeekOverride> = {};
  for (const [k, o] of Object.entries(s.weeks)) {
    const next = withoutEdit(o, id);
    if (Object.keys(next.edits).length || next.added.length) weeks[k] = next;
  }
  return { base: s.base.filter((x) => x.id !== id), weeks };
}

/** Undo this week's change to one base block. */
export function revertBlock(s: Schedule, key: string, id: string): Schedule {
  return withWeek(s, key, (o) => withoutEdit(o, id));
}

/** Drop every change of this week, including blocks added only to it. */
export function revertWeek(s: Schedule, key: string): Schedule {
  const weeks = { ...s.weeks };
  delete weeks[key];
  return { ...s, weeks };
}

export function weekChangeCount(s: Schedule, key: string) {
  const o = s.weeks[key];
  if (!o) return 0;
  const baseIds = new Set(s.base.map((b) => b.id));
  return Object.keys(o.edits).filter((id) => baseIds.has(id)).length + o.added.length;
}

/** Replace the repeating timetable (loading a save slot). Week overrides are kept;
 *  edits that point at blocks not in the new base are simply ignored by resolveWeek. */
export function replaceBase(s: Schedule, base: Block[]): Schedule {
  return { ...s, base: base.map(strip) };
}
