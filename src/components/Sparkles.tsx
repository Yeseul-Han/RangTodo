import { useCallback, useState } from "react";

interface Burst {
  id: number;
  x: number;
  y: number;
}

let nextId = 1;

const COUNT = 9;
const DIST = 26;

/** Little particle bursts in the palette colors, used when a task is checked off. */
export function useSparkles() {
  const [bursts, setBursts] = useState<Burst[]>([]);
  const spawn = useCallback((x: number, y: number) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = nextId++;
    setBursts((b) => [...b, { id, x, y }]);
    setTimeout(() => setBursts((b) => b.filter((x) => x.id !== id)), 800);
  }, []);
  return { bursts, spawn };
}

export function SparkleLayer({ bursts }: { bursts: Burst[] }) {
  return (
    <div className="sparkles" aria-hidden>
      {bursts.map((b) => (
        <div key={b.id} className="burst" style={{ left: b.x, top: b.y }}>
          {Array.from({ length: COUNT }, (_, i) => {
            const angle = (i / COUNT) * Math.PI * 2 + (b.id % 7) * 0.3;
            const r = DIST * (0.6 + ((i * 37) % 10) / 25);
            return (
              <span
                key={i}
                className="spark"
                style={{
                  ["--dx" as string]: `${Math.cos(angle) * r}px`,
                  ["--dy" as string]: `${Math.sin(angle) * r}px`,
                  ["--c" as string]: `var(--b${i % 4})`,
                  ["--s" as string]: `${3 + (i % 2)}px`,
                }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
