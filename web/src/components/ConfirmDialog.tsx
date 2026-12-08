import { useEffect, useRef, type ReactNode } from "react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  /** Body content (explanatory text). */
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Class for the confirm button, e.g. "primary" or "danger". */
  confirmClassName?: string;
  /** Busy label shown on the confirm button while the action runs; also disables both buttons. */
  busy?: boolean;
  onConfirm(): void;
  onCancel(): void;
}

/**
 * In-app confirmation dialog — a styled replacement for window.confirm so the prompt renders
 * inside the app (not a native browser popup). Centered over a dimmed overlay; closes on Escape
 * or a click outside (unless busy). Not a full focus-trap, but it moves focus to the confirm
 * button and is marked aria-modal for assistive tech.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  confirmClassName = "primary",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div className="modal-overlay" role="presentation" onClick={() => !busy && onCancel()}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="confirm-dialog-title" className="modal-title">
          {title}
        </h2>
        {children && <div className="modal-body">{children}</div>}
        <div className="modal-actions">
          <button type="button" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button ref={confirmRef} type="button" className={confirmClassName} onClick={onConfirm} disabled={busy}>
            {busy ? "Saving…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
