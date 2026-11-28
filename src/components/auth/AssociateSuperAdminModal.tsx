import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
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

type SetupResponse = {
  secret: string;
  otpauthUrl: string;
};

type Props = {
  onClose: () => void;
  onCreated: () => void;
};

type AccountForm = {
  fullName: string;
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
};

const EMPTY_FORM: AccountForm = {
  fullName: "",
  username: "",
  email: "",
  password: "",
  confirmPassword: "",
};

async function getErrorMessage(response: Response) {
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return data.error || "The request could not be completed.";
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
  if (parts.length === 0) return "SA";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[parts.length - 1][0] || ""}`.toUpperCase();
}

export default function AssociateSuperAdminModal({ onClose, onCreated }: Props) {
  const [form, setForm] = useState<AccountForm>(EMPTY_FORM);
  const [setup, setSetup] = useState<SetupResponse | null>(null);
  const [setupIdentityKey, setSetupIdentityKey] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedKeys, setCopiedKeys] = useState(false);
  const [keysSaved, setKeysSaved] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [currentStage, setCurrentStage] = useState<1 | 2 | 3 | 4>(1);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [recoveryKeyLength, setRecoveryKeyLength] = useState<number>(DEFAULT_RECOVERY_KEY_LENGTH);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/recovery/settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((policy: { superAdminKeyLength?: number; recoveryKeyLength?: number } | null) => {
        if (cancelled || !policy) return;
        const len = Number(policy.superAdminKeyLength ?? policy.recoveryKeyLength);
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

  const [qrRecord, setQrRecord] = useState<{ otpauthUrl: string; dataUrl: string } | null>(null);
  const qrCode = setup?.otpauthUrl && qrRecord?.otpauthUrl === setup.otpauthUrl ? qrRecord.dataUrl : "";

  useEffect(() => {
    if (!setup?.otpauthUrl) return;
    const otpauthUrl = setup.otpauthUrl;
    let cancelled = false;
    QRCode.toDataURL(otpauthUrl, { width: 220, margin: 2 })
      .then((dataUrl: string) => {
        if (!cancelled) setQrRecord({ otpauthUrl, dataUrl });
      })
      .catch((qrError: unknown) => {
        console.error("Failed to generate authenticator QR code", qrError);
        if (!cancelled) {
          setError("Could not generate the authenticator QR code. You can still use the setup key.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [setup?.otpauthUrl]);

  const trimmedUsername = form.username.trim();
  const trimmedEmail = form.email.trim().toLowerCase();
  const currentIdentityKey = `${trimmedUsername.toLowerCase()}|${trimmedEmail}`;
  const totpSecondsLeft = useTotpCountdown(currentStage === 3);
  const passwordInfo = useMemo(() => getPasswordAssessment(form.password), [form.password]);
  const passwordsMatch = Boolean(form.confirmPassword) && form.password === form.confirmPassword;
  const passwordsMismatch = Boolean(form.confirmPassword) && form.password !== form.confirmPassword;
  const setupSecret = setup?.secret || "";
  const formattedSecret = useMemo(
    () => (setupSecret ? setupSecret.replace(/(.{4})/g, "$1 ").trim() : ""),
    [setupSecret],
  );

  const updateForm = (field: keyof AccountForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    if (error) setError("");
  };

  const startEnrollment = async () => {
    setError("");

    const fullName = form.fullName.trim();
    if (fullName.length < 2) {
      setError("Enter the associate's full name.");
      return;
    }
    if (trimmedUsername.length < 3 || /\s/.test(trimmedUsername)) {
      setError("Username must be at least 3 characters and cannot contain spaces.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Enter a valid institutional email address.");
      return;
    }
    if (form.password.length < 8) {
      setError("Use an initial password with at least 8 characters.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("The account passwords do not match.");
      return;
    }

    if (setup && setupIdentityKey === currentIdentityKey) {
      setCurrentStage(2);
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/super-admins/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: trimmedUsername,
          email: trimmedEmail,
        }),
      });
      if (!response.ok) throw new Error(await getErrorMessage(response));
      const payload = (await response.json()) as SetupResponse & { serverTimeMs?: number };
      if (payload.serverTimeMs) recordServerTimeOffset(payload.serverTimeMs);
      setSetup(payload);
      setSetupIdentityKey(currentIdentityKey);
      setVerificationCode("");
      setCurrentStage(2);
    } catch (setupError) {
      setError(setupError instanceof Error ? setupError.message : "Could not start authenticator setup.");
    } finally {
      setBusy(false);
    }
  };

  const createAccount = async () => {
    setError("");
    if (!setup || verificationCode.length !== 6) {
      setError("Enter the current 6-digit code from the authenticator app.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/super-admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          username: trimmedUsername,
          email: trimmedEmail,
          password: form.password,
          totpSecret: setup.secret,
          verificationCode,
          recoveryKeyLength,
        }),
      });
      if (!response.ok) throw new Error(await getErrorMessage(response));
      const data = (await response.json()) as { recoveryCodes?: string[] };
      if (!data.recoveryCodes?.length) {
        throw new Error(
          "The account was created, but recovery keys were not returned. Contact an administrator before closing this window.",
        );
      }
      setRecoveryCodes(data.recoveryCodes);
      setKeysSaved(false);
      setCurrentStage(4);
    } catch (creationError) {
      setError(creationError instanceof Error ? creationError.message : "Could not create the associate Super Admin.");
    } finally {
      setBusy(false);
    }
  };

  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (currentStage === 1) {
      void startEnrollment();
    } else if (currentStage === 3) {
      void createAccount();
    }
  };

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(setup?.secret || "");
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 1800);
    } catch (clipboardError) {
      console.error("Could not copy authenticator setup key", clipboardError);
      setError("Could not copy the setup key. Select and copy it manually.");
    }
  };

  const copyAllRecoveryCodes = async () => {
    if (!recoveryCodes || recoveryCodes.length === 0) return;
    const header = `MFMC SVMS - Associate Super Admin Emergency Recovery Keys\nName: ${form.fullName}\nUsername: ${trimmedUsername}\nEmail: ${trimmedEmail}\nRole: Associate Super Admin\nGenerated: ${new Date().toLocaleDateString()}\n\n`;
    const body = recoveryCodes.map((codeItem, i) => `${i + 1}. ${codeItem}`).join("\n");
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
      "MARCELINO FULE MEMORIAL COLLEGE - SVMS RECOVERY KEYS",
      "============================================================",
      `Name: ${form.fullName}`,
      `Username: ${trimmedUsername}`,
      `Email: ${trimmedEmail}`,
      "Role: Associate Super Admin",
      `Generated on: ${new Date().toLocaleString()}`,
      "",
      "IMPORTANT NOTICE:",
      "- Each key can be used only ONCE to log in if authenticator access is lost.",
      "- Provide these keys securely to the associate administrator.",
      "",
      "RECOVERY KEYS:",
      ...recoveryCodes.map((c, idx) => `  [${idx + 1}]  ${c}`),
      "",
      "============================================================",
    ].join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `mfmc-svms-associate-keys-${trimmedUsername.replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setKeysSaved(true);
  };

  const stepBadgeLabel =
    currentStage === 4 ? "Complete · Keys Issued" : `Step ${currentStage} of 3`;

  const subtitleByStage =
    currentStage === 1
      ? "Enter identity details and initial credentials for the new associate Super Admin."
      : currentStage === 2
        ? "Pair an authenticator app using the QR code or manual setup key."
        : currentStage === 3
          ? "Verify a live 6-digit authenticator code before activating the account."
          : "Store these five single-use recovery keys securely before closing.";

  const stepperNode = (
    <nav className="assoc-wiz-stepper" aria-label="Associate Super Admin setup progress">
      <ol className="assoc-wiz-steps">
        {[
          { step: 1 as const, label: "Account details", Icon: UserRound },
          { step: 2 as const, label: "Connect app", Icon: ScanLine },
          { step: 3 as const, label: "Verify & create", Icon: ShieldCheck },
        ].map(({ step, label, Icon }) => {
          const isDone = currentStage > step || currentStage === 4;
          const isCurrent = currentStage === step;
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
      <span className={`assoc-wiz-counter${currentStage === 4 ? " is-complete" : ""}`}>
        {stepBadgeLabel}
      </span>
    </nav>
  );

  const footerNode = (() => {
    if (currentStage === 1) {
      return (
        <>
          <span className="svms-popup-hint" style={{ margin: 0 }}>
            Account activates only after 2FA pairing & verification.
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
              {busy ? "Checking availability..." : (
                <>
                  Continue to 2FA Setup
                  <ArrowRight size={15} />
                </>
              )}
            </button>
          </div>
        </>
      );
    }

    if (currentStage === 2) {
      return (
        <>
          <button
            type="button"
            className="svms-popup-btn svms-popup-btn--secondary"
            onClick={() => {
              setCurrentStage(1);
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
                setCurrentStage(3);
                setError("");
              }}
            >
              Continue to Verification
              <ArrowRight size={15} />
            </button>
          </div>
        </>
      );
    }

    if (currentStage === 3) {
      return (
        <>
          <button
            type="button"
            className="svms-popup-btn svms-popup-btn--secondary"
            onClick={() => {
              setCurrentStage(2);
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
              {busy ? "Creating Account..." : (
                <>
                  Verify & Create Super Admin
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
          <span>I have copied or downloaded these 5 recovery keys</span>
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
      dismissible={currentStage !== 4}
      closeOnBackdrop={!busy && currentStage !== 4}
      closeOnEscape={!busy && currentStage !== 4}
      hideCloseButton={currentStage === 4}
      busy={busy}
      size="lg"
      tone="emerald"
      title="Add Associate Super Admin"
      subtitle={subtitleByStage}
      icon={<ShieldCheck size={19} />}
      subHeader={stepperNode}
      onSubmit={currentStage === 1 || currentStage === 3 ? handleFormSubmit : undefined}
      footer={footerNode}
      footerAlign="between"
      zIndex={9500}
    >
      {currentStage === 1 && (
        <>
          <div className="svms-popup-section">
            <div className="svms-popup-section-head">
              <h3 className="svms-popup-section-title">
                <UserRound size={14} />
                Administrator Identity & Credentials
              </h3>
              <span className="assoc-role-tag">Role: Associate Super Admin</span>
            </div>
            <div className="svms-popup-section-body">
              <div className="svms-popup-grid">
                <div className="svms-popup-field svms-popup-span-full">
                  <label className="svms-popup-label" htmlFor="assoc-fullname">
                    Full Name <span className="svms-popup-req">*</span>
                  </label>
                  <input
                    id="assoc-fullname"
                    className="svms-popup-input"
                    required
                    autoFocus
                    autoComplete="name"
                    placeholder="e.g., Dr. Elena Santos"
                    value={form.fullName}
                    onChange={(event) =>
                      handleFormalNameInput(event.target, (val) => updateForm("fullName", val))
                    }
                  />
                </div>

                <div className="svms-popup-field">
                  <label className="svms-popup-label" htmlFor="assoc-username">
                    Username <span className="svms-popup-req">*</span>
                  </label>
                  <input
                    id="assoc-username"
                    className="svms-popup-input"
                    required
                    autoComplete="username"
                    placeholder="e.g., esantos.admin"
                    value={form.username}
                    onChange={(event) => updateForm("username", event.target.value)}
                  />
                  {trimmedUsername && /\s/.test(trimmedUsername) ? (
                    <span className="svms-popup-error">Username cannot contain spaces.</span>
                  ) : (
                    <span className="svms-popup-hint">Minimum 3 characters, no spaces.</span>
                  )}
                </div>

                <div className="svms-popup-field">
                  <label className="svms-popup-label" htmlFor="assoc-email">
                    School Email <span className="svms-popup-req">*</span>
                  </label>
                  <input
                    id="assoc-email"
                    className="svms-popup-input"
                    required
                    type="email"
                    autoComplete="email"
                    placeholder="name@mfmc.edu.ph"
                    value={form.email}
                    onChange={(event) => updateForm("email", event.target.value)}
                  />
                  <span className="svms-popup-hint">Used for account notifications & recovery records.</span>
                </div>

                <div className="svms-popup-field">
                  <label className="svms-popup-label" htmlFor="assoc-password">
                    Initial Password <span className="svms-popup-req">*</span>
                  </label>
                  <div className="assoc-pw-wrap">
                    <input
                      id="assoc-password"
                      className="svms-popup-input assoc-pw-input"
                      required
                      type={showPassword ? "text" : "password"}
                      minLength={8}
                      autoComplete="new-password"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="At least 8 characters"
                      value={form.password}
                      onChange={(event) => updateForm("password", event.target.value)}
                    />
                    <button
                      type="button"
                      className="assoc-pw-toggle"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      tabIndex={-1}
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
                  <label className="svms-popup-label" htmlFor="assoc-confirm-password">
                    Confirm Password <span className="svms-popup-req">*</span>
                  </label>
                  <div className="assoc-pw-wrap">
                    <input
                      id="assoc-confirm-password"
                      className="svms-popup-input assoc-pw-input"
                      required
                      type={showConfirmPassword ? "text" : "password"}
                      minLength={8}
                      autoComplete="new-password"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="Re-enter initial password"
                      value={form.confirmPassword}
                      onChange={(event) => updateForm("confirmPassword", event.target.value)}
                    />
                    <button
                      type="button"
                      className="assoc-pw-toggle"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                      aria-pressed={showConfirmPassword}
                      tabIndex={-1}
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
                    <span className="assoc-match-hint is-mismatch">
                      Passwords do not match
                    </span>
                  )}
                  {!form.confirmPassword && (
                    <span className="svms-popup-hint">Re-type password to confirm accuracy.</span>
                  )}
                </div>

                <div className="svms-popup-field assoc-field-span">
                  <label className="svms-popup-label" htmlFor="assoc-recovery-length">
                    Recovery Key Length
                  </label>
                  <UnifiedSelect
                    id="assoc-recovery-length"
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
                    Format preview: <code>{formatRecoveryKeyPreview(recoveryKeyLength)}</code>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {error && <PopupAlertBanner kind="error" compact message={error} />}
        </>
      )}

      {currentStage === 2 && setup && (
        <>
          <div className="assoc-qr-grid">
            <div className="assoc-qr-instructions">
              <div className="assoc-qr-eyebrow">
                <Smartphone size={14} />
                Link Authenticator App
              </div>
              <h3>Scan QR code on the associate&apos;s device</h3>
              <ol className="assoc-qr-steps">
                <li>
                  Open <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong>, or{" "}
                  <strong>Duo</strong> on the associate&apos;s phone.
                </li>
                <li>
                  Tap <strong>+ Add account</strong> and choose <strong>Scan QR code</strong>.
                </li>
                <li>
                  Confirm an entry labeled <code>{trimmedUsername}</code> begins generating 6-digit codes.
                </li>
              </ol>

              <div className="assoc-secret-card">
                <div className="assoc-secret-head">
                  <span>Manual Setup Key (if camera is unavailable)</span>
                  <button type="button" onClick={copySecret} className="assoc-copy-btn">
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
                  <img src={qrCode} alt="Authenticator setup QR code" />
                ) : (
                  <div className="assoc-qr-loading">
                    <QrCode size={28} />
                    <span>Generating QR...</span>
                  </div>
                )}
              </div>
              <span className="assoc-qr-caption">@{trimmedUsername}</span>
            </div>
          </div>

          {error && <PopupAlertBanner kind="error" compact message={error} />}
        </>
      )}

      {currentStage === 3 && setup && (
        <>
          <div className="assoc-verify-grid">
            <div className="assoc-verify-card">
              <div className="assoc-qr-eyebrow">
                <ShieldCheck size={14} />
                Two-Factor Confirmation
              </div>
              <h3>Enter live 6-digit code</h3>
              <p>
                Enter the current 6-digit code displayed on the paired authenticator app. Codes refresh
                every 30 seconds.
              </p>

              <div className="svms-popup-field">
                <div className="assoc-otp-label-row">
                  <label className="svms-popup-label" htmlFor="associate-otp">
                    Authenticator Code <span className="svms-popup-req">*</span>
                  </label>
                  <span className={`auth-totp-timer${totpSecondsLeft <= 5 ? " is-expiring" : ""}`}>
                    <Clock size={12} />
                    <span>Refreshes in {totpSecondsLeft}s</span>
                  </span>
                </div>
                <input
                  id="associate-otp"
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
                message="The account is created only after a valid authenticator code is verified."
              />
            </div>

            <aside className="assoc-summary-card">
              <div className="assoc-summary-avatar">{getInitials(form.fullName)}</div>
              <span className="assoc-summary-status">
                <CheckCircle2 size={13} /> Authenticator Connected
              </span>
              <strong>{form.fullName}</strong>
              <span className="assoc-summary-handle">@{trimmedUsername}</span>
              <span className="assoc-summary-email">
                <Mail size={12} /> {trimmedEmail}
              </span>
              <div className="assoc-summary-links">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentStage(2);
                    setError("");
                  }}
                >
                  View QR / key
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCurrentStage(1);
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

      {currentStage === 4 && (
        <>
          <PopupAlertBanner
            kind="success"
            title="Associate Super Admin Activated"
            message={`${form.fullName} (@${trimmedUsername}) is enrolled with 2FA. Save these ${recoveryCodes.length} single-use recovery keys (${recoveryKeyLength} chars each) now — each replaces itself after use and they will not be shown again.`}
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
              message="Copy or download these keys (or confirm the checkbox below) before closing this dialog."
            />
          )}

          {error && <PopupAlertBanner kind="error" compact message={error} />}
        </>
      )}
    </UnifiedModal>
  );
}
