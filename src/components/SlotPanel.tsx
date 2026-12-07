import { useEffect, useRef, useState } from "react";
import { Download, Save, Trash2 } from "lucide-react";
import type { RoutineSlot } from "../lib/storage";
import type { AskConfirm } from "./ConfirmDialog";

interface Props {
  slots: RoutineSlot[];
  onSaveNew: (name: string) => void;
  onOverwrite: (id: string) => void;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  ask: AskConfirm;
}

function formatDate(ms: number) {
  const d = new Date(ms);
  return `${d.getMonth() + 1}.${d.getDate()}`;
}

/** Saved sets of weekly routines (e.g. 학기 중, 방학, 시험기간). */
export function SlotPanel({ slots, onSaveNew, onOverwrite, onLoad, onDelete, onClose, ask }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const close = (e: Event) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest("[data-slot-toggle], [data-confirm]")) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);

  function act(id: string, action: "load" | "overwrite" | "delete") {
    const slot = slots.find((s) => s.id === id);
    if (!slot) return;
    if (action === "load") {
      ask({
        title: `"${slot.name}" 루틴을 불러올까요?`,
        message: "지금 매주 반복 할일이 이 루틴으로 바뀌어요. 일회성 할일은 그대로예요. Ctrl+Z로 되돌릴 수 있어요.",
        confirmLabel: "불러오기",
        onConfirm: () => {
          onLoad(id);
          setNotice(`"${slot.name}" 불러옴`);
        },
      });
    } else if (action === "overwrite") {
      ask({
        title: `"${slot.name}"에 덮어쓸까요?`,
        message: "저장돼 있던 루틴이 지금 루틴으로 바뀌어요.",
        confirmLabel: "덮어쓰기",
        onConfirm: () => {
          onOverwrite(id);
          setNotice(`"${slot.name}"에 지금 루틴을 저장했어요`);
        },
      });
    } else {
      ask({
        title: `"${slot.name}" 루틴을 정말 삭제하시겠어요?`,
        message: "삭제한 루틴은 되돌릴 수 없어요.",
        confirmLabel: "삭제",
        danger: true,
        onConfirm: () => {
          onDelete(id);
          setNotice("");
        },
      });
    }
  }

  function saveNew() {
    const n = name.trim();
    if (!n) return;
    onSaveNew(n);
    setName("");
    setNotice(`"${n}" 저장했어요`);
  }

  return (
    <div ref={ref} className="panel" onKeyDown={(e) => e.stopPropagation()}>
      <div className="panel-title">루틴 보관함</div>
      <div className="panel-sub">매주 반복 할일들을 이름 붙여 저장해 두고 바꿔 쓸 수 있어요. 일회성 할일은 그대로 둬요.</div>

      {slots.length === 0 && <div className="panel-empty">저장된 루틴이 없어요.</div>}
      <div className="slot-list">
        {slots.map((s) => (
          <div key={s.id} className="slot">
            <div className="slot-info">
              <div className="slot-name">{s.name}</div>
              <div className="slot-meta">
                {formatDate(s.savedAt)} · 루틴 {s.tasks.length}개
              </div>
            </div>
            <button className="chip" onClick={() => act(s.id, "load")} title="지금 루틴을 이걸로 바꾸기">
              <Download size={13} /> 불러오기
            </button>
            <button className="chip" onClick={() => act(s.id, "overwrite")} title="지금 루틴으로 덮어쓰기">
              <Save size={13} /> 덮어쓰기
            </button>
            <button className="chip chip-danger" onClick={() => act(s.id, "delete")} title="삭제">
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </div>

      <div className="row">
        <input
          className="field"
          placeholder="새 이름 (예: 학기 중)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && saveNew()}
        />
        <button className="btn btn-primary" onClick={saveNew}>
          지금 루틴 저장
        </button>
      </div>
      {notice && <div className="panel-notice">{notice}</div>}
    </div>
  );
}
