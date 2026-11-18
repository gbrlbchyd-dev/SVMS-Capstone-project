import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  LockKeyhole,
  ScanLine,
  ShieldCheck,
  Smartphone,
  UserRound,
  X,
} from "lucide-react";
import QRCode from "qrcode";
import { handleFormalNameInput } from "../../lib/nameFormat";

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
  const data = await response.json().catch(() => ({})) as { error?: string };
  return data.error || "The request could not be completed.";
}

export default function AssociateSuperAdminModal({ onClose, onCreated }: Props) {
  const [form, setForm] = useState<AccountForm>(EMPTY_FORM);
  const [setup, setSetup] = useState<SetupResponse | null>(null);
  const [qrCode, setQrCode] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [currentStage, setCurrentStage] = useState<1 | 2 | 3 | 4>(1);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);

  useEffect(() => {
    if (!setup) return;

    let cancelled = false;
    QRCode.toDataURL(setup.otpauthUrl, { width: 220, margin: 2 })
      .then((dataUrl: string) => {
        if (!cancelled) setQrCode(dataUrl);
      })
      .catch((qrError: unknown) => {
        console.error("Failed to generate authenticator QR code", qrError);
        if (!cancelled) setError("Could not generate the authenticator QR code. You can still use the setup key.");
      });

    return () => {
      cancelled = true;
    };
  }, [setup]);

  const updateForm = (field: keyof AccountForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const startEnrollment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (form.password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("The account passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/super-admins/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: form.username.trim(),
          email: form.email.trim(),
        }),
      });
      if (!response.ok) throw new Error(await getErrorMessage(response));
      setSetup(await response.json() as SetupResponse);
      setCurrentStage(2);
    } catch (setupError) {
      setError(setupError instanceof Error ? setupError.message : "Could not start authenticator setup.");
    } finally {
      setBusy(false);
    }
  };

  const createAccount = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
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
          username: form.username.trim(),
          email: form.email.trim(),
          password: form.password,
          totpSecret: setup.secret,
          verificationCode,
        }),
      });
      if (!response.ok) throw new Error(await getErrorMessage(response));
      const data = await response.json() as { recoveryCodes?: string[] };
      if (!data.recoveryCodes?.length) throw new Error("The account was created, but recovery keys were not returned. Contact an administrator before closing this window.");
      setRecoveryCodes(data.recoveryCodes);
      setCurrentStage(4);
    } catch (creationError) {
      setError(creationError instanceof Error ? creationError.message : "Could not create the associate Super Admin.");
    } finally {
      setBusy(false);
    }
  };

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(setup?.secret || "");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (clipboardError) {
      console.error("Could not copy authenticator setup key", clipboardError);
      setError("Could not copy the setup key. Select and copy it manually.");
    }
  };

  const copyAllRecoveryCodes = () => {
    if (!recoveryCodes || recoveryCodes.length === 0) return;
    const header = `MFMC SVMS - Associate Super Admin Emergency Recovery Keys\nName: ${form.fullName}\nUsername: ${form.username}\nRole: Associate Super Admin\nGenerated: ${new Date().toLocaleDateString()}\n\n`;
    const body = recoveryCodes.map((c, i) => `${i + 1}. ${c}`).join("\n");
    navigator.clipboard.writeText(header + body);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadRecoveryCodes = () => {
    if (!recoveryCodes || recoveryCodes.length === 0) return;
    const content = [
      "============================================================",
      "MARCELINO FULE MEMORIAL COLLEGE - SVMS RECOVERY KEYS",
      "============================================================",
      `Name: ${form.fullName}`,
      `Username: ${form.username}`,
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
    link.download = `mfmc-svms-associate-keys-${form.username.replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="associate-overlay" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy && currentStage !== 4) onClose();
    }}>
      <section className="associate-modal" role="dialog" aria-modal="true" aria-labelledby="associate-title">
        <header className="associate-modal-header">
          <div className="associate-modal-mark"><ShieldCheck size={21} /></div>
          <div>
            <span className="associate-kicker">Privileged account setup</span>
            <h2 id="associate-title">Add an associate Super Admin</h2>
          </div>
          <button type="button" className="associate-close" onClick={onClose} disabled={busy || currentStage === 4} aria-label="Close">
            <X size={19} />
          </button>
        </header>

        <div className="associate-modal-body">
          <p className="associate-intro">
            Create a separate full-access account for an authorized Super Admin. The account is activated only after its authenticator code is verified.
          </p>
          <nav className="associate-progress" aria-label="Associate Super Admin setup progress">
            <div className="associate-progress-heading">
              <span>Setup progress</span>
              <strong>Step {currentStage} of 3</strong>
            </div>
            <ol>
              {[
                { step: 1, title: "Account details", hint: "Set up credentials", Icon: UserRound },
                { step: 2, title: "Connect app", hint: "Scan the QR code", Icon: ScanLine },
                { step: 3, title: "Verify & create", hint: "Confirm 2FA", Icon: ShieldCheck },
              ].map(({ step, title, hint, Icon }) => (
                <li
                  key={step}
                  className={step < currentStage ? "associate-progress-done" : step === currentStage ? "associate-progress-current" : ""}
                  aria-current={step === currentStage ? "step" : undefined}
                >
                  <span className="associate-progress-icon">
                    {step < currentStage ? <Check size={16} /> : <Icon size={16} />}
                  </span>
                  <span className="associate-progress-copy">
                    <strong>{title}</strong>
                    <small>{hint}</small>
                  </span>
                  {step < 3 && <span className="associate-progress-connector" aria-hidden="true" />}
                </li>
              ))}
            </ol>
            <p className="associate-stage-guidance" aria-live="polite">
              {currentStage === 1 && "First, enter the associate's account details."}
              {currentStage === 2 && "Next, connect the associate's authenticator app using the QR code or setup key."}
              {currentStage === 3 && "Finally, enter a current authenticator code to verify setup and create the account."}
            </p>
          </nav>
          {currentStage === 1 ? (
            <form onSubmit={startEnrollment}>
              <div className="associate-form-grid">
                <label>Full name
                  <input required autoComplete="name" value={form.fullName} onChange={(event) => handleFormalNameInput(event.target, (val) => updateForm("fullName", val))} />
                </label>
                <label>Username
                  <input required autoComplete="username" value={form.username} onChange={(event) => updateForm("username", event.target.value)} />
                </label>
                <label>Email
                  <input required type="email" autoComplete="email" value={form.email} onChange={(event) => updateForm("email", event.target.value)} />
                </label>
                <label>Initial password
                  <input required type="password" minLength={8} autoComplete="new-password" value={form.password} onChange={(event) => updateForm("password", event.target.value)} />
                  <small>At least 8 characters.</small>
                </label>
                <label>Confirm password
                  <input required type="password" minLength={8} autoComplete="new-password" value={form.confirmPassword} onChange={(event) => updateForm("confirmPassword", event.target.value)} />
                </label>
              </div>
              {error && <div className="associate-error" role="alert">{error}</div>}
              <div className="associate-actions">
                <button type="button" className="associate-secondary" onClick={onClose} disabled={busy}>Cancel</button>
                <button type="submit" className="associate-primary" disabled={busy}>
                  {busy ? "Preparing..." : <>Continue to authenticator setup <ArrowRight size={16} /></>}
                </button>
              </div>
            </form>
          ) : currentStage === 2 && setup ? (
            <div>
              <section className="associate-qr-panel associate-qr-stage">
                <div className="associate-qr-stage-copy">
                  <span className="associate-panel-label"><Smartphone size={15} /> Connect authenticator</span>
                  <h3>Scan this account&apos;s QR code</h3>
                  <p>On the associate&apos;s phone, open Google Authenticator, tap <strong>+</strong>, and scan this QR code. The code is unique to this account.</p>
                  <div className="associate-secret-box">
                    <span>Can&apos;t scan? Enter this key manually</span>
                    <code>{setup.secret}</code>
                    <button type="button" onClick={copySecret} className="associate-copy">
                      <Copy size={14} /> {copied ? "Copied" : "Copy key"}
                    </button>
                  </div>
                </div>
                <div className="associate-qr-frame">
                  {qrCode ? <img src={qrCode} alt="Authenticator setup QR code" /> : <span>Preparing QR code...</span>}
                </div>
              </section>
              {error && <div className="associate-error" role="alert">{error}</div>}
              <div className="associate-actions">
                <button type="button" className="associate-secondary" onClick={() => { setSetup(null); setCurrentStage(1); setVerificationCode(""); setError(""); }} disabled={busy}>Back to account details</button>
                <button type="button" className="associate-primary" onClick={() => { setCurrentStage(3); setError(""); }}>
                  Continue to verification <ArrowRight size={16} />
                </button>
              </div>
            </div>
          ) : currentStage === 4 ? (
            <section className="associate-verify-panel">
              <span className="associate-panel-label"><KeyRound size={15} /> Emergency Security Keys</span>
              <h3>Save these five recovery keys</h3>
              <p>Each key works once. After use, only that key is replaced; the other four remain valid. These keys will not be shown again.</p>
              
              <div className="auth-recovery-grid">
                {recoveryCodes.map((codeItem, idx) => (
                  <div className="auth-recovery-pill" key={codeItem}>
                    <span style={{ color: "#94a3b8", marginRight: 8, fontSize: "0.75rem" }}>#{idx + 1}</span>
                    {codeItem}
                  </div>
                ))}
              </div>

              <div className="auth-key-actions" style={{ justifyContent: "flex-start", marginBottom: 16 }}>
                <button
                  type="button"
                  className={`auth-btn-ghost${copied ? " success" : ""}`}
                  onClick={copyAllRecoveryCodes}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied ? "Copied all keys!" : "Copy all keys"}</span>
                </button>
                <button
                  type="button"
                  className="auth-btn-ghost"
                  onClick={downloadRecoveryCodes}
                >
                  <Download size={14} />
                  <span>Download keys (.txt)</span>
                </button>
              </div>

              <div className="auth-alert-box warning">
                <div>
                  <strong>Important:</strong> These recovery keys are generated only once and cannot be retrieved after closing this dialog.
                </div>
              </div>

              {error && <div className="associate-error" role="alert">{error}</div>}
              <div className="associate-actions">
                <button type="button" className="associate-primary" onClick={onCreated}>I saved the recovery keys — finish</button>
              </div>
            </section>
          ) : setup ? (
            <form onSubmit={createAccount}>
              <div className="associate-verify-layout">
                <section className="associate-verify-panel">
                  <span className="associate-panel-label"><ShieldCheck size={15} /> Verify authenticator</span>
                  <h3>Enter the 6-digit code</h3>
                  <p>Use the current code from the authenticator app you just connected. Codes refresh every 30 seconds.</p>
                  <label htmlFor="associate-otp">Authenticator code</label>
                  <input
                    id="associate-otp"
                    className="associate-code-input"
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    pattern="[0-9]{6}"
                    placeholder="000000"
                    value={verificationCode}
                    onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  />
                  <div className="associate-trust"><LockKeyhole size={16} /> The account is created only after a valid code is confirmed.</div>
                </section>
                <aside className="associate-verify-summary">
                  <span className="associate-summary-icon"><CheckCircle2 size={19} /></span>
                  <strong>Authenticator connected</strong>
                  <span>{form.fullName}</span>
                  <small>{form.email}</small>
                  <button type="button" onClick={() => setCurrentStage(2)}>View QR / setup key</button>
                </aside>
              </div>
              {error && <div className="associate-error" role="alert">{error}</div>}
              <div className="associate-actions">
                <button type="button" className="associate-secondary" onClick={() => { setCurrentStage(2); setError(""); }} disabled={busy}>Back to QR code</button>
                <button type="submit" className="associate-primary" disabled={busy || verificationCode.length !== 6}>
                  {busy ? "Creating account..." : <>Verify & create Super Admin <ArrowRight size={16} /></>}
                </button>
              </div>
            </form>
          ) : (
            <div className="associate-error" role="alert">Authenticator setup is unavailable. Go back and restart account setup.</div>
          )}
        </div>
      </section>
    </div>
  );
}
