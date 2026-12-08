import { useEffect, useLayoutEffect, useRef, useState } from "react";

interface Step {
  /** Element to light up; none = centered card only */
  target?: string;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  { target: ".tasks", title: "이번 주 할일 적기", body: "할일 추가하기 칸에 적고 + 또는 Enter." },
  {
    target: ".day-cols",
    title: "시간표에 놓기",
    body: "할일을 시간표로 끌어다 놓거나, 빈 칸을 끌어서 바로 만들어요.",
  },
  {
    target: ".day-cols",
    title: "옮기고 늘리기",
    body: "끌어서 옮기고, 끝을 끌어 시간을 바꿔요. 더블클릭은 편집, 우클릭은 메뉴.",
  },
  {
    target: ".tasks",
    title: "했으면 체크",
    body: "동그라미를 누르면 완료. 반복 할일은 월요일에 다시 풀려요.",
  },
  {
    target: "[data-tour='look']",
    title: "꾸미기와 스티커",
    body: "스타일·색·배경·글자는 꾸미기, 그림은 스티커로. Alt를 누르고 있는 동안에도 스티커 모드가 돼요.",
  },
  {
    target: "[data-tour='pin']",
    title: "위젯 모드 / 항상 위",
    body: "평소엔 바탕화면에 붙은 위젯 모드. 핀을 누르면 항상 위에 떠요.",
  },
  { target: "[data-settings-toggle]", title: "다시 보기", body: "설정 → 사용법 보기에서 다시 볼 수 있어요." },
];

const PAD = 6;
/** Space between the lit-up part and the card */
const GAP = 10;
/** Keep the card this far from the window edges */
const EDGE = 8;

interface Pos {
  left: number;
  top: number;
}

/**
 * Put the card right next to the lit-up part: below it, above it, then beside it,
 * whichever has room first. A part that fills most of the window gets the card inside its lower edge.
 */
function placeCard(r: DOMRect | null, cw: number, ch: number): Pos {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const clampX = (x: number) => Math.min(Math.max(EDGE, x), W - cw - EDGE);
  const clampY = (y: number) => Math.min(Math.max(EDGE, y), H - ch - EDGE);
  if (!r) return { left: clampX((W - cw) / 2), top: clampY((H - ch) / 2) };
  const midX = clampX(r.left + r.width / 2 - cw / 2);
  const midY = clampY(r.top + r.height / 2 - ch / 2);
  const below = r.bottom + PAD + GAP;
  const above = r.top - PAD - GAP - ch;
  const right = r.right + PAD + GAP;
  const left = r.left - PAD - GAP - cw;
  if (below + ch <= H - EDGE) return { left: midX, top: below };
  if (above >= EDGE) return { left: midX, top: above };
  if (right + cw <= W - EDGE) return { left: right, top: midY };
  if (left >= EDGE) return { left, top: midY };
  // No room outside: inside the part, near its bottom
  return { left: midX, top: clampY(r.bottom - ch - 16) };
}

/** Step-by-step help that lights up each part of the widget. */
export function Tutorial({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [pos, setPos] = useState<Pos | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;

  useLayoutEffect(() => {
    const measure = () => {
      const el = step.target ? document.querySelector(step.target) : null;
      const r = el ? el.getBoundingClientRect() : null;
      setRect(r);
      const card = cardRef.current;
      if (card) setPos(placeCard(r, card.offsetWidth, card.offsetHeight));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [step.target, i]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" || e.key === "Enter") last ? onClose() : setI((n) => n + 1);
      else if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [last, onClose]);

  return (
    <div className="tour" onPointerDown={(e) => e.stopPropagation()}>
      {rect ? (
        <div
          className="tour-spot"
          style={{ left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }}
        />
      ) : (
        <div className="tour-dim" />
      )}
      <div ref={cardRef} className="tour-card" style={pos ?? { visibility: "hidden" }}>
        <div className="tour-step">
          {i + 1} / {STEPS.length}
        </div>
        <div className="tour-title">{step.title}</div>
        <div className="tour-body">{step.body}</div>
        <div className="actions">
          <button className="btn btn-ghost" onClick={onClose}>
            건너뛰기
          </button>
          <span className="spacer" />
          {i > 0 && (
            <button className="btn" onClick={() => setI(i - 1)}>
              이전
            </button>
          )}
          <button className="btn btn-primary" onClick={() => (last ? onClose() : setI(i + 1))}>
            {last ? "시작하기" : "다음"}
          </button>
        </div>
      </div>
    </div>
  );
}
