import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useNavigate } from "react-router-dom";
import { formatFormalNameInput, handleFormalNameInput } from "../../lib/nameFormat";
import { recordServerTimeOffset, useTotpCountdown } from "../../lib/totpTimer";
import {
  Check,
  Clock,
  Copy,
  Download,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  UserPlus,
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

type Props = {
  onComplete: () => void;
};

export default function InitialSuperAdminSetup({ onComplete }: Props) {
  const navigate = useNavigate();
  const [setup, setSetup] = useState<SetupPayload | null>(null);
  const [qrCode, setQrCode] = useState("");
  const [associateQrCode, setAssociateQrCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [code, setCode] = useState("");
  const [addAssociate, setAddAssociate] = useState(false);
  const [associateFullName, setAssociateFullName] = useState("");
  const [associateUsername, setAssociateUsername] = useState("");
  const [associateEmail, setAssociateEmail] = useState("");
  const [associatePassword, setAssociatePassword] = useState("");
  const [associateConfirmPassword, setAssociateConfirmPassword] = useState("");
  const [associateCode, setAssociateCode] = useState("");
  const [recovery, setRecovery] = useState<{ primary: RecoveryAccount; associate?: RecoveryAccount } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/bootstrap/start", { method: "POST" })
      .then(async (response) => {
        const data = await response.json() as SetupPayload & { serverTimeMs?: number; error?: string };
        if (!response.ok) throw new Error(data.error || "Could not start initial setup.");
        if (data.serverTimeMs) recordServerTimeOffset(data.serverTimeMs);
        if (!cancelled) setSetup(data);
      })
      .catch((requestError: unknown) => {
        if (!cancelled) setError(requestError instanceof Error ? requestError.message : "Could not start initial setup.");
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!setup) return;
    let cancelled = false;
    QRCode.toDataURL(setup.otpauthUrl, { width: 220, margin: 2 })
      .then((dataUrl: string) => { if (!cancelled) setQrCode(dataUrl); })
      .catch((qrError: unknown) => {
        console.error("Failed to generate initial administrator QR code:", qrError);
        if (!cancelled) setError("Could not generate the QR code. You can enter the setup key manually.");
      });
    return () => { cancelled = true; };
  }, [setup]);

  useEffect(() => {
    if (!setup?.associateSetup || !addAssociate) return;
    let cancelled = false;
    QRCode.toDataURL(setup.associateSetup.otpauthUrl, { width: 220, margin: 2 })
      .then((dataUrl: string) => { if (!cancelled) setAssociateQrCode(dataUrl); })
      .catch((qrError: unknown) => {
        console.error("Failed to generate associate authenticator QR code:", qrError);
        if (!cancelled) setError("Could not generate the associate QR code. You can enter the setup key manually.");
      });
    return () => { cancelled = true; };
  }, [setup, addAssociate]);

  const createAccount = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!setup) return;
    if (password !== confirmPassword) {
      setError("The Super Admin passwords do not match.");
      return;
    }
    if (addAssociate) {
      if (associatePassword !== associateConfirmPassword) {
        setError("The associate passwords do not match.");
        return;
      }
      if (username.trim().toLowerCase() === associateUsername.trim().toLowerCase()
        || email.trim().toLowerCase() === associateEmail.trim().toLowerCase()) {
        setError("Use a different username and email address for the associate.");
        return;
      }
    }

    setBusy(true);
    try {
      const response = await fetch("/api/auth/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          username,
          email,
          password,
          secret: setup.secret,
          code,
          associate: addAssociate ? {
            fullName: associateFullName,
            username: associateUsername,
            email: associateEmail,
            password: associatePassword,
            secret: setup.associateSetup.secret,
            code: associateCode,
          } : undefined,
        }),
      });
      const data = await response.json() as BootstrapResponse & { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not create the Super Admin account.");
      sessionStorage.setItem("token", "authenticated");
      sessionStorage.setItem("role", data.role);
      sessionStorage.setItem("username", data.username);
      sessionStorage.setItem("fullName", formatFormalNameInput(fullName.trim()));
      sessionStorage.setItem("department", "");
      setRecovery({
        primary: { username: data.username, recoveryCodes: data.recoveryCodes },
        associate: data.associate || undefined,
      });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not create the Super Admin account.");
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/recovery/ack", { method: "POST" });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not confirm your recovery keys.");
      onComplete();
      navigate("/dash", { replace: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not confirm your recovery keys.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="initial-setup">
      <style>{`
        .initial-setup {
          position: fixed;
          inset: 0;
          z-index: 2000;
          box-sizing: border-box;
          width: 100%;
          height: 100vh;
          height: 100dvh;
          overflow-y: auto;
          display: flex;
          align-items: flex-start;
          justify-content: center;
          padding: 40px 16px 80px;
          color: #1e293b;
          background: #f4f6f8;
          font-family: var(--font-sans, 'Inter', sans-serif);
        }
        .initial-setup * { box-sizing: border-box; }
        .setup-card {
          width: min(100%, 860px);
          margin: 0 auto;
          overflow: hidden;
          border: 1px solid #cbd5e1;
          border-radius: 12px;
          background: #ffffff;
          box-shadow: 0 8px 28px -8px rgba(15, 23, 42, 0.12);
        }
        .setup-heading {
          padding: 28px 36px 24px;
          color: #ffffff;
          background: #12472d;
          border-bottom: 1px solid #0e3824;
        }
        .setup-brand { display: flex; align-items: center; gap: 14px; }
        .setup-mark {
          display: grid;
          place-items: center;
          width: 48px;
          height: 48px;
          border: 1px solid rgba(255, 255, 255, 0.25);
          border-radius: 14px;
          color: #ffffff;
          background: rgba(255, 255, 255, 0.12);
        }
        .setup-eyebrow {
          margin: 0 0 4px;
          color: #bbf7d0;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: .1em;
          text-transform: uppercase;
        }
        .setup-heading h1 {
          margin: 0;
          color: #ffffff;
          font-size: clamp(22px, 3.5vw, 28px);
          font-weight: 700;
          letter-spacing: -.025em;
          font-family: var(--font-heading, inherit);
        }
        .setup-lead {
          max-width: 650px;
          margin: 14px 0 0;
          color: #dcfce7;
          font-size: 14px;
          line-height: 1.6;
        }
        .setup-body { padding: 32px 40px; }
        .setup-section-title {
          display: flex;
          align-items: center;
          gap: 10px;
          margin: 0 0 18px;
          color: #0f172a;
          font-size: 16px;
          font-weight: 700;
        }
        .setup-section-title svg { color: hsl(158, 64%, 20%); }
        .setup-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
        }
        .setup-field {
          display: grid;
          min-width: 0;
          gap: 6px;
          color: #334155;
          font-size: 13px;
          font-weight: 600;
        }
        .setup-grid-spacer { min-width: 0; }
        .setup-field input {
          width: 100%;
          min-height: 44px;
          border: 1.5px solid #e2e8f0;
          border-radius: 10px;
          outline: none;
          padding: 10px 14px;
          color: #0f172a;
          caret-color: #0f172a;
          cursor: var(--svms-cursor-text, text);
          background: #f4f7fa;
          font: inherit;
          font-size: 14px;
          transition: border-color .15s, box-shadow .15s;
        }
        .setup-field input:focus {
          border-color: hsl(158, 64%, 20%);
          box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.15);
        }
        .setup-hint { margin: 4px 0 0; color: #64748b; font-size: 11px; font-weight: 400; }
        .setup-divider { height: 1px; margin: 28px 0; background: #e2e8f0; }
        .setup-auth {
          display: grid;
          grid-template-columns: 210px minmax(0, 1fr);
          align-items: center;
          gap: 24px;
          padding: 20px;
          border: 1px solid #e2e8f0;
          border-radius: 14px;
          background: #f8fafc;
        }
        .setup-qr {
          display: grid;
          place-items: center;
          width: 194px;
          height: 194px;
          border: 1px solid #cbd5e1;
          border-radius: 12px;
          background: #ffffff;
          padding: 8px;
        }
        .setup-qr img { display: block; width: 176px; height: 176px; }
        .setup-qr-placeholder { padding: 12px; color: #64748b; font-size: 12px; text-align: center; }
        .setup-auth-copy h3 { margin: 0 0 6px; color: #0f172a; font-size: 15px; font-weight: 700; }
        .setup-auth-copy p { margin: 0 0 12px; color: #64748b; font-size: 13px; line-height: 1.5; }
        .setup-key {
          display: inline-block;
          overflow-wrap: anywhere;
          padding: 8px 12px;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          color: hsl(158, 64%, 20%);
          background: #ffffff;
          font-family: var(--font-mono, monospace);
          font-size: 13px;
          font-weight: 700;
          letter-spacing: .06em;
        }
        .setup-code { max-width: 250px; margin-top: 14px; }
        .setup-associate-toggle {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          padding: 16px 18px;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          background: #f8fafc;
          cursor: pointer;
          transition: background-color .15s;
        }
        .setup-associate-toggle:hover { background: #f1f5f9; }
        .setup-associate-toggle input { width: 18px; height: 18px; margin: 2px 0 0; accent-color: hsl(158, 64%, 20%); }
        .setup-associate-toggle strong { display: block; color: #0f172a; font-size: 13px; }
        .setup-associate-toggle span span { display: block; margin-top: 4px; color: #64748b; font-size: 12px; line-height: 1.45; }
        .setup-associate-panel {
          margin-top: 18px;
          padding: 20px;
          border: 1px solid #e2e8f0;
          border-radius: 14px;
          background: #ffffff;
        }
        .setup-alert {
          margin: 18px 0 0;
          padding: 12px 14px;
          border: 1px solid #fecaca;
          border-radius: 10px;
          color: #991b1b;
          background: #fef2f2;
          font-size: 13px;
          line-height: 1.45;
        }
        .setup-submit {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-height: 44px;
          margin: 22px 0 14px;
          border: 1px solid #0e3824;
          border-radius: 8px;
          padding: 0 22px;
          color: #ffffff;
          background: #12472d;
          font: inherit;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          transition: background-color .14s ease, border-color .14s ease;
        }
        .setup-submit:hover:not(:disabled) {
          background: #0e3824;
          border-color: #0a2a1b;
        }
        .setup-submit:disabled { opacity: .65; cursor: wait; }
        .setup-recovery-intro {
          padding: 14px 16px;
          border: 1px solid #fde68a;
          border-radius: 12px;
          color: #92400e;
          background: #fffbeb;
          font-size: 13px;
          line-height: 1.55;
        }
        .setup-recovery-block { margin-top: 22px; }
        .setup-recovery-block h3 { margin: 0 0 12px; color: #0f172a; font-size: 15px; font-weight: 700; }
        .setup-security-note {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          margin-top: 18px;
          color: #64748b;
          font-size: 12px;
          line-height: 1.5;
        }
        .setup-security-note svg { flex: 0 0 auto; color: hsl(158, 64%, 20%); }
        @media (max-width: 640px) {
          .initial-setup { padding: 20px 12px 60px; }
          .setup-card { border-radius: 16px; }
          .setup-heading { padding: 24px 20px; }
          .setup-body { padding: 22px 18px; }
          .setup-grid { grid-template-columns: 1fr; gap: 12px; }
          .setup-grid-spacer { display: none; }
          .setup-auth { grid-template-columns: 1fr; justify-items: center; padding: 16px; }
          .setup-auth-copy { width: 100%; }
        }
      `}</style>

      <section className="setup-card">
        <header className="setup-heading">
          <div className="setup-brand">
            <span className="setup-mark"><ShieldCheck size={26} /></span>
            <div>
              <p className="setup-eyebrow">First-time system bootstrap</p>
              <h1>Initialize Super Admin</h1>
            </div>
          </div>
          <p className="setup-lead">
            Provision the root administrative account and connect your mobile authenticator. The system stays locked until this primary account and its recovery keys are verified.
          </p>
        </header>

        <div className="setup-body">
          {recovery ? (
            <>
              <h2 className="setup-section-title"><KeyRound size={20} /> Save your emergency recovery keys</h2>
              <div className="setup-recovery-intro">
                <strong>Important security instruction:</strong> Each recovery key works exactly once. Store these keys securely in your password manager now; they cannot be displayed again.
              </div>
              <RecoveryKeyList account={recovery.primary} label="Primary Super Admin" />
              {recovery.associate && <RecoveryKeyList account={recovery.associate} label="Associate Super Admin" />}
              <p className="setup-security-note">
                <LockKeyhole size={16} />
                You must confirm that you saved these keys before the system is activated.
              </p>
              {error && <div className="setup-alert" role="alert">{error}</div>}
              <button type="button" className="setup-submit" onClick={finish} disabled={busy}>
                <Check size={18} />
                <span>{busy ? "Confirming..." : "I have saved the recovery keys — launch system"}</span>
              </button>
            </>
          ) : (
            <form onSubmit={createAccount}>
              <h2 className="setup-section-title"><LockKeyhole size={18} /> Primary Super Admin Credentials</h2>
              <div className="setup-grid">
                <label className="setup-field">
                  <span>Full name</span>
                  <input required autoComplete="name" placeholder="Juan Dela Cruz" value={fullName} onChange={(event) => handleFormalNameInput(event.target, setFullName)} />
                </label>
                <label className="setup-field">
                  <span>Username</span>
                  <input required autoComplete="username" placeholder="superadmin" value={username} onChange={(event) => setUsername(event.target.value)} />
                </label>
                <label className="setup-field">
                  <span>Email address</span>
                  <input required type="email" autoComplete="email" placeholder="admin@mfmc.edu.ph" value={email} onChange={(event) => setEmail(event.target.value)} />
                </label>
                <div className="setup-grid-spacer" aria-hidden="true" />
                <label className="setup-field">
                  <span>Password</span>
                  <input required minLength={8} type="password" autoComplete="new-password" placeholder="Min. 8 characters" value={password} onChange={(event) => setPassword(event.target.value)} />
                  <span className="setup-hint">Use at least 8 characters with a mix of letters and numbers.</span>
                </label>
                <label className="setup-field">
                  <span>Confirm password</span>
                  <input required minLength={8} type="password" autoComplete="new-password" placeholder="Repeat password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
                  <span className="setup-hint">Re-enter your password to confirm.</span>
                </label>
              </div>

              <div className="setup-divider" />
              <h2 className="setup-section-title"><ShieldCheck size={18} /> Authenticator verification</h2>
              <AuthenticatorCard
                title="Primary Super Admin"
                setup={setup || undefined}
                qrCode={qrCode}
                code={code}
                onCodeChange={setCode}
              />

              <div className="setup-divider" />
              <label className="setup-associate-toggle">
                <input type="checkbox" checked={addAssociate} onChange={(event) => setAddAssociate(event.target.checked)} />
                <span>
                  <strong><UserPlus size={15} style={{ verticalAlign: "middle", marginRight: 6 }} />Add an Associate Super Admin now (Optional)</strong>
                  <span>They will get their own credentials, authenticator pairing, and recovery keys. You can also add associates later via User Management.</span>
                </span>
              </label>

              {addAssociate && (
                <div className="setup-associate-panel">
                  <h2 className="setup-section-title"><UserPlus size={18} /> Associate Super Admin account</h2>
                  <div className="setup-grid">
                    <label className="setup-field">
                      <span>Full name</span>
                      <input required autoComplete="name" value={associateFullName} onChange={(event) => handleFormalNameInput(event.target, setAssociateFullName)} />
                    </label>
                    <label className="setup-field">
                      <span>Username</span>
                      <input required autoComplete="off" value={associateUsername} onChange={(event) => setAssociateUsername(event.target.value)} />
                    </label>
                    <label className="setup-field">
                      <span>Email address</span>
                      <input required type="email" autoComplete="email" value={associateEmail} onChange={(event) => setAssociateEmail(event.target.value)} />
                    </label>
                    <div className="setup-grid-spacer" aria-hidden="true" />
                    <label className="setup-field">
                      <span>Password</span>
                      <input required minLength={8} type="password" autoComplete="new-password" value={associatePassword} onChange={(event) => setAssociatePassword(event.target.value)} />
                      <span className="setup-hint">Min. 8 characters.</span>
                    </label>
                    <label className="setup-field">
                      <span>Confirm password</span>
                      <input required minLength={8} type="password" autoComplete="new-password" value={associateConfirmPassword} onChange={(event) => setAssociateConfirmPassword(event.target.value)} />
                      <span className="setup-hint">Re-enter the associate password.</span>
                    </label>
                  </div>
                  <div style={{ marginTop: 18 }}>
                    <AuthenticatorCard
                      title="Associate account"
                      setup={setup?.associateSetup}
                      qrCode={associateQrCode}
                      code={associateCode}
                      onCodeChange={setAssociateCode}
                    />
                  </div>
                </div>
              )}

              {error && <div className="setup-alert" role="alert">{error}</div>}
              <button
                type="submit"
                className="setup-submit"
                disabled={busy || !setup || !qrCode || (addAssociate && !associateQrCode)}
              >
                <ShieldCheck size={18} />
                <span>{busy ? "Securing accounts..." : addAssociate ? "Create accounts and finish setup" : "Create Super Admin and finish setup"}</span>
              </button>
              <p className="setup-security-note">
                <LockKeyhole size={16} />
                The root Super Admin account holds system-wide governance. Its 2FA secret and recovery keys are private to that account.
              </p>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}

function AuthenticatorCard({
  title,
  setup,
  qrCode,
  code,
  onCodeChange,
}: {
  title: string;
  setup?: AuthenticatorSetup;
  qrCode: string;
  code: string;
  onCodeChange: (value: string) => void;
}) {
  const totpSecondsLeft = useTotpCountdown(Boolean(setup));
  return (
    <div className="setup-auth">
      <div className="setup-qr">
        {qrCode ? (
          <img src={qrCode} alt={`${title} authenticator QR code`} />
        ) : (
          <span className="setup-qr-placeholder">Preparing secure QR code...</span>
        )}
      </div>
      <div className="setup-auth-copy">
        <h3>Scan with Google Authenticator or Duo</h3>
        <p>Using the account holder's phone, scan this QR code, then enter the generated 6-digit code to verify.</p>
        <div>
          <span className="setup-key">{setup?.secret || "Preparing setup key..."}</span>
        </div>
        <label className="setup-field setup-code">
          <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span>6-digit authenticator code</span>
            <span className={`auth-totp-timer${totpSecondsLeft <= 5 ? " is-expiring" : ""}`}>
              <Clock size={12} />
              <span>Refreshes in {totpSecondsLeft}s</span>
            </span>
          </span>
          <input
            required
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(event) => onCodeChange(event.target.value.replace(/\D/g, ""))}
            style={{
              fontFamily: "var(--font-mono, monospace)",
              fontSize: "1.25rem",
              letterSpacing: "0.2em",
              fontWeight: 700,
            }}
          />
        </label>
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
    <section className="setup-recovery-block" aria-label={`${label} recovery keys`}>
      <h3>{label} · <span style={{ color: "hsl(158, 64%, 20%)" }}>{account.username}</span></h3>
      <div className="auth-recovery-grid">
        {account.recoveryCodes.map((recoveryCode, idx) => (
          <div className="auth-recovery-pill" key={recoveryCode}>
            <span style={{ color: "#94a3b8", marginRight: 8, fontSize: "0.75rem" }}>#{idx + 1}</span>
            {recoveryCode}
          </div>
        ))}
      </div>
      <div className="auth-key-actions" style={{ justifyContent: "flex-start", marginBottom: 12 }}>
        <button
          type="button"
          className={`auth-btn-ghost${copied ? " success" : ""}`}
          onClick={copyKeys}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          <span>{copied ? "Copied all keys!" : "Copy keys"}</span>
        </button>
        <button
          type="button"
          className="auth-btn-ghost"
          onClick={downloadKeys}
        >
          <Download size={14} />
          <span>Download keys (.txt)</span>
        </button>
      </div>
    </section>
  );
}
