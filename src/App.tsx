import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow, LogicalSize, PhysicalPosition } from "@tauri-apps/api/window";
import {
  Archive,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  MonitorDown,
  Pin,
  Settings as SettingsIcon,
  Sticker as StickerIcon,
  X,
} from "lucide-react";
import { DEFAULT_THEME, applyTheme, opacityOf } from "./themes";
import { SAMPLE_TASKS } from "./sampleData";
import { TimeGrid, type Column, type GridApi } from "./components/TimeGrid";
import { PANEL_MIN, TaskPanel } from "./components/TaskPanel";
import { BlockEditor } from "./components/BlockEditor";
import { BlockMenu } from "./components/BlockMenu";
import { SlotPanel } from "./components/SlotPanel";
import { ThemePanel } from "./components/ThemePanel";
import {
  StickerFrames,
  StickerLayer,
  legacySticker,
  placeBox,
  seedStickerUrl,
  useStickerUrls,
  type StickerGeom,
} from "./components/Stickers";
import { StickerBar } from "./components/StickerBar";
import { SettingsPanel } from "./components/SettingsPanel";
import { ConfirmDialog, type ConfirmRequest } from "./components/ConfirmDialog";
import { Tutorial } from "./components/Tutorial";
import { disable as disableAutostart, enable as enableAutostart, isEnabled as autostartEnabled } from "@tauri-apps/plugin-autostart";
import { SparkleLayer, useSparkles } from "./components/Sparkles";
import { useHistory } from "./hooks/useHistory";
import {
  loadState,
  pruneStickerFiles,
  saveState,
  saveStickerFile,
  stickerExt,
  type PanelState,
  type RoutineSlot,
  type ViewMode,
} from "./lib/storage";
import * as T from "./lib/tasks";
import { DAY_NAMES, clamp, mondayOf, setClock12 } from "./lib/time";
import { BG_PRESETS, averageColor, isPresetImage, useImageUrl } from "./lib/backgrounds";
import type { Block, DayIndex, GridSettings, Sticker, Task, ThemeSlot, ThemeSpec } from "./types";
import "./App.css";

const appWindow = getCurrentWindow();

const DEFAULT_GRID: GridSettings = { startHour: 9, endHour: 26, snap: 0.5 };
const DEFAULT_PANEL: PanelState = { open: true, width: 230 };
const SAVE_DELAY_MS = 400;
const DAY_MS = 86_400_000;
const DRAG_THRESHOLD = 4;
/** New stickers start this wide (CSS px) at most */
const STICKER_START_PX = 150;
/** The timetable never gets narrower than this (px); the list gives way first */
const GRID_MIN = { week: 300, day: 170 };
/** Horizontal padding + gap around grid and list in .content */
const CONTENT_PAD = 36;
/**
 * Narrowest window that fits timetable + list. Narrower than this (the window itself may go down to
 * tauri.conf minWidth for the folded list), the list folds to its strip. Not enforced with
 * setMinSize: on this borderless window that stops dragging the window by its top bar.
 */
const FULL_MIN_W = GRID_MIN.week + PANEL_MIN + CONTENT_PAD + 10;
/** Below this background opacity, text gets a soft halo so it stays readable on the desktop */
const SHEER_BELOW = 0.75;

/** Old (v6) stickers → week stickers in area terms, plus a copy for the day view to start from. */
function upgradeStickers(list: Sticker[], g: StickerGeom): Sticker[] {
  const out: Sticker[] = [];
  for (const s of list) {
    if (s.area) {
      out.push(s);
      continue;
    }
    const week = legacySticker(s, g);
    out.push(week, { ...week, id: crypto.randomUUID(), view: "day" });
  }
  return out;
}

/** Natural size of an image blob, for the sticker's aspect ratio. */
function imageSize(url: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = reject;
    img.src = url;
  });
}

/** The calendar day the grid treats as today: before the grid starts, after-midnight hours belong to yesterday. */
function gridToday(grid: GridSettings) {
  const now = new Date();
  const h = now.getHours() + now.getMinutes() / 60;
  if (h < grid.startHour && h + 24 <= grid.endHour) now.setDate(now.getDate() - 1);
  now.setHours(0, 0, 0, 0);
  return now;
}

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

interface ListDrag {
  id: string;
  pointerId: number;
  x0: number;
  y0: number;
  started: boolean;
  x: number;
  y: number;
  ghost: Block | null;
}

export default function App() {
  const history = useHistory<Task[]>([]);
  const tasks = history.value;
  const [slots, setSlots] = useState<RoutineSlot[]>([]);
  const [grid, setGrid] = useState<GridSettings>(DEFAULT_GRID);
  // Every formatTime() below this render follows the 12/24-hour setting.
  setClock12(!!grid.clock12);
  const [theme, setTheme] = useState<ThemeSpec>(DEFAULT_THEME);
  const [themeSlots, setThemeSlots] = useState<ThemeSlot[]>([]);
  const stickerHist = useHistory<Sticker[]>([]);
  const stickers = stickerHist.value;
  /** Sticker being dragged right now (not in history until the gesture ends) */
  const [stickerDraft, setStickerDraft] = useState<Sticker | null>(null);
  const [stickerMode, setStickerMode] = useState(false);
  const [stickerSel, setStickerSel] = useState<string | null>(null);
  const [pinned, setPinned] = useState(false);
  /** The lock button was removed (7.7); everything stays editable. Kept as a constant for the checks. */
  const locked = false;
  /** The view the user picked (saved) */
  const [viewPref, setView] = useState<ViewMode>("week");
  const [winW, setWinW] = useState(window.innerWidth);
  const [winH, setWinH] = useState(window.innerHeight);
  useEffect(() => {
    const onResize = () => {
      setWinW(window.innerWidth);
      setWinH(window.innerHeight);
    };
    window.addEventListener("resize", onResize);
    // Also watch the page box: emulated / programmatic resizes do not always fire "resize".
    const ro = new ResizeObserver(onResize);
    ro.observe(document.documentElement);
    return () => {
      window.removeEventListener("resize", onResize);
      ro.disconnect();
    };
  }, []);
  const [panel, setPanel] = useState<PanelState>(DEFAULT_PANEL);
  /** Too narrow for seven days: show the day view until the window is wider again (choice kept) */
  const autoDay =
    viewPref === "week" && !panel.listOnly && winW - CONTENT_PAD - (panel.open ? PANEL_MIN : 30) < GRID_MIN.week;
  const view: ViewMode = autoDay ? "day" : viewPref;
  const [loaded, setLoaded] = useState(false);

  const [today, setToday] = useState(() => gridToday(DEFAULT_GRID));
  const todayIdx = ((today.getDay() + 6) % 7) as DayIndex;
  const key = T.weekKey(today);
  const [dayIdx, setDayIdx] = useState<DayIndex>(todayIdx);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ task: Task; isNew: boolean } | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  /** At most one popover panel at a time */
  const [openPanel, setOpenPanel] = useState<"slots" | "theme" | "settings" | null>(null);
  const togglePanel = (p: "slots" | "theme" | "settings") => setOpenPanel((cur) => (cur === p ? null : p));
  const closePanel = useCallback(() => setOpenPanel(null), []);
  /** null until known (or when not running inside Tauri) */
  const [autostart, setAutostart] = useState<boolean | null>(null);
  /** The "정말 …?" popup, if one is open */
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const [tutorialSeen, setTutorialSeen] = useState(true);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [listDrag, setListDrag] = useState<ListDrag | null>(null);
  const gridApi = useRef<GridApi | null>(null);
  const { bursts, spawn } = useSparkles();

  const items = useMemo(() => T.gridItems(tasks, key, todayIdx), [tasks, key, todayIdx]);

  // ---------- layout: opacity, list width, folding the timetable ----------

  const isSheer = opacityOf(theme) < SHEER_BELOW;
  const bgUrl = useImageUrl(theme.image);
  // Pictures picked before 7.12 have no average color yet: measure once so automatic text can use it.
  useEffect(() => {
    if (!bgUrl || theme.imageTone) return;
    let alive = true;
    averageColor(bgUrl).then((tone) => alive && setTheme((t) => (t.image === theme.image ? { ...t, imageTone: tone } : t)));
    return () => {
      alive = false;
    };
  }, [bgUrl, theme.image, theme.imageTone]);
  const bgCredit = bgUrl ? BG_PRESETS.find((b) => theme.image === `preset:${b.id}`)?.credit : undefined;
  const listOnly = !!panel.listOnly;

  // The list gives way before the timetable gets too narrow to read.
  const contentW = winW - CONTENT_PAD;
  const listMax = Math.max(
    PANEL_MIN,
    view === "day" ? contentW - GRID_MIN.day : Math.min(winW * 0.55, contentW - GRID_MIN.week),
  );
  /** No room for both: the list shows as its strip until the window is wider again */
  const listSqueezed = contentW - (view === "day" ? GRID_MIN.day : GRID_MIN.week) < PANEL_MIN;
  const listWidth = clamp(
    view === "day" ? (panel.dayWidth ?? Math.round(winW * 0.45)) : panel.width,
    PANEL_MIN,
    listMax,
  );

  /** Fold the timetable away (the window shrinks to the list) or bring it back. */
  /**
   * Fold the timetable away or bring it back. The window's right edge stays put, so the list
   * (and the fold button above it) stays under the mouse and the timetable opens out to the left.
   */
  async function setListOnly(on: boolean) {
    const h = window.innerHeight;
    const oldW = window.innerWidth;
    const newW = on ? Math.max(320, listWidth + CONTENT_PAD) : Math.max(panel.wideWidth ?? 980, FULL_MIN_W);
    setPanel((p) => (on ? { ...p, listOnly: true, wideWidth: oldW } : { ...p, listOnly: false }));
    try {
      const pos = await appWindow.outerPosition();
      const sf = await appWindow.scaleFactor();
      const x = Math.round(pos.x + (oldW - newW) * sf);
      if (on) {
        await appWindow.setSize(new LogicalSize(newW, h));
        await appWindow.setPosition(new PhysicalPosition(x, pos.y));
      } else {
        // Move first so the wider window never pokes out past the right edge.
        await appWindow.setPosition(new PhysicalPosition(x, pos.y));
        await appWindow.setSize(new LogicalSize(newW, h));
      }
    } catch (e) {
      console.error("resizing the window failed", e);
    }
  }

  // Roll over to a new day / week while the app stays open.
  useEffect(() => {
    const t = setInterval(() => {
      const d = gridToday(grid);
      setToday((cur) => (cur.getTime() === d.getTime() ? cur : d));
    }, 60_000);
    return () => clearInterval(t);
  }, [grid]);

  // ---------- load / save ----------

  useEffect(() => {
    loadState().then((s) => {
      history.reset(Array.isArray(s?.tasks) ? s.tasks : SAMPLE_TASKS);
      if (Array.isArray(s?.slots)) setSlots(s.slots);
      const g = s?.grid ? { ...DEFAULT_GRID, ...s.grid } : DEFAULT_GRID;
      setGrid(g);
      const t = gridToday(g);
      setToday(t);
      setDayIdx(((t.getDay() + 6) % 7) as DayIndex);
      if (s?.theme?.colors?.length === 4) setTheme(s.theme);
      if (Array.isArray(s?.themeSlots)) setThemeSlots(s.themeSlots);
      stickerHist.reset(Array.isArray(s?.stickers) ? s.stickers : []);
      // First run (or first time since help existed): show the tutorial once.
      if (!s?.tutorialSeen) {
        setTutorialSeen(false);
        setTutorialOpen(true);
      }
      if (s) {
        // Clean up image files that no layout uses any more (Rust only removes old ones).
        const used = [...(s.stickers ?? []), ...(s.themeSlots ?? []).flatMap((t) => t.stickers ?? [])].map((x) => x.file);
        // Background pictures the user added live in the same folder.
        const images = [s.theme, ...(s.themeSlots ?? []).map((t) => t.spec)]
          .map((t) => t?.image)
          .filter((x): x is string => !!x && !isPresetImage(x));
        pruneStickerFiles([...new Set([...used, ...images])]);
      }
      if (s?.view === "day") setView("day");
      if (s?.panel) setPanel({ ...DEFAULT_PANEL, ...s.panel });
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
      () => saveState({ version: 7, tasks, slots, grid, theme, themeSlots, stickers, tutorialSeen, locked, pinned, view: viewPref, panel }),
      SAVE_DELAY_MS,
    );
    return () => clearTimeout(t);
  }, [loaded, tasks, slots, grid, theme, themeSlots, stickers, tutorialSeen, locked, pinned, viewPref, panel]);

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

  // ---------- view ----------

  const monday = mondayOf(today);
  const columns: Column[] = useMemo(() => {
    const all = DAY_NAMES.map((_, i) => ({ day: i as DayIndex, date: new Date(monday.getTime() + i * DAY_MS) }));
    return view === "day" ? [all[dayIdx]] : all;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, dayIdx, monday.getTime()]);

  let title: string;
  let subtitle: string;
  if (view === "week") {
    title = "이번 주";
    subtitle = `${md(monday)} – ${md(new Date(monday.getTime() + 6 * DAY_MS))}`;
  } else {
    title = dayIdx === todayIdx ? "오늘" : `${DAY_NAMES[dayIdx]}요일`;
    subtitle = md(columns[0].date);
  }

  // ---------- task operations ----------

  const toggleDone = useCallback(
    (id: string, x: number, y: number) => {
      const t = tasks.find((x) => x.id === id);
      if (!t) return;
      const becomesDone = !T.isDone(t, key);
      const next = T.toggleDone(tasks, id, key);
      history.set(next);
      if (!becomesDone) return;
      spawn(x, y);
    },
    [tasks, key, todayIdx, history, spawn],
  );

  const deleteTask = useCallback(
    (id: string) => {
      history.set((list) => T.deleteTask(list, id));
      setSelectedId(null);
      setEditing(null);
      setMenu(null);
    },
    [history],
  );

  function unplace(id: string) {
    history.set((list) => T.unplaceTask(list, id));
    setSelectedId(null);
    setEditing(null);
    setMenu(null);
  }

  function saveEditor(t: Task) {
    if (editing?.isNew) history.set((list) => T.updateTask([...list, t], t, key));
    else history.set((list) => T.updateTask(list, t, key));
    setSelectedId(t.id);
    setEditing(null);
  }

  function openEditor(id: string) {
    const t = tasks.find((x) => x.id === id);
    if (t) setEditing({ task: t, isNew: false });
  }

  // ---------- dragging a task from the list onto the grid ----------

  const dragRef = useRef<ListDrag | null>(null);

  function onRowPointerDown(id: string, e: React.PointerEvent) {
    if (locked || e.button !== 0) return;
    dragRef.current = { id, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, started: false, x: 0, y: 0, ghost: null };

    const move = (ev: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur || ev.pointerId !== cur.pointerId) return;
      if (!cur.started && Math.hypot(ev.clientX - cur.x0, ev.clientY - cur.y0) < DRAG_THRESHOLD) return;
      const task = tasks.find((x) => x.id === cur.id);
      if (!task) return;
      const pt = gridApi.current?.pointAt(ev.clientX, ev.clientY);
      let ghost: Block | null = null;
      if (pt) {
        const dur = task.slot ? task.slot.end - task.slot.start : 1;
        const start = clamp(Math.floor(pt.hour / grid.snap) * grid.snap, grid.startHour, grid.endHour - dur);
        ghost = { id: "__ghost", day: pt.day, start, end: start + dur, title: task.title, color: task.color };
      }
      dragRef.current = { ...cur, started: true, x: ev.clientX, y: ev.clientY, ghost };
      setListDrag(dragRef.current);
    };
    const up = (ev: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur || ev.pointerId !== cur.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      dragRef.current = null;
      setListDrag(null);
      if (cur.started && cur.ghost) {
        const { day, start, end } = cur.ghost;
        history.set((list) => T.placeTask(list, cur.id, { day, start, end }, key));
        setSelectedId(cur.id);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  // ---------- routine slots ----------

  const routines = () => tasks.filter((t) => t.repeat).map(({ doneWeek: _d, ...t }) => t);

  function saveSlot(name: string) {
    setSlots((list) => [...list, { id: crypto.randomUUID(), name, tasks: routines(), savedAt: Date.now() }]);
  }
  function overwriteSlot(id: string) {
    setSlots((list) => list.map((x) => (x.id === id ? { ...x, tasks: routines(), savedAt: Date.now() } : x)));
  }
  function loadSlot(id: string) {
    const slot = slots.find((x) => x.id === id);
    if (slot) history.set((list) => [...list.filter((t) => !t.repeat), ...slot.tasks]);
    setSelectedId(null);
  }

  // ---------- stickers ----------

  // Where grid and list sit, so stickers can stay stuck to them while things resize.
  const widgetRef = useRef<HTMLDivElement>(null);
  const [geom, setGeom] = useState<StickerGeom | null>(null);
  const geomRef = useRef(geom);
  geomRef.current = geom;
  useLayoutEffect(() => {
    const root = widgetRef.current;
    if (!root) return;
    const measure = () => {
      const w = root.getBoundingClientRect();
      const main = root.querySelector(".content")?.getBoundingClientRect();
      const gridEl = root.querySelector(".grid-wrap")?.getBoundingClientRect();
      const listEl = root.querySelector(".tasks")?.getBoundingClientRect();
      if (!main) return;
      const span = (r: DOMRect | undefined) => (r && r.width > 0 ? { left: r.left - w.left, width: r.width } : null);
      const next: StickerGeom = {
        W: w.width,
        H: w.height,
        top: main.top - w.top,
        height: main.height,
        grid: span(gridEl),
        list: span(listEl),
      };
      setGeom((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    root.querySelectorAll(".content, .grid-wrap, .tasks").forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  });

  // Old stickers (widget fractions) are converted once the layout is known.
  useEffect(() => {
    if (geom && stickers.some((x) => !x.area)) stickerHist.reset(upgradeStickers(stickers, geom));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geom, stickers]);

  // Week and day views each have their own sticker layout.
  /** Too small a window: stickers would only crowd it, so they hide until it grows */
  // (The day view keeps them until the list itself has to fold away.)
  const stickersHidden = (!panel.listOnly && listSqueezed) || winH < 360;
  const shownStickers = useMemo(
    () =>
      stickersHidden ? [] : (stickerDraft ? stickers.map((x) => (x.id === stickerDraft.id ? stickerDraft : x)) : stickers).filter(
        (x) => x.area && (x.view ?? "week") === view,
      ),
    [stickers, stickerDraft, view, stickersHidden],
  );
  const stickerUrls = useStickerUrls(useMemo(() => [...new Set(stickers.map((x) => x.file))], [stickers]));
  const selectedSticker = shownStickers.find((x) => x.id === stickerSel) ?? null;
  /** Stickers per view, visible or not (the theme panel saves all of them) */
  const stickerCounts = useMemo(
    () => ({
      week: stickers.filter((x) => (x.view ?? "week") === "week").length,
      day: stickers.filter((x) => x.view === "day").length,
    }),
    [stickers],
  );

  function commitSticker(next: Sticker) {
    setStickerDraft(null);
    stickerHist.set((list) => list.map((x) => (x.id === next.id ? next : x)));
  }

  function deleteSticker(id: string) {
    setStickerDraft(null);
    stickerHist.set((list) => list.filter((x) => x.id !== id));
    setStickerSel(null);
  }

  /** Copy images into the app folder and place them (at the drop point, or the middle). */
  async function addStickers(files: File[], at?: { x: number; y: number }) {
    const g = geomRef.current;
    if (locked || !g) return;
    const origin = widgetRef.current!.getBoundingClientRect();
    let i = 0;
    for (const file of files) {
      const ext = stickerExt(file.type);
      if (!ext) continue;
      try {
        const bytes = await file.arrayBuffer();
        const url = URL.createObjectURL(new Blob([bytes], { type: file.type }));
        const size = await imageSize(url);
        const name = await saveStickerFile(bytes, ext);
        seedStickerUrl(name, url);
        const px = Math.min(STICKER_START_PX, size.w);
        const sticker: Sticker = {
          id: crypto.randomUUID(),
          file: name,
          view,
          ...placeBox(g, {
            cx: (at ? at.x - origin.left : g.W / 2) + i * 16,
            cy: (at ? at.y - origin.top : g.H / 2) + i * 16,
            w: px,
          }),
          aspect: size.h / size.w || 1,
          rot: 0,
          flip: false,
          opacity: 1,
          layer: "front",
          fadeOnBlocks: true,
        };
        stickerHist.set((list) => [...list, sticker]);
        setStickerSel(sticker.id);
        setStickerMode(true);
        setSelectedId(null);
        i++;
      } catch (e) {
        console.error("adding sticker failed", e);
      }
    }
  }

  // Ctrl+V with an image on the clipboard (not while typing in a field).
  const addRef = useRef(addStickers);
  addRef.current = addStickers;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, textarea")) return;
      const files = [...(e.clipboardData?.items ?? [])]
        .filter((it) => it.kind === "file" && it.type.startsWith("image/"))
        .map((it) => it.getAsFile())
        .filter((f): f is File => !!f);
      if (files.length) {
        e.preventDefault();
        addRef.current(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  function exitStickerMode() {
    setStickerMode(false);
    setStickerSel(null);
    setStickerDraft(null);
  }

  // ---------- start with Windows ----------

  useEffect(() => {
    autostartEnabled()
      .then((on) => setAutostart(typeof on === "boolean" ? on : null))
      .catch(() => setAutostart(null));
  }, []);

  async function toggleAutostart(on: boolean) {
    try {
      await (on ? enableAutostart() : disableAutostart());
      setAutostart(await autostartEnabled());
    } catch (e) {
      console.error("autostart failed", e);
    }
  }

  // ---------- pin ----------

  async function togglePin() {
    const next = !pinned;
    await applyPin(next);
    setPinned(next);
  }

  // ---------- keyboard ----------

  const keyState = useRef({ locked, editing, selectedId, view, stickerMode, stickerSel });
  keyState.current = { locked, editing, selectedId, view, stickerMode, stickerSel };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const s = keyState.current;
      if (s.editing) return;
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (s.view === "day" && e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        setDayIdx((d) => ((d + (e.key === "ArrowLeft" ? 6 : 1)) % 7) as DayIndex);
        return;
      }
      if (s.locked) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (s.stickerMode) {
        // While decorating, undo / delete act on stickers.
        if (ctrl && e.key.toLowerCase() === "z") {
          e.preventDefault();
          if (e.shiftKey) stickerHist.redo();
          else stickerHist.undo();
        } else if (ctrl && e.key.toLowerCase() === "y") {
          e.preventDefault();
          stickerHist.redo();
        } else if ((e.key === "Delete" || e.key === "Backspace") && s.stickerSel) {
          deleteSticker(s.stickerSel);
        } else if (e.key === "Escape") {
          if (s.stickerSel) setStickerSel(null);
          else exitStickerMode();
        }
        return;
      }
      if (ctrl && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) history.redo();
        else history.undo();
      } else if (ctrl && e.key.toLowerCase() === "y") {
        e.preventDefault();
        history.redo();
      } else if ((e.key === "Delete" || e.key === "Backspace") && s.selectedId) {
        deleteTask(s.selectedId);
      } else if (e.key === "Enter" && s.selectedId) {
        openEditor(s.selectedId);
      } else if (e.key === "Escape") {
        setSelectedId(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Suppress the webview's default right-click menu (Reload / Inspect) everywhere.
  useEffect(() => {
    const block = (e: MouseEvent) => e.preventDefault();
    window.addEventListener("contextmenu", block);
    return () => window.removeEventListener("contextmenu", block);
  }, []);

  const menuTask = menu ? tasks.find((t) => t.id === menu.id) : undefined;
  const editingGhost: Block | null =
    editing?.isNew && editing.task.slot
      ? { id: editing.task.id, title: editing.task.title, color: editing.task.color, ...editing.task.slot }
      : null;

  return (
    <div
      ref={widgetRef}
      className={`widget ${bgUrl ? "has-image" : ""} ${isSheer ? "is-sheer" : ""} ${listOnly ? "is-list-only" : ""} ${focused || pinned ? "is-focused" : ""} ${pinned ? "is-pinned" : ""} ${locked ? "is-locked" : ""} ${listDrag?.started ? "is-dragging" : ""} ${stickerMode ? "is-decorating" : ""}`}
      onDragOver={(e) => {
        if (!locked && e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"));
        if (files.length) addStickers(files, { x: e.clientX, y: e.clientY });
      }}
      onPointerDown={(e) => {
        // Clicking empty space while decorating drops the sticker selection.
        const t = e.target as HTMLElement;
        if (stickerMode && !t.closest("[data-sticker-frame], .sticker-bar, .topbar")) setStickerSel(null);
      }}
    >
      {bgUrl && <div className="widget-bg" style={{ backgroundImage: `url("${bgUrl}")` }} />}
      <StickerLayer layer="back" stickers={shownStickers} urls={stickerUrls} geom={geom} watch={items} />
      <header className="topbar" data-tauri-drag-region>
        <div className="nav" data-tauri-drag-region>
          {view === "day" && (
            <button className="icon-btn icon-btn-sm" data-tip="전날" onClick={() => setDayIdx((d) => ((d + 6) % 7) as DayIndex)}>
              <ChevronLeft size={16} />
            </button>
          )}
          <button
            className={`title ${view === "day" && dayIdx !== todayIdx ? "is-away" : ""}`}
            data-tip={view === "day" && dayIdx !== todayIdx ? "오늘로" : undefined}
            onClick={() => setDayIdx(todayIdx)}
          >
            {title} <span className="title-sub">{subtitle}</span>
          </button>
          {view === "day" && (
            <button className="icon-btn icon-btn-sm" data-tip="다음 날" onClick={() => setDayIdx((d) => ((d + 1) % 7) as DayIndex)}>
              <ChevronRight size={16} />
            </button>
          )}
          {stickerMode && (
            <span className="mode-badge" data-tauri-drag-region>
              <StickerIcon size={12} /> 스티커 편집 중
            </span>
          )}
        </div>
        <div className="tools">
          <button
            className="icon-btn"
            data-tip={autoDay ? "좁아서 하루만" : view === "week" ? "하루 보기" : "주간 보기"}
            disabled={autoDay}
            onClick={() => {
              setDayIdx(todayIdx);
              setView(view === "week" ? "day" : "week");
            }}
          >
            {view === "week" ? <CalendarDays size={16} /> : <CalendarRange size={16} />}
          </button>
          <button
            className="icon-btn"
            data-tip={listOnly ? "펼치기" : "접기"}
            onClick={() => setListOnly(!listOnly)}
          >
            {listOnly ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
          <button
            className={`icon-btn ${openPanel === "slots" ? "is-on" : ""}`}
            data-tip="루틴"
            data-slot-toggle
            onClick={() => togglePanel("slots")}
          >
            <Archive size={16} />
          </button>
          <span className="tool-group" data-tour="look">
          <button
            className={`icon-btn ${openPanel === "theme" ? "is-on" : ""}`}
            data-tip="테마"
            data-theme-toggle
            onClick={() => togglePanel("theme")}
          >
            <Palette size={16} />
          </button>
          <button
            className={`icon-btn ${stickerMode ? "is-on" : ""}`}
            data-tip={stickerMode ? "스티커 끝내기" : "스티커"}
            onClick={() => (stickerMode ? exitStickerMode() : (setStickerMode(true), setSelectedId(null), setOpenPanel(null)))}
          >
            <StickerIcon size={16} />
          </button>
          </span>
          <button
            className={`icon-btn ${openPanel === "settings" ? "is-on" : ""}`}
            data-tip="설정"
            data-settings-toggle
            onClick={() => togglePanel("settings")}
          >
            <SettingsIcon size={16} />
          </button>
          <button className="icon-btn" data-tip="숨기기" onClick={() => appWindow.hide()}>
            <X size={16} />
          </button>
        </div>
      </header>

      <main className="content">
        {!listOnly && (
        <div className="grid-wrap">
          <TimeGrid
            columns={columns}
            items={items}
            showMemo={view === "day"}
            grid={grid}
            locked={locked || stickerMode}
            selectedId={selectedId}
            ghost={listDrag?.ghost ?? editingGhost}
            apiRef={gridApi}
            onSelect={setSelectedId}
            onChange={(b) => history.set((list) => T.placeTask(list, b.id, { day: b.day, start: b.start, end: b.end }, key))}
            onCreate={(b) =>
              setEditing({
                task: { id: b.id, title: "", color: 0, repeat: false, slot: { day: b.day, start: b.start, end: b.end } },
                isNew: true,
              })
            }
            onEdit={openEditor}
            onMenu={(id, x, y) => setMenu({ id, x, y })}
            onToggleDone={toggleDone}
            onDropToList={unplace}
          />
        </div>
        )}
        <TaskPanel
          tasks={tasks}
          weekKey={key}
          todayIdx={todayIdx}
          locked={locked || stickerMode}
          open={(panel.open && !listSqueezed) || listOnly}
          fill={listOnly}
          day={view === "day" ? dayIdx : null}
          width={listWidth}
          maxWidth={listMax}
          draggingId={listDrag?.started ? listDrag.id : null}
          onToggleOpen={() => !listSqueezed && setPanel((p) => ({ ...p, open: !p.open }))}
          onResize={(width) => setPanel((p) => (view === "day" ? { ...p, dayWidth: width } : { ...p, width }))}
          onAdd={(title) => history.set((list) => T.addTask(list, title, list.length % 4))}
          onToggleDone={toggleDone}
          onDelete={deleteTask}
          onEdit={openEditor}
          onMenu={(id, x, y) => setMenu({ id, x, y })}
          onClearDone={() => history.set((list) => T.clearDone(list, key))}
          onRowPointerDown={onRowPointerDown}
        />
      </main>

      <footer className="bottombar">
        {stickerMode ? (
          <StickerBar
            selected={selectedSticker}
            count={shownStickers.length}
            onAdd={(files) => addStickers(files)}
            onClearAll={() => {
              const ids = new Set(shownStickers.map((x) => x.id));
              setConfirmReq({
                title: "스티커를 정말 다 지우시겠어요?",
                message: `${view === "week" ? "주간" : "하루"} 보기의 스티커 ${ids.size}개가 사라져요. 저장한 테마 안의 스티커는 그대로예요.`,
                confirmLabel: "전부 지우기",
                danger: true,
                onConfirm: () => {
                  stickerHist.set(stickers.filter((x) => !ids.has(x.id)));
                  setStickerSel(null);
                },
              });
            }}
            onChange={(s, commit) => (commit ? commitSticker(s) : setStickerDraft(s))}
            onDelete={deleteSticker}
            onDone={exitStickerMode}
          />
        ) : (
          // A shipped photo's credit stays visible while it is the background (CC BY 4.0)
          <span className="spacer bg-credit">{bgCredit && `사진: ${bgCredit}`}</span>
        )}
        <button
          data-tour="pin"
          className={`lock-btn ${pinned ? "is-on" : ""}`}
          data-tip={pinned ? "위젯 모드로" : "항상 위로"}
          onClick={togglePin}
        >
          {pinned ? <MonitorDown size={16} /> : <Pin size={16} />}
        </button>
      </footer>

      <StickerLayer layer="front" stickers={shownStickers} urls={stickerUrls} geom={geom} watch={items} />
      {stickerMode && geom && (
        <StickerFrames
          stickers={shownStickers}
          geom={geom}
          selectedId={stickerSel}
          onSelect={setStickerSel}
          onDraft={setStickerDraft}
          onCommit={commitSticker}
        />
      )}

      {listDrag?.started && !listDrag.ghost && (
        <div className="drag-chip" style={{ left: listDrag.x, top: listDrag.y }}>
          {tasks.find((t) => t.id === listDrag.id)?.title}
        </div>
      )}

      {openPanel === "settings" && (
        <SettingsPanel
          grid={grid}
          autostart={autostart}
          onGrid={(g) => {
            setGrid(g);
            setToday(gridToday(g));
          }}
          onAutostart={toggleAutostart}
          onTutorial={() => {
            setOpenPanel(null);
            setTutorialOpen(true);
          }}
          onClose={closePanel}
        />
      )}

      {openPanel === "slots" && (
        <SlotPanel
          slots={slots}
          onSaveNew={saveSlot}
          onOverwrite={overwriteSlot}
          onLoad={loadSlot}
          onDelete={(id) => setSlots((list) => list.filter((x) => x.id !== id))}
          ask={setConfirmReq}
          onClose={closePanel}
        />
      )}

      {openPanel === "theme" && (
        <ThemePanel
          spec={theme}
          slots={themeSlots}
          onChange={setTheme}
          stickerCounts={stickerCounts}
          ask={setConfirmReq}
          onSaveNew={(name, withStickers) =>
            setThemeSlots((list) => [
              ...list,
              { id: crypto.randomUUID(), name, spec: theme, stickers: withStickers ? stickers : undefined, savedAt: Date.now() },
            ])
          }
          onOverwrite={(id, withStickers) =>
            setThemeSlots((list) =>
              list.map((x) =>
                x.id === id ? { ...x, spec: theme, stickers: withStickers ? stickers : undefined, savedAt: Date.now() } : x,
              ),
            )
          }
          onLoad={(id) => {
            const slot = themeSlots.find((x) => x.id === id);
            if (!slot) return;
            setTheme(slot.spec);
            if (slot.stickers) {
              stickerHist.set(geom ? upgradeStickers(slot.stickers, geom) : slot.stickers);
              setStickerSel(null);
            }
          }}
          onDelete={(id) => setThemeSlots((list) => list.filter((x) => x.id !== id))}
          onClose={closePanel}
        />
      )}

      {menu && menuTask && (
        <BlockMenu
          x={menu.x}
          y={menu.y}
          color={menuTask.color}
          repeat={menuTask.repeat}
          onClose={() => setMenu(null)}
          onEdit={() => {
            setEditing({ task: menuTask, isNew: false });
            setMenu(null);
          }}
          onDuplicate={() => {
            const r = T.duplicateTask(tasks, menuTask.id, grid.endHour, key);
            history.set(r.tasks);
            setSelectedId(r.id);
            setMenu(null);
          }}
          onColor={(color) => {
            history.set((list) => T.updateTask(list, { ...menuTask, color }, key));
            setMenu(null);
          }}
          onToggleRepeat={() => {
            history.set((list) => T.updateTask(list, { ...menuTask, repeat: !menuTask.repeat }, key));
            setMenu(null);
          }}
          onUnplace={items.some((it) => it.id === menuTask.id) ? () => unplace(menuTask.id) : undefined}
          onDelete={() => deleteTask(menuTask.id)}
        />
      )}

      {confirmReq && <ConfirmDialog req={confirmReq} onClose={() => setConfirmReq(null)} />}

      {tutorialOpen && (
        <Tutorial
          onClose={() => {
            setTutorialOpen(false);
            setTutorialSeen(true);
          }}
        />
      )}

      {editing && (
        <BlockEditor
          key={editing.task.id}
          task={editing.task}
          isNew={editing.isNew}
          grid={grid}
          onSave={saveEditor}
          onDelete={deleteTask}
          onUnplace={unplace}
          onClose={() => setEditing(null)}
        />
      )}

      <SparkleLayer bursts={bursts} />
    </div>
  );
}
