import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Eye, EyeOff, KeyRound, X } from "lucide-react";

interface SecurityPasswordModalProps {
  open: boolean;
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  message: string | null;
  busy: boolean;
  onCurrentPasswordChange: (value: string) => void;
  onNewPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

const modalCss = `
  .sec-overlay {
    position: fixed;
    inset: 0;
    z-index: 2200;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(15, 23, 42, 0.5);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
    animation: sec-fade 180ms ease-out;
    font-family: var(--font-sans, 'Inter', sans-serif);
  }
  .sec-modal {
    width: min(100%, 460px);
    max-height: calc(100vh - 40px);
    overflow-y: auto;
    border: 1px solid rgba(226, 232, 240, 0.95);
    border-radius: 18px;
    background: #ffffff;
    box-shadow: 0 25px 60px -12px rgba(15, 23, 42, 0.25);
    animation: sec-pop 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .sec-modal, .sec-modal * { box-sizing: border-box; }
  .sec-modal-head {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    padding: 22px 24px 18px;
    border-bottom: 1px solid #f1f5f9;
  }
  .sec-modal-icon {
    display: flex;
    flex: 0 0 42px;
    align-items: center;
    justify-content: center;
    width: 42px;
    height: 42px;
    border-radius: 12px;
    background: hsl(154, 45%, 96%);
    border: 1px solid hsl(154, 35%, 86%);
    color: hsl(158, 64%, 20%);
  }
  .sec-modal-titles { flex: 1; min-width: 0; }
  .sec-modal-titles h3 { margin: 0; color: #0f172a; font-size: 1.125rem; font-weight: 700; line-height: 1.3; font-family: var(--font-heading, inherit); }
  .sec-modal-titles p { margin: 3px 0 0; color: #64748b; font-size: 0.8125rem; line-height: 1.45; }
  .sec-close {
    display: flex;
    flex: 0 0 32px;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: #64748b;
    cursor: pointer;
    transition: background-color 150ms ease, color 150ms ease;
  }
  .sec-close:hover { background: #f1f5f9; color: #0f172a; }
  .sec-modal-body { display: grid; gap: 16px; padding: 22px 24px 8px; }
  .sec-field label { display: block; margin-bottom: 6px; color: #334155; font-size: 0.8125rem; font-weight: 600; }
  .sec-input-wrap { position: relative; }
  .sec-input {
    width: 100%;
    padding: 11px 42px 11px 14px;
    border: 1.5px solid #e2e8f0;
    border-radius: 10px;
    outline: none;
    background: #f4f7fa;
    color: #0f172a;
    caret-color: #0f172a;
    cursor: var(--svms-cursor-text, text);
    font-size: 0.875rem;
    font-family: inherit;
    transition: border-color 150ms ease, box-shadow 150ms ease;
  }
  .sec-input:focus { border-color: #16a34a; box-shadow: 0 0 0 4px rgba(22, 163, 74, 0.15); }
  .sec-toggle {
    position: absolute;
    top: 50%;
    right: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    transform: translateY(-50%);
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: #94a3b8;
    cursor: pointer;
    transition: color 150ms ease, background-color 150ms ease;
  }
  .sec-toggle:hover { background: #f1f5f9; color: #334155; }
  .sec-alert {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 11px 13px;
    border: 1px solid #fecaca;
    border-radius: 10px;
    background: #fef2f2;
    color: #b91c1c;
    font-size: 0.8125rem;
    line-height: 1.45;
  }
  .sec-alert svg { flex-shrink: 0; margin-top: 1px; }
  .sec-modal-foot { display: flex; justify-content: flex-end; gap: 10px; padding: 18px 24px 22px; }
  .sec-btn {
    padding: 10px 18px;
    border: 1px solid transparent;
    border-radius: 10px;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 150ms ease, box-shadow 150ms ease, transform 150ms ease;
  }
  .sec-btn:focus-visible { outline: none; box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.2); }
  .sec-btn.ghost { border-color: #cbd5e1; background: #ffffff; color: #334155; }
  .sec-btn.ghost:hover { background: #f1f5f9; color: #0f172a; }
  .sec-btn.primary {
    border-color: var(--svms-btn-green-border, hsl(158, 64%, 20%));
    background: var(--svms-btn-green-bg, linear-gradient(180deg, hsl(158, 55%, 26%) 0%, hsl(158, 64%, 20%) 100%));
    color: #ffffff;
    box-shadow: var(--svms-btn-green-shadow, 0 2px 4px rgba(15, 23, 42, 0.08));
    transition: var(--svms-btn-green-transition, transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease, background 180ms ease);
  }
  .sec-btn.primary:hover:not(:disabled) {
    background: var(--svms-btn-green-bg-hover, linear-gradient(180deg, hsl(158, 56%, 29%) 0%, hsl(158, 70%, 15%) 100%));
    border-color: var(--svms-btn-green-border-hover, hsl(158, 70%, 15%));
    transform: translateY(-1.5px);
    box-shadow: var(--svms-btn-green-shadow-hover, 0 8px 18px -4px rgba(18, 84, 56, 0.34));
  }
  .sec-btn.primary:active:not(:disabled) {
    background: var(--svms-btn-green-bg-active, linear-gradient(180deg, hsl(158, 64%, 20%) 0%, hsl(158, 74%, 13%) 100%));
    transform: translateY(0) scale(0.985);
    box-shadow: var(--svms-btn-green-shadow-active, 0 2px 5px rgba(18, 84, 56, 0.24));
  }
  .sec-btn:disabled { opacity: 0.65; cursor: not-allowed; }
  @keyframes sec-fade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes sec-pop { from { opacity: 0; transform: translateY(10px) scale(0.98); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .sec-overlay, .sec-modal { animation: none; } }
  @media (max-width: 480px) { .sec-modal-foot { flex-direction: column-reverse; } .sec-btn { width: 100%; } }
`;

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  autoComplete: string;
  hint?: string;
}

function PasswordField({ id, label, value, onChange, autoFocus, autoComplete, hint }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="sec-field">
      <label htmlFor={id}>
        {label}
        {hint && <span style={{ color: "#64748b", fontWeight: 400, fontSize: "0.75rem", marginLeft: 6 }}>({hint})</span>}
      </label>
      <div className="sec-input-wrap">
        <input
          id={id}
          className="sec-input"
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoFocus={autoFocus}
          autoComplete={autoComplete}
          placeholder="••••••••"
        />
        <button
          type="button"
          className="sec-toggle"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Hide password" : "Show password"}
          tabIndex={-1}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
  );
}

export default function SecurityPasswordModal({
  open,
  currentPassword,
  newPassword,
  confirmPassword,
  message,
  busy,
  onCurrentPasswordChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onClose,
  onSubmit,
}: SecurityPasswordModalProps) {
  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [busy, onClose, open]);

  if (!open) return null;

  return createPortal(
    <>
      <style>{modalCss}</style>
      <div className="sec-overlay" onClick={() => { if (!busy) onClose(); }}>
        <form
          className="sec-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sec-modal-title"
          onClick={(event) => event.stopPropagation()}
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <div className="sec-modal-head">
            <div className="sec-modal-icon">
              <KeyRound size={20} />
            </div>
            <div className="sec-modal-titles">
              <h3 id="sec-modal-title">Update security password</h3>
              <p>Re-authenticate with your current password, then specify your new credentials.</p>
            </div>
            <button
              type="button"
              className="sec-close"
              onClick={onClose}
              disabled={busy}
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
          <div className="sec-modal-body">
            <PasswordField
              id="sec-current"
              label="Current password"
              value={currentPassword}
              onChange={onCurrentPasswordChange}
              autoFocus
              autoComplete="current-password"
            />
            <PasswordField
              id="sec-new"
              label="New password"
              value={newPassword}
              onChange={onNewPasswordChange}
              autoComplete="new-password"
              hint="min. 8 characters"
            />
            <PasswordField
              id="sec-confirm"
              label="Confirm new password"
              value={confirmPassword}
              onChange={onConfirmPasswordChange}
              autoComplete="new-password"
            />
            {message && (
              <div className="sec-alert" role="alert">
                <AlertCircle size={16} />
                <span>{message}</span>
              </div>
            )}
          </div>
          <div className="sec-modal-foot">
            <button
              type="button"
              className="sec-btn ghost"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="sec-btn primary"
              disabled={busy || !currentPassword || newPassword.length < 8 || newPassword !== confirmPassword}
            >
              {busy ? "Updating..." : "Save password"}
            </button>
          </div>
        </form>
      </div>
    </>,
    document.body,
  );
}
