import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Archive,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Lock,
  LockOpen,
  Palette,
  Pin,
  PinOff,
  Sticker,
  X,
} from "lucide-react";
import { THEMES, applyTheme } from "./themes";
import { SAMPLE_BLOCKS } from "./sampleData";
import { TimeGrid, type Column } from "./components/TimeGrid";
import { BlockEditor } from "./components/BlockEditor";
import { BlockMenu } from "./components/BlockMenu";
import { SlotPanel } from "./components/SlotPanel";
import { useHistory } from "./hooks/useHistory";
import { loadState, saveState, type ViewMode, type WeekSlot } from "./lib/storage";
import * as S from "./lib/schedule";
import { DAY_NAMES, mondayOf } from "./lib/time";
import type { Block, DayIndex, GridSettings } from "./types";
import "./App.css";

const appWindow = getCurrentWindow();

const DEFAULT_GRID: GridSettings = { startHour: 9, endHour: 26, snap: 0.5 };
const SAVE_DELAY_MS = 400;
const DAY_MS = 86_400_000;

/** The calendar day the grid treats as today: before the grid starts, after-midnight hours belong to yesterday. */
function gridToday(grid: GridSettings) {
  const now = new Date();
  const h = now.getHours() + now.getMinutes() / 60;
  if (h < grid.startHour && h + 24 <= grid.endHour) now.setDate(now.getDate() - 1);
  now.setHours(0, 0, 0, 0);
  return now;
}

const dayDiff = (a: Date, b: Date) => Math.round((a.getTime() - b.getTime()) / DAY_MS);
const md = (d: Date) => `${d.getMonth() + 1}.${d.getDate()}`;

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
  const history = useHistory<S.Schedule>(S.EMPTY_SCHEDULE);
  const schedule = history.value;
  const [slots, setSlots] = useState<WeekSlot[]>([]);
  const [grid, setGrid] = useState<GridSettings>(DEFAULT_GRID);
  const [themeId, setThemeId] = useState(THEMES[0].id);
  const [pinned, setPinned] = useState(false);
  const [locked, setLocked] = useState(false);
  const [view, setView] = useState<ViewMode>("week");
  const [loaded, setLoaded] = useState(false);

  /** Any date in the viewed week (week view) or the viewed day (day view) */
  const [cursor, setCursor] = useState(() => gridToday(DEFAULT_GRID));
  const [scope, setScope] = useState<S.EditScope>("all");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ block: Block; isNew: boolean } | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [slotsOpen, setSlotsOpen] = useState(false);

  const theme = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
  const key = S.weekKey(cursor);
  const weekBlocks = useMemo(() => S.resolveWeek(schedule, key), [schedule, key]);
  const changeCount = S.weekChangeCount(schedule, key);

  // ---------- load / save ----------

  useEffect(() => {
    loadState().then((s) => {
      history.reset(s?.schedule?.base ? s.schedule : { base: SAMPLE_BLOCKS, weeks: {} });
      if (Array.isArray(s?.slots)) setSlots(s.slots);
      const g = s?.grid ? { ...DEFAULT_GRID, ...s.grid } : DEFAULT_GRID;
      setGrid(g);
      setCursor(gridToday(g));
      if (s?.themeId) setThemeId(s.themeId);
      if (s?.locked) setLocked(true);
      if (s?.view === "day") setView("day");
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
      () => saveState({ version: 2, schedule, slots, grid, themeId, locked, pinned, view }),
      SAVE_DELAY_MS,
    );
    return () => clearTimeout(t);
  }, [loaded, schedule, slots, grid, themeId, locked, pinned, view]);

  // ---------- theme ----------

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // ---------- focus: opaque and in front while in use, see-through on the desktop otherwise ----------

  const [focused, setFocused] = useState(true);
  const pinnedRef = useRef(pinned);
  pinnedRef.current = pinned;

  useEffect(() => {
    // Focus has two sides on Windows: the native window (Tauri's onFocusChanged) and the WebView2
    // page inside it (document.hasFocus(), whose focus/blur events are unreliable). Treat the widget
    // as focused if either says so, re-checked on every press and on a short interval.
    let windowFocused = false;
    let current = document.hasFocus();
    setFocused(current);
    const sync = () => {
      const now = windowFocused || document.hasFocus();
      if (now === current) return;
      current = now;
      setFocused(now);
      if (pinnedRef.current) return;
      if (now) {
        // Leave the desktop layer and come to the front. Toggling always-on-top is what
        // actually raises the window in the z-order on Windows.
        appWindow
          .setAlwaysOnBottom(false)
          .then(() => appWindow.setAlwaysOnTop(true))
          .then(() => appWindow.setAlwaysOnTop(false));
      } else {
        appWindow.setAlwaysOnBottom(true);
      }
    };
    const unlisten = appWindow.onFocusChanged(({ payload }) => {
      windowFocused = payload;
      sync();
    });
    const timer = setInterval(sync, 300);
    window.addEventListener("pointerdown", sync, true);
    window.addEventListener("focus", sync);
    window.addEventListener("blur", sync);
    return () => {
      clearInterval(timer);
      unlisten.then((f) => f());
      window.removeEventListener("pointerdown", sync, true);
      window.removeEventListener("focus", sync);
      window.removeEventListener("blur", sync);
    };
  }, []);

  // ---------- navigation ----------

  const today = gridToday(grid);
  const monday = mondayOf(cursor);
  const columns: Column[] = useMemo(() => {
    if (view === "day") return [{ day: ((cursor.getDay() + 6) % 7) as DayIndex, date: cursor }];
    return DAY_NAMES.map((_, i) => ({ day: i as DayIndex, date: new Date(monday.getTime() + i * DAY_MS) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, cursor.getTime()]);

  function move(dir: -1 | 1) {
    const d = new Date(cursor);
    d.setDate(d.getDate() + dir * (view === "week" ? 7 : 1));
    setCursor(d);
    setSelectedId(null);
  }

  let title: string;
  let subtitle: string;
  if (view === "week") {
    const w = Math.round(dayDiff(monday, mondayOf(today)) / 7);
    title = w === 0 ? "이번 주" : w === 1 ? "다음 주" : w === -1 ? "지난주" : `${monday.getMonth() + 1}월`;
    subtitle = `${md(monday)} – ${md(new Date(monday.getTime() + 6 * DAY_MS))}`;
  } else {
    const d = dayDiff(cursor, today);
    title = d === 0 ? "오늘" : d === 1 ? "내일" : d === -1 ? "어제" : `${cursor.getMonth() + 1}월 ${cursor.getDate()}일`;
    subtitle = `${md(cursor)} (${DAY_NAMES[(cursor.getDay() + 6) % 7]})`;
  }
  const isCurrent = view === "week" ? key === S.weekKey(today) : dayDiff(cursor, today) === 0;

  // ---------- block operations ----------

  const sourceOf = (id: string) => weekBlocks.find((b) => b.id === id)?.source ?? "base";

  const updateBlock = useCallback(
    (b: Block) => history.set((s) => S.updateBlock(s, key, b, scope)),
    [history, key, scope],
  );

  const deleteBlock = useCallback(
    (id: string) => {
      history.set((s) => S.deleteBlock(s, key, id, scope));
      setSelectedId(null);
      setEditing(null);
      setMenu(null);
    },
    [history, key, scope],
  );

  function duplicateBlock(id: string) {
    const b = weekBlocks.find((x) => x.id === id);
    if (!b) return;
    const dur = b.end - b.start;
    // Right after the original if it fits, otherwise the same time on the next day.
    const copy: Block =
      b.end + dur <= grid.endHour
        ? { ...b, id: crypto.randomUUID(), start: b.end, end: b.end + dur }
        : { ...b, id: crypto.randomUUID(), day: ((b.day + 1) % 7) as DayIndex };
    // A copy of a this-week-only block is this-week-only too.
    history.set((s) => S.createBlock(s, key, copy, b.source === "base" ? scope : "week"));
    setSelectedId(copy.id);
  }

  function saveEditor(b: Block) {
    if (editing?.isNew) history.set((s) => S.createBlock(s, key, b, scope));
    else updateBlock(b);
    setSelectedId(b.id);
    setEditing(null);
  }

  // ---------- slots ----------

  function saveSlot(name: string) {
    setSlots((list) => [...list, { id: crypto.randomUUID(), name, base: schedule.base, savedAt: Date.now() }]);
  }
  function overwriteSlot(id: string) {
    setSlots((list) => list.map((x) => (x.id === id ? { ...x, base: schedule.base, savedAt: Date.now() } : x)));
  }
  function loadSlot(id: string) {
    const slot = slots.find((x) => x.id === id);
    if (slot) history.set((s) => S.replaceBase(s, slot.base));
    setSelectedId(null);
  }

  // ---------- lock / pin ----------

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

  const keyState = useRef({ locked, editing, selectedId, weekBlocks, move });
  keyState.current = { locked, editing, selectedId, weekBlocks, move };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const s = keyState.current;
      if (s.editing) return;
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        s.move(e.key === "ArrowLeft" ? -1 : 1);
        return;
      }
      if (s.locked) return;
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
        const b = s.weekBlocks.find((x) => x.id === s.selectedId);
        if (b) setEditing({ block: b, isNew: false });
      } else if (e.key === "Escape") {
        setSelectedId(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [history, deleteBlock]);

  // Suppress the webview's default right-click menu (Reload / Inspect) everywhere.
  useEffect(() => {
    const block = (e: MouseEvent) => e.preventDefault();
    window.addEventListener("contextmenu", block);
    return () => window.removeEventListener("contextmenu", block);
  }, []);

  const menuBlock = menu ? weekBlocks.find((b) => b.id === menu.id) : undefined;
  const deleteLabel = (src: S.BlockSource) =>
    src === "added" ? "삭제" : scope === "week" ? view === "week" ? "삭제 (이 주만)" : "삭제 (이 날만)" : "삭제 (매주)";

  return (
    <div className={`widget ${focused ? "is-focused" : ""} ${locked ? "is-locked" : ""} ${scope === "week" && !locked ? "is-week-scope" : ""}`}>
      <header className="topbar" data-tauri-drag-region>
        <div className="nav" data-tauri-drag-region>
          <button className="icon-btn icon-btn-sm" title="이전" onClick={() => move(-1)}>
            <ChevronLeft size={16} />
          </button>
          <button
            className={`title ${isCurrent ? "" : "is-away"}`}
            title={isCurrent ? undefined : view === "week" ? "이번 주로" : "오늘로"}
            onClick={() => setCursor(today)}
          >
            {title} <span className="title-sub">{subtitle}</span>
          </button>
          <button className="icon-btn icon-btn-sm" title="다음" onClick={() => move(1)}>
            <ChevronRight size={16} />
          </button>
        </div>
        <div className="tools">
          <button
            className="icon-btn"
            title={view === "week" ? "하루 보기" : "주간 보기"}
            onClick={() => {
              // Switching to the day view of the current week opens today, otherwise that week's Monday.
              if (view === "week") setCursor(key === S.weekKey(today) ? today : monday);
              setView(view === "week" ? "day" : "week");
            }}
          >
            {view === "week" ? <CalendarDays size={16} /> : <CalendarRange size={16} />}
          </button>
          <button
            className={`icon-btn ${slotsOpen ? "is-on" : ""}`}
            title="주간 시간표 보관함"
            data-slot-toggle
            onClick={() => setSlotsOpen((o) => !o)}
          >
            <Archive size={16} />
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
        <TimeGrid
          columns={columns}
          blocks={weekBlocks}
          showMemo={view === "day"}
          grid={grid}
          locked={locked}
          selectedId={selectedId}
          pending={editing?.isNew ? editing.block : null}
          onSelect={setSelectedId}
          onChange={updateBlock}
          onCreate={(b) => setEditing({ block: b, isNew: true })}
          onEdit={(id) => {
            const b = weekBlocks.find((x) => x.id === id);
            if (b) setEditing({ block: b, isNew: false });
          }}
          onMenu={(id, x, y) => setMenu({ id, x, y })}
        />
      </main>

      <footer className="bottombar">
        {locked ? (
          <span className="hint">잠금 중 · 자물쇠를 누르면 편집할 수 있어요</span>
        ) : (
          <div className="bottom-left">
            <div className="segment" role="radiogroup" aria-label="수정 범위">
              <button
                className={scope === "all" ? "is-on" : ""}
                onClick={() => setScope("all")}
                title="수정하면 매주 반복되는 시간표가 바뀌어요"
              >
                매주
              </button>
              <button
                className={scope === "week" ? "is-on" : ""}
                onClick={() => setScope("week")}
                title={view === "week" ? "수정해도 이 주에만 적용돼요" : "수정해도 이 날에만 적용돼요"}
              >
                {view === "week" ? "이 주만" : "이 날만"}
              </button>
            </div>
            {changeCount > 0 && (
              <button
                className="chip"
                title="이 주에만 바꾼 내용을 모두 지우고 매주 시간표로 되돌려요"
                onClick={() => history.set((s) => S.revertWeek(s, key))}
              >
                이 주 변경 {changeCount}개 · 되돌리기
              </button>
            )}
          </div>
        )}
        <button className={`lock-btn ${locked ? "is-on" : ""}`} title={locked ? "잠금 해제" : "잠그기"} onClick={toggleLock}>
          {locked ? <Lock size={16} /> : <LockOpen size={16} />}
        </button>
      </footer>

      {slotsOpen && (
        <SlotPanel
          slots={slots}
          onSaveNew={saveSlot}
          onOverwrite={overwriteSlot}
          onLoad={loadSlot}
          onDelete={(id) => setSlots((list) => list.filter((x) => x.id !== id))}
          onClose={() => setSlotsOpen(false)}
        />
      )}

      {menu && menuBlock && (
        <BlockMenu
          x={menu.x}
          y={menu.y}
          color={menuBlock.color}
          source={menuBlock.source}
          deleteLabel={deleteLabel(menuBlock.source)}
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
          onSkipWeek={() => {
            history.set((s) => S.skipThisWeek(s, key, menuBlock.id));
            setSelectedId(null);
            setMenu(null);
          }}
          onRevert={() => {
            history.set((s) => S.revertBlock(s, key, menuBlock.id));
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
          note={
            editing.isNew
              ? scope === "week"
                ? view === "week" ? "이 주에만 추가돼요" : "이 날에만 추가돼요"
                : "매주 반복돼요"
              : sourceOf(editing.block.id) !== "base" || scope === "week"
                ? "이 주에만 적용돼요"
                : "매주 시간표가 바뀌어요"
          }
          deleteLabel={deleteLabel(sourceOf(editing.block.id))}
          onSave={saveEditor}
          onDelete={deleteBlock}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
