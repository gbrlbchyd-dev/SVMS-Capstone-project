import { useState } from "react";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { PopupAlertBanner, UnifiedModal } from "./PopupSystem";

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

const passwordInputCss = `
  .sec-input-wrap {
    position: relative;
  }
  .sec-input-wrap .svms-popup-input {
    padding-right: 42px;
  }
  .sec-toggle {
    position: absolute;
    top: 50%;
    right: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    transform: translateY(-50%);
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: #64748b;
    cursor: pointer;
    transition: color 150ms ease, background-color 150ms ease;
  }
  .sec-toggle:hover {
    background: #e2e8f0;
    color: #0f172a;
  }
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
    <div className="svms-popup-field">
      <label className="svms-popup-label" htmlFor={id}>
        <span>{label}</span>
        {hint && (
          <span className="svms-popup-hint" style={{ fontWeight: 400 }}>
            ({hint})
          </span>
        )}
      </label>
      <div className="sec-input-wrap">
        <input
          id={id}
          className="svms-popup-input"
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
          {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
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
  const canSubmit = !busy && Boolean(currentPassword) && newPassword.length >= 8 && newPassword === confirmPassword;

  return (
    <>
      <style>{passwordInputCss}</style>
      <UnifiedModal
        open={open}
        onClose={onClose}
        busy={busy}
        size="sm"
        tone="emerald"
        eyebrow="Account Security"
        title="Update security password"
        subtitle="Re-authenticate with your current password, then specify your new credentials."
        icon={<KeyRound size={20} />}
        zIndex={2200}
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="svms-popup-btn svms-popup-btn--primary"
              disabled={!canSubmit}
            >
              {busy ? "Updating..." : "Save password"}
            </button>
          </>
        }
      >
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
        {message && <PopupAlertBanner kind="error" compact message={message} />}
      </UnifiedModal>
    </>
  );
}
