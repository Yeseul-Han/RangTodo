import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow, LogicalSize, PhysicalPosition } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import {
  Archive,
  CalendarDays,
  CalendarRange,
  Palette,
  PanelRightClose,
  PanelRightOpen,
  MonitorDown,
  Pin,
  Settings as SettingsIcon,
  Sticker as StickerIcon,
  Minus,
  X,
} from "lucide-react";
import { DEFAULT_THEME, applyTheme, fontScaleOf, opacityOf, type Under } from "./themes";
import { luminance, rgbToHex } from "./lib/color";
import { SAMPLE_TASKS } from "./sampleData";
import { TimeGrid, type Column, type GridApi } from "./components/TimeGrid";
import { PANEL_MIN, TaskPanel } from "./components/TaskPanel";
import { BlockEditor } from "./components/BlockEditor";
import { BlockMenu } from "./components/BlockMenu";
import { SlotPanel } from "./components/SlotPanel";
import { Toast, useToast } from "./components/Toast";
import { ThemePanel } from "./components/ThemePanel";
import {
  StickerFrames,
  StickerLayer,
  type Rect as StickerRect,
  legacySticker,
  placeBox,
  stickerToCurrent,
  seedStickerUrl,
  useStickerUrls,
  type StickerGeom,
} from "./components/Stickers";
import { StickerBar } from "./components/StickerBar";
import { StickerMenu, reorderSticker, stackInfo } from "./components/StickerMenu";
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
import { exampleRoutineSlot } from "./sampleData";
import { BG_PRESETS, averageColor, isPresetImage, useImageUrl, withKnownImage } from "./lib/backgrounds";
import type { Block, DayIndex, GridSettings, Sticker, StickerView, Task, ThemeSlot, ThemeSpec } from "./types";
import "./App.css";

const appWindow = getCurrentWindow();

const DEFAULT_GRID: GridSettings = { startHour: 9, endHour: 26, snap: 0.5 };
const DEFAULT_PANEL: PanelState = { open: true, width: 280 };
/**
 * Window size (logical px, at text size 100%) that suits each view: the week wide (~1.6:1) for seven
 * columns plus the list; the day narrow and a bit taller, one column plus the list.
 */
const DEFAULT_SIZE: Record<ViewMode, [number, number]> = { week: [980, 620], day: [600, 620] };
/**
 * On smaller screens the default is at most this share of the usable screen (12-08): a widget should not
 * cover a laptop. E.g. 1920×1080 at 150% (1280×680 usable): week 922×598 (seven ~80px columns: narrower
 * and blocks show only their first letter), day 576×598. 1366×768: week 980×620 still fits. Big screens
 * keep DEFAULT_SIZE.
 */
const SCREEN_SHARE = { week: 0.72, day: 0.45, height: 0.88 };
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
/** The default window size for a view at this text size, shrunk to fit smaller screens (logical px) */
function defaultSize(v: ViewMode, zoom: number): [number, number] {
  const [w, h] = DEFAULT_SIZE[v];
  const minW = v === "week" ? FULL_MIN_W : GRID_MIN.day + PANEL_MIN + CONTENT_PAD + 10;
  const fitW = Math.max(minW, window.screen.availWidth * SCREEN_SHARE[v]);
  const fitH = Math.max(400, window.screen.availHeight * SCREEN_SHARE.height);
  return [Math.round(Math.min(w * zoom, fitW)), Math.round(Math.min(h * zoom, fitH))];
}
/** Folded window = list width + this: .content side padding (26) minus the list's own padding and border (13) */
const FOLD_PAD = 13;
/** The folded window's top bar still needs room for its buttons */
const FOLD_MIN_W = 214;
/** Below this background opacity, text gets a soft halo so it stays readable on the desktop */
const SHEER_BELOW = 0.75;
const STICKER_VIEW_LABEL: Record<StickerView, string> = { week: "주간 보기", day: "하루 보기", fold: "시간표 접기" };

/**
 * Old stickers → px on today's layout: v6 ones (widget fractions) become week stickers plus a copy for the
 * day view; area fractions (before 7.13) of the view on screen become px. Returns the same list if nothing changed.
 */
/**
 * 7.24: the folded list no longer has its own sticker layout (stickers changing made folding not feel like
 * folding). Folding shows the current view's list stickers; old "fold" stickers move to the week view's list.
 */
function unfoldStickers(list: Sticker[]): Sticker[] {
  return list.some((x) => x.view === "fold") ? list.map((x) => (x.view === "fold" ? { ...x, view: "week" } : x)) : list;
}

function upgradeStickers(list: Sticker[], g: StickerGeom, view: StickerView): Sticker[] {
  let changed = false;
  const out: Sticker[] = [];
  for (const s of list) {
    if (!s.area) {
      const week = legacySticker(s, g);
      out.push(week, { ...week, id: crypto.randomUUID(), view: "day" });
      changed = true;
    } else if ((s.view ?? "week") === view) {
      const cur = stickerToCurrent(s, g);
      out.push(cur ?? s);
      if (cur) changed = true;
    } else out.push(s);
  }
  return changed ? out : list;
}

/** Desktop sampling (see sample_behind in lib.rs): what the see-through widget really sits on. */
const SAMPLE_MS = 2000;
/** Parts of the widget that are not see-through: their pixels say nothing about the desktop */
const SOLID_PARTS = ".block, .panel, .dialog, .menu, .overlay, .tour, .toast, .sticker, .drag-chip, .widget-bg";

/** Average the sampled screen pixels, skipping the cells under the widget's solid parts. */
function readUnder(bytes: Uint8Array): Under | null {
  const w = bytes[0];
  const h = bytes[1];
  if (!w || !h || bytes.length < 2 + w * h * 3) return null;
  const cw = window.innerWidth / w;
  const ch = window.innerHeight / h;
  const solid = [...document.querySelectorAll(SOLID_PARTS)].map((el) => el.getBoundingClientRect());
  let r = 0, g = 0, b = 0, n = 0;
  const lums: number[] = [];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x0 = i * cw, y0 = j * ch;
      if (solid.some((q) => q.left < x0 + cw && q.right > x0 && q.top < y0 + ch && q.bottom > y0)) continue;
      const k = 2 + (j * w + i) * 3;
      r += bytes[k];
      g += bytes[k + 1];
      b += bytes[k + 2];
      lums.push(luminance(rgbToHex([bytes[k], bytes[k + 1], bytes[k + 2]])));
      n++;
    }
  }
  if (n < 12) return null;
  lums.sort((x, y) => x - y);
  const lo = lums[Math.floor(n * 0.1)];
  const hi = lums[Math.floor(n * 0.9)];
  // Patchy: light and dark parts far apart (contrast over 4 between them)
  return { tone: rgbToHex([Math.round(r / n), Math.round(g / n), Math.round(b / n)]), busy: (hi + 0.05) / (lo + 0.05) > 4 };
}

/** Small changes (a few changed pixels, our own text) don't count, so text doesn't flicker */
const sameUnder = (a: Under | undefined, b: Under) =>
  !!a && a.busy === b.busy && Math.abs(luminance(a.tone) - luminance(b.tone)) < 0.04;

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
  /** Right-click menu on a sticker (stacking order among stickers) */
  const [stickerMenu, setStickerMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [pinned, setPinned] = useState(false);
  /** The lock button was removed (7.7); everything stays editable. Kept as a constant for the checks. */
  const locked = false;
  /** The view the user picked (saved) */
  const [viewPref, setView] = useState<ViewMode>("week");
  const [screenW, setWinW] = useState(window.innerWidth);
  const [winH, setWinH] = useState(window.innerHeight);
  /** Text size zooms the widget's content, so layout math works in its zoomed px */
  const zoom = fontScaleOf(theme);
  const winW = screenW / zoom;
  useEffect(() => {
    const onResize = () => {
      // Minimized (− button) the page may shrink to nothing: keep the last real size
      if (window.innerWidth < 60 || window.innerHeight < 60) return;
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
  /** The day view always shows today */
  const dayIdx = todayIdx;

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
  /** The saved file exists but could not be read: nothing is saved this session */
  const [loadFailed, setLoadFailed] = useState(false);
  /** The block / to-do under the mouse, so front stickers covering it can get out of the way */
  const [peekRect, setPeekRect] = useState<StickerRect | null>(null);
  /**
   * Alt held over the widget: stickers can be dragged (moved, wheel-resized) without sticker mode (7.24).
   * Read from the mouse too, since the widget usually has no keyboard focus on the desktop.
   */
  const [altHeld, setAltHeld] = useState(false);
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
  /** Which sticker layout is on screen (folded = the same view, only its list part shows) */
  const stickerView: StickerView = view;

  // The list gives way before the timetable gets too narrow to read.
  const contentW = winW - CONTENT_PAD;
  const listMax = Math.max(
    PANEL_MIN,
    view === "day" ? contentW - GRID_MIN.day : Math.min(winW * 0.55, contentW - GRID_MIN.week),
  );
  /** No room for both: the list shows as its strip until the window is wider again */
  const listSqueezed = contentW - (view === "day" ? GRID_MIN.day : GRID_MIN.week) < PANEL_MIN;
  const listWidth = clamp(
    view === "day" ? (panel.dayWidth ?? panel.width) : panel.width,
    PANEL_MIN,
    listMax,
  );

  /**
   * Resize the window keeping its right edge (where the view and fold buttons are) under the mouse.
   * Sizes in logical px. Our own resizes are not remembered as the user's choice (see below).
   */
  const ownResizeUntil = useRef(0);
  async function resizeWindow(w: number, h: number) {
    ownResizeUntil.current = Date.now() + 1500;
    const oldW = window.innerWidth;
    const maxW = window.screen.availWidth - 16;
    const maxH = window.screen.availHeight - 16;
    w = Math.round(Math.min(w, maxW));
    h = Math.round(Math.min(h, maxH));
    try {
      const pos = await appWindow.outerPosition();
      const sf = await appWindow.scaleFactor();
      const x = Math.max(0, Math.round(pos.x + (oldW - w) * sf));
      // Shrinking: size first; growing: move first, so the window never pokes out past the right edge
      if (w < oldW) {
        await appWindow.setSize(new LogicalSize(w, h));
        await appWindow.setPosition(new PhysicalPosition(x, pos.y));
      } else {
        await appWindow.setPosition(new PhysicalPosition(x, pos.y));
        await appWindow.setSize(new LogicalSize(w, h));
      }
    } catch (e) {
      console.error("resizing the window failed", e);
    }
  }

  /** The window size for a view: the user's last size in that view, or one that suits it */
  const sizeFor = (v: ViewMode): [number, number] => {
    const saved = panel.sizes?.[v];
    if (saved) return saved;
    return defaultSize(v, zoom);
  };

  /** Switch week / day; the window takes that view's size */
  function switchView(next: ViewMode) {
    setView(next);
    if (listOnly) {
      // Folded: unfolding should give the new view's size, not the one folded in (12-08)
      setPanel((p) => ({ ...p, wideWidth: sizeFor(next)[0] }));
      return;
    }
    const [w, h] = sizeFor(next);
    resizeWindow(w, h);
  }

  // Remember the size the user gives the window, per view (not while folded, not our own resizes).
  useEffect(() => {
    if (!loaded || listOnly) return;
    const t = setTimeout(() => {
      if (Date.now() < ownResizeUntil.current) return;
      if (window.innerWidth < 60 || window.innerHeight < 60) return;
      const size: [number, number] = [window.innerWidth, window.innerHeight];
      setPanel((p) => {
        const cur = p.sizes?.[viewPref];
        if (cur && cur[0] === size[0] && cur[1] === size[1]) return p;
        return { ...p, sizes: { ...p.sizes, [viewPref]: size } };
      });
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenW, winH, loaded]);

  /** Settings → 창 크기 기본으로: this view's suggested size (folded: stays folded, default list width) */
  function resetWindowSize() {
    const [w, h] = defaultSize(viewPref, zoom);
    if (panel.listOnly) {
      // Folded: stay folded, at the default list width (unfolding later gives the default window)
      const fw = Math.round((DEFAULT_PANEL.width + FOLD_PAD) * zoom);
      setPanel((p) => ({
        ...p,
        [view === "day" ? "dayWidth" : "width"]: DEFAULT_PANEL.width,
        foldWidth: fw,
        wideWidth: w,
        sizes: { ...p.sizes, [viewPref]: undefined },
      }));
      resizeWindow(fw, h);
      return;
    }
    setPanel((p) => ({ ...p, listOnly: false, sizes: { ...p.sizes, [viewPref]: undefined } }));
    resizeWindow(w, h);
  }

  /**
   * Fold the timetable away or bring it back. The window's right edge stays put and the list keeps its
   * width, so the timetable seems to slide out of the list to the left. A folded list resized by the user
   * keeps that width when unfolding (the timetable part stays as it was).
   */
  async function setListOnly(on: boolean) {
    const h = window.innerHeight;
    const oldW = window.innerWidth;
    let newW: number;
    if (on) {
      // The unfolded list's text column (box minus its left padding and border) = the folded window's
      newW = Math.max(FOLD_MIN_W, listWidth + FOLD_PAD) * zoom;
      setPanel((p) => ({ ...p, listOnly: true, wideWidth: oldW, foldWidth: Math.round(newW) }));
    } else {
      const resized = panel.foldWidth !== undefined && Math.abs(oldW - panel.foldWidth) > 2;
      const listNow = Math.round(oldW / zoom - FOLD_PAD);
      newW = Math.max((panel.wideWidth ?? defaultSize("week", zoom)[0]) + (resized ? oldW - panel.foldWidth! : 0), FULL_MIN_W * zoom);
      setPanel((p) => {
        const next = { ...p, listOnly: false };
        // The unfolded list takes the folded list's width, whichever view it unfolds in. Otherwise folding
        // in one view and unfolding in the other (their widths differ) made the next fold narrower, and
        // the folded layout's stickers sat off (7.22).
        if (listNow >= PANEL_MIN) {
          if (view === "day") next.dayWidth = listNow;
          else next.width = listNow;
        }
        return next;
      });
    }
    await resizeWindow(newW, h);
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
    let tries = 0;
    const apply = (s: Awaited<ReturnType<typeof loadState>>) => {
      history.reset(Array.isArray(s?.tasks) ? s.tasks : SAMPLE_TASKS);
      if (Array.isArray(s?.slots)) setSlots(s.slots);
      // First run: the routine box starts with an example to change into your own
      else if (!s) setSlots([exampleRoutineSlot()]);
      // First run: tauri.conf's 980×600 can be most of a laptop screen; take the size that suits this screen
      if (!s) {
        const [w, h] = defaultSize("week", 1);
        if (w !== window.innerWidth || h !== window.innerHeight) resizeWindow(w, h);
      }
      const g = s?.grid ? { ...DEFAULT_GRID, ...s.grid } : DEFAULT_GRID;
      setGrid(g);
      const t = gridToday(g);
      setToday(t);
      if (s?.theme?.colors?.length === 4) setTheme(withKnownImage(s.theme));
      if (Array.isArray(s?.themeSlots)) setThemeSlots(s.themeSlots.map((t) => ({ ...t, spec: withKnownImage(t.spec) })));
      stickerHist.reset(Array.isArray(s?.stickers) ? unfoldStickers(s.stickers) : []);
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
    };
    // Reading failed (not "no file yet"): try again a few times. Until it works nothing is saved, so the
    // example data shown meanwhile can never overwrite the user's file.
    const load = () =>
      loadState()
        .then(apply)
        .catch((e) => {
          console.error("loadState failed", e);
          if (++tries < 4) setTimeout(load, 1500);
          else setLoadFailed(true);
        });
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(
      () => saveState({ version: 9, tasks, slots, grid, theme, themeSlots, stickers, tutorialSeen, locked, pinned, view: viewPref, panel }),
      SAVE_DELAY_MS,
    );
    return () => clearTimeout(t);
  }, [loaded, tasks, slots, grid, theme, themeSlots, stickers, tutorialSeen, locked, pinned, viewPref, panel]);

  // ---------- theme ----------

  // A see-through widget's text follows what is really behind it (desktop or other windows):
  // the screen under the window is sampled every few seconds, on this computer only, and nothing is kept.
  const [under, setUnder] = useState<Under | undefined>(undefined);
  const sampleOn = !theme.image && !theme.textColor && opacityOf(theme) < 0.9;
  useEffect(() => {
    if (!sampleOn) {
      setUnder(undefined);
      return;
    }
    let alive = true;
    const run = async () => {
      if (document.hidden) return;
      try {
        const buf = await invoke<ArrayBuffer>("sample_behind");
        if (!alive || !(buf instanceof ArrayBuffer) || buf.byteLength === 0) return;
        const next = readUnder(new Uint8Array(buf));
        if (next) setUnder((cur) => (sameUnder(cur, next) ? cur : next));
      } catch {
        // not inside the app (browser preview) or not on Windows
      }
    };
    run();
    const t = setInterval(run, SAMPLE_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [sampleOn]);

  useEffect(() => {
    applyTheme(theme, sampleOn ? under : undefined);
  }, [theme, under, sampleOn]);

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
    title = "오늘";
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
      // The check's pop plays here, only when it is ticked. As a CSS animation on .is-on it also replayed
      // whenever a check was drawn anew (unfold, week/day switch) but not on fold (7.26).
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        requestAnimationFrame(() =>
        document.querySelectorAll(`[data-check="${id}"], [data-task-check="${id}"]`).forEach((el) =>
          el.animate([{ transform: "scale(1)" }, { transform: "scale(1.35)", offset: 0.4 }, { transform: "scale(1)" }], {
            duration: 350,
            easing: "ease-out",
          }),
        ),
      );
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
      const colsEl = root.querySelector(".day-cols")?.getBoundingClientRect();
      const scroller = root.querySelector<HTMLElement>(".week-scroll");
      if (!main) return;
      const sr = scroller?.getBoundingClientRect();
      const span = (r: DOMRect | undefined) => (r && r.width > 0 ? { left: r.left - w.left, width: r.width } : null);
      const next: StickerGeom = {
        W: w.width,
        H: w.height,
        top: main.top - w.top,
        height: main.height,
        grid: span(gridEl),
        list: span(listEl),
        cols: colsEl && colsEl.width > 0
          ? { left: colsEl.left - w.left, top: colsEl.top - w.top, width: colsEl.width, height: colsEl.height }
          : null,
        hours: [grid.startHour, grid.endHour],
        // Cut only at an edge with hours scrolled out of sight past it; at the very top / bottom of the
        // day a sticker may hang over the edge as it does when nothing scrolls.
        clip: scroller && sr && scroller.scrollHeight > scroller.clientHeight + 1
          ? {
              top: scroller.scrollTop > 1 ? sr.top - w.top : -1e4,
              bottom: scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1 ? sr.bottom - w.top : 1e4,
            }
          : null,
      };
      setGeom((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    root.querySelectorAll(".content, .grid-wrap, .tasks, .day-cols").forEach((el) => ro.observe(el));
    // Stickers stuck to a grid time scroll with the grid
    root.addEventListener("scroll", measure, true);
    return () => {
      ro.disconnect();
      root.removeEventListener("scroll", measure, true);
    };
  });

  // Old stickers (fractions) are converted to px once the layout of their view is known.
  useEffect(() => {
    if (!geom || stickersHidden) return;
    const next = upgradeStickers(stickers, geom, stickerView);
    if (next !== stickers) stickerHist.reset(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geom, stickers, stickerView]);

  // Week and day views each have their own sticker layout.
  /** Too small a window: stickers would only crowd it, so they hide until it grows */
  // (The day view keeps them until the list itself has to fold away.)
  const stickersHidden = (!panel.listOnly && listSqueezed) || winH < 360;
  const shownStickers = useMemo(
    () =>
      stickersHidden ? [] : (stickerDraft ? stickers.map((x) => (x.id === stickerDraft.id ? stickerDraft : x)) : stickers).filter(
        (x) => x.area && (x.view ?? "week") === stickerView,
      ),
    [stickers, stickerDraft, stickerView, stickersHidden],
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
          view: stickerView,
          ...placeBox(g, {
            cx: (at ? at.x - origin.left : g.W / 2) + i * 16,
            cy: (at ? at.y - origin.top : g.H / 2) + i * 16,
            w: px,
            aspect: size.h / size.w || 1,
          }),
          aspect: size.h / size.w || 1,
          rot: 0,
          flip: false,
          opacity: 1,
          layer: "front",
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

  // ---------- copy / paste to-dos (12-08) ----------
  // Ctrl+C / Ctrl+X: the selected block, else the block or list row under the mouse. The system clipboard
  // gets the title as text, so whichever was copied last (a to-do here or an image elsewhere) is pasted.
  // Ctrl+V: over the timetable = at the day and time under the mouse (same length); elsewhere = like
  // 복제 (right after the original), or back in its place after Ctrl+X, or into the list if it had no slot.
  const pointerAt = useRef<{ x: number; y: number } | null>(null);
  const taskClip = useRef<{ task: Task; text: string } | null>(null);
  const { msg: toastMsg, show: showToast } = useToast(1600);

  /** Day and hour of the timetable under a screen point, or null when the point is not on it */
  function gridPointAt(x: number, y: number): { day: DayIndex; hour: number } | null {
    const cols = document.elementFromPoint(x, y)?.closest<HTMLElement>(".day-cols");
    if (!cols) return null;
    const r = cols.getBoundingClientRect();
    const days: DayIndex[] = view === "day" ? [dayIdx] : [0, 1, 2, 3, 4, 5, 6];
    const i = clamp(Math.floor(((x - r.left) / r.width) * days.length), 0, days.length - 1);
    return { day: days[i], hour: grid.startHour + ((y - r.top) / r.height) * (grid.endHour - grid.startHour) };
  }

  /** The to-do Ctrl+C / Ctrl+X acts on */
  function taskToCopy(): Task | null {
    let id = selectedId;
    if (!id && pointerAt.current) {
      const el = document.elementFromPoint(pointerAt.current.x, pointerAt.current.y);
      id = el?.closest<HTMLElement>("[data-block-id]")?.dataset.blockId ?? el?.closest<HTMLElement>("[data-task-id]")?.dataset.taskId ?? null;
    }
    return tasks.find((t) => t.id === id) ?? null;
  }

  const copyBlocked = () => !!editing || stickerMode || locked;

  function pasteTask(text: string): boolean {
    const clip = taskClip.current;
    if (!clip || text !== clip.text || copyBlocked()) return false;
    const t = clip.task;
    const copy: Task = { ...t, id: crypto.randomUUID(), doneWeek: undefined };
    const at = pointerAt.current && gridPointAt(pointerAt.current.x, pointerAt.current.y);
    const still = tasks.some((x) => x.id === t.id);
    if (at) {
      const dur = t.slot ? t.slot.end - t.slot.start : 1;
      const start = clamp(Math.floor(at.hour / grid.snap) * grid.snap, grid.startHour, grid.endHour - dur);
      copy.slot = { day: at.day, start, end: start + dur };
      copy.week = t.repeat ? undefined : key;
      history.set((list) => [...list, copy]);
    } else if (still && t.slot && T.isPlaced(t, key)) {
      const r = T.duplicateTask(tasks, t.id, grid.endHour, key);
      history.set(r.tasks);
      copy.id = r.id;
    } else {
      // Cut and pasted off the grid: back where it was (a copy of an unplaced to-do just joins the list)
      history.set((list) => [...list, copy]);
    }
    setSelectedId(copy.id);
    return true;
  }
  const pasteTaskRef = useRef(pasteTask);
  pasteTaskRef.current = pasteTask;

  const copyRef = useRef((_e: ClipboardEvent, _cut: boolean) => {});
  copyRef.current = (e: ClipboardEvent, cut: boolean) => {
    if (copyBlocked() || (e.target as HTMLElement).closest?.("input, textarea, select")) return;
    if (window.getSelection()?.toString()) return; // the user selected some text to copy
    const t = taskToCopy();
    if (!t) return;
    const text = t.title || "할일";
    e.clipboardData?.setData("text/plain", text);
    e.preventDefault();
    taskClip.current = { task: t, text };
    if (cut) deleteTask(t.id);
    showToast({ text: cut ? "잘라냈어요 · Ctrl+V로 붙여넣기" : "복사했어요 · Ctrl+V로 붙여넣기" });
  };
  useEffect(() => {
    const onCopy = (e: ClipboardEvent) => copyRef.current(e, false);
    const onCut = (e: ClipboardEvent) => copyRef.current(e, true);
    window.addEventListener("copy", onCopy);
    window.addEventListener("cut", onCut);
    return () => {
      window.removeEventListener("copy", onCopy);
      window.removeEventListener("cut", onCut);
    };
  }, []);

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
        return;
      }
      // A to-do copied with Ctrl+C / Ctrl+X, as long as the clipboard still holds what we put there
      if (pasteTaskRef.current(e.clipboardData?.getData("text/plain") ?? "")) e.preventDefault();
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

  // Alt held (when the widget has focus) — see the sticker-mode effect below.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key !== "Alt" || e.repeat) return;
      e.preventDefault();
      setAltHeld(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.key !== "Alt") return;
      e.preventDefault();
      setAltHeld(false);
    };
    const off = () => setAltHeld(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", off);
    };
  }, []);
  // Holding Alt = sticker mode (7.27): the same mode as the 스티커 button (bar, undo history, right-click menu),
  // only for as long as Alt is down. Letting go ends it (after a drag in progress). A mode opened with the
  // button is left alone.
  const altModeRef = useRef(false);
  useEffect(() => {
    if (altHeld && !stickerMode) {
      altModeRef.current = true;
      setStickerMode(true);
      setSelectedId(null);
      setOpenPanel(null);
    } else if (!altHeld && altModeRef.current && !stickerDraft) {
      altModeRef.current = false;
      exitStickerMode();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [altHeld, stickerDraft]);
  // Left some other way (완료 button): Alt no longer owns the mode
  useEffect(() => {
    if (!stickerMode) altModeRef.current = false;
  }, [stickerMode]);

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
      onPointerMove={(e) => {
        pointerAt.current = { x: e.clientX, y: e.clientY };
        if (e.altKey !== altHeld && !stickerDraft) setAltHeld(e.altKey);
        // Stickers never take the mouse, so the target is what lies under them.
        const el = stickerMode || listDrag || e.altKey ? null : (e.target as HTMLElement).closest?.(".block, .task");
        if (!el) {
          if (peekRect) setPeekRect(null);
          return;
        }
        const o = widgetRef.current!.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        const next = { left: r.left - o.left, top: r.top - o.top, width: r.width, height: r.height };
        if (!peekRect || Object.keys(next).some((k) => Math.abs(next[k as keyof typeof next] - peekRect[k as keyof typeof next]) > 0.5))
          setPeekRect(next);
      }}
      onPointerLeave={() => {
        setPeekRect(null);
        pointerAt.current = null;
      }}
      onPointerDown={(e) => {
        // Clicking empty space while decorating drops the sticker selection.
        const t = e.target as HTMLElement;
        if (stickerMode && !t.closest("[data-sticker-frame], .sticker-bar, .topbar")) setStickerSel(null);
      }}
    >
      {bgUrl && <div className="widget-bg" style={{ backgroundImage: `url("${bgUrl}")` }} />}
      <StickerLayer layer="back" stickers={shownStickers} urls={stickerUrls} geom={geom} />
      <header className="topbar" data-tauri-drag-region>
        <div className="nav" data-tauri-drag-region>
          <span className="title" data-tauri-drag-region>
            {title} <span className="title-sub" data-tauri-drag-region>{subtitle}</span>
          </span>
          {stickerMode && (
            <span className="mode-badge" data-tauri-drag-region>
              <StickerIcon size={12} />
              <span className="mode-badge-label">
                {" "}스티커<span className="mode-badge-more"> 편집 중</span>
              </span>
            </span>
          )}
        </div>
        <div className="tools">
          <button
            className="icon-btn"
            data-tip={autoDay ? "좁아서 하루만" : view === "week" ? "하루 보기" : "주간 보기"}
            disabled={autoDay}
            onClick={() => switchView(view === "week" ? "day" : "week")}
          >
            {view === "week" ? <CalendarDays size={16} /> : <CalendarRange size={16} />}
          </button>
          <button
            className="icon-btn"
            data-tip={listOnly ? "펼치기" : "접기"}
            onClick={() => setListOnly(!listOnly)}
          >
            {listOnly ? <PanelRightOpen size={16} /> : <PanelRightClose size={16} />}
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
            data-tip="꾸미기"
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
          <button className="icon-btn" data-tip="최소화" onClick={() => appWindow.minimize()}>
            <Minus size={16} />
          </button>
          <button
            className="icon-btn"
            data-tip="종료"
            onClick={() =>
              setConfirmReq({
                title: "위젯을 종료할까요?",
                message: "최소화(−)와 달리 작업 표시줄과 트레이에서도 사라져요. 다시 켜려면 시작 메뉴에서 TimeTable을 실행하세요.",
                confirmLabel: "종료",
                danger: true,
                onConfirm: () => {
                  invoke("quit_app").catch(() => appWindow.close());
                },
              })
            }
          >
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
          onClearDone={(ids) => history.set((list) => T.clearDone(list, key, ids))}
          collapsed={panel.collapsed ?? []}
          onToggleGroup={(id) =>
            setPanel((p) => {
              const cur = p.collapsed ?? [];
              return { ...p, collapsed: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
            })
          }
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
                message: `${STICKER_VIEW_LABEL[stickerView]}의 스티커 ${ids.size}개가 사라져요. 저장한 테마 안의 스티커는 그대로예요.`,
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

      <StickerLayer layer="front" stickers={shownStickers} urls={stickerUrls} geom={geom} peek={peekRect} />
      {(stickerMode || altHeld || (stickerDraft && !stickerMode)) && geom && (
        <StickerFrames
          stickers={shownStickers}
          urls={stickerUrls}
          geom={geom}
          selectedId={stickerSel}
          onSelect={setStickerSel}
          onDraft={setStickerDraft}
          onCommit={commitSticker}
          onMenu={(id, x, y) => stickerMode && setStickerMenu({ id, x, y })}
        />
      )}
      {stickerMenu && stickerMode && (
        <StickerMenu
          x={stickerMenu.x}
          y={stickerMenu.y}
          stack={stackInfo(stickers, stickerMenu.id)}
          onOrder={(op) => {
            stickerHist.set((list) => reorderSticker(list, stickerMenu.id, op));
            setStickerMenu(null);
          }}
          onDelete={() => {
            deleteSticker(stickerMenu.id);
            setStickerMenu(null);
          }}
          onClose={() => setStickerMenu(null)}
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
          onResetSize={() => {
            resetWindowSize();
            setOpenPanel(null);
          }}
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
          onRename={(id, name) => setSlots((list) => list.map((x) => (x.id === id ? { ...x, name } : x)))}
          ask={setConfirmReq}
          taskCount={tasks.length}
          onClearTasks={() =>
            setConfirmReq({
              title: "할일을 정말 전부 지우시겠어요?",
              message: `매주 반복 할일까지 ${tasks.length}개가 모두 지워져요. 루틴 보관함과 테마는 그대로예요. Ctrl+Z로 되돌릴 수 있어요.`,
              confirmLabel: "전부 지우기",
              danger: true,
              onConfirm: () => {
                history.set([]);
                setSelectedId(null);
                setOpenPanel(null);
              },
            })
          }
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
            // A theme saved without stickers comes without them (Ctrl+Z in sticker mode brings them back)
            const list = unfoldStickers(slot.stickers ?? []);
            stickerHist.set(geom ? upgradeStickers(list, geom, stickerView) : list);
            setStickerSel(null);
          }}
          onDelete={(id) => setThemeSlots((list) => list.filter((x) => x.id !== id))}
          onRename={(id, name) => setThemeSlots((list) => list.map((x) => (x.id === id ? { ...x, name } : x)))}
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

      {loadFailed && (
        <div className="load-failed" role="alert">
          저장된 시간표를 불러오지 못했어요. 데이터를 지키려고 지금은 저장하지 않아요. 트레이에서 종료한 뒤 다시 켜 주세요.
        </div>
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

      <Toast msg={toastMsg} />
      <SparkleLayer bursts={bursts} />
    </div>
  );
}
