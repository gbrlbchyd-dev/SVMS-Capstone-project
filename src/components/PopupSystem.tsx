import { useEffect } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

export type PopupKind = "success" | "error" | "warning" | "info" | "danger";

interface FloatingPopupToastProps {
  kind?: PopupKind;
  title?: string;
  message: string;
  onDismiss?: () => void;
  durationMs?: number;
}

const DEFAULT_TITLES: Record<PopupKind, string> = {
  success: "Action Completed",
  error: "Action Failed",
  danger: "Action Required",
  warning: "Attention Required",
  info: "System Notice",
};

function PopupIcon({ kind }: { kind: PopupKind }) {
  switch (kind) {
    case "success":
      return <CheckCircle2 size={18} strokeWidth={2.1} aria-hidden="true" />;
    case "error":
    case "danger":
      return <AlertCircle size={18} strokeWidth={2.1} aria-hidden="true" />;
    case "warning":
      return <AlertTriangle size={18} strokeWidth={2.1} aria-hidden="true" />;
    default:
      return <Info size={18} strokeWidth={2.1} aria-hidden="true" />;
  }
}

export function FloatingPopupToast({
  kind = "info",
  title,
  message,
  onDismiss,
  durationMs = 4200,
}: FloatingPopupToastProps) {
  useEffect(() => {
    if (!onDismiss || durationMs <= 0) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [durationMs, message, kind, onDismiss]);

  if (!message) return null;

  const content = (
    <div
      className={`svms-toast svms-toast--${kind}`}
      role={kind === "error" ? "alert" : "status"}
      aria-live={kind === "error" ? "assertive" : "polite"}
    >
      <div className="svms-toast-icon">
        <PopupIcon kind={kind} />
      </div>
      <div className="svms-toast-copy">
        <strong className="svms-toast-title">{title || DEFAULT_TITLES[kind]}</strong>
        <span className="svms-toast-message">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          className="svms-toast-close"
          onClick={onDismiss}
          aria-label="Dismiss notification"
        >
          <X size={15} />
        </button>
      )}
      {durationMs > 0 && (
        <span
          className="svms-toast-progress"
          style={{ animationDuration: `${durationMs}ms` }}
          aria-hidden="true"
        />
      )}
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}

interface ConfirmPopupModalProps {
  open: boolean;
  kind?: PopupKind;
  title: string;
  message: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmPopupModal({
  open,
  kind = "warning",
  title,
  message,
  detail,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmPopupModalProps) {
  useEffect(() => {
    if (!open || busy) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onCancel, open]);

  if (!open) return null;

  const modal = (
    <div
      className="svms-confirm-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <section
        className={`svms-confirm-dialog svms-confirm-dialog--${kind}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="svms-confirm-title"
        aria-describedby="svms-confirm-desc"
      >
        <div className="svms-confirm-head">
          <div className={`svms-confirm-icon is-${kind}`}>
            <PopupIcon kind={kind} />
          </div>
          <div className="svms-confirm-copy">
            <h2 id="svms-confirm-title">{title}</h2>
            <p id="svms-confirm-desc">{message}</p>
            {detail && <div className="svms-confirm-detail">{detail}</div>}
          </div>
        </div>
        <div className="svms-confirm-actions">
          <button
            type="button"
            className="svms-confirm-btn is-cancel"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`svms-confirm-btn is-confirm is-${kind}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? "Processing..." : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}
