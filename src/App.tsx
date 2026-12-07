import { useEffect, useState } from "react";
import { getCurrentWindow, Effect } from "@tauri-apps/api/window";
import { CalendarDays, Lock, LockOpen, Palette, Pin, PinOff, Sticker, X } from "lucide-react";
import { THEMES, applyTheme } from "./themes";
import { SAMPLE_BLOCKS } from "./sampleData";
import { WeekGrid } from "./components/WeekGrid";
import type { GridSettings } from "./types";
import "./App.css";

const appWindow = getCurrentWindow();

const DEFAULT_GRID: GridSettings = { startHour: 9, endHour: 26, snap: 0.5 };

function weekLabel(now: Date) {
  const mon = new Date(now);
  mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return `${mon.getMonth() + 1}.${mon.getDate()} – ${sun.getMonth() + 1}.${sun.getDate()}`;
}

export default function App() {
  const [themeIdx, setThemeIdx] = useState(0);
  const [pinned, setPinned] = useState(false);
  const [locked, setLocked] = useState(false);
  const theme = THEMES[themeIdx];

  // The config flag is not reliably applied at window creation on Windows, so enforce it once on mount.
  useEffect(() => {
    appWindow.setAlwaysOnBottom(true);
  }, []);

  useEffect(() => {
    applyTheme(theme);
    // Glass blurs the desktop behind the window with Windows acrylic; paper is opaque.
    if (theme.style === "glass") appWindow.setEffects({ effects: [Effect.Acrylic] });
    else appWindow.clearEffects();
  }, [theme]);

  async function togglePin() {
    const next = !pinned;
    if (next) {
      await appWindow.setAlwaysOnBottom(false);
      await appWindow.setAlwaysOnTop(true);
    } else {
      await appWindow.setAlwaysOnTop(false);
      await appWindow.setAlwaysOnBottom(true);
    }
    setPinned(next);
  }

  return (
    <div className={`widget ${locked ? "is-locked" : ""}`}>
      <header className="topbar" data-tauri-drag-region>
        <div className="title" data-tauri-drag-region>
          이번 주 <span className="title-sub">{weekLabel(new Date())}</span>
        </div>
        <div className="tools">
          <button className="icon-btn" title="주간 / 하루 보기">
            <CalendarDays size={16} />
          </button>
          <button
            className="icon-btn"
            title={`테마 바꾸기 (지금: ${theme.name})`}
            onClick={() => setThemeIdx((i) => (i + 1) % THEMES.length)}
          >
            <Palette size={16} />
          </button>
          <button className="icon-btn" title="스티커">
            <Sticker size={16} />
          </button>
          <button
            className={`icon-btn ${pinned ? "is-on" : ""}`}
            title={pinned ? "고정 해제 (바탕화면으로)" : "다른 창 위에 고정"}
            onClick={togglePin}
          >
            {pinned ? <Pin size={16} /> : <PinOff size={16} />}
          </button>
          <button className="icon-btn" title="닫기" onClick={() => appWindow.close()}>
            <X size={16} />
          </button>
        </div>
      </header>

      <main className="content">
        <WeekGrid blocks={SAMPLE_BLOCKS} grid={DEFAULT_GRID} />
      </main>

      <footer className="bottombar">
        <span className="hint">{locked ? "잠금 중 · 자물쇠를 누르면 편집할 수 있어요" : "편집 중"}</span>
        <button
          className={`lock-btn ${locked ? "is-on" : ""}`}
          title={locked ? "잠금 해제" : "잠그기"}
          onClick={() => setLocked((l) => !l)}
        >
          {locked ? <Lock size={16} /> : <LockOpen size={16} />}
        </button>
      </footer>
    </div>
  );
}
