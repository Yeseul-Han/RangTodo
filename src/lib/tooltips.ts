/**
 * Keep data-tip tooltips (CSS ::after) inside the window and the popup they are in (7.27).
 * A tip near the right edge of a narrow panel (e.g. the folded window's theme panel) used to be cut off.
 * On hover this measures the tip and opens it toward the side with room (data-tip-side), wrapping it
 * to the room there (--tip-max) when neither side fits it on one line.
 */
const ctx = document.createElement("canvas").getContext("2d");

function place(e: PointerEvent) {
  const el = (e.target as Element | null)?.closest?.("[data-tip]") as HTMLElement | null;
  // The list strip opens its tip sideways on its own
  if (!el || !ctx || el.classList.contains("panel-strip")) return;
  const r = el.getBoundingClientRect();
  // Screen px per CSS px here (the widget's bars are zoomed with the text size, popups are not)
  const z = el.offsetWidth ? r.width / el.offsetWidth : 1;
  const cs = getComputedStyle(el);
  const fs = parseFloat(cs.getPropertyValue("--fs")) || 1;
  ctx.font = `500 ${11 * fs}px ${cs.fontFamily}`;
  // Text + padding 7px each side
  const w = (ctx.measureText(el.dataset.tip ?? "").width + 16) * z;
  const box = el.closest(".panel, .dialog, .menu")?.getBoundingClientRect();
  const lo = Math.max(box?.left ?? 0, 0) + 4;
  const hi = Math.min(box?.right ?? innerWidth, innerWidth) - 4;
  const roomRight = hi - r.left; // tip anchored at the element's left, growing right
  const roomLeft = r.right - lo; // anchored at its right, growing left
  const right = w <= roomRight ? w > roomLeft || roomRight >= roomLeft : w <= roomLeft ? false : roomRight >= roomLeft;
  el.dataset.tipSide = right ? "right" : "left";
  el.style.setProperty("--tip-max", `${Math.max(60, Math.floor((right ? roomRight : roomLeft) / z))}px`);
}

export function installTipPlacement() {
  window.addEventListener("pointerover", place, true);
}
