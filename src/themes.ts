import type { Theme } from "./types";

export const THEMES: Theme[] = [
  {
    id: "glass-default",
    name: "Glass",
    style: "glass",
    palette: {
      text: "#1E2A44",
      sub: "#3E4B66",
      accent: "#E0567F",
      surface: "#FFFFFF",
      blocks: ["#F29BB8", "#5FC7A8", "#8E98F2", "#F2B45C"],
    },
  },
  {
    id: "paper-default",
    name: "Soft paper",
    style: "paper",
    palette: {
      text: "#4A3F35",
      sub: "#A3968A",
      accent: "#D97878",
      surface: "#FBF7F0",
      blocks: ["#D99A55", "#5FA884", "#8F75CC", "#D97878"],
    },
  },
];

/** Push a theme into CSS variables on <html>. Styles live in App.css keyed by data-style. */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  const p = theme.palette;
  root.dataset.style = theme.style;
  root.style.setProperty("--c-text", p.text);
  root.style.setProperty("--c-sub", p.sub);
  root.style.setProperty("--c-accent", p.accent);
  root.style.setProperty("--c-surface", p.surface);
  p.blocks.forEach((c, i) => root.style.setProperty(`--b${i}`, c));
}
