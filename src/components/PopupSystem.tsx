import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useModalClosing } from "../lib/useModalClosing";

export type PopupKind = "success" | "error" | "warning" | "info" | "danger";
export type UnifiedModalSize = "sm" | "md" | "lg" | "xl" | "full";
export type UnifiedModalTone = "emerald" | "info" | "warning" | "danger" | "neutral";
export type UnifiedModalHeaderVariant = "subtle" | "emerald-command";

/* Track open modal stack so Escape always dismisses only the topmost dialog. */
const activeModalStack: string[] = [];
let bodyScrollLockCount = 0;
let savedBodyOverflow = "";

function acquireBodyScrollLock(): () => void {
  if (typeof document === "undefined") return () => { };
  if (bodyScrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  bodyScrollLockCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    bodyScrollLockCount = Math.max(0, bodyScrollLockCount - 1);
    if (bodyScrollLockCount === 0) {
      document.body.style.overflow = savedBodyOverflow;
      savedBodyOverflow = "";
    }
  };
}

function registerModalInStack(id: string): () => void {
  if (!activeModalStack.includes(id)) {
    activeModalStack.push(id);
  }
  return () => {
    const idx = activeModalStack.lastIndexOf(id);
    if (idx !== -1) activeModalStack.splice(idx, 1);
  };
}

function isTopmostModal(id: string): boolean {
  return activeModalStack.length === 0 || activeModalStack[activeModalStack.length - 1] === id;
}

export interface FloatingPopupToastProps {
  kind?: PopupKind;
  title?: string;
  message: string;
  onDismiss?: () => void;
  durationMs?: number;
  className?: string;
}

const DEFAULT_TITLES: Record<PopupKind, string> = {
  success: "Action Completed",
  error: "Action Failed",
  danger: "Action Required",
  warning: "Attention Required",
  info: "System Notice",
};

function PopupIcon({ kind, size = 18 }: { kind: PopupKind; size?: number }) {
  switch (kind) {
    case "success":
      return <CheckCircle2 size={size} strokeWidth={2.1} aria-hidden="true" />;
    case "error":
    case "danger":
      return <AlertCircle size={size} strokeWidth={2.1} aria-hidden="true" />;
    case "warning":
      return <AlertTriangle size={size} strokeWidth={2.1} aria-hidden="true" />;
    default:
      return <Info size={size} strokeWidth={2.1} aria-hidden="true" />;
  }
}

const TOAST_EXIT_MS = 140;

export function FloatingPopupToast({
  kind = "info",
  title,
  message,
  onDismiss,
  durationMs = 4200,
  className,
}: FloatingPopupToastProps) {
  const toastKey = `${kind}:${title ?? ""}:${message}`;
  const [closingKey, setClosingKey] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const isClosing = closingKey === toastKey;

  const onDismissRef = useRef(onDismiss);
  const dismissTimerRef = useRef<number | null>(null);
  const closeAnimTimerRef = useRef<number | null>(null);
  const remainingRef = useRef(durationMs);
  const startedAtRef = useRef(0);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    remainingRef.current = durationMs;
  }, [toastKey, durationMs]);

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current);
      if (closeAnimTimerRef.current !== null) window.clearTimeout(closeAnimTimerRef.current);
    };
  }, []);

  const triggerDismiss = useCallback(() => {
    if (!onDismissRef.current) return;
    setClosingKey((prev) => (prev === toastKey ? prev : toastKey));
    if (closeAnimTimerRef.current !== null) {
      window.clearTimeout(closeAnimTimerRef.current);
    }
    closeAnimTimerRef.current = window.setTimeout(() => {
      closeAnimTimerRef.current = null;
      onDismissRef.current?.();
    }, TOAST_EXIT_MS);
  }, [toastKey]);

  useEffect(() => {
    if (!onDismiss || durationMs <= 0 || isClosing || isPaused) return;
    const waitMs = Math.max(0, remainingRef.current);
    startedAtRef.current = Date.now();
    dismissTimerRef.current = window.setTimeout(() => {
      dismissTimerRef.current = null;
      remainingRef.current = 0;
      triggerDismiss();
    }, waitMs);
    return () => {
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current));
    };
  }, [durationMs, isClosing, isPaused, onDismiss, toastKey, triggerDismiss]);

  if (!message) return null;

  const isAssertive = kind === "error" || kind === "danger";
  const showProgress = Boolean(onDismiss) && durationMs > 0;
  const content = (
    <div
      className={`svms-toast svms-toast--${kind}${isClosing ? " is-closing" : ""}${isPaused ? " is-paused" : ""}${className ? ` ${className}` : ""}`}
      role={isAssertive ? "alert" : "status"}
      aria-live={isAssertive ? "assertive" : "polite"}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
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
          onClick={triggerDismiss}
          disabled={isClosing}
          aria-label="Dismiss notification"
        >
          <X size={15} />
        </button>
      )}
      {showProgress && (
        <div
          key={toastKey}
          className="svms-toast-progress"
          style={{ animationDuration: `${durationMs}ms` }}
          aria-hidden="true"
        />
      )}
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}

export interface PopupAlertBannerProps {
  kind?: PopupKind;
  title?: ReactNode;
  message?: ReactNode;
  children?: ReactNode;
  onDismiss?: () => void;
  className?: string;
  compact?: boolean;
}

export function PopupAlertBanner({
  kind = "info",
  title,
  message,
  children,
  onDismiss,
  className,
  compact = false,
}: PopupAlertBannerProps) {
  const bannerKey = `${kind}:${typeof title === "string" || typeof title === "number" ? String(title) : ""}:${typeof message === "string" || typeof message === "number" ? String(message) : ""}`;
  const [closingKey, setClosingKey] = useState<string | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const isClosing = closingKey === bannerKey;

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const handleDismiss = () => {
    if (!onDismiss || isClosing) return;
    setClosingKey(bannerKey);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      onDismiss();
    }, TOAST_EXIT_MS);
  };

  const isAssertive = kind === "error" || kind === "danger";
  return (
    <div
      className={`svms-alert-banner svms-alert-banner--${kind}${compact ? " is-compact" : ""}${isClosing ? " is-closing" : ""}${className ? ` ${className}` : ""}`}
      role={isAssertive ? "alert" : "status"}
    >
      <span className="svms-alert-banner-icon" aria-hidden="true">
        <PopupIcon kind={kind} size={compact ? 16 : 18} />
      </span>
      <div className="svms-alert-banner-copy">
        {title && <strong className="svms-alert-banner-title">{title}</strong>}
        {message && <div className="svms-alert-banner-msg">{message}</div>}
        {children}
      </div>
      {onDismiss && (
        <button
          type="button"
          className="svms-alert-banner-close"
          onClick={handleDismiss}
          disabled={isClosing}
          aria-label="Dismiss alert"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export interface ConfirmPopupModalProps {
  open: boolean;
  kind?: PopupKind;
  eyebrow?: string;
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
  eyebrow,
  title,
  message,
  detail,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmPopupModalProps) {
  const modalId = useId();
  const titleId = `${modalId}-title`;
  const descId = `${modalId}-desc`;
  const { isClosing, requestClose } = useModalClosing(open, onCancel, !busy, 140, false);

  useEffect(() => {
    if (!open && !isClosing) return;
    const unregister = registerModalInStack(modalId);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy && !isClosing && isTopmostModal(modalId)) {
        event.preventDefault();
        requestClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      unregister();
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [busy, isClosing, modalId, open, requestClose]);

  if (!open && !isClosing) return null;

  const modal = (
    <div
      className={`svms-confirm-backdrop${isClosing ? " is-closing" : ""}`}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy && !isClosing) {
          requestClose();
        }
      }}
    >
      <section
        className={`svms-confirm-dialog svms-confirm-dialog--${kind}${isClosing ? " is-closing" : ""}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <div className="svms-confirm-head">
          <div className={`svms-confirm-icon is-${kind}`}>
            <PopupIcon kind={kind} />
          </div>
          <div className="svms-confirm-copy">
            {eyebrow && <div className="svms-confirm-eyebrow">{eyebrow}</div>}
            <h2 id={titleId}>{title}</h2>
            <p id={descId}>{message}</p>
            {detail && <div className="svms-confirm-detail">{detail}</div>}
          </div>
        </div>
        <div className="svms-confirm-actions">
          <button
            type="button"
            className="svms-confirm-btn is-cancel"
            onClick={requestClose}
            disabled={busy || isClosing}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`svms-confirm-btn is-confirm is-${kind}`}
            onClick={onConfirm}
            disabled={busy || isClosing}
          >
            {busy ? "Processing..." : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}

export interface UnifiedModalProps {
  open: boolean;
  onClose: () => void;
  isClosing?: boolean;
  dismissible?: boolean;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  size?: UnifiedModalSize;
  tone?: UnifiedModalTone;
  headerVariant?: UnifiedModalHeaderVariant;
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  headerRight?: ReactNode;
  subHeader?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  footerAlign?: "end" | "between" | "start";
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  zIndex?: number;
  role?: "dialog" | "alertdialog";
  ariaLabel?: string;
  backdropClassName?: string;
  className?: string;
  bodyClassName?: string;
  footerClassName?: string;
  busy?: boolean;
  closeLabel?: string;
  hideCloseButton?: boolean;
  lockScroll?: boolean;
}

export function UnifiedModal({
  open,
  onClose,
  isClosing = false,
  dismissible = true,
  closeOnBackdrop = true,
  closeOnEscape = true,
  size = "md",
  tone = "emerald",
  headerVariant = "subtle",
  eyebrow,
  title,
  subtitle,
  icon,
  headerRight,
  subHeader,
  children,
  footer,
  footerAlign = "end",
  onSubmit,
  zIndex,
  role = "dialog",
  ariaLabel,
  backdropClassName,
  className,
  bodyClassName,
  footerClassName,
  busy = false,
  closeLabel = "Close dialog",
  hideCloseButton = false,
  lockScroll = true,
}: UnifiedModalProps) {
  const modalId = useId();
  const titleId = `${modalId}-title`;
  const subtitleId = `${modalId}-subtitle`;
  const canDismiss = dismissible && !busy && !isClosing;

  useEffect(() => {
    if (!open && !isClosing) return;
    const unregister = registerModalInStack(modalId);
    const releaseScrollLock = lockScroll ? acquireBodyScrollLock() : undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && canDismiss && closeOnEscape && isTopmostModal(modalId)) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      unregister();
      window.removeEventListener("keydown", handleKeyDown);
      releaseScrollLock?.();
    };
  }, [canDismiss, closeOnEscape, isClosing, lockScroll, modalId, onClose, open]);

  if (!open && !isClosing) return null;

  const isCommand = headerVariant === "emerald-command";
  const bodyNode = (
    <>
      <div className={`svms-modal-body${bodyClassName ? ` ${bodyClassName}` : ""}`}>
        {children}
      </div>
      {footer && (
        <footer
          className={`svms-modal-footer svms-modal-footer--${footerAlign}${footerClassName ? ` ${footerClassName}` : ""}`}
        >
          {footer}
        </footer>
      )}
    </>
  );

  const modal = (
    <div
      className={`svms-modal-backdrop${isClosing ? " is-closing" : ""}${backdropClassName ? ` ${backdropClassName}` : ""}`}
      role="presentation"
      style={zIndex !== undefined ? { zIndex } : undefined}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && canDismiss && closeOnBackdrop) {
          onClose();
        }
      }}
    >
      <section
        className={`svms-modal-card svms-modal-card--${size} svms-modal-card--tone-${tone}${isClosing ? " is-closing" : ""}${className ? ` ${className}` : ""}`}
        role={role}
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel ? undefined : titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className={`svms-modal-header${isCommand ? " is-command" : ""}`}>
          <div className="svms-modal-header-main">
            {icon && (
              <div className={`svms-modal-badge-icon is-${tone}${isCommand ? " is-command" : ""}`} aria-hidden="true">
                {icon}
              </div>
            )}
            <div className="svms-modal-titles">
              {eyebrow && <div className="svms-modal-eyebrow">{eyebrow}</div>}
              <h2 id={titleId} className="svms-modal-title">
                {title}
              </h2>
              {subtitle && (
                <p id={subtitleId} className="svms-modal-subtitle">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {(headerRight || !hideCloseButton) && (
            <div className="svms-modal-header-right">
              {headerRight}
              {!hideCloseButton && (
                <button
                  type="button"
                  className={`svms-modal-close${isCommand ? " is-command" : ""}`}
                  onClick={onClose}
                  disabled={!dismissible || busy}
                  aria-label={closeLabel}
                >
                  <X size={17} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </header>

        {subHeader && <div className="svms-modal-subhead">{subHeader}</div>}

        {onSubmit ? (
          <form className="svms-modal-form" onSubmit={onSubmit}>
            {bodyNode}
          </form>
        ) : (
          bodyNode
        )}
      </section>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}
