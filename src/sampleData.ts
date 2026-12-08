import type { DayIndex, Task } from "./types";
import type { RoutineSlot } from "./lib/storage";

/** First-run content: a few routines on the grid and a couple of unplanned to-dos. */
export const SAMPLE_TASKS: Task[] = [
  { id: "s1", title: "운동", color: 3, repeat: true, slot: { day: 0, start: 19, end: 20 } },
  { id: "s2", title: "운동", color: 3, repeat: true, slot: { day: 3, start: 19, end: 20 } },
  { id: "s3", title: "영어 공부", color: 1, repeat: true, slot: { day: 1, start: 9, end: 10 } },
  { id: "s4", title: "영어 공부", color: 1, repeat: true, slot: { day: 4, start: 9, end: 10 } },
  { id: "s5", title: "주간 정리", color: 2, repeat: true, slot: { day: 6, start: 21, end: 22 } },
  { id: "s6", title: "빨래하기", color: 0, repeat: false },
  { id: "s7", title: "책 반납", color: 0, repeat: false },
];

/**
 * The example routine shipped with the app (first-run routine box): a plain week in Korean that fits the
 * default 09:00–02:00 grid, for people to load and change into their own. Colors: 0 일, 1 공부, 2 생활, 3 운동.
 */
const EXAMPLE_ROUTINE: [title: string, color: number, day: number, start: number, end: number][] = [
  ["운동", 3, 0, 19, 20],
  ["운동", 3, 2, 19, 20],
  ["운동", 3, 4, 19, 20],
  ["영어 공부", 1, 1, 9, 10.5],
  ["영어 공부", 1, 3, 9, 10.5],
  ["프로젝트", 0, 0, 14, 16],
  ["프로젝트", 0, 2, 14, 16],
  ["독서", 2, 3, 21, 22],
  ["청소", 2, 5, 10, 11],
  ["장보기", 2, 6, 15, 16],
  ["주간 정리", 1, 6, 21, 22],
];

export const EXAMPLE_ROUTINE_NAME = "예시 루틴";

/** First-run entry in the routine box. */
export function exampleRoutineSlot(): RoutineSlot {
  return {
    id: crypto.randomUUID(),
    name: EXAMPLE_ROUTINE_NAME,
    tasks: EXAMPLE_ROUTINE.map(([title, color, day, start, end]) => ({
      id: crypto.randomUUID(),
      title,
      color,
      repeat: true,
      slot: { day: day as DayIndex, start, end },
    })),
    savedAt: Date.now(),
  };
}
