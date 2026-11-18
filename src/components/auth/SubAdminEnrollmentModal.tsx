import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  KeyRound,
  LockKeyhole,
  ScanLine,
  ShieldCheck,
  Smartphone,
  UserRound,
} from "lucide-react";
import QRCode from "qrcode";
import { handleFormalNameInput } from "../../lib/nameFormat";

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
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "The request could not be completed.");
  return data;
}

export default function SubAdminEnrollmentModal({ department, onClose, onCreated }: Props) {
  const [form, setForm] = useState(initialForm);
  const [setup, setSetup] = useState<SetupResponse | null>(null);
  const [qrCode, setQrCode] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [stage, setStage] = useState<1 | 2 | 3 | 4>(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!setup) return;
    let cancelled = false;
    QRCode.toDataURL(setup.otpauthUrl, { width: 220, margin: 2 })
      .then((dataUrl: string) => { if (!cancelled) setQrCode(dataUrl); })
      .catch((qrError: unknown) => {
        console.error("Could not generate Sub Admin authenticator QR code:", qrError);
        if (!cancelled) setError("Could not generate the QR code. You can enter the authenticator key manually.");
      });
    return () => { cancelled = true; };
  }, [setup]);

  const update = (field: keyof AccountForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const prepareSetup = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (form.password.length < 8) {
      setError("Use an initial password with at least 8 characters.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("The initial passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/admin-users/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_id: form.employeeId.trim(),
          username: form.username.trim(),
          email: form.email.trim(),
          department,
        }),
      });
      setSetup(await getResponse<SetupResponse>(response));
      setStage(2);
    } catch (setupError) {
      setError(setupError instanceof Error ? setupError.message : "Could not prepare authenticator setup.");
    } finally {
      setBusy(false);
    }
  };

  const createAccount = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!setup || !/^\d{6}$/.test(verificationCode)) {
      setError("Enter the current 6-digit code from the authenticator app.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/admin-users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_id: form.employeeId.trim(),
          username: form.username.trim(),
          full_name: form.fullName.trim(),
          role: form.position.trim(),
          email: form.email.trim(),
          department,
          password: form.password,
          totpSecret: setup.secret,
          verificationCode,
        }),
      });
      const data = await getResponse<CreatedAccount>(response);
      if (!data.recoveryCodes?.length) {
        throw new Error("The account was created, but its recovery keys were not returned. Contact the system administrator before closing.");
      }
      setRecoveryCodes(data.recoveryCodes);
      setStage(4);
    } catch (creationError) {
      setError(creationError instanceof Error ? creationError.message : "Could not create the Sub Admin account.");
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
      console.error("Could not copy Sub Admin authenticator key:", clipboardError);
      setError("Could not copy the setup key. Select and copy it manually.");
    }
  };

  const copyAllRecoveryCodes = () => {
    if (!recoveryCodes || recoveryCodes.length === 0) return;
    const header = `MFMC SVMS - Sub Admin Single-Use Emergency Recovery Keys\nEmployee ID: ${form.employeeId}\nName: ${form.fullName}\nUsername: ${form.username}\nDepartment: ${department}\nGenerated: ${new Date().toLocaleDateString()}\n\n`;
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
      `Employee ID: ${form.employeeId}`,
      `Name: ${form.fullName}`,
      `Username: ${form.username}`,
      `Department: ${department}`,
      `Generated on: ${new Date().toLocaleString()}`,
      "",
      "IMPORTANT NOTICE:",
      "- Each key can be used only ONCE to log in if authenticator access is lost.",
      "- Provide these keys securely to the account holder.",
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
    link.download = `mfmc-svms-recovery-keys-${form.username.replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="associate-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy && stage !== 4) onClose();
      }}
    >
      <section className="associate-modal" role="dialog" aria-modal="true" aria-labelledby="sub-admin-setup-title">
        <header className="associate-modal-header">
          <div className="associate-modal-mark"><ShieldCheck size={21} /></div>
          <div>
            <span className="associate-kicker">Secure department account</span>
            <h2 id="sub-admin-setup-title">Enroll Sub Admin with 2FA</h2>
          </div>
          <button type="button" className="associate-close" onClick={onClose} disabled={busy || stage === 4} aria-label="Close setup">
            <span aria-hidden="true">×</span>
          </button>
        </header>

        <div className="associate-modal-body">
          <p className="associate-intro">
            The {department} account is not created until its authenticator code is verified. Complete setup with the incoming account holder present.
          </p>
          <nav className="associate-progress" aria-label="Sub Admin enrollment progress">
            <div className="associate-progress-heading">
              <span>Enrollment progress</span>
              <strong>{stage === 4 ? "Complete" : `Step ${stage} of 3`}</strong>
            </div>
            <ol>
              {[
                { step: 1, title: "Account details", hint: "Set credentials", Icon: UserRound },
                { step: 2, title: "Connect app", hint: "Scan QR code", Icon: ScanLine },
                { step: 3, title: "Verify 2FA", hint: "Confirm code", Icon: ShieldCheck },
              ].map(({ step, title, hint, Icon }) => (
                <li
                  key={step}
                  className={step < stage ? "associate-progress-done" : step === stage ? "associate-progress-current" : ""}
                  aria-current={step === stage ? "step" : undefined}
                >
                  <span className="associate-progress-icon">{step < stage ? <Check size={16} /> : <Icon size={16} />}</span>
                  <span className="associate-progress-copy"><strong>{title}</strong><small>{hint}</small></span>
                  {step < 3 && <span className="associate-progress-connector" aria-hidden="true" />}
                </li>
              ))}
            </ol>
            <p className="associate-stage-guidance" aria-live="polite">
              {stage === 1 && "Enter the new Sub Admin's details and temporary password."}
              {stage === 2 && "Connect the new account holder's authenticator before creating the account."}
              {stage === 3 && "Verify a current authenticator code to create and activate the account."}
              {stage === 4 && "Save the recovery keys with the new account holder before closing."}
            </p>
          </nav>

          {stage === 1 ? (
            <form onSubmit={prepareSetup}>
              <div className="associate-form-grid">
                <label>Employee ID
                  <input required value={form.employeeId} onChange={(event) => update("employeeId", event.target.value)} />
                </label>
                <label>Full name
                  <input required autoComplete="name" value={form.fullName} onChange={(event) => handleFormalNameInput(event.target, (val) => update("fullName", val))} />
                </label>
                <label>Position
                  <input required value={form.position} onChange={(event) => update("position", event.target.value)} />
                </label>
                <label>Username
                  <input required autoComplete="username" value={form.username} onChange={(event) => update("username", event.target.value)} />
                </label>
                <label>Email
                  <input required type="email" autoComplete="email" value={form.email} onChange={(event) => update("email", event.target.value)} />
                </label>
                <label>Department
                  <input value={department} readOnly />
                </label>
                <label>Initial password
                  <input required type="password" minLength={8} autoComplete="new-password" value={form.password} onChange={(event) => update("password", event.target.value)} />
                  <small>At least 8 characters. Give it to the new account holder directly.</small>
                </label>
                <label>Confirm initial password
                  <input required type="password" minLength={8} autoComplete="new-password" value={form.confirmPassword} onChange={(event) => update("confirmPassword", event.target.value)} />
                </label>
              </div>
              {error && <div className="associate-error" role="alert">{error}</div>}
              <div className="associate-actions">
                <button type="button" className="associate-secondary" onClick={onClose} disabled={busy}>Cancel</button>
                <button type="submit" className="associate-primary" disabled={busy}>
                  {busy ? "Preparing..." : <>Continue to 2FA setup <ArrowRight size={16} /></>}
                </button>
              </div>
            </form>
          ) : stage === 2 && setup ? (
            <div>
              <section className="associate-qr-panel associate-qr-stage">
                <div className="associate-qr-stage-copy">
                  <span className="associate-panel-label"><Smartphone size={15} /> Connect authenticator</span>
                  <h3>Scan this account's QR code</h3>
                  <p>Using the new account holder's phone, open Google Authenticator, tap <strong>+</strong>, then scan the QR code.</p>
                  <div className="associate-secret-box">
                    <span>Can't scan? Enter this setup key manually</span>
                    <code>{setup.secret}</code>
                    <button type="button" onClick={() => void copySecret()} className="associate-copy"><Copy size={14} /> {copied ? "Copied" : "Copy key"}</button>
                  </div>
                </div>
                <div className="associate-qr-frame">
                  {qrCode ? <img src={qrCode} alt="Sub Admin authenticator setup QR code" /> : <span>Preparing QR code...</span>}
                </div>
              </section>
              {error && <div className="associate-error" role="alert">{error}</div>}
              <div className="associate-actions">
                <button type="button" className="associate-secondary" onClick={() => { setSetup(null); setQrCode(""); setStage(1); setError(""); }} disabled={busy}>Back to details</button>
                <button type="button" className="associate-primary" onClick={() => { setStage(3); setError(""); }}>Continue to verification <ArrowRight size={16} /></button>
              </div>
            </div>
          ) : stage === 4 ? (
            <section className="associate-verify-panel">
              <span className="associate-panel-label"><KeyRound size={15} /> Emergency Security Keys</span>
              <h3>Save these five recovery keys</h3>
              <p>The account is now enrolled with 2FA. Provide these keys to the Sub Admin and store them securely. Each is single-use and replaced after use; they will not be shown again.</p>

              <div className="auth-recovery-grid">
                {recoveryCodes.map((code, idx) => (
                  <div className="auth-recovery-pill" key={code}>
                    <span style={{ color: "#94a3b8", marginRight: 8, fontSize: "0.75rem" }}>#{idx + 1}</span>
                    {code}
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
                  <strong>Important:</strong> These recovery keys are generated only once and cannot be recovered if this window is closed without saving them.
                </div>
              </div>

              {error && <div className="associate-error" role="alert">{error}</div>}
              <div className="associate-actions">
                <button
                  type="button"
                  className="associate-primary"
                  onClick={onCreated}
                >
                  I saved the keys — finish setup
                </button>
              </div>
            </section>
          ) : setup ? (
            <form onSubmit={createAccount}>
              <div className="associate-verify-layout">
                <section className="associate-verify-panel">
                  <span className="associate-panel-label"><ShieldCheck size={15} /> Verify authenticator</span>
                  <h3>Enter the current 6-digit code</h3>
                  <p>The account will be created and activated only after this authenticator code is verified.</p>
                  <label htmlFor="sub-admin-otp">Authenticator code</label>
                  <input
                    id="sub-admin-otp"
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
                  <div className="associate-trust"><LockKeyhole size={16} /> No account is saved until 2FA is verified.</div>
                </section>
                <aside className="associate-verify-summary">
                  <span className="associate-summary-icon"><Check size={19} /></span>
                  <strong>Account ready for enrollment</strong>
                  <span>{form.fullName}</span>
                  <small>{form.email} · {department}</small>
                  <button type="button" onClick={() => setStage(2)}>View QR / setup key</button>
                </aside>
              </div>
              {error && <div className="associate-error" role="alert">{error}</div>}
              <div className="associate-actions">
                <button type="button" className="associate-secondary" onClick={() => { setStage(2); setError(""); }} disabled={busy}>Back to QR code</button>
                <button type="submit" className="associate-primary" disabled={busy || verificationCode.length !== 6}>
                  {busy ? "Verifying and creating..." : <>Verify 2FA & create account <ArrowRight size={16} /></>}
                </button>
              </div>
            </form>
          ) : (
            <div className="associate-error" role="alert">Authenticator setup is unavailable. Restart account setup.</div>
          )}
        </div>
      </section>
    </div>
  );
}
