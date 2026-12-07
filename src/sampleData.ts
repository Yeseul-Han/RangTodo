import type { Task } from "./types";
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

/** First-run entry in the routine box: the sample routines, to change into your own. */
export function exampleRoutineSlot(): RoutineSlot {
  return { id: crypto.randomUUID(), name: "기본 예시", tasks: SAMPLE_TASKS.filter((t) => t.repeat), savedAt: Date.now() };
}
