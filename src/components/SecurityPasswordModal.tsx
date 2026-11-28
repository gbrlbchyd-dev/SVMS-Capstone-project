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

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  autoComplete: string;
  hint?: string;
  feedback?: { kind: "error" | "valid"; text: string } | null;
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoFocus,
  autoComplete,
  hint,
  feedback,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="svms-popup-field">
      <label className="svms-popup-label" htmlFor={id}>
        <span>{label}</span>
        {hint && <span className="svms-popup-hint">({hint})</span>}
      </label>
      <div className="sec-input-wrap">
        <input
          id={id}
          className="svms-popup-input assoc-pw-input"
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoFocus={autoFocus}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={feedback?.kind === "error" ? true : undefined}
          placeholder="••••••••"
        />
        <button
          type="button"
          className="sec-toggle"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          tabIndex={-1}
        >
          {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </button>
      </div>
      {feedback && (
        <span className={`sec-field-feedback ${feedback.kind === "error" ? "is-error" : "is-valid"}`}>
          {feedback.text}
        </span>
      )}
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
  const newLengthFeedback =
    newPassword.length > 0 && newPassword.length < 8
      ? { kind: "error" as const, text: "Password must be at least 8 characters." }
      : null;
  const confirmFeedback =
    confirmPassword.length > 0
      ? confirmPassword === newPassword
        ? { kind: "valid" as const, text: "Passwords match." }
        : { kind: "error" as const, text: "Passwords do not match." }
      : null;
  const canSubmit = !busy && Boolean(currentPassword) && newPassword.length >= 8 && newPassword === confirmPassword;

  return (
    <UnifiedModal
      open={open}
      onClose={onClose}
      busy={busy}
      size="sm"
      tone="emerald"
      title="Update security password"
      subtitle="Re-authenticate with your current password, then specify your new credentials."
      icon={<KeyRound size={18} />}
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
        feedback={newLengthFeedback}
      />
      <PasswordField
        id="sec-confirm"
        label="Confirm new password"
        value={confirmPassword}
        onChange={onConfirmPasswordChange}
        autoComplete="new-password"
        feedback={confirmFeedback}
      />
      {message && <PopupAlertBanner kind="error" compact message={message} />}
    </UnifiedModal>
  );
}
