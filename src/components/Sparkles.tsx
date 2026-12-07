import { useCallback, useState } from "react";

interface Burst {
  id: number;
  x: number;
  y: number;
  big: boolean;
}

let nextId = 1;

/**
 * Little particle bursts in the palette colors, used when a task is checked off.
 * `big` is for finishing everything planned for today.
 */
export function useSparkles() {
  const [bursts, setBursts] = useState<Burst[]>([]);
  const spawn = useCallback((x: number, y: number, big = false) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = nextId++;
    setBursts((b) => [...b, { id, x, y, big }]);
    setTimeout(() => setBursts((b) => b.filter((x) => x.id !== id)), big ? 1400 : 800);
  }, []);
  return { bursts, spawn };
}

export function SparkleLayer({ bursts }: { bursts: Burst[] }) {
  return (
    <div className="sparkles" aria-hidden>
      {bursts.map((b) => {
        const count = b.big ? 26 : 9;
        const dist = b.big ? 140 : 26;
        return (
          <div key={b.id} className={`burst ${b.big ? "is-big" : ""}`} style={{ left: b.x, top: b.y }}>
            {b.big && <div className="burst-ring" />}
            {Array.from({ length: count }, (_, i) => {
              const angle = (i / count) * Math.PI * 2 + (b.id % 7) * 0.3;
              const r = dist * (0.6 + ((i * 37) % 10) / 25);
              return (
                <span
                  key={i}
                  className="spark"
                  style={{
                    ["--dx" as string]: `${Math.cos(angle) * r}px`,
                    ["--dy" as string]: `${Math.sin(angle) * r}px`,
                    ["--c" as string]: `var(--b${i % 4})`,
                    ["--s" as string]: `${b.big ? 5 + (i % 3) * 2 : 3 + (i % 2)}px`,
                    animationDelay: `${b.big ? (i % 5) * 40 : 0}ms`,
                  }}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
