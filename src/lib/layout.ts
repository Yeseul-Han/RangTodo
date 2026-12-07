import type { Block } from "../types";

export interface Slot {
  col: number;
  cols: number;
}

/**
 * Side-by-side layout for overlapping blocks within one day, like a university timetable.
 * Blocks that overlap (directly or through a chain) form a cluster; each cluster is split
 * into as many columns as it needs, and every block gets the first free column.
 */
export function layoutDay(blocks: Block[]): Map<string, Slot> {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end);
  const result = new Map<string, Slot>();
  let cluster: { id: string; col: number }[] = [];
  let colEnds: number[] = [];
  let clusterEnd = -Infinity;

  const flush = () => {
    const cols = colEnds.length;
    cluster.forEach(({ id, col }) => result.set(id, { col, cols }));
    cluster = [];
    colEnds = [];
    clusterEnd = -Infinity;
  };

  for (const b of sorted) {
    if (cluster.length && b.start >= clusterEnd) flush();
    let col = colEnds.findIndex((end) => end <= b.start);
    if (col === -1) {
      col = colEnds.length;
      colEnds.push(b.end);
    } else {
      colEnds[col] = b.end;
    }
    cluster.push({ id: b.id, col });
    clusterEnd = Math.max(clusterEnd, b.end);
  }
  flush();
  return result;
}
