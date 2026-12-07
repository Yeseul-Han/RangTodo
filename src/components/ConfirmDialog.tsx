import { useEffect, useRef } from "react";

export interface ConfirmRequest {
  title: string;
  message?: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}

export type AskConfirm = (req: ConfirmRequest) => void;

/** "정말 …하시겠어요?" popup for destructive actions. Enter confirms, Esc cancels. */
export function ConfirmDialog({ req, onClose }: { req: ConfirmRequest; onClose: () => void }) {
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => okRef.current?.focus(), []);

  const confirm = () => {
    req.onConfirm();
    onClose();
  };

  return (
    <div className="overlay overlay-top" data-confirm onPointerDown={onClose}>
      <div
        className="dialog confirm"
        role="alertdialog"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") onClose();
        }}
      >
        <div className="confirm-title">{req.title}</div>
        {req.message && <div className="confirm-msg">{req.message}</div>}
        <div className="actions">
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            취소
          </button>
          <button ref={okRef} className={`btn ${req.danger ? "btn-danger-fill" : "btn-primary"}`} onClick={confirm}>
            {req.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
