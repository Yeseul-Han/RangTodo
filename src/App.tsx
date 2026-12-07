import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow, Effect } from "@tauri-apps/api/window";
import { CalendarDays, Lock, LockOpen, Palette, Pin, PinOff, Sticker, X } from "lucide-react";
import { THEMES, applyTheme } from "./themes";
import { SAMPLE_BLOCKS } from "./sampleData";
import { WeekGrid } from "./components/WeekGrid";
import { BlockEditor } from "./components/BlockEditor";
import { BlockMenu } from "./components/BlockMenu";
import { useHistory } from "./hooks/useHistory";
import { loadState, saveState } from "./lib/storage";
import type { Block, DayIndex, GridSettings } from "./types";
import "./App.css";

const appWindow = getCurrentWindow();

const DEFAULT_GRID: GridSettings = { startHour: 9, endHour: 26, snap: 0.5 };
const SAVE_DELAY_MS = 400;

function weekLabel(now: Date) {
  const mon = new Date(now);
  mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return `${mon.getMonth() + 1}.${mon.getDate()} – ${sun.getMonth() + 1}.${sun.getDate()}`;
}

async function applyPin(pinned: boolean) {
  if (pinned) {
    await appWindow.setAlwaysOnBottom(false);
    await appWindow.setAlwaysOnTop(true);
  } else {
    await appWindow.setAlwaysOnTop(false);
    await appWindow.setAlwaysOnBottom(true);
  }
}

export default function App() {
  const history = useHistory<Block[]>([]);
  const blocks = history.value;
  const [grid, setGrid] = useState<GridSettings>(DEFAULT_GRID);
  const [themeId, setThemeId] = useState(THEMES[0].id);
  const [pinned, setPinned] = useState(false);
  const [locked, setLocked] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ block: Block; isNew: boolean } | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);

  const theme = THEMES.find((t) => t.id === themeId) ?? THEMES[0];

  // ---------- load / save ----------

  useEffect(() => {
    loadState().then((s) => {
      history.reset(Array.isArray(s?.blocks) ? s.blocks : SAMPLE_BLOCKS);
      if (s?.grid) setGrid({ ...DEFAULT_GRID, ...s.grid });
      if (s?.themeId) setThemeId(s.themeId);
      if (s?.locked) setLocked(true);
      setPinned(!!s?.pinned);
      // The config's alwaysOnBottom is not reliably applied at window creation on Windows.
      applyPin(!!s?.pinned);
      setLoaded(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(
      () => saveState({ version: 1, blocks, grid, themeId, locked, pinned }),
      SAVE_DELAY_MS,
    );
    return () => clearTimeout(t);
  }, [loaded, blocks, grid, themeId, locked, pinned]);

  // ---------- theme ----------

  useEffect(() => {
    applyTheme(theme);
    // Glass blurs the desktop behind the window with Windows acrylic; paper is opaque.
    if (theme.style === "glass") appWindow.setEffects({ effects: [Effect.Acrylic] });
    else appWindow.clearEffects();
  }, [theme]);

  // ---------- block operations ----------

  const updateBlock = useCallback(
    (b: Block) => history.set((list) => list.map((x) => (x.id === b.id ? b : x))),
    [history],
  );

  const deleteBlock = useCallback(
    (id: string) => {
      history.set((list) => list.filter((x) => x.id !== id));
      setSelectedId(null);
      setEditing(null);
      setMenu(null);
    },
    [history],
  );

  function duplicateBlock(id: string) {
    const b = blocks.find((x) => x.id === id);
    if (!b) return;
    const dur = b.end - b.start;
    // Right after the original if it fits, otherwise the same time on the next day.
    const copy: Block =
      b.end + dur <= grid.endHour
        ? { ...b, id: crypto.randomUUID(), start: b.end, end: b.end + dur }
        : { ...b, id: crypto.randomUUID(), day: ((b.day + 1) % 7) as DayIndex };
    history.set((list) => [...list, copy]);
    setSelectedId(copy.id);
  }

  function saveEditor(b: Block) {
    if (editing?.isNew) history.set((list) => [...list, b]);
    else updateBlock(b);
    setSelectedId(b.id);
    setEditing(null);
  }

  // ---------- lock ----------

  function toggleLock() {
    const next = !locked;
    setLocked(next);
    if (next) {
      setSelectedId(null);
      setEditing(null);
      setMenu(null);
    }
  }

  async function togglePin() {
    const next = !pinned;
    await applyPin(next);
    setPinned(next);
  }

  // ---------- keyboard ----------

  const keyState = useRef({ locked, editing, selectedId });
  keyState.current = { locked, editing, selectedId };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const s = keyState.current;
      if (s.locked || s.editing) return;
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) history.redo();
        else history.undo();
      } else if (ctrl && e.key.toLowerCase() === "y") {
        e.preventDefault();
        history.redo();
      } else if ((e.key === "Delete" || e.key === "Backspace") && s.selectedId) {
        deleteBlock(s.selectedId);
      } else if (e.key === "Enter" && s.selectedId) {
        const b = blocks.find((x) => x.id === s.selectedId);
        if (b) setEditing({ block: b, isNew: false });
      } else if (e.key === "Escape") {
        setSelectedId(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [history, deleteBlock, blocks]);

  // Suppress the webview's default right-click menu (Reload / Inspect) everywhere.
  useEffect(() => {
    const block = (e: MouseEvent) => e.preventDefault();
    window.addEventListener("contextmenu", block);
    return () => window.removeEventListener("contextmenu", block);
  }, []);

  const menuBlock = menu ? blocks.find((b) => b.id === menu.id) : undefined;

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
            onClick={() => setThemeId(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length].id)}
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
        <WeekGrid
          blocks={blocks}
          grid={grid}
          locked={locked}
          selectedId={selectedId}
          pending={editing?.isNew ? editing.block : null}
          onSelect={setSelectedId}
          onChange={updateBlock}
          onCreate={(b) => setEditing({ block: b, isNew: true })}
          onEdit={(id) => {
            const b = blocks.find((x) => x.id === id);
            if (b) setEditing({ block: b, isNew: false });
          }}
          onMenu={(id, x, y) => setMenu({ id, x, y })}
        />
      </main>

      <footer className="bottombar">
        <span className="hint">
          {locked
            ? "잠금 중 · 자물쇠를 누르면 편집할 수 있어요"
            : "빈 칸을 끌어서 추가 · 더블클릭으로 편집 · 우클릭 메뉴"}
        </span>
        <button className={`lock-btn ${locked ? "is-on" : ""}`} title={locked ? "잠금 해제" : "잠그기"} onClick={toggleLock}>
          {locked ? <Lock size={16} /> : <LockOpen size={16} />}
        </button>
      </footer>

      {menu && menuBlock && (
        <BlockMenu
          x={menu.x}
          y={menu.y}
          color={menuBlock.color}
          onClose={() => setMenu(null)}
          onEdit={() => {
            setEditing({ block: menuBlock, isNew: false });
            setMenu(null);
          }}
          onDuplicate={() => {
            duplicateBlock(menuBlock.id);
            setMenu(null);
          }}
          onColor={(color) => {
            updateBlock({ ...menuBlock, color });
            setMenu(null);
          }}
          onDelete={() => deleteBlock(menuBlock.id)}
        />
      )}

      {editing && (
        <BlockEditor
          key={editing.block.id}
          block={editing.block}
          isNew={editing.isNew}
          grid={grid}
          onSave={saveEditor}
          onDelete={deleteBlock}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
