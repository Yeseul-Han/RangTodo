import { useEffect, useState } from "react";
import type { Block, GridSettings } from "../types";

const DAY_NAMES = ["월", "화", "수", "목", "금", "토", "일"];

function mondayOf(date: Date) {
  const d = new Date(date);
  const offset = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - offset);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function formatTime(h: number) {
  const hh = Math.floor(h) % 24;
  const mm = Math.round((h % 1) * 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/** Current time as grid hours; after-midnight times map past 24 when the grid extends there. */
function nowHours(grid: GridSettings, now: Date) {
  const h = now.getHours() + now.getMinutes() / 60;
  return h < grid.startHour && h + 24 <= grid.endHour ? h + 24 : h;
}

interface Props {
  blocks: Block[];
  grid: GridSettings;
}

export function WeekGrid({ blocks, grid }: Props) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const monday = mondayOf(now);
  const span = grid.endHour - grid.startHour;
  const pct = (h: number) => `${((h - grid.startHour) / span) * 100}%`;

  // After midnight but before the grid start, "today" in the grid is still yesterday's column.
  const nh = nowHours(grid, now);
  const todayIdx = ((now.getDay() + 6) % 7 - (nh >= 24 ? 1 : 0) + 7) % 7;
  const showNow = nh >= grid.startHour && nh <= grid.endHour;

  const hours = Array.from({ length: span }, (_, i) => grid.startHour + i);

  return (
    <div className="week">
      <div className="week-head">
        <div className="time-col" />
        {DAY_NAMES.map((name, i) => {
          const d = new Date(monday);
          d.setDate(monday.getDate() + i);
          return (
            <div key={name} className={`day-head ${i === todayIdx ? "is-today" : ""}`}>
              <span className="day-name">{name}</span>
              <span className="day-date">{d.getDate()}</span>
            </div>
          );
        })}
      </div>

      <div className="week-body">
        <div className="time-col">
          {hours.map((h) => (
            <div key={h} className="time-label" style={{ top: pct(h) }}>
              {String(h % 24).padStart(2, "0")}
            </div>
          ))}
        </div>

        <div className="day-cols">
          {hours.map((h) => (
            <div key={h} className="hour-line" style={{ top: pct(h) }} />
          ))}
          {DAY_NAMES.map((name, i) => (
            <div
              key={name}
              className={`day-col ${i === todayIdx ? "is-today" : ""}`}
              style={{ left: `${(i / 7) * 100}%`, width: `${100 / 7}%` }}
            >
              {blocks
                .filter((b) => b.day === i)
                .map((b) => (
                  <div
                    key={b.id}
                    className="block"
                    style={{
                      top: pct(Math.max(b.start, grid.startHour)),
                      height: `calc(${((Math.min(b.end, grid.endHour) - Math.max(b.start, grid.startHour)) / span) * 100}% - 2px)`,
                      ["--bc" as string]: `var(--b${b.color})`,
                    }}
                  >
                    <div className="block-title">{b.title}</div>
                    <div className="block-time">
                      {formatTime(b.start)} – {formatTime(b.end)}
                    </div>
                  </div>
                ))}
            </div>
          ))}
          {showNow && (
            <div
              className="now-line"
              style={{ top: pct(nh), left: `${(todayIdx / 7) * 100}%`, width: `${100 / 7}%` }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
