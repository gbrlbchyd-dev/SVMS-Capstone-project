import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useNavigate } from "react-router-dom";
import { useTotpCountdown } from "../../lib/totpTimer";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  Copy,
  Download,
  KeyRound,
  LockKeyhole,
  QrCode as QrCodeIcon,
  ShieldCheck,
  Smartphone,
} from "lucide-react";

type Props = {
  challengeToken: string;
  secret: string;
  otpauthUrl: string;
  username: string;
  role: string;
  department: string;
  completionEndpoint?: string;
  replacementCode?: string;
};

type CompletionResponse = {
  role: string;
  username: string;
  full_name?: string;
  department: string;
  recoveryCodes?: string[];
  error?: string;
};

export default function AuthenticatorEnrollment({
  challengeToken,
  secret,
  otpauthUrl,
  username,
  role,
  department,
  completionEndpoint = "/api/auth/enroll",
  replacementCode,
}: Props) {
  const navigate = useNavigate();
  const [qrCode, setQrCode] = useState("");
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedAllCodes, setCopiedAllCodes] = useState(false);
  const [showManualKey, setShowManualKey] = useState(false);
  const totpSecondsLeft = useTotpCountdown(!recoveryCodes);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(otpauthUrl, { width: 220, margin: 2 })
      .then((dataUrl: string) => {
        if (!cancelled) setQrCode(dataUrl);
      })
      .catch((qrError: unknown) => {
        console.error("Failed to generate authenticator QR code:", qrError);
        if (!cancelled) {
          setError("Could not generate the QR code. You can enter the setup key manually.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [otpauthUrl]);

  const verifyEnrollment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(completionEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeToken, code }),
      });
      const data = await response.json() as CompletionResponse;
      if (!response.ok) throw new Error(data.error || "Could not verify authenticator setup.");
      sessionStorage.setItem("token", "authenticated");
      sessionStorage.setItem("role", data.role || role);
      sessionStorage.setItem("username", data.username || username);
      if (data.full_name) {
        sessionStorage.setItem("fullName", data.full_name);
      }
      sessionStorage.setItem("department", data.department || department);
      setRecoveryCodes(data.recoveryCodes || []);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not verify authenticator setup.");
    } finally {
      setBusy(false);
    }
  };

  const copySecretKey = () => {
    navigator.clipboard.writeText(secret);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  const copyAllRecoveryCodes = () => {
    if (!recoveryCodes || recoveryCodes.length === 0) return;
    const header = `MFMC SVMS - Single-Use Emergency Recovery Keys\nAccount: ${username}\nGenerated: ${new Date().toLocaleDateString()}\n\n`;
    const body = recoveryCodes.map((c, i) => `${i + 1}. ${c}`).join("\n");
    navigator.clipboard.writeText(header + body);
    setCopiedAllCodes(true);
    setTimeout(() => setCopiedAllCodes(false), 2000);
  };

  const downloadRecoveryCodes = () => {
    if (!recoveryCodes || recoveryCodes.length === 0) return;
    const content = [
      "============================================================",
      "MARCELINO FULE MEMORIAL COLLEGE - SVMS SECURITY RECOVERY KEYS",
      "============================================================",
      `Account: ${username}`,
      `Role: ${role}`,
      `Generated on: ${new Date().toLocaleString()}`,
      "",
      "IMPORTANT NOTICE:",
      "- Each recovery key can be used only ONCE if you lose access to your authenticator app.",
      "- Store this file securely or print and place it in a safe location.",
      "- Never share these recovery keys with anyone.",
      "",
      "YOUR RECOVERY KEYS:",
      ...recoveryCodes.map((c, idx) => `  [${idx + 1}]  ${c}`),
      "",
      "============================================================",
    ].join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `mfmc-svms-recovery-keys-${username.replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const finish = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/recovery/ack", { method: "POST" });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not confirm recovery-key storage.");
      const normalizedRole = role.toLowerCase().replace(/[-\s]+/g, "_");
      const subAdmin = normalizedRole === "sub_admin" || normalizedRole === "subadmin";
      const normalizedDepartment = department.toLowerCase();
      const route = !subAdmin
        ? "/dash"
        : normalizedDepartment.includes("elementary")
          ? "/elemdash"
          : normalizedDepartment.includes("junior high")
            ? "/jhdash"
            : normalizedDepartment.includes("senior high")
              ? "/shdash"
              : normalizedDepartment.includes("college")
                ? "/collegedash"
                : "/";
      navigate(route, { replace: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not confirm recovery-key storage.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-shell" style={{ padding: "40px 20px" }}>
      <section
        className="login-card"
        style={{
          maxWidth: "680px",
          padding: "36px 40px",
        }}
      >
        {/* Security Stepper Header */}
        <div className="auth-stepper">
          <div className={`auth-stepper-step ${recoveryCodes ? "completed" : "active"}`}>
            <span className="auth-stepper-badge">
              {recoveryCodes ? <Check size={13} /> : "1"}
            </span>
            <span>Scan Authenticator</span>
          </div>
          <div className="auth-stepper-line" />
          <div className={`auth-stepper-step ${recoveryCodes ? "active" : ""}`}>
            <span className="auth-stepper-badge">2</span>
            <span>Emergency Recovery Keys</span>
          </div>
        </div>

        {/* Title & Account Identification */}
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <div className="auth-icon-bubble">
            {recoveryCodes ? <KeyRound size={22} /> : <ShieldCheck size={22} />}
          </div>
          <h1 className="auth-card-title" style={{ margin: "4px 0" }}>
            {recoveryCodes ? "Save your emergency recovery keys" : "Set up two-factor authentication"}
          </h1>
          <p className="auth-card-subtitle" style={{ margin: "4px 0 12px" }}>
            {recoveryCodes
              ? "Keep these single-use keys in a secure location. They allow access if you lose your phone."
              : "Protect your administrative account with two-step verification using Google Authenticator or Duo."}
          </p>
          <div className="auth-account-pill">
            <Smartphone size={14} />
            <span>Account: <strong>{username}</strong></span>
            <span>·</span>
            <span>Role: <strong>{role === "admin" || role === "super_admin" ? "Super Admin" : "Sub Admin"}</strong></span>
          </div>
        </div>

        {recoveryCodes ? (
          /* Step 2: Recovery Keys Presentation */
          <div style={{ width: "100%" }}>
            {replacementCode && (
              <div className="auth-alert-box warning">
                <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                <div>
                  <strong>Replacement key issued:</strong> Your replacement key is{" "}
                  <code style={{ fontFamily: "var(--font-mono)", fontWeight: 700 }}>{replacementCode}</code>. It replaces only the key you just used; your remaining recovery keys remain valid.
                </div>
              </div>
            )}

            {recoveryCodes.length > 0 ? (
              <>
                <div className="auth-alert-box info">
                  <LockKeyhole size={18} style={{ flexShrink: 0 }} />
                  <div>
                    Each recovery key can be used exactly <strong>once</strong>. If you lose your authenticator app, enter one of these keys to regain access.
                  </div>
                </div>

                <div className="auth-recovery-grid">
                  {recoveryCodes.map((codeItem, index) => (
                    <div className="auth-recovery-pill" key={codeItem}>
                      <span style={{ color: "#94a3b8", marginRight: 8, fontSize: "0.75rem" }}>#{index + 1}</span>
                      {codeItem}
                    </div>
                  ))}
                </div>

                <div className="auth-key-actions">
                  <button
                    type="button"
                    className={`auth-btn-ghost${copiedAllCodes ? " success" : ""}`}
                    onClick={copyAllRecoveryCodes}
                  >
                    {copiedAllCodes ? <Check size={15} /> : <Copy size={15} />}
                    <span>{copiedAllCodes ? "Copied all keys!" : "Copy all keys"}</span>
                  </button>
                  <button
                    type="button"
                    className="auth-btn-ghost"
                    onClick={downloadRecoveryCodes}
                  >
                    <Download size={15} />
                    <span>Download as Text (.txt)</span>
                  </button>
                </div>
              </>
            ) : (
              <p style={{ color: "#64748b", textAlign: "center", fontSize: "0.875rem" }}>
                Your replacement key is shown above. Store it in a safe place before continuing.
              </p>
            )}

            <div className="auth-alert-box warning" style={{ marginTop: 20 }}>
              <AlertTriangle size={18} style={{ flexShrink: 0 }} />
              <div>
                You must confirm you have saved these keys before entering the system. They cannot be retrieved after leaving this page.
              </div>
            </div>

            {error && (
              <div className="auth-alert-box danger" role="alert">
                <AlertTriangle size={18} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              onClick={finish}
              disabled={busy}
              className="login-submit"
              style={{ marginTop: 18 }}
            >
              {busy ? (
                <>
                  <span className="login-spinner" aria-hidden="true" />
                  <span>Confirming...</span>
                </>
              ) : (
                <>
                  <span>I have saved my recovery keys</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        ) : (
          /* Step 1: Scan QR Code & Enter 6-digit Code */
          <form onSubmit={verifyEnrollment} style={{ width: "100%" }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "auto 1fr",
                gap: 24,
                alignItems: "center",
                padding: "20px",
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: "14px",
                marginBottom: 20,
              }}
            >
              <div
                style={{
                  width: 190,
                  height: 190,
                  background: "#ffffff",
                  border: "1px solid #cbd5e1",
                  borderRadius: "12px",
                  display: "grid",
                  placeItems: "center",
                  padding: 8,
                  boxShadow: "0 2px 8px rgba(15, 23, 42, 0.04)",
                }}
              >
                {qrCode ? (
                  <img
                    src={qrCode}
                    alt="Authenticator Setup QR Code"
                    width={174}
                    height={174}
                    style={{ borderRadius: 6 }}
                  />
                ) : (
                  <div style={{ color: "#64748b", fontSize: "0.8125rem", textAlign: "center" }}>
                    Generating QR code...
                  </div>
                )}
              </div>

              <div>
                <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 9999, background: "hsl(154, 45%, 96%)", border: "1px solid hsl(154, 35%, 86%)", color: "hsl(158, 64%, 20%)", fontSize: "0.75rem", fontWeight: 600, marginBottom: 8 }}>
                  <QrCodeIcon size={14} />
                  <span>Scan with Google Authenticator or Duo</span>
                </div>
                <h3 style={{ margin: "4px 0 8px", fontSize: "1rem", color: "#0f172a" }}>
                  Step 1: Scan this QR code
                </h3>
                <p style={{ margin: "0 0 12px", color: "#64748b", fontSize: "0.8125rem", lineHeight: 1.5 }}>
                  Open your mobile authenticator app, tap <strong>"+"</strong>, and point your camera at this code.
                </p>

                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => setShowManualKey(!showManualKey)}
                  style={{ padding: 0, fontSize: "0.8125rem" }}
                >
                  {showManualKey ? "Hide manual key" : "Can't scan? Enter setup key manually"}
                </button>

                {showManualKey && (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <code
                        style={{
                          flex: 1,
                          padding: "8px 10px",
                          background: "#ffffff",
                          border: "1px solid #cbd5e1",
                          borderRadius: 6,
                          fontFamily: "var(--font-mono)",
                          fontSize: "0.8125rem",
                          letterSpacing: "0.06em",
                          color: "hsl(158, 64%, 20%)",
                          fontWeight: 700,
                          overflowWrap: "anywhere",
                        }}
                      >
                        {secret}
                      </code>
                      <button
                        type="button"
                        className={`auth-btn-ghost${copiedKey ? " success" : ""}`}
                        onClick={copySecretKey}
                        style={{ padding: "8px 12px", flexShrink: 0 }}
                      >
                        {copiedKey ? <Check size={14} /> : <Copy size={14} />}
                        <span>{copiedKey ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 6-Digit Verification Input */}
            <div className="auth-field-group">
              <div className="auth-label-row" style={{ marginBottom: 4 }}>
                <label className="auth-label" htmlFor="enrollment-otp-code" style={{ marginBottom: 0 }}>
                  <span>Step 2: Enter the 6-digit code generated by the app <span className="auth-label-required">*</span></span>
                </label>
                <span className={`auth-totp-timer${totpSecondsLeft <= 5 ? " is-expiring" : ""}`}>
                  <Clock size={12} />
                  <span>Refreshes in {totpSecondsLeft}s</span>
                </span>
              </div>
              <div className="auth-input-shell" style={{ maxWidth: 300 }}>
                <div className="auth-input-icon">
                  <LockKeyhole size={17} />
                </div>
                <input
                  id="enrollment-otp-code"
                  type="text"
                  className="auth-input"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  placeholder="000000"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "1.25rem",
                    letterSpacing: "0.2em",
                    fontWeight: 700,
                  }}
                  autoFocus
                />
              </div>
            </div>

            {error && (
              <div className="auth-alert-box danger" role="alert" style={{ marginTop: 12 }}>
                <AlertTriangle size={18} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !qrCode || code.length < 6}
              className="login-submit"
              style={{ marginTop: 18 }}
            >
              {busy ? (
                <>
                  <span className="login-spinner" aria-hidden="true" />
                  <span>Verifying code...</span>
                </>
              ) : (
                <>
                  <span>Verify and save recovery keys</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
