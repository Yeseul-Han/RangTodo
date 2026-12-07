import { invoke } from "@tauri-apps/api/core";

/** Fonts offered in the theme panel. Only the ones installed on this PC are listed. */
export const FONT_CHOICES: { family: string; label: string }[] = [
  { family: "Pretendard", label: "Pretendard" },
  { family: "Malgun Gothic", label: "맑은 고딕" },
  { family: "NanumGothic", label: "나눔고딕" },
  { family: "NanumBarunGothic", label: "나눔바른고딕" },
  { family: "NanumSquare", label: "나눔스퀘어" },
  { family: "NanumSquareRound", label: "나눔스퀘어라운드" },
  { family: "NanumMyeongjo", label: "나눔명조" },
  { family: "Nanum Pen Script", label: "나눔손글씨 펜" },
  { family: "Nanum Brush Script", label: "나눔손글씨 붓" },
  { family: "Noto Sans KR", label: "Noto Sans KR" },
  { family: "Noto Serif KR", label: "Noto Serif KR" },
  { family: "IBM Plex Sans KR", label: "IBM Plex Sans KR" },
  { family: "Spoqa Han Sans Neo", label: "스포카 한 산스" },
  { family: "Gmarket Sans", label: "G마켓 산스" },
  { family: "Gulim", label: "굴림" },
  { family: "Dotum", label: "돋움" },
  { family: "Batang", label: "바탕" },
  { family: "Gungsuh", label: "궁서" },
  { family: "Segoe UI", label: "Segoe UI" },
];

let ctx: CanvasRenderingContext2D | null = null;

/**
 * Whether a font is installed: text drawn in it must measure differently from the fallbacks.
 * (document.fonts.check() says true for any local name, so it can't tell.)
 */
export function fontInstalled(family: string): boolean {
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return true;
  const sample = "가나다라 TimeTable 0123";
  return ["monospace", "serif"].some((fallback) => {
    ctx!.font = `32px ${fallback}`;
    const base = ctx!.measureText(sample).width;
    ctx!.font = `32px "${family}", ${fallback}`;
    return ctx!.measureText(sample).width !== base;
  });
}

export interface FontOption {
  family: string;
  /** Korean name for the well-known ones */
  label: string;
}

let cache: Promise<FontOption[]> | null = null;

/** Icon / symbol fonts: their letters are pictures, useless for text */
const SYMBOL_FONT = /\bicons?\b|assets|symbol|webdings|wingdings|marlett|emoji|hololens|bookshelf/i;

/**
 * Every font on this PC that actually renders, curated ones (with Korean labels) first.
 * Asks Rust for the font registry once; outside Tauri only the curated list is checked.
 */
export function listFonts(): Promise<FontOption[]> {
  cache ??= (async () => {
    let names: string[] = [];
    try {
      names = ((await invoke<string[] | null>("list_fonts")) ?? []).filter(Boolean);
    } catch {
      // not in Tauri
    }
    const curated = FONT_CHOICES.filter((f) => fontInstalled(f.family));
    const known = new Set(curated.map((f) => f.family.toLowerCase()));
    const rest = names
      .filter((n) => !known.has(n.toLowerCase()) && !SYMBOL_FONT.test(n) && fontInstalled(n))
      .map((n) => ({ family: n, label: n }));
    return [...curated, ...rest];
  })();
  return cache;
}
