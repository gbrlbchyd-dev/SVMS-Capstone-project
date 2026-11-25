import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  QrCode,
  ScanLine,
  ShieldCheck,
  Smartphone,
  UserRound,
} from "lucide-react";
import QRCode from "qrcode";
import { handleFormalNameInput } from "../../lib/nameFormat";
import { recordServerTimeOffset, useTotpCountdown } from "../../lib/totpTimer";
import {
  DEFAULT_RECOVERY_KEY_LENGTH,
  RECOVERY_KEY_LENGTH_OPTIONS,
  formatRecoveryKeyPreview,
} from "../../lib/recoveryKeyOptions";
import { PopupAlertBanner, UnifiedModal } from "../PopupSystem";
import UnifiedSelect from "../UnifiedSelect";

type Props = {
  department: string;
  onClose: () => void;
  onCreated: () => void;
};

type AccountForm = {
  employeeId: string;
  fullName: string;
  position: string;
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
};

type SetupResponse = {
  secret: string;
  otpauthUrl: string;
};

type CreatedAccount = {
  id: number;
  employee_id: string;
  username: string;
  full_name: string;
  position: string;
  email: string;
  department: string;
  recoveryCodes: string[];
};

const initialForm: AccountForm = {
  employeeId: "",
  fullName: "",
  position: "Guidance Counselor",
  username: "",
  email: "",
  password: "",
  confirmPassword: "",
};

async function getResponse<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "The request could not be completed.");
  return data;
}

function getPasswordAssessment(password: string) {
  const hasMinLen = password.length >= 8;
  const hasMixedCase = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  const score = [hasMinLen, hasMixedCase, hasDigit, hasSymbol].filter(Boolean).length;
  const label = !password
    ? "Minimum 8 characters"
    : !hasMinLen
      ? "Too short (min. 8 characters)"
      : score >= 4
        ? "Strong"
        : score === 3
          ? "Good"
          : score === 2
            ? "Fair"
            : "Weak";
  const tone = !password
    ? "idle"
    : !hasMinLen || score <= 1
      ? "weak"
      : score === 2
        ? "fair"
        : score === 3
          ? "good"
          : "strong";

  return { hasMinLen, hasMixedCase, hasDigit, hasSymbol, score, label, tone };
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "GC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[parts.length - 1][0] || ""}`.toUpperCase();
}

export default function SubAdminEnrollmentModal({ department, onClose, onCreated }: Props) {
  const [form, setForm] = useState<AccountForm>(initialForm);
  const [setup, setSetup] = useState<SetupResponse | null>(null);
  const [setupIdentityKey, setSetupIdentityKey] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [stage, setStage] = useState<1 | 2 | 3 | 4>(1);
  const totpSecondsLeft = useTotpCountdown(stage === 2 || stage === 3);
  const [recoveryKeyLength, setRecoveryKeyLength] = useState<number>(DEFAULT_RECOVERY_KEY_LENGTH);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedKeys, setCopiedKeys] = useState(false);
  const [keysSaved, setKeysSaved] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/recovery/settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((policy: { subAdminKeyLength?: number; recoveryKeyLength?: number } | null) => {
        if (cancelled || !policy) return;
        const len = Number(policy.subAdminKeyLength ?? policy.recoveryKeyLength);
        if (Number.isInteger(len) && len >= 8 && len <= 32) {
          setRecoveryKeyLength(len);
        }
      })
      .catch(() => {
        // Keep default 20-char recovery key length
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!setup) {
      setQrCode("");
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(setup.otpauthUrl, { width: 220, margin: 2 })
      .then((dataUrl: string) => {
        if (!cancelled) setQrCode(dataUrl);
      })
      .catch((qrError: unknown) => {
        console.error("Could not generate Sub Admin authenticator QR code:", qrError);
        if (!cancelled) {
          setError("Could not generate the QR code. You can still enter the setup key manually.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [setup]);

  const trimmedEmployeeId = form.employeeId.trim();
  const trimmedUsername = form.username.trim();
  const trimmedEmail = form.email.trim().toLowerCase();
  const currentIdentityKey = `${trimmedEmployeeId.toLowerCase()}|${trimmedUsername.toLowerCase()}|${trimmedEmail}`;
  const passwordInfo = useMemo(() => getPasswordAssessment(form.password), [form.password]);
  const passwordsMatch = Boolean(form.confirmPassword) && form.password === form.confirmPassword;
  const passwordsMismatch = Boolean(form.confirmPassword) && form.password !== form.confirmPassword;
  const formattedSecret = useMemo(
    () => (setup?.secret ? setup.secret.replace(/(.{4})/g, "$1 ").trim() : ""),
    [setup?.secret],
  );

  const update = (field: keyof AccountForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    if (error) setError("");
  };

  const prepareSetup = async () => {
    setError("");
    if (!trimmedEmployeeId) {
      setError("Enter the counselor's employee ID.");
      return;
    }
    if (form.fullName.trim().length < 2) {
      setError("Enter the counselor's full name.");
      return;
    }
    if (trimmedUsername.length < 3 || /\s/.test(trimmedUsername)) {
      setError("Username must be at least 3 characters and cannot contain spaces.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Enter a valid school email address.");
      return;
    }
    if (form.password.length < 8) {
      setError("Use a temporary password with at least 8 characters.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("The temporary passwords do not match.");
      return;
    }

    if (setup && setupIdentityKey === currentIdentityKey) {
      setStage(2);
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/admin-users/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_id: trimmedEmployeeId,
          username: trimmedUsername,
          email: trimmedEmail,
          department,
        }),
      });
      const setupData = await getResponse<SetupResponse & { serverTimeMs?: number }>(response);
      if (setupData.serverTimeMs) recordServerTimeOffset(setupData.serverTimeMs);
      setSetup(setupData);
      setSetupIdentityKey(currentIdentityKey);
      setVerificationCode("");
      setStage(2);
    } catch (setupError) {
      setError(
        setupError instanceof Error ? setupError.message : "Could not prepare authenticator setup.",
      );
    } finally {
      setBusy(false);
    }
  };

  const createAccount = async () => {
    if (!setup || !/^\d{6}$/.test(verificationCode)) {
      setError("Enter the 6-digit code shown in the authenticator app.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/admin-users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_id: trimmedEmployeeId,
          username: trimmedUsername,
          full_name: form.fullName.trim(),
          role: form.position.trim() || "Guidance Counselor",
          email: trimmedEmail,
          department,
          password: form.password,
          totpSecret: setup.secret,
          verificationCode,
          recoveryKeyLength,
        }),
      });
      const data = await getResponse<CreatedAccount>(response);
      if (!data.recoveryCodes?.length) {
        throw new Error(
          "The account was created, but its backup recovery keys were not returned. Contact the system administrator before closing.",
        );
      }
      setRecoveryCodes(data.recoveryCodes);
      setKeysSaved(false);
      setStage(4);
    } catch (creationError) {
      setError(
        creationError instanceof Error
          ? creationError.message
          : "Could not create the counselor account.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (stage === 1) {
      void prepareSetup();
    } else if (stage === 3) {
      void createAccount();
    }
  };

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(setup?.secret || "");
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 1800);
    } catch (clipboardError) {
      console.error("Could not copy Sub Admin authenticator key:", clipboardError);
      setError("Could not copy the setup key. Select and copy it manually.");
    }
  };

  const copyAllRecoveryCodes = async () => {
    if (!recoveryCodes || recoveryCodes.length === 0) return;
    const header = `MFMC SVMS - Department Counselor Backup Recovery Keys\nEmployee ID: ${trimmedEmployeeId}\nName: ${form.fullName}\nUsername: ${trimmedUsername}\nDepartment: ${department}\nGenerated: ${new Date().toLocaleDateString()}\n\n`;
    const body = recoveryCodes.map((c, i) => `${i + 1}. ${c}`).join("\n");
    try {
      await navigator.clipboard.writeText(header + body);
      setCopiedKeys(true);
      setKeysSaved(true);
      window.setTimeout(() => setCopiedKeys(false), 2000);
    } catch {
      setError("Could not copy keys to clipboard. Try downloading the .txt file instead.");
    }
  };

  const downloadRecoveryCodes = () => {
    if (!recoveryCodes || recoveryCodes.length === 0) return;
    const content = [
      "============================================================",
      "MARCELINO FULE MEMORIAL COLLEGE - SVMS BACKUP RECOVERY KEYS",
      "============================================================",
      `Employee ID: ${trimmedEmployeeId}`,
      `Name: ${form.fullName}`,
      `Username: ${trimmedUsername}`,
      `Department: ${department}`,
      `Generated on: ${new Date().toLocaleString()}`,
      "",
      "IMPORTANT NOTICE:",
      "- Each key can be used only ONCE to sign in if phone authenticator access is lost.",
      "- Give these keys securely to the assigned department counselor.",
      "",
      "BACKUP RECOVERY KEYS:",
      ...recoveryCodes.map((c, idx) => `  [${idx + 1}]  ${c}`),
      "",
      "============================================================",
    ].join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `mfmc-svms-recovery-keys-${trimmedUsername.replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setKeysSaved(true);
  };

  const stepBadgeLabel =
    stage === 4 ? "Complete · Keys Ready" : `Step ${stage} of 3`;

  const subtitleByStage =
    stage === 1
      ? `Enter the profile and temporary sign-in details for the ${department} Guidance Counselor.`
      : stage === 2
        ? "Scan the QR code using the counselor's phone authenticator app."
        : stage === 3
          ? "Enter the 6-digit code from the counselor's authenticator app to finish creating the account."
          : "Save or download these 5 single-use backup recovery keys before closing.";

  const stepperNode = (
    <nav className="assoc-wiz-stepper" aria-label="Department counselor setup progress">
      <ol className="assoc-wiz-steps">
        {[
          { step: 1 as const, label: "Account Details", Icon: UserRound },
          { step: 2 as const, label: "Scan QR Code", Icon: ScanLine },
          { step: 3 as const, label: "Verify & Create", Icon: ShieldCheck },
        ].map(({ step, label, Icon }) => {
          const isDone = stage > step || stage === 4;
          const isCurrent = stage === step;
          return (
            <li
              key={step}
              className={`assoc-wiz-step${isDone ? " is-done" : isCurrent ? " is-current" : ""}`}
              aria-current={isCurrent ? "step" : undefined}
            >
              <span className="assoc-wiz-step-dot" aria-hidden="true">
                {isDone ? <Check size={13} strokeWidth={2.6} /> : <Icon size={13} />}
              </span>
              <span className="assoc-wiz-step-label">{label}</span>
            </li>
          );
        })}
      </ol>
      <span className={`assoc-wiz-counter${stage === 4 ? " is-complete" : ""}`}>
        {stepBadgeLabel}
      </span>
    </nav>
  );

  const footerNode = (() => {
    if (stage === 1) {
      return (
        <>
          <span className="svms-popup-hint" style={{ margin: 0 }}>
            Account is created only after the 6-digit app code is verified.
          </span>
          <div className="svms-popup-actions">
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
              disabled={busy}
            >
              {busy ? (
                "Preparing 2FA..."
              ) : (
                <>
                  Next: Link Authenticator
                  <ArrowRight size={15} />
                </>
              )}
            </button>
          </div>
        </>
      );
    }

    if (stage === 2) {
      return (
        <>
          <button
            type="button"
            className="svms-popup-btn svms-popup-btn--secondary"
            onClick={() => {
              setStage(1);
              setError("");
            }}
            disabled={busy}
          >
            <ArrowLeft size={15} />
            Back to Details
          </button>
          <div className="svms-popup-actions">
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--primary"
              onClick={() => {
                setStage(3);
                setError("");
              }}
            >
              Next: Enter 6-Digit Code
              <ArrowRight size={15} />
            </button>
          </div>
        </>
      );
    }

    if (stage === 3) {
      return (
        <>
          <button
            type="button"
            className="svms-popup-btn svms-popup-btn--secondary"
            onClick={() => {
              setStage(2);
              setError("");
            }}
            disabled={busy}
          >
            <ArrowLeft size={15} />
            Back to QR Code
          </button>
          <div className="svms-popup-actions">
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
              disabled={busy || verificationCode.length !== 6}
            >
              {busy ? (
                "Creating Account..."
              ) : (
                <>
                  Verify & Create Counselor
                  <CheckCircle2 size={15} />
                </>
              )}
            </button>
          </div>
        </>
      );
    }

    return (
      <>
        <label className="assoc-keys-confirm">
          <input
            type="checkbox"
            checked={keysSaved}
            onChange={(event) => setKeysSaved(event.target.checked)}
          />
          <span>I have copied or downloaded these 5 backup recovery keys</span>
        </label>
        <button
          type="button"
          className="svms-popup-btn svms-popup-btn--primary"
          disabled={!keysSaved}
          onClick={onCreated}
        >
          <Check size={15} />
          Finish & Close
        </button>
      </>
    );
  })();

  return (
    <UnifiedModal
      open
      onClose={onClose}
      dismissible={stage !== 4}
      closeOnBackdrop={!busy && stage !== 4}
      closeOnEscape={!busy && stage !== 4}
      hideCloseButton={stage === 4}
      busy={busy}
      size="lg"
      tone="emerald"
      eyebrow={`${department} Department Setup`}
      title="Add Department Counselor"
      subtitle={subtitleByStage}
      icon={<ShieldCheck size={19} />}
      subHeader={stepperNode}
      onSubmit={stage === 1 || stage === 3 ? handleFormSubmit : undefined}
      footer={footerNode}
      footerAlign="between"
      zIndex={9500}
    >
      {stage === 1 && (
        <>
          <div className="svms-popup-section">
            <div className="svms-popup-section-head">
              <h3 className="svms-popup-section-title">
                <UserRound size={14} />
                Counselor Profile & Sign-In Details
              </h3>
              <span className="assoc-role-tag">
                <Building2 size={12} style={{ marginRight: 4, verticalAlign: "text-bottom" }} />
                {department}
              </span>
            </div>
            <div className="svms-popup-section-body">
              <div className="svms-popup-grid">
                <div className="svms-popup-field">
                  <label className="svms-popup-label" htmlFor="subadmin-emp-id">
                    Employee ID <span className="svms-popup-req">*</span>
                  </label>
                  <input
                    id="subadmin-emp-id"
                    className="svms-popup-input"
                    required
                    autoFocus
                    placeholder="e.g., EMP-2026-014"
                    value={form.employeeId}
                    onChange={(event) => update("employeeId", event.target.value)}
                  />
                  <span className="svms-popup-hint">School employee or faculty ID number.</span>
                </div>

                <div className="svms-popup-field">
                  <label className="svms-popup-label" htmlFor="subadmin-position">
                    Job Title / Position <span className="svms-popup-req">*</span>
                  </label>
                  <input
                    id="subadmin-position"
                    className="svms-popup-input"
                    required
                    placeholder="e.g., Registered Guidance Counselor (RGC)"
                    value={form.position}
                    onChange={(event) => update("position", event.target.value)}
                  />
                  <span className="svms-popup-hint">Shown on reports and official certificates.</span>
                </div>

                <div className="svms-popup-field svms-popup-span-full">
                  <label className="svms-popup-label" htmlFor="subadmin-fullname">
                    Full Name <span className="svms-popup-req">*</span>
                  </label>
                  <input
                    id="subadmin-fullname"
                    className="svms-popup-input"
                    required
                    autoComplete="name"
                    placeholder="e.g., Maria Clara Reyes"
                    value={form.fullName}
                    onChange={(event) =>
                      handleFormalNameInput(event.target, (val) => update("fullName", val))
                    }
                  />
                </div>

                <div className="svms-popup-field">
                  <label className="svms-popup-label" htmlFor="subadmin-username">
                    Username <span className="svms-popup-req">*</span>
                  </label>
                  <input
                    id="subadmin-username"
                    className="svms-popup-input"
                    required
                    autoComplete="username"
                    placeholder="e.g., mreyes.guidance"
                    value={form.username}
                    onChange={(event) => update("username", event.target.value)}
                  />
                  {trimmedUsername && /\s/.test(trimmedUsername) ? (
                    <span className="svms-popup-error">Username cannot contain spaces.</span>
                  ) : (
                    <span className="svms-popup-hint">At least 3 characters, no spaces.</span>
                  )}
                </div>

                <div className="svms-popup-field">
                  <label className="svms-popup-label" htmlFor="subadmin-email">
                    School Email <span className="svms-popup-req">*</span>
                  </label>
                  <input
                    id="subadmin-email"
                    className="svms-popup-input"
                    required
                    type="email"
                    autoComplete="email"
                    placeholder="counselor@mfmc.edu.ph"
                    value={form.email}
                    onChange={(event) => update("email", event.target.value)}
                  />
                  <span className="svms-popup-hint">Used for account identification and contact.</span>
                </div>

                <div className="svms-popup-field">
                  <label className="svms-popup-label" htmlFor="subadmin-password">
                    Temporary Password <span className="svms-popup-req">*</span>
                  </label>
                  <div className="assoc-pw-wrap">
                    <input
                      id="subadmin-password"
                      className="svms-popup-input assoc-pw-input"
                      required
                      type={showPassword ? "text" : "password"}
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      value={form.password}
                      onChange={(event) => update("password", event.target.value)}
                    />
                    <button
                      type="button"
                      className="assoc-pw-toggle"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  <div className="assoc-strength-row" aria-live="polite">
                    <div className={`assoc-strength-bars is-${passwordInfo.tone}`}>
                      {[1, 2, 3, 4].map((idx) => (
                        <span
                          key={idx}
                          className={
                            passwordInfo.hasMinLen && passwordInfo.score >= idx
                              ? "is-lit"
                              : form.password && idx === 1
                                ? "is-lit"
                                : ""
                          }
                        />
                      ))}
                    </div>
                    <span className={`assoc-strength-label is-${passwordInfo.tone}`}>
                      {passwordInfo.label}
                    </span>
                  </div>
                </div>

                <div className="svms-popup-field">
                  <label className="svms-popup-label" htmlFor="subadmin-confirm-password">
                    Confirm Password <span className="svms-popup-req">*</span>
                  </label>
                  <div className="assoc-pw-wrap">
                    <input
                      id="subadmin-confirm-password"
                      className="svms-popup-input assoc-pw-input"
                      required
                      type={showConfirmPassword ? "text" : "password"}
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="Re-enter temporary password"
                      value={form.confirmPassword}
                      onChange={(event) => update("confirmPassword", event.target.value)}
                    />
                    <button
                      type="button"
                      className="assoc-pw-toggle"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={
                        showConfirmPassword ? "Hide confirm password" : "Show confirm password"
                      }
                    >
                      {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  {passwordsMatch && (
                    <span className="assoc-match-hint is-match">
                      <Check size={12} /> Passwords match
                    </span>
                  )}
                  {passwordsMismatch && (
                    <span className="assoc-match-hint is-mismatch">Passwords do not match</span>
                  )}
                  {!form.confirmPassword && (
                    <span className="svms-popup-hint">Re-type password to confirm.</span>
                  )}
                </div>

                <div className="svms-popup-field">
                  <label className="svms-popup-label" htmlFor="subadmin-dept-readonly">
                    Assigned Department
                  </label>
                  <input
                    id="subadmin-dept-readonly"
                    className="svms-popup-input"
                    value={department}
                    readOnly
                  />
                  <span className="svms-popup-hint">Counselor will manage records for {department}.</span>
                </div>

                <div className="svms-popup-field">
                  <label className="svms-popup-label" htmlFor="subadmin-recovery-length">
                    Backup Recovery Key Length
                  </label>
                  <UnifiedSelect
                    id="subadmin-recovery-length"
                    value={String(recoveryKeyLength)}
                    onChange={(event) => setRecoveryKeyLength(Number(event.target.value))}
                  >
                    {RECOVERY_KEY_LENGTH_OPTIONS.map((opt) => (
                      <option key={opt.length} value={opt.length}>
                        {opt.label}
                      </option>
                    ))}
                  </UnifiedSelect>
                  <span className="svms-popup-hint">
                    Preview: <code>{formatRecoveryKeyPreview(recoveryKeyLength)}</code>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {error && <PopupAlertBanner kind="error" compact message={error} />}
        </>
      )}

      {stage === 2 && setup && (
        <>
          <div className="assoc-qr-grid">
            <div className="assoc-qr-instructions">
              <div className="assoc-qr-eyebrow">
                <Smartphone size={14} />
                Link Authenticator App
              </div>
              <h3>Scan QR code on the counselor&apos;s phone</h3>
              <ol className="assoc-qr-steps">
                <li>
                  Open <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong>, or{" "}
                  <strong>Duo</strong> on the counselor&apos;s mobile phone.
                </li>
                <li>
                  Tap <strong>+ Add account</strong> and choose <strong>Scan a QR code</strong>.
                </li>
                <li>
                  Check that an entry for <code>{trimmedUsername}</code> appears and shows a 6-digit code.
                </li>
              </ol>

              <div className="assoc-secret-card">
                <div className="assoc-secret-head">
                  <span>Manual Setup Key (if phone camera cannot scan)</span>
                  <button type="button" onClick={() => void copySecret()} className="assoc-copy-btn">
                    {copiedSecret ? <Check size={13} /> : <Copy size={13} />}
                    {copiedSecret ? "Copied" : "Copy key"}
                  </button>
                </div>
                <code>{formattedSecret || setup.secret}</code>
              </div>
            </div>

            <div className="assoc-qr-frame-card">
              <div className="assoc-qr-box">
                {qrCode ? (
                  <img src={qrCode} alt="Department counselor authenticator setup QR code" />
                ) : (
                  <div className="assoc-qr-loading">
                    <QrCode size={28} />
                    <span>Generating QR...</span>
                  </div>
                )}
              </div>
              <span className="assoc-qr-caption">
                @{trimmedUsername} · {department}
              </span>
            </div>
          </div>

          {error && <PopupAlertBanner kind="error" compact message={error} />}
        </>
      )}

      {stage === 3 && setup && (
        <>
          <div className="assoc-verify-grid">
            <div className="assoc-verify-card">
              <div className="assoc-qr-eyebrow">
                <ShieldCheck size={14} />
                Confirm 6-Digit Code
              </div>
              <h3>Enter the 6-digit code from the app</h3>
              <p>
                Type the current 6-digit code shown in the counselor&apos;s authenticator app. A new code
                is generated every 30 seconds.
              </p>

              <div className="svms-popup-field">
                <div className="assoc-otp-label-row">
                  <label className="svms-popup-label" htmlFor="sub-admin-otp">
                    6-Digit Authenticator Code <span className="svms-popup-req">*</span>
                  </label>
                  <span className={`auth-totp-timer${totpSecondsLeft <= 5 ? " is-expiring" : ""}`}>
                    <Clock size={12} />
                    <span>Refreshes in {totpSecondsLeft}s</span>
                  </span>
                </div>
                <input
                  id="sub-admin-otp"
                  className="assoc-otp-input"
                  required
                  autoFocus
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  placeholder="000000"
                  value={verificationCode}
                  onChange={(event) => {
                    setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                    if (error) setError("");
                  }}
                />
              </div>

              <PopupAlertBanner
                kind="info"
                compact
                message="The counselor account is saved only after this 6-digit code is verified."
              />
            </div>

            <aside className="assoc-summary-card">
              <div className="assoc-summary-avatar">{getInitials(form.fullName)}</div>
              <span className="assoc-summary-status">
                <CheckCircle2 size={13} /> App Linked
              </span>
              <strong>{form.fullName}</strong>
              <span className="assoc-summary-handle">
                @{trimmedUsername} · {form.position || "Guidance Counselor"}
              </span>
              <span className="assoc-summary-email">
                <Building2 size={12} /> {department} ({trimmedEmployeeId})
              </span>
              <span className="assoc-summary-email">
                <Mail size={12} /> {trimmedEmail}
              </span>
              <div className="assoc-summary-links">
                <button
                  type="button"
                  onClick={() => {
                    setStage(2);
                    setError("");
                  }}
                >
                  View QR / key
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStage(1);
                    setError("");
                  }}
                >
                  Edit details
                </button>
              </div>
            </aside>
          </div>

          {error && <PopupAlertBanner kind="error" compact message={error} />}
        </>
      )}

      {stage === 4 && (
        <>
          <PopupAlertBanner
            kind="success"
            title={`${department} Counselor Account Created`}
            message={`${form.fullName} (@${trimmedUsername}) is now active with 2FA. Save or download these ${recoveryCodes.length} single-use backup recovery keys (${recoveryKeyLength} characters each) and give them to the counselor.`}
          />

          <div className="svms-popup-section">
            <div className="svms-popup-section-head">
              <h3 className="svms-popup-section-title">
                <KeyRound size={14} />
                Backup Recovery Keys (Single-Use)
              </h3>
              <div className="svms-popup-actions">
                <button
                  type="button"
                  className="svms-popup-btn svms-popup-btn--secondary svms-popup-btn--sm"
                  onClick={() => void copyAllRecoveryCodes()}
                >
                  {copiedKeys ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKeys ? "Copied all" : "Copy all"}
                </button>
                <button
                  type="button"
                  className="svms-popup-btn svms-popup-btn--secondary svms-popup-btn--sm"
                  onClick={downloadRecoveryCodes}
                >
                  <Download size={13} />
                  Download .txt
                </button>
              </div>
            </div>
            <div className="svms-popup-section-body">
              <div className="assoc-recovery-vault">
                {recoveryCodes.map((codeItem, idx) => (
                  <div className="assoc-recovery-item" key={codeItem}>
                    <span className="assoc-recovery-idx">#{idx + 1}</span>
                    <code>{codeItem}</code>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {!keysSaved && (
            <PopupAlertBanner
              kind="warning"
              compact
              message="Copy or download these backup keys (or check the confirmation box below) before closing."
            />
          )}

          {error && <PopupAlertBanner kind="error" compact message={error} />}
        </>
      )}
    </UnifiedModal>
  );
}
