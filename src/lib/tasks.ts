/**
 * Task logic. Everything here is pure: (tasks, ...) -> tasks, so it plugs into undo history.
 * "key" is always weekKey() of the current week; "todayIdx" is the grid's today (0 = Monday).
 * There is no rollover job: week-dependent state (done, missed, on the grid) is derived on read.
 */
import type { Block, DayIndex, Slot, Task } from "../types";
import { mondayOf } from "./time";

const pad = (n: number) => String(n).padStart(2, "0");

/** Local-date key of the Monday of the week containing `date`, e.g. "2026-12-07". */
export function weekKey(date: Date) {
  const m = mondayOf(date);
  return `${m.getFullYear()}-${pad(m.getMonth() + 1)}-${pad(m.getDate())}`;
}

export const isDone = (t: Task, key: string) => (t.repeat ? t.doneWeek === key : t.doneWeek !== undefined);

/** On this week's grid: routines always, one-offs only in the week they were placed for. */
export const isPlaced = (t: Task, key: string) => !!t.slot && (t.repeat || t.week === key);

export interface GridItem extends Block {
  done: boolean;
  /** Its day has passed without it being checked */
  missed: boolean;
  repeat: boolean;
}

export function gridItems(tasks: Task[], key: string, todayIdx: number): GridItem[] {
  return tasks
    .filter((t) => isPlaced(t, key))
    .map((t) => {
      const done = isDone(t, key);
      return {
        id: t.id,
        title: t.title,
        memo: t.memo,
        color: t.color,
        ...t.slot!,
        done,
        repeat: t.repeat,
        missed: !done && t.slot!.day < todayIdx,
      };
    });
}

export type GroupId = "missed" | "today" | "week" | "someday";

export const GROUP_LABELS: Record<GroupId, string> = {
  missed: "지난 일",
  today: "오늘",
  week: "이번 주",
  someday: "언젠가",
};

/**
 * Sort the list into groups. Missed one-offs float to the top so they can be re-planned.
 * Done tasks stay where they were, checked and struck through (12-08: no separate "완료" group — seeing them
 * ticked off in place feels like progress). A done one-off from an earlier week sits in 언젠가 until cleared.
 */
export function groupTasks(tasks: Task[], key: string, todayIdx: number): Record<GroupId, Task[]> {
  const g: Record<GroupId, Task[]> = { missed: [], today: [], week: [], someday: [] };
  for (const t of tasks) {
    const done = isDone(t, key);
    if (!isPlaced(t, key)) (t.slot && !done ? g.missed : g.someday).push(t);
    else if (t.slot!.day === todayIdx) g.today.push(t);
    else if (!done && t.slot!.day < todayIdx && !t.repeat) g.missed.push(t);
    else g.week.push(t);
  }
  const bySlot = (a: Task, b: Task) =>
    (a.slot?.day ?? 9) - (b.slot?.day ?? 9) || (a.slot?.start ?? 0) - (b.slot?.start ?? 0);
  g.today.sort(bySlot);
  g.week.sort(bySlot);
  return g;
}

/**
 * The day view's to-do list: that day's planned tasks in time order (done ones stay in place,
 * struck through), unscheduled ones below, and missed ones on top when looking at today.
 */
export function dayTodo(tasks: Task[], key: string, todayIdx: number, day: number) {
  const plan: Task[] = [];
  const someday: Task[] = [];
  const missed: Task[] = [];
  for (const t of tasks) {
    const done = isDone(t, key);
    if (isPlaced(t, key)) {
      if (t.slot!.day === day) plan.push(t);
      else if (day === todayIdx && !done && !t.repeat && t.slot!.day < todayIdx) missed.push(t);
    } else if (t.slot) {
      if (day === todayIdx && !done) missed.push(t);
    } else someday.push(t); // done ones stay in place, struck through
  }
  plan.sort((a, b) => a.slot!.start - b.slot!.start);
  return { missed, plan, someday };
}

// ---------- mutations ----------

const map = (tasks: Task[], id: string, fn: (t: Task) => Task) => tasks.map((t) => (t.id === id ? fn(t) : t));

export function addTask(tasks: Task[], title: string, color: number): Task[] {
  return [...tasks, { id: crypto.randomUUID(), title, color, repeat: false }];
}

/** Put a task on the grid. One-offs are tied to the current week. */
export function placeTask(tasks: Task[], id: string, slot: Slot, key: string): Task[] {
  return map(tasks, id, (t) => ({ ...t, slot, week: t.repeat ? undefined : key }));
}

/** Take a task off the grid; it stays in the list. */
export function unplaceTask(tasks: Task[], id: string): Task[] {
  return map(tasks, id, ({ slot: _slot, week: _week, ...t }) => t);
}

export function toggleDone(tasks: Task[], id: string, key: string): Task[] {
  return map(tasks, id, (t) => (isDone(t, key) ? { ...t, doneWeek: undefined } : { ...t, doneWeek: key }));
}

/** Replace a task, keeping the week rules consistent (a one-off on the grid needs a week). */
export function updateTask(tasks: Task[], task: Task, key: string): Task[] {
  const next: Task = { ...task };
  if (next.repeat) delete next.week;
  else if (next.slot && !next.week) next.week = key;
  if (!next.slot) delete next.week;
  return map(tasks, next.id, () => next);
}

export function deleteTask(tasks: Task[], id: string): Task[] {
  return tasks.filter((t) => t.id !== id);
}

/** Remove finished one-offs. Routines stay: their check clears next week. */
/** Remove done one-offs (routines only get unchecked next week); `only` limits it to those ids (one group). */
export function clearDone(tasks: Task[], key: string, only?: Set<string>): Task[] {
  return tasks.filter((t) => t.repeat || !isDone(t, key) || (only && !only.has(t.id)));
}

/** Copy a task. A placed copy goes right after the original if it fits, else the next day. */
export function duplicateTask(tasks: Task[], id: string, endHour: number, key: string): { tasks: Task[]; id: string } {
  const t = tasks.find((x) => x.id === id);
  if (!t) return { tasks, id };
  const copy: Task = { ...t, id: crypto.randomUUID(), doneWeek: undefined };
  if (t.slot && isPlaced(t, key)) {
    const dur = t.slot.end - t.slot.start;
    copy.slot =
      t.slot.end + dur <= endHour
        ? { ...t.slot, start: t.slot.end, end: t.slot.end + dur }
        : { ...t.slot, day: ((t.slot.day + 1) % 7) as DayIndex };
  }
  return { tasks: [...tasks, copy], id: copy.id };
}

/** How the list describes where a task sits, e.g. "화 14:00". */
export function slotLabel(t: Task, key: string, dayNames: string[], fmt: (h: number) => string) {
  if (!t.slot) return "";
  if (!isPlaced(t, key)) return "지난 계획";
  return `${dayNames[t.slot.day]} ${fmt(t.slot.start)}`;
}
