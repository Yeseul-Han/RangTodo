import { useEffect, useLayoutEffect, useState } from "react";

interface Step {
  /** Element to light up; none = centered card only */
  target?: string;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  { target: ".tasks", title: "이번 주 할일 적기", body: "오른쪽 목록 맨 위 칸에 할일을 적고 Enter를 눌러요." },
  {
    target: ".day-cols",
    title: "시간표에 놓기",
    body: "목록의 할일을 시간표 칸으로 끌어다 놓아요. 빈 칸을 위아래로 끌어서 바로 만들 수도 있어요.",
  },
  {
    target: ".day-cols",
    title: "옮기고 늘리기",
    body: "블록을 끌어 옮기고, 위·아래 끝을 끌어 시간을 바꿔요. 더블클릭하면 편집, 우클릭하면 메뉴가 나와요. 칸에서 목록으로 끌어내면 시간표에서 빠져요.",
  },
  {
    target: ".tasks",
    title: "했으면 체크",
    body: "동그라미를 누르면 완료예요. 매주 반복하는 할일은 월요일마다 다시 풀리고, 못 한 일은 목록 맨 위 '지난 일'에 남아요.",
  },
  { target: ".lock-btn", title: "잠그기", body: "오른쪽 아래 자물쇠로 시간표를 확정해요. 잠가도 체크는 할 수 있어요. 옆의 막대로 투명도를 바꿔요." },
  {
    target: "[data-tour='look']",
    title: "테마와 스티커",
    body: "색·배경·글꼴은 테마에서, 좋아하는 사진은 스티커로 붙여서 꾸며요.",
  },
  {
    target: "[data-tour='pin']",
    title: "고정",
    body: "핀을 누르면 다른 창 위에 떠 있어요. 고정하지 않으면 바탕화면에 있다가, 누르면 앞으로 와요. 목록만 보고 싶으면 시간표 접기 버튼을 눌러요.",
  },
  { target: "[data-settings-toggle]", title: "다시 보기", body: "이 안내는 설정 → 사용법 보기에서 언제든 다시 볼 수 있어요." },
];

const PAD = 6;

/** Step-by-step help that lights up each part of the widget. */
export function Tutorial({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;

  useLayoutEffect(() => {
    const measure = () => {
      const el = step.target ? document.querySelector(step.target) : null;
      setRect(el ? el.getBoundingClientRect() : null);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [step.target]);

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

  // Put the card on the side of the window away from the lit-up part.
  const lower = rect ? rect.top + rect.height / 2 > window.innerHeight / 2 : false;
  const rightSide = rect ? rect.left + rect.width / 2 > window.innerWidth * 0.6 : false;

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
      <div
        className={`tour-card ${lower ? "is-top" : "is-bottom"} ${rect && rect.height > window.innerHeight * 0.5 ? (rightSide ? "is-left" : "is-right") : ""}`}
      >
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
