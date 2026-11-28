import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { useNavigate } from "react-router-dom";
import mfmcSeal from "../../assets/marcellino.png";
import { formatFormalNameInput, handleFormalNameInput } from "../../lib/nameFormat";
import {
  DEFAULT_RECOVERY_KEY_LENGTH,
  RECOVERY_KEY_LENGTH_OPTIONS,
} from "../../lib/recoveryKeyOptions";
import {
  getManualTotpOffsetSeconds,
  getTotpUtcSyncStatus,
  recordServerTimeOffset,
  setManualTotpOffsetSeconds,
  syncTotpWithServer,
  useTotpCountdown,
} from "../../lib/totpTimer";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";

type AuthenticatorSetup = {
  secret: string;
  otpauthUrl: string;
};

type SetupPayload = AuthenticatorSetup & {
  associateSetup: AuthenticatorSetup;
};

type RecoveryAccount = {
  username: string;
  recoveryCodes: string[];
};

type BootstrapResponse = {
  role: string;
  username: string;
  department: string | null;
  recoveryCodes: string[];
  associate?: RecoveryAccount | null;
};

type AccountDraft = {
  fullName: string;
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
};

type Props = {
  onComplete: () => void;
};

const EMPTY_ACCOUNT: AccountDraft = {
  fullName: "",
  username: "",
  email: "",
  password: "",
  confirmPassword: "",
};

function evaluatePassword(password: string, confirmPassword: string) {
  return {
    minLength: password.length >= 8,
    mixedCase: /[a-z]/.test(password) && /[A-Z]/.test(password),
    hasNumber: /\d/.test(password),
    matches: Boolean(password) && password === confirmPassword,
  };
}

function validateAccountDraft(draft: AccountDraft, roleLabel: string): string | null {
  if (draft.fullName.trim().length < 2) {
    return `Enter the ${roleLabel}'s full name.`;
  }
  const cleanUser = draft.username.trim();
  if (cleanUser.length < 3 || /\s/.test(cleanUser)) {
    return `${roleLabel} username must be at least 3 characters without spaces.`;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) {
    return `Enter a valid institutional email address for the ${roleLabel}.`;
  }
  if (draft.password.length < 8) {
    return `${roleLabel} password must contain at least 8 characters.`;
  }
  if (draft.password !== draft.confirmPassword) {
    return `The ${roleLabel} passwords do not match.`;
  }
  return null;
}

export default function InitialSuperAdminSetup({ onComplete }: Props) {
  const navigate = useNavigate();

  const [stage, setStage] = useState<1 | 2 | 3>(1);
  const [accountTab, setAccountTab] = useState<"primary" | "associate">("primary");
  const [authTab, setAuthTab] = useState<"primary" | "associate">("primary");

  const [setup, setSetup] = useState<SetupPayload | null>(null);
  const [qrCode, setQrCode] = useState("");
  const [associateQrCode, setAssociateQrCode] = useState("");

  const [primary, setPrimary] = useState<AccountDraft>(EMPTY_ACCOUNT);
  const [associate, setAssociate] = useState<AccountDraft>(EMPTY_ACCOUNT);
  const [addAssociate, setAddAssociate] = useState(false);

  const [recoveryKeyLength, setRecoveryKeyLength] = useState<number>(DEFAULT_RECOVERY_KEY_LENGTH);
  const [code, setCode] = useState("");
  const [associateCode, setAssociateCode] = useState("");

  const [recovery, setRecovery] = useState<{
    primary: RecoveryAccount;
    associate?: RecoveryAccount;
  } | null>(null);
  const [recoveryAck, setRecoveryAck] = useState(false);

  const [totpSyncInfo, setTotpSyncInfo] = useState(() => getTotpUtcSyncStatus());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/bootstrap/start", { method: "POST" })
      .then(async (response) => {
        const data = (await response.json()) as SetupPayload & {
          serverTimeMs?: number;
          utcSynced?: boolean;
          error?: string;
        };
        if (!response.ok) throw new Error(data.error || "Could not start initial setup.");
        if (data.serverTimeMs) {
          recordServerTimeOffset(data.serverTimeMs, data.utcSynced);
          setTotpSyncInfo(getTotpUtcSyncStatus());
        }
        if (!cancelled) setSetup(data);
      })
      .catch((requestError: unknown) => {
        if (!cancelled) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Could not start initial setup.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!setup?.otpauthUrl) return;
    let cancelled = false;
    QRCode.toDataURL(setup.otpauthUrl, { width: 220, margin: 2 })
      .then((dataUrl: string) => {
        if (!cancelled) setQrCode(dataUrl);
      })
      .catch((qrError: unknown) => {
        console.error("Failed to generate initial administrator QR code:", qrError);
        if (!cancelled) {
          setError("Could not render the QR code. Enter the setup key manually instead.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [setup?.otpauthUrl]);

  useEffect(() => {
    if (!setup?.associateSetup?.otpauthUrl || !addAssociate) return;
    let cancelled = false;
    QRCode.toDataURL(setup.associateSetup.otpauthUrl, { width: 220, margin: 2 })
      .then((dataUrl: string) => {
        if (!cancelled) setAssociateQrCode(dataUrl);
      })
      .catch((qrError: unknown) => {
        console.error("Failed to generate associate authenticator QR code:", qrError);
        if (!cancelled) {
          setError("Could not render the associate QR code. Enter the setup key manually instead.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [setup?.associateSetup?.otpauthUrl, addAssociate]);

  const handleToggleAssociate = (checked: boolean) => {
    setAddAssociate(checked);
    setError("");
    if (!checked) {
      setAccountTab("primary");
      setAuthTab("primary");
    }
  };

  const advanceToTwoFactor = () => {
    setError("");
    const primaryError = validateAccountDraft(primary, "Primary Super Admin");
    if (primaryError) {
      setAccountTab("primary");
      setError(primaryError);
      return;
    }
    if (addAssociate) {
      const assocError = validateAccountDraft(associate, "Associate Super Admin");
      if (assocError) {
        setAccountTab("associate");
        setError(assocError);
        return;
      }
      if (
        primary.username.trim().toLowerCase() === associate.username.trim().toLowerCase() ||
        primary.email.trim().toLowerCase() === associate.email.trim().toLowerCase()
      ) {
        setAccountTab("associate");
        setError("Primary and Associate Super Admins must use distinct usernames and email addresses.");
        return;
      }
    }
    setAuthTab("primary");
    setStage(2);
  };

  const submitBootstrap = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!setup) return;
    if (code.length !== 6) {
      setAuthTab("primary");
      setError("Enter the 6-digit authenticator code for the Primary Super Admin.");
      return;
    }
    if (addAssociate && associateCode.length !== 6) {
      setAuthTab("associate");
      setError("Enter the 6-digit authenticator code for the Associate Super Admin.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/auth/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: primary.fullName.trim(),
          username: primary.username.trim(),
          email: primary.email.trim().toLowerCase(),
          password: primary.password,
          secret: setup.secret,
          code,
          recoveryKeyLength,
          associate: addAssociate
            ? {
                fullName: associate.fullName.trim(),
                username: associate.username.trim(),
                email: associate.email.trim().toLowerCase(),
                password: associate.password,
                secret: setup.associateSetup.secret,
                code: associateCode,
                recoveryKeyLength,
              }
            : undefined,
        }),
      });
      const data = (await response.json()) as BootstrapResponse & { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not create the Super Admin account.");
      sessionStorage.setItem("token", "authenticated");
      sessionStorage.setItem("role", data.role);
      sessionStorage.setItem("username", data.username);
      sessionStorage.setItem("fullName", formatFormalNameInput(primary.fullName.trim()));
      sessionStorage.setItem("department", "");
      setRecovery({
        primary: { username: data.username, recoveryCodes: data.recoveryCodes },
        associate: data.associate || undefined,
      });
      setRecoveryAck(false);
      setStage(3);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not create the Super Admin account.",
      );
    } finally {
      setBusy(false);
    }
  };

  const finishSetup = async () => {
    if (!recoveryAck) return;
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/recovery/ack", { method: "POST" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not confirm your recovery keys.");
      onComplete();
      navigate("/dash", { replace: true });
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not confirm your recovery keys.",
      );
    } finally {
      setBusy(false);
    }
  };

  const steps = [
    {
      num: "01",
      id: 1 as const,
      title: "Account Credentials",
      hint: addAssociate ? "Primary & Associate logins" : "Primary Super Admin profile",
    },
    {
      num: "02",
      id: 2 as const,
      title: "2FA Binding",
      hint: "Authenticator QR & 6-digit code",
    },
    {
      num: "03",
      id: 3 as const,
      title: "Recovery Vault",
      hint: "Save single-use emergency keys",
    },
  ];

  const activeStageMeta =
    stage === 1
      ? {
          title: "Administrator Account Credentials",
          subtitle: "Define the root governance profile and password policy before pairing 2FA.",
        }
      : stage === 2
        ? {
            title: "Two-Factor Authenticator Enrollment",
            subtitle: "Bind an RFC-6238 mobile authenticator app and verify a live 6-digit token.",
          }
        : {
            title: "Emergency Recovery Keys",
            subtitle: "Store these one-time access codes offline before launching SVMS Desktop.",
          };

  return (
    <div className="setup-shell">
      <header className="setup-topbar">
        <div className="setup-topbar__brand">
          <img src={mfmcSeal} alt="Marcelino Fule Memorial College Seal" className="setup-topbar__seal" />
          <p className="setup-topbar__name">Marcelino Fule Memorial College · SVMS Desktop</p>
          <span className="setup-tag is-brand">v1.0.0 · First-Run Setup</span>
        </div>
        <div className="setup-topbar__meta">
          <span className="setup-tag is-ok">SQLCipher Vault Ready</span>
          <span className="setup-tag">
            <Clock size={12} />
            <span>{totpSyncInfo.utcSynced ? "UTC Synced" : "Workstation Clock"}</span>
          </span>
        </div>
      </header>

      <main className="setup-viewport">
        <div className="setup-workspace">
          <aside className="setup-rail" aria-label="Provisioning steps">
            <div>
              <h1 className="setup-rail__title">System Initialization</h1>
              <p className="setup-rail__desc">
                Create the Primary Super Admin account and recovery vault to unlock local disciplinary records.
              </p>
            </div>

            <nav className="setup-rail__steps" aria-label="Setup workflow progress">
              {steps.map((item) => {
                const isActive = stage === item.id;
                const isDone = stage > item.id;
                const canJumpBack = stage === 2 && item.id === 1 && !busy;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`setup-step-item${isActive ? " is-active" : ""}${isDone ? " is-done" : ""}${canJumpBack ? " is-clickable" : ""}`}
                    onClick={() => {
                      if (canJumpBack) {
                        setError("");
                        setStage(1);
                      }
                    }}
                    disabled={!canJumpBack && !isActive}
                    aria-current={isActive ? "step" : undefined}
                  >
                    <span className="setup-step-item__num">
                      {isDone ? <Check size={14} /> : item.num}
                    </span>
                    <span>
                      <span className="setup-step-item__label">{item.title}</span>
                      <span className="setup-step-item__hint">{item.hint}</span>
                    </span>
                    <span className={`setup-tag${isDone ? " is-ok" : isActive ? " is-brand" : ""}`}>
                      {isDone ? "Done" : isActive ? "Active" : "Wait"}
                    </span>
                  </button>
                );
              })}
            </nav>

            {stage < 3 && (
              <div className="setup-rail__associate">
                <label className={`setup-associate-switch${addAssociate ? " is-checked" : ""}`}>
                  <input
                    type="checkbox"
                    checked={addAssociate}
                    onChange={(event) => handleToggleAssociate(event.target.checked)}
                    disabled={busy}
                  />
                  <span>
                    <span className="setup-associate-switch__title">
                      <span>Co-Enroll Associate Admin</span>
                      <span className="setup-tag">Optional</span>
                    </span>
                    <span className="setup-associate-switch__sub">
                      Provision a secondary institution-wide administrator alongside the Primary account.
                    </span>
                  </span>
                </label>
              </div>
            )}

            <div className="setup-rail__footnote">
              <LockKeyhole size={15} />
              <span>
                All credentials and 2FA keys remain sealed locally inside this workstation's SQLCipher &amp; DPAPI vault.
              </span>
            </div>
          </aside>

          <section className="setup-stage-panel" aria-live="polite">
            <header className="setup-stage-header">
              <div>
                <h2 className="setup-stage-header__title">{activeStageMeta.title}</h2>
                <p className="setup-stage-header__sub">{activeStageMeta.subtitle}</p>
              </div>
              <span className="setup-tag is-brand">Step {stage} of 3</span>
            </header>

            {stage === 1 && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  advanceToTwoFactor();
                }}
              >
                <div className="setup-stage-body">
                  {addAssociate && (
                    <div className="setup-account-tabs" role="tablist" aria-label="Administrator account selector">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={accountTab === "primary"}
                        className={`setup-account-tab${accountTab === "primary" ? " is-active" : ""}`}
                        onClick={() => {
                          setError("");
                          setAccountTab("primary");
                        }}
                      >
                        <span>Primary Super Admin</span>
                        {validateAccountDraft(primary, "Primary Super Admin") === null && (
                          <span className="setup-tag is-ok">Ready</span>
                        )}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={accountTab === "associate"}
                        className={`setup-account-tab${accountTab === "associate" ? " is-active" : ""}`}
                        onClick={() => {
                          setError("");
                          setAccountTab("associate");
                        }}
                      >
                        <span>Associate Super Admin</span>
                        {validateAccountDraft(associate, "Associate Super Admin") === null && (
                          <span className="setup-tag is-ok">Ready</span>
                        )}
                      </button>
                    </div>
                  )}

                  {accountTab === "primary" || !addAssociate ? (
                    <CredentialFields
                      key="primary"
                      idPrefix="primary"
                      draft={primary}
                      onChange={(patch) => {
                        setPrimary((prev) => ({ ...prev, ...patch }));
                        if (error) setError("");
                      }}
                      placeholders={{
                        fullName: "Juan Dela Cruz",
                        username: "superadmin",
                        email: "admin@mfmc.edu.ph",
                      }}
                    />
                  ) : (
                    <CredentialFields
                      key="associate"
                      idPrefix="associate"
                      draft={associate}
                      onChange={(patch) => {
                        setAssociate((prev) => ({ ...prev, ...patch }));
                        if (error) setError("");
                      }}
                      placeholders={{
                        fullName: "Maria Santos",
                        username: "assoc_admin",
                        email: "associate@mfmc.edu.ph",
                      }}
                    />
                  )}

                  <div className="setup-policy-strip">
                    <div className="setup-policy-strip__copy">
                      <strong>Emergency Recovery Key Format</strong>
                      <span>Length applied to single-use backup codes generated after verification.</span>
                    </div>
                    <select
                      aria-label="Emergency recovery key length"
                      className="setup-select"
                      value={recoveryKeyLength}
                      onChange={(event) => setRecoveryKeyLength(Number(event.target.value))}
                    >
                      {RECOVERY_KEY_LENGTH_OPTIONS.map((opt) => (
                        <option key={opt.length} value={opt.length}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {error && (
                    <div className="setup-alert" role="alert">
                      <AlertTriangle size={16} />
                      <span>{error}</span>
                    </div>
                  )}
                </div>

                <footer className="setup-stage-footer">
                  <span className="setup-field__hint">
                    {addAssociate
                      ? "Complete both Primary and Associate tabs before continuing."
                      : "Passwords are hashed immediately upon creation."}
                  </span>
                  <div className="setup-footer-right">
                    <button type="submit" className="setup-btn setup-btn--primary" disabled={!setup}>
                      <span>Continue to 2FA Setup</span>
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </footer>
              </form>
            )}

            {stage === 2 && (
              <form onSubmit={submitBootstrap}>
                <div className="setup-stage-body">
                  {addAssociate && (
                    <div className="setup-account-tabs" role="tablist" aria-label="2FA enrollment tabs">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={authTab === "primary"}
                        className={`setup-account-tab${authTab === "primary" ? " is-active" : ""}`}
                        onClick={() => {
                          setError("");
                          setAuthTab("primary");
                        }}
                      >
                        <span>Primary · {primary.username.trim() || "Super Admin"}</span>
                        <span className={`setup-tag${code.length === 6 ? " is-ok" : ""}`}>
                          {code.length}/6
                        </span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={authTab === "associate"}
                        className={`setup-account-tab${authTab === "associate" ? " is-active" : ""}`}
                        onClick={() => {
                          setError("");
                          setAuthTab("associate");
                        }}
                      >
                        <span>Associate · {associate.username.trim() || "Co-Admin"}</span>
                        <span className={`setup-tag${associateCode.length === 6 ? " is-ok" : ""}`}>
                          {associateCode.length}/6
                        </span>
                      </button>
                    </div>
                  )}

                  {authTab === "primary" || !addAssociate ? (
                    <AuthenticatorPanel
                      key="auth-primary"
                      idPrefix="primary"
                      title={`Primary Super Admin (${primary.username.trim() || "superadmin"})`}
                      setup={setup || undefined}
                      qrCode={qrCode}
                      code={code}
                      onCodeChange={(val) => {
                        setCode(val);
                        if (error) setError("");
                      }}
                      totpSyncInfo={totpSyncInfo}
                      onSyncInfoChange={setTotpSyncInfo}
                    />
                  ) : (
                    <AuthenticatorPanel
                      key="auth-associate"
                      idPrefix="associate"
                      title={`Associate Super Admin (${associate.username.trim() || "associate"})`}
                      setup={setup?.associateSetup}
                      qrCode={associateQrCode}
                      code={associateCode}
                      onCodeChange={(val) => {
                        setAssociateCode(val);
                        if (error) setError("");
                      }}
                      totpSyncInfo={totpSyncInfo}
                      onSyncInfoChange={setTotpSyncInfo}
                    />
                  )}

                  {error && (
                    <div className="setup-alert" role="alert">
                      <AlertTriangle size={16} />
                      <span>{error}</span>
                    </div>
                  )}
                </div>

                <footer className="setup-stage-footer">
                  <button
                    type="button"
                    className="setup-btn setup-btn--secondary"
                    onClick={() => {
                      setError("");
                      setStage(1);
                    }}
                    disabled={busy}
                  >
                    <ArrowLeft size={16} />
                    <span>Back to Credentials</span>
                  </button>
                  <div className="setup-footer-right">
                    <button
                      type="submit"
                      className="setup-btn setup-btn--primary"
                      disabled={
                        busy ||
                        !setup ||
                        !qrCode ||
                        code.length !== 6 ||
                        (addAssociate && (!associateQrCode || associateCode.length !== 6))
                      }
                    >
                      <ShieldCheck size={16} />
                      <span>
                        {busy
                          ? "Creating Vault..."
                          : addAssociate
                            ? "Create Accounts & Generate Keys"
                            : "Create Account & Generate Keys"}
                      </span>
                    </button>
                  </div>
                </footer>
              </form>
            )}

            {stage === 3 && recovery && (
              <>
                <div className="setup-stage-body">
                  <div className="setup-alert is-warning" role="status">
                    <AlertTriangle size={16} />
                    <span>
                      <strong>Single-Use Guarantee:</strong> Each recovery key below works exactly once if you lose mobile authenticator access. Save them now — they cannot be viewed again after launching.
                    </span>
                  </div>

                  <RecoveryKeyList account={recovery.primary} label="Primary Super Admin" />
                  {recovery.associate && (
                    <RecoveryKeyList account={recovery.associate} label="Associate Super Admin" />
                  )}

                  <label className="auth-recovery-ack" style={{ marginTop: 4 }}>
                    <input
                      type="checkbox"
                      checked={recoveryAck}
                      onChange={(event) => setRecoveryAck(event.target.checked)}
                    />
                    <span>
                      I confirm that all emergency recovery keys above have been copied or downloaded to a secure location.
                    </span>
                  </label>

                  {error && (
                    <div className="setup-alert" role="alert">
                      <AlertTriangle size={16} />
                      <span>{error}</span>
                    </div>
                  )}
                </div>

                <footer className="setup-stage-footer">
                  <span className="setup-field__hint">
                    Acknowledgement is required before unlocking the institution workspace.
                  </span>
                  <div className="setup-footer-right">
                    <button
                      type="button"
                      className="setup-btn setup-btn--primary"
                      onClick={finishSetup}
                      disabled={busy || !recoveryAck}
                    >
                      <Check size={16} />
                      <span>{busy ? "Launching..." : "Confirm & Launch SVMS Desktop"}</span>
                    </button>
                  </div>
                </footer>
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

function CredentialFields({
  idPrefix,
  draft,
  onChange,
  placeholders,
}: {
  idPrefix: string;
  draft: AccountDraft;
  onChange: (patch: Partial<AccountDraft>) => void;
  placeholders: { fullName: string; username: string; email: string };
}) {
  const [showPw, setShowPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);

  const rules = useMemo(
    () => evaluatePassword(draft.password, draft.confirmPassword),
    [draft.password, draft.confirmPassword],
  );

  return (
    <div className="setup-form-grid">
      <label className="setup-field" htmlFor={`${idPrefix}-fullname`}>
        <span className="setup-field__label">
          <span>Full name</span>
        </span>
        <input
          id={`${idPrefix}-fullname`}
          className="setup-input"
          required
          autoComplete="name"
          placeholder={placeholders.fullName}
          value={draft.fullName}
          onChange={(event) =>
            handleFormalNameInput(event.target, (next) => onChange({ fullName: next }))
          }
        />
      </label>

      <label className="setup-field" htmlFor={`${idPrefix}-username`}>
        <span className="setup-field__label">
          <span>Username</span>
          <span className="setup-field__hint">No spaces</span>
        </span>
        <input
          id={`${idPrefix}-username`}
          className="setup-input is-mono"
          required
          autoComplete={idPrefix === "primary" ? "username" : "off"}
          placeholder={placeholders.username}
          value={draft.username}
          onChange={(event) => onChange({ username: event.target.value })}
        />
      </label>

      <label className="setup-field is-full" htmlFor={`${idPrefix}-email`}>
        <span className="setup-field__label">
          <span>Institutional email address</span>
        </span>
        <input
          id={`${idPrefix}-email`}
          className="setup-input"
          required
          type="email"
          autoComplete="email"
          placeholder={placeholders.email}
          value={draft.email}
          onChange={(event) => onChange({ email: event.target.value })}
        />
      </label>

      <div className="setup-field">
        <label className="setup-field__label" htmlFor={`${idPrefix}-password`}>
          <span>Password</span>
        </label>
        <div className="setup-input-wrap">
          <input
            id={`${idPrefix}-password`}
            className="setup-input has-toggle"
            required
            minLength={8}
            type={showPw ? "text" : "password"}
            autoComplete="new-password"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Min. 8 characters"
            value={draft.password}
            onChange={(event) => onChange({ password: event.target.value })}
          />
          <button
            type="button"
            className="setup-pw-toggle"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setShowPw((prev) => !prev)}
            aria-label={showPw ? "Hide password" : "Show password"}
            aria-pressed={showPw}
            tabIndex={-1}
          >
            {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

      <div className="setup-field">
        <label className="setup-field__label" htmlFor={`${idPrefix}-confirm`}>
          <span>Confirm password</span>
        </label>
        <div className="setup-input-wrap">
          <input
            id={`${idPrefix}-confirm`}
            className="setup-input has-toggle"
            required
            minLength={8}
            type={showConfirmPw ? "text" : "password"}
            autoComplete="new-password"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Repeat password"
            value={draft.confirmPassword}
            onChange={(event) => onChange({ confirmPassword: event.target.value })}
          />
          <button
            type="button"
            className="setup-pw-toggle"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setShowConfirmPw((prev) => !prev)}
            aria-label={showConfirmPw ? "Hide confirm password" : "Show confirm password"}
            aria-pressed={showConfirmPw}
            tabIndex={-1}
          >
            {showConfirmPw ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

      <div className="setup-field is-full">
        <div className="setup-rule-row" aria-label="Password strength indicators">
          <span className={`setup-tag${rules.minLength ? " is-ok" : ""}`}>8+ characters</span>
          <span className={`setup-tag${rules.mixedCase ? " is-ok" : ""}`}>Upper &amp; lowercase</span>
          <span className={`setup-tag${rules.hasNumber ? " is-ok" : ""}`}>Number</span>
          <span
            className={`setup-tag${
              draft.confirmPassword
                ? rules.matches
                  ? " is-ok"
                  : " is-err"
                : ""
            }`}
          >
            {draft.confirmPassword ? (rules.matches ? "Passwords match" : "Mismatch") : "Confirm match"}
          </span>
        </div>
      </div>
    </div>
  );
}

function AuthenticatorPanel({
  idPrefix,
  title,
  setup,
  qrCode,
  code,
  onCodeChange,
  totpSyncInfo,
  onSyncInfoChange,
}: {
  idPrefix: string;
  title: string;
  setup?: AuthenticatorSetup;
  qrCode: string;
  code: string;
  onCodeChange: (value: string) => void;
  totpSyncInfo: { utcSynced: boolean; offsetMs: number; manualOffsetSec: number };
  onSyncInfoChange: (next: { utcSynced: boolean; offsetMs: number; manualOffsetSec: number }) => void;
}) {
  const totpSecondsLeft = useTotpCountdown(Boolean(setup));
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [showCalibrator, setShowCalibrator] = useState(false);
  const [resyncing, setResyncing] = useState(false);

  const secretText = setup?.secret || "";

  const copySecret = () => {
    if (!secretText) return;
    navigator.clipboard.writeText(secretText);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 1800);
  };

  return (
    <div className="setup-auth-grid">
      <div className="setup-qr-frame">
        {qrCode ? (
          <img src={qrCode} alt={`${title} authenticator QR code`} />
        ) : (
          <span className="setup-field__hint" style={{ textAlign: "center" }}>
            Generating QR code...
          </span>
        )}
      </div>

      <div className="setup-auth-details">
        <div>
          <h3>{title}</h3>
          <p>
            Scan with Google Authenticator, Microsoft Authenticator, or Authy, then enter the live 6-digit code below.
          </p>
        </div>

        <div className="setup-key-box">
          <code className="setup-key-code">{secretText || "Preparing setup key..."}</code>
          <button
            type="button"
            className="setup-btn setup-btn--secondary"
            onClick={copySecret}
            disabled={!secretText}
          >
            {copiedSecret ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedSecret ? "Copied" : "Copy Key"}</span>
          </button>
        </div>

        <div className="setup-otp-block">
          <div className="setup-field__label">
            <label htmlFor={`otp-${idPrefix}`}>6-digit verification code</label>
            <button
              type="button"
              className={`auth-totp-timer${totpSecondsLeft <= 5 ? " is-expiring" : ""}`}
              onClick={() => setShowCalibrator((prev) => !prev)}
              style={{ cursor: "pointer" }}
              title="Click to calibrate UTC or fine-tune clock drift"
            >
              <Clock size={12} />
              <span>Refreshes in {totpSecondsLeft}s</span>
            </button>
          </div>

          {showCalibrator && (
            <div className="auth-totp-calibrator" role="region" aria-label="Authenticator timer synchronization">
              <span>
                {totpSyncInfo.utcSynced ? "UTC Synced" : "Local Clock"}
                {totpSyncInfo.manualOffsetSec !== 0
                  ? ` (${totpSyncInfo.manualOffsetSec > 0 ? "+" : ""}${totpSyncInfo.manualOffsetSec}s)`
                  : ""}
              </span>
              <div className="auth-totp-calibrator__actions">
                <button
                  type="button"
                  className="setup-btn--chip"
                  onClick={() => {
                    setManualTotpOffsetSeconds(getManualTotpOffsetSeconds() - 1);
                    onSyncInfoChange(getTotpUtcSyncStatus());
                  }}
                >
                  -1s
                </button>
                <button
                  type="button"
                  className="setup-btn--chip"
                  onClick={() => {
                    setManualTotpOffsetSeconds(getManualTotpOffsetSeconds() + 1);
                    onSyncInfoChange(getTotpUtcSyncStatus());
                  }}
                >
                  +1s
                </button>
                {totpSyncInfo.manualOffsetSec !== 0 && (
                  <button
                    type="button"
                    className="setup-btn--chip"
                    onClick={() => {
                      setManualTotpOffsetSeconds(0);
                      onSyncInfoChange(getTotpUtcSyncStatus());
                    }}
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  className="setup-btn--chip"
                  disabled={resyncing}
                  onClick={async () => {
                    setResyncing(true);
                    await syncTotpWithServer();
                    onSyncInfoChange(getTotpUtcSyncStatus());
                    setResyncing(false);
                  }}
                >
                  {resyncing ? "Syncing..." : "Resync UTC"}
                </button>
              </div>
            </div>
          )}

          <div className="auth-otp-container">
            {[0, 1, 2].map((index) => (
              <span
                key={index}
                aria-hidden="true"
                className={`auth-otp-slot${code[index] ? " filled" : ""}${code.length === index ? " active" : ""}`}
              >
                {code[index] || ""}
              </span>
            ))}
            <span className="auth-otp-sep" aria-hidden="true">-</span>
            {[3, 4, 5].map((index) => (
              <span
                key={index}
                aria-hidden="true"
                className={`auth-otp-slot${code[index] ? " filled" : ""}${code.length === index ? " active" : ""}`}
              >
                {code[index] || ""}
              </span>
            ))}
            <input
              id={`otp-${idPrefix}`}
              className="auth-otp-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => onCodeChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
              aria-label={`${title} 6-digit authenticator code`}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function RecoveryKeyList({ account, label }: { account: RecoveryAccount; label: string }) {
  const [copied, setCopied] = useState(false);

  const copyKeys = () => {
    const header = `MFMC SVMS - ${label} Emergency Recovery Keys\nUsername: ${account.username}\nGenerated: ${new Date().toLocaleDateString()}\n\n`;
    const body = account.recoveryCodes.map((c, i) => `${i + 1}. ${c}`).join("\n");
    navigator.clipboard.writeText(header + body);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadKeys = () => {
    const content = [
      "============================================================",
      `MARCELINO FULE MEMORIAL COLLEGE - SVMS RECOVERY KEYS (${label.toUpperCase()})`,
      "============================================================",
      `Username: ${account.username}`,
      `Generated on: ${new Date().toLocaleString()}`,
      "",
      "IMPORTANT NOTICE:",
      "- Each key can only be used once to log in if authenticator access is lost.",
      "- Keep this file confidential.",
      "",
      "RECOVERY KEYS:",
      ...account.recoveryCodes.map((c, idx) => `  [${idx + 1}]  ${c}`),
      "",
      "============================================================",
    ].join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `mfmc-svms-${account.username}-recovery-keys.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <section aria-label={`${label} recovery keys`} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="setup-field__label">
        <span>
          {label} · <span className="setup-tag is-brand">{account.username}</span>
        </span>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="setup-btn setup-btn--secondary"
            onClick={copyKeys}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? "Copied All" : "Copy Keys"}</span>
          </button>
          <button
            type="button"
            className="setup-btn setup-btn--secondary"
            onClick={downloadKeys}
          >
            <Download size={14} />
            <span>Download (.txt)</span>
          </button>
        </div>
      </div>

      <div className="setup-recovery-grid">
        {account.recoveryCodes.map((recoveryCode, idx) => (
          <div className="setup-recovery-cell" key={recoveryCode}>
            <span className="setup-recovery-cell__idx">#{String(idx + 1).padStart(2, "0")}</span>
            <span>{recoveryCode}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
