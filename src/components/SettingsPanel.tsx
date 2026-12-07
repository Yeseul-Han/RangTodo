import { useEffect, useRef } from "react";
import type { GridSettings } from "../types";
import { formatTime } from "../lib/time";

interface Props {
  grid: GridSettings;
  autostart: boolean | null;
  onGrid: (g: GridSettings) => void;
  onAutostart: (on: boolean) => void;
  /** Asks for confirmation itself */
  onTutorial: () => void;
  /** Window back to the suggested size for the current view */
  onResetSize: () => void;
  /** Number of to-dos, for the "delete all" button */
  taskCount: number;
  /** Asks for confirmation itself */
  onClearTasks: () => void;
  onClose: () => void;
}

const SNAPS = [
  { v: 0.25, label: "15분" },
  { v: 0.5, label: "30분" },
  { v: 1, label: "1시간" },
];

/** Grid range and snap, plus start-with-Windows. */
export function SettingsPanel(props: Props) {
  const { grid, autostart, onGrid, onAutostart, onClose } = props;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: Event) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest("[data-settings-toggle], [data-confirm]")) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);

  const starts = Array.from({ length: 13 }, (_, i) => i); // 00:00 – 12:00
  // The grid may run past midnight into the next morning, up to 24 hours long.
  const ends = Array.from({ length: 24 }, (_, i) => grid.startHour + 4 + i).filter(
    (h) => h <= Math.min(grid.startHour + 24, 30),
  );

  function setStart(start: number) {
    // Keep the same length where possible.
    const len = grid.endHour - grid.startHour;
    const end = Math.min(start + Math.max(4, len), start + 24, 30);
    onGrid({ ...grid, startHour: start, endHour: end });
  }

  const nextDay = (h: number) => (h > 24 || (h === 24 && grid.startHour > 0) ? "다음 날 " : "");

  return (
    <div ref={ref} className="panel" onKeyDown={(e) => e.stopPropagation()}>
      <div className="panel-title">설정</div>

      <div className="theme-section">
        <div className="section-label">시간표에 보이는 시간</div>
        <div className="row range-row">
          <select className="field" value={grid.startHour} onChange={(e) => setStart(Number(e.target.value))}>
            {starts.map((h) => (
              <option key={h} value={h}>
                {formatTime(h)}
              </option>
            ))}
          </select>
          <span className="dash">–</span>
          <select
            className="field"
            value={grid.endHour}
            onChange={(e) => onGrid({ ...grid, endHour: Number(e.target.value) })}
          >
            {ends.map((h) => (
              <option key={h} value={h}>
                {formatTime(h)}
                {nextDay(h) && " (다음 날)"}
              </option>
            ))}
          </select>
        </div>
        <div className="panel-sub">범위 밖에 있는 할일은 칸 위·아래에 개수로 알려줘요.</div>
      </div>

      <div className="theme-section">
        <div className="section-label">시간 표시</div>
        <div className="row">
          <button className={`toggle ${grid.clock12 ? "" : "is-on"}`} onClick={() => onGrid({ ...grid, clock12: false })}>
            24시간 (15:00)
          </button>
          <button className={`toggle ${grid.clock12 ? "is-on" : ""}`} onClick={() => onGrid({ ...grid, clock12: true })}>
            오전·오후 (오후 3:00)
          </button>
        </div>
      </div>

      <div className="theme-section">
        <div className="section-label">끌 때 맞춰지는 단위</div>
        <div className="row">
          {SNAPS.map((s) => (
            <button
              key={s.v}
              className={`toggle ${grid.snap === s.v ? "is-on" : ""}`}
              onClick={() => onGrid({ ...grid, snap: s.v })}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="theme-section">
        <div className="section-label">시작</div>
        <button
          className={`toggle ${autostart ? "is-on" : ""}`}
          disabled={autostart === null}
          onClick={() => onAutostart(!autostart)}
        >
          {autostart ? "윈도우 켤 때 같이 실행 · 켜짐" : "윈도우 켤 때 같이 실행 · 꺼짐"}
        </button>
      </div>

      <div className="theme-section">
        <div className="section-label">창 크기</div>
        <button className="btn" onClick={props.onResetSize}>
          창 크기 기본으로
        </button>
        <div className="panel-sub">주간·하루 보기는 각자 마지막 창 크기를 기억해요.</div>
      </div>

      <div className="theme-section">
        <div className="section-label">할일</div>
        <button className="btn btn-danger-soft" disabled={props.taskCount === 0} onClick={props.onClearTasks}>
          할일 전부 지우기{props.taskCount ? ` (${props.taskCount}개)` : ""}
        </button>
      </div>

      <div className="theme-section">
        <div className="section-label">도움말</div>
        <button className="btn" onClick={props.onTutorial}>
          사용법 보기
        </button>
      </div>
    </div>
  );
}
