import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { ChangeEvent, DragEvent, FormEvent } from "react";
import logo from "./assets/marcellino.svg";
import { handleFormalNameInput } from "./lib/nameFormat";
import {
  STUDENT_NUMBER_MAX,
  getStudentIdFieldLabel,
  getStudentIdPlaceholder,
  isDepEdDepartment,
  sanitizeStudentNumber,
  validateStudentNumberForDepartment,
} from "./lib/studentNumber";
import UnifiedSelect from "./components/UnifiedSelect";
import { UnifiedDatePicker, UnifiedTimePicker } from "./components/UnifiedDateTimePicker";
import { useHandbookOffenseOptions } from "./lib/handbookOffensesClient";
import NatureOfComplaintSelector from "./components/NatureOfComplaintSelector";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  LockKeyhole,
  LogIn,
  Mail,
  Megaphone,
  Paperclip,
  PhoneCall,
  QrCode,
  RotateCcw,
  Send,
  Shield,
  ShieldCheck,
  Smartphone,
  UploadCloud,
  UserRound,
  Users,
  Wifi,
  X,
} from "lucide-react";
import InitialSuperAdminSetup from "./components/auth/InitialSuperAdminSetup";
import AuthenticatorEnrollment from "./components/auth/AuthenticatorEnrollment";
import EvidencePhoneUploadModal, { type TransferredEvidenceFile } from "./components/EvidencePhoneUploadModal";
import { FloatingPopupToast, type PopupKind } from "./components/PopupSystem";

type EnrollmentFlow = {
  challengeToken: string;
  secret: string;
  otpauthUrl: string;
  username: string;
  role: string;
  department: string;
  completionEndpoint?: string;
  replacementCode?: string;
};

type PasswordRecoveryResult = {
  username: string;
  role: string;
  replacementCode: string;
};

const normalizeAccountType = (role: unknown): "admin" | "sub_admin" | null => {
  const normalizedRole = String(role || "").trim().toLowerCase().replace(/[-\s]+/g, "_");
  if (["sub_admin", "subadmin", "sub_administrator", "subadministrator"].includes(normalizedRole)) {
    return "sub_admin";
  }
  if (["admin", "super_admin", "superadmin", "super_administrator", "superadministrator"].includes(normalizedRole)) {
    return "admin";
  }
  return null;
};

const formatFileSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const downloadReplacementKey = (key: string, username: string) => {
  const content = [
    "============================================================",
    "MARCELINO FULE MEMORIAL COLLEGE - SVMS EMERGENCY REPLACEMENT KEY",
    "============================================================",
    `Account: ${username}`,
    `Generated on: ${new Date().toLocaleString()}`,
    "",
    "IMPORTANT NOTICE:",
    "- This replacement key replaces the single-use recovery key you just used.",
    "- Store this key in a secure location (e.g. password manager or safe).",
    "- It will not be shown again once you leave this page.",
    "",
    `REPLACEMENT KEY: ${key}`,
    "",
    "============================================================",
  ].join("\n");

  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `mfmc-svms-replacement-key-${username.replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const App: React.FC = () => {
  const navigate = useNavigate();

  // ─── Dual-Portal Master State ──────────────────────────────
  const [portalMode, setPortalMode] = useState<"informant" | "authorized">("authorized");
  const [portalSwitchDir, setPortalSwitchDir] = useState<"idle" | "to-informant" | "to-authorized">("idle");
  const portalBodyRef = useRef<HTMLDivElement>(null);

  // ─── Informant Kiosk Form State ────────────────────────────
  const [isConfidential, setIsConfidential] = useState(true);
  const [complainantName, setComplainantName] = useState("");
  const [complainantRole, setComplainantRole] = useState("Student");
  const [contactNumber, setContactNumber] = useState("");
  const [informantEmail, setInformantEmail] = useState("");
  const [complainantDept, setComplainantDept] = useState("College");
  const [informantSection, setInformantSection] = useState("");

  const [respondentName, setRespondentName] = useState("");
  const [respondentStudentNumber, setRespondentStudentNumber] = useState("");
  const [respondentDept, setRespondentDept] = useState("College");
  const [respondentSection, setRespondentSection] = useState("");

  const [incidentDate, setIncidentDate] = useState("");
  const [incidentTime, setIncidentTime] = useState("");
  const [incidentLocation, setIncidentLocation] = useState("");
  const [natureOfComplaint, setNatureOfComplaint] = useState("Bullying / Harassment");
  const {
    commonTitles: commonNatureTitles,
    otherRules: otherNatureRules,
    resolveOffenseTheme,
  } = useHandbookOffenseOptions();
  const [narration, setNarration] = useState("");
  const [additionalRemarks, setAdditionalRemarks] = useState("");
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const [certified, setCertified] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [informantSubmitting, setInformantSubmitting] = useState(false);
  const [informantError, setInformantError] = useState("");
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [portalToast, setPortalToast] = useState<{ kind: PopupKind; title?: string; message: string } | null>(null);

  // Kiosk Confirmation & Privacy Timer
  const [submittedReference, setSubmittedReference] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(12);
  const [copiedRef, setCopiedRef] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ─── Authorized Admin Login State ──────────────────────────
  const isTwoFactorDesignPreview = import.meta.env.DEV
    && new URLSearchParams(window.location.search).get("preview") === "2fa";
  const [loginEmail, setLoginEmail] = useState<string>("");
  const [loginPassword, setLoginPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginRole, setLoginRole] = useState<"admin" | "sub_admin">("admin");
  const [roleSwitchDir, setRoleSwitchDir] = useState<"idle" | "to-sub" | "to-super">("idle");
  const [authTransitionDir, setAuthTransitionDir] = useState<"idle" | "forward" | "back">("idle");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [requiresTwoFactor, setRequiresTwoFactor] = useState(isTwoFactorDesignPreview);
  const [verificationCode, setVerificationCode] = useState("");
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [isPasswordRecoveryMode, setIsPasswordRecoveryMode] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordRecoveryResult, setPasswordRecoveryResult] = useState<PasswordRecoveryResult | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [enrollmentFlow, setEnrollmentFlow] = useState<EnrollmentFlow | null>(null);
  const [bootstrapRequired, setBootstrapRequired] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/bootstrap-status", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as { required?: boolean; error?: string };
        if (!response.ok) throw new Error(data.error || "Could not check initial account setup.");
        if (!cancelled) setBootstrapRequired(Boolean(data.required));
      })
      .catch((statusError: unknown) => {
        console.error("Could not check initial account setup:", statusError);
        if (!cancelled) {
          setBootstrapRequired(false);
          setErrorMessage("Could not verify system setup. Refresh the page or contact the system administrator.");
        }
      });
    return () => { cancelled = true; };
  }, []);

  // Kiosk 12-second countdown effect
  useEffect(() => {
    if (!submittedReference) return;
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          resetInformantForm();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [submittedReference]);

  const resetInformantForm = () => {
    setSubmittedReference(null);
    setIsConfidential(true);
    setComplainantName("");
    setComplainantRole("Student");
    setContactNumber("");
    setInformantEmail("");
    setComplainantDept("College");
    setInformantSection("");
    setRespondentName("");
    setRespondentStudentNumber("");
    setRespondentDept("College");
    setRespondentSection("");
    setIncidentDate("");
    setIncidentTime("");
    setIncidentLocation("");
    setNatureOfComplaint("Bullying / Harassment");
    setNarration("");
    setAdditionalRemarks("");
    setEvidenceFiles([]);
    setCertified(false);
    setInformantError("");
    setCountdown(12);
  };

  const handleFileDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      addFiles(Array.from(e.target.files));
    }
  };

  const reportInformantIssue = (msg: string) => {
    setInformantError(msg);
    setPortalToast({
      kind: "warning",
      title: "Check Report Details",
      message: msg,
    });
  };

  const addFiles = (newFiles: File[]) => {
    const validFiles = newFiles.filter((file) => {
      if (file.size > 10 * 1024 * 1024) {
        reportInformantIssue(`File "${file.name}" exceeds the 10 MB limit.`);
        return false;
      }
      return true;
    });
    setEvidenceFiles((prev) => [...prev, ...validFiles].slice(0, 5));
  };

  const handlePhoneEvidencesAttached = (files: TransferredEvidenceFile[]) => {
    if (!files || files.length === 0) return;
    setEvidenceFiles((prev) => [...prev, ...files].slice(0, 5));
    setPortalToast({
      kind: "success",
      title: files.length === 1 ? "Evidence Attached" : "Multiple Evidences Attached",
      message:
        files.length === 1
          ? `Synced "${files[0].name}" from mobile device.`
          : `Synced ${files.length} evidence files from mobile device.`,
    });
  };

  const removeFile = (index: number) => {
    setEvidenceFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleInformantSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setInformantError("");

    if (!respondentName.trim()) {
      reportInformantIssue("Please provide the full name of the student or respondent involved.");
      return;
    }
    if (!incidentDate) {
      reportInformantIssue("Please select the date of the incident.");
      return;
    }
    if (!narration.trim()) {
      reportInformantIssue("Please provide an incident narration explaining what happened.");
      return;
    }
    if (!certified) {
      reportInformantIssue("Please check the certification box to confirm the accuracy of your report.");
      return;
    }
    if (contactNumber.trim() && !/^09\d{9}$/.test(contactNumber.trim())) {
      reportInformantIssue("Contact number must be 11 digits starting with 09.");
      return;
    }
    if (informantEmail.trim() && !/^[^\s@]+@gmail\.com$/.test(informantEmail.trim())) {
      reportInformantIssue("Contact email must be a valid @gmail.com address.");
      return;
    }
    if (respondentStudentNumber.trim()) {
      const respIdErr = validateStudentNumberForDepartment(respondentStudentNumber, respondentDept);
      if (respIdErr) {
        reportInformantIssue(respIdErr);
        return;
      }
    }

    setInformantSubmitting(true);
    try {
      const formData = new FormData();
      const payload = {
        complainant_name: isConfidential ? "Anonymous Informant" : (complainantName.trim() || "Anonymous Informant"),
        complainant_role: isConfidential ? "Confidential Informant" : (complainantRole || "Student"),
        complainant_contact: isConfidential ? "" : contactNumber.trim(),
        complainant_email: isConfidential ? "" : informantEmail.trim(),
        complainant_department: complainantDept,
        complainant_section: informantSection.trim(),
        is_affected_person: 1,
        violation_type: natureOfComplaint || "Unspecified",
        complaint_details: narration.trim(),
        date_of_incident: incidentDate,
        incident_time: incidentTime || "",
        incident_location: incidentLocation.trim(),
        additional_remarks: isConfidential
          ? `[CONFIDENTIAL KIOSK SUBMISSION] ${additionalRemarks.trim()}`.trim()
          : additionalRemarks.trim(),
        respondents: [
          {
            name: respondentName.trim(),
            student_number: isDepEdDepartment(respondentDept)
              ? respondentStudentNumber.replace(/\D/g, "").slice(0, STUDENT_NUMBER_MAX)
              : sanitizeStudentNumber(respondentStudentNumber),
            department: respondentDept || "",
            section: respondentSection.trim(),
          },
        ],
        encoded_by: "Public Kiosk Intake",
      };

      formData.append("data", JSON.stringify(payload));
      for (const file of evidenceFiles) {
        formData.append("evidence", file);
      }

      const response = await fetch("/api/complaints", {
        method: "POST",
        body: formData,
      });

      const data = await response.json() as { complaint_id?: number; error?: string };
      if (!response.ok) {
        throw new Error(data.error || "Failed to submit incident report.");
      }

      const refCode = `REF-${new Date().getFullYear()}-${String(data.complaint_id || Math.floor(1000 + Math.random() * 9000)).padStart(4, "0")}`;
      setSubmittedReference(refCode);
      setCountdown(12);
      setPortalToast({
        kind: "success",
        title: "Report Sealed",
        message: `Incident reference ${refCode} transmitted confidentially.`,
      });
    } catch (err: unknown) {
      console.error("Informant submission error:", err);
      const errMsg = err instanceof Error ? err.message : "Failed to submit report. Please check your connection.";
      setInformantError(errMsg);
      setPortalToast({
        kind: "error",
        title: "Submission Blocked",
        message: errMsg,
      });
    } finally {
      setInformantSubmitting(false);
    }
  };

  const normalizeDepartment = (value: string) =>
    (value || "").toString().trim().toLowerCase().replace(/\s+/g, " ");

  const getDashboardRoute = (department: string, role: string) => {
    const normalizedRole = role.trim().toLowerCase().replace(/[-\s]+/g, "_");
    if (!["sub_admin", "subadmin"].includes(normalizedRole)) return "/dash";

    const dept = normalizeDepartment(department);
    if (dept.includes("elementary")) return "/elemdash";
    if (dept.includes("junior high")) return "/jhdash";
    if (dept.includes("senior high")) return "/shdash";
    if (dept.includes("college")) return "/collegedash";

    return "/dash";
  };

  const navigateWithTransition = (path: string) => {
    const documentWithViewTransition = document as Document & {
      startViewTransition?: (update: () => void) => void;
    };

    if (documentWithViewTransition.startViewTransition) {
      documentWithViewTransition.startViewTransition(() => navigate(path));
      return;
    }
    navigate(path);
  };

  const handleLoginSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isTwoFactorDesignPreview) return;
    setErrorMessage("");
    setIsSubmitting(true);
    sessionStorage.clear();
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    localStorage.removeItem("department");
    localStorage.removeItem("username");

    try {
      if (isPasswordRecoveryMode) {
        if (newPassword.length < 8) {
          setErrorMessage("Use a new password with at least 8 characters.");
          return;
        }
        if (newPassword !== confirmNewPassword) {
          setErrorMessage("The new password and confirmation do not match.");
          return;
        }
        const response = await fetch("/api/auth/password-recover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: loginEmail, recoveryCode: verificationCode, newPassword }),
        });
        const data = await response.json() as PasswordRecoveryResult & { error?: string };
        if (!response.ok) {
          setErrorMessage(data.error || "Could not reset the account password.");
          return;
        }
        setAuthTransitionDir("forward");
        setPasswordRecoveryResult(data);
        setLoginEmail(data.username);
        setLoginPassword("");
        return;
      }

      const endpoint = !requiresTwoFactor
        ? "/api/login"
        : isRecoveryMode
          ? "/api/auth/recover"
          : "/api/login/verify-2fa";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          requiresTwoFactor
            ? isRecoveryMode
              ? { email: loginEmail, password: loginPassword, recoveryCode: verificationCode }
              : { email: loginEmail, password: loginPassword, code: verificationCode }
            : { email: loginEmail, password: loginPassword },
        ),
      });

      if (!response.ok) {
        setErrorMessage(
          response.status === 401
            ? requiresTwoFactor
              ? "That authenticator code is invalid or expired. Check the code and try again."
              : "That email or password doesn't look right. Please try again."
            : "We couldn't log you in right now. Please try again in a moment."
        );
        return;
      }

      const data = await response.json() as {
        role?: string;
        username?: string;
        full_name?: string;
        email?: string;
        department?: string;
        requiresEnrollment?: boolean;
        requiresTwoFactor?: boolean;
        challengeToken?: string;
        replacementCode?: string;
        secret?: string;
        otpauthUrl?: string;
      };
      const actualLoginRole = normalizeAccountType(data.role);
      if (!actualLoginRole) {
        setErrorMessage("We couldn't verify this account type. Please try again or contact the system administrator.");
        return;
      }
      if (actualLoginRole !== loginRole) {
        const actualRoleLabel = actualLoginRole === "sub_admin" ? "Sub Admin" : "Super Admin";
        const selectedRoleLabel = loginRole === "sub_admin" ? "Sub Admin" : "Super Admin";
        setErrorMessage(
          `This account belongs to ${actualRoleLabel}, but ${selectedRoleLabel} was selected. Select ${actualRoleLabel} and try again.`,
        );
        return;
      }

      if (data.requiresEnrollment) {
        if (!data.challengeToken || !data.secret || !data.otpauthUrl || !data.username) {
          setErrorMessage("The authenticator setup could not be started. Please try again.");
          return;
        }
        setEnrollmentFlow({
          challengeToken: data.challengeToken,
          secret: data.secret,
          otpauthUrl: data.otpauthUrl,
          username: data.username,
          role: data.role || (actualLoginRole === "sub_admin" ? "sub_admin" : "super_admin"),
          department: data.department || "",
        });
        return;
      }
      if (data.challengeToken && data.replacementCode) {
        if (!data.secret || !data.otpauthUrl) {
          setErrorMessage("The authenticator recovery could not be started. Please try again.");
          return;
        }
        setEnrollmentFlow({
          challengeToken: data.challengeToken,
          secret: data.secret,
          otpauthUrl: data.otpauthUrl,
          username: data.username || loginEmail,
          role: data.role || (loginRole === "admin" ? "super_admin" : "sub_admin"),
          department: data.department || "",
          completionEndpoint: "/api/auth/recovery/complete",
          replacementCode: data.replacementCode,
        });
        return;
      }
      if (data.requiresTwoFactor) {
        setAuthTransitionDir("forward");
        setRequiresTwoFactor(true);
        setVerificationCode("");
        return;
      }
      setRequiresTwoFactor(false);
      sessionStorage.setItem("token", "authenticated");
      sessionStorage.setItem("role", data.role || "");
      sessionStorage.setItem("username", data.username || data.email || loginEmail.trim());
      if (data.full_name) {
        sessionStorage.setItem("fullName", data.full_name);
      } else {
        sessionStorage.removeItem("fullName");
      }
      sessionStorage.setItem("department", data.department || "");
      sessionStorage.removeItem("svms_sidebar_expanded");

      const dept = (data.department || "").toString();
      const role = (data.role || "").toString().trim().toLowerCase();
      setIsLoggingIn(true);
      setTimeout(() => {
        navigateWithTransition(getDashboardRoute(dept, role));
      }, 160);
    } catch (error) {
      console.error("Error during login:", error);
      setErrorMessage("Something went wrong. Please check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (bootstrapRequired === null) {
    return (
      <div className="login-shell" style={{ color: "hsl(158, 64%, 20%)", fontWeight: 600 }}>
        Checking secure system setup...
      </div>
    );
  }
  if (bootstrapRequired) {
    return <InitialSuperAdminSetup onComplete={() => setBootstrapRequired(false)} />;
  }
  if (enrollmentFlow) {
    return <AuthenticatorEnrollment {...enrollmentFlow} />;
  }

  const startPasswordRecovery = () => {
    setRoleSwitchDir("idle");
    setAuthTransitionDir("forward");
    setRequiresTwoFactor(false);
    setIsRecoveryMode(false);
    setIsPasswordRecoveryMode(true);
    setVerificationCode("");
    setNewPassword("");
    setConfirmNewPassword("");
    setPasswordRecoveryResult(null);
    setErrorMessage("");
  };

  const returnToSignIn = () => {
    setRoleSwitchDir("idle");
    setAuthTransitionDir("back");
    setRequiresTwoFactor(false);
    setIsRecoveryMode(false);
    setIsPasswordRecoveryMode(false);
    setVerificationCode("");
    setNewPassword("");
    setConfirmNewPassword("");
    setPasswordRecoveryResult(null);
    setLoginPassword("");
    setErrorMessage("");
    if (passwordRecoveryResult?.role === "sub_admin") setLoginRole("sub_admin");
    if (passwordRecoveryResult?.role === "super_admin") setLoginRole("admin");
  };

  const authFlowViewKey = passwordRecoveryResult
    ? "recovery-complete"
    : isPasswordRecoveryMode
      ? "forgot-password"
      : isRecoveryMode
        ? "totp-recovery"
        : requiresTwoFactor
          ? "totp-verify"
          : "credentials";
  const authFlowAnimClass =
    authTransitionDir === "forward"
      ? "is-flow-forward"
      : authTransitionDir === "back"
        ? "is-flow-back"
        : "";

  return (
    <>
      {errorMessage && (
        <div
          className="login-dialog-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setErrorMessage("");
          }}
        >
          <div className="login-dialog" role="alertdialog" aria-modal="true" aria-labelledby="login-dialog-title">
            <div className="login-dialog-icon" aria-hidden="true">
              <AlertCircle size={24} strokeWidth={2.1} />
            </div>
            <h2 id="login-dialog-title">Login unsuccessful</h2>
            <p>{errorMessage}</p>
            <button type="button" onClick={() => setErrorMessage("")}>Try again</button>
          </div>
        </div>
      )}

      {portalToast && (
        <FloatingPopupToast
          kind={portalToast.kind}
          title={portalToast.title}
          message={portalToast.message}
          onDismiss={() => setPortalToast(null)}
        />
      )}

      <div className={`login-split-layout ${isLoggingIn ? "is-authenticating" : ""}`}>
        <div className="login-union-card">
          {/* ── LEFT HERO PANE: INSTITUTIONAL SHOWCASE (DARK PRESTIGE EMERALD) ── */}
          <aside className="login-showcase-pane" aria-label="Institutional showcase and campus welfare">
          <div className="login-showcase-content">
            
            {/* Centerpiece: Emphasized Official School Crest & Institutional Identity */}
            <div className="showcase-centerpiece">
              <div className="showcase-logo-badge">
                <img
                  src={logo}
                  alt="Marcelino Fule Memorial College Official Crest"
                />
              </div>

              <div className="showcase-identity">
                <span className="showcase-est-tag">ESTABLISHED 1946 · ALAMINOS, LAGUNA</span>
                <h1 className="showcase-school-title">MARCELINO FULE MEMORIAL COLLEGE</h1>
                <div className="showcase-system-badge">
                  <ShieldCheck size={14} />
                  <span>STANDALONE STUDENT VIOLATION MONITORING SYSTEM</span>
                </div>
                <p className="showcase-tagline">
                  Guiding Character · Upholding Integrity · Restorative Discipline
                </p>
              </div>

              {/* Minimalist Essential Highlights */}
              <div className="showcase-essential-pills">
                <div className="showcase-pill-badge">
                  <Users size={15} />
                  <span>Role-Based Access Control</span>
                </div>
                <div className="showcase-pill-badge">
                  <FileText size={15} />
                  <span>RA 10173 & DepEd Compliant</span>
                </div>
                <div className="showcase-pill-badge">
                  <KeyRound size={15} />
                  <span>Two-Factor Authentication</span>
                </div>
              </div>
            </div>

            {/* Bottom Streamlined Essentials: Campus Support & Live Beacon */}
            <div className="showcase-footer">
              <div className="showcase-hotlines-box">
                <div className="hotlines-header">
                  <PhoneCall size={12} />
                  <span>CAMPUS SUPPORT DIRECTORY</span>
                </div>
                <div className="hotlines-grid">
                  <div className="hotline-item">
                    <span className="hotline-label">Guidance Office</span>
                    <span className="hotline-value">Loc. 104</span>
                  </div>
                  <div className="hotline-item">
                    <span className="hotline-label">Prefect of Discipline</span>
                    <span className="hotline-value">Loc. 108</span>
                  </div>
                  <div className="hotline-item">
                    <span className="hotline-label">Campus Security</span>
                    <span className="hotline-value">Loc. 111 (24/7)</span>
                  </div>
                </div>
              </div>

              <div className="showcase-diagnostics-bar">
                <div className="diag-live-status">
                  <span className="diag-pulse-dot" />
                  <span className="diag-status-text">Campus Intranet: Operational</span>
                </div>
                <div className="diag-chips">
                  <span className="diag-chip"><Lock size={12} /> Local Subnet</span>
                  <span className="diag-chip academic-year">A.Y. 2026–2027</span>
                </div>
              </div>
            </div>

          </div>
        </aside>

        {/* ── RIGHT PANE: FULL-HEIGHT FUNCTIONAL ACCESS GATEWAY ── */}
        <main className="login-gateway-pane" aria-label="Portal access gateway">
          <div className="login-gateway-container">
            <div className={`portal-gateway-card ${portalMode === "informant" ? "is-kiosk-wide" : ""}`}>
              {/* Top Gateway Header Bar */}
              <header className="portal-header">
                {/* Mobile-only brand badge (visible when left pane stacks) */}
                <div className="mobile-brand-header">
                  <img src={logo} alt="MFMC Logo" className="mobile-brand-logo" />
                  <div>
                    <div className="mobile-brand-name">MFMC · SVMS</div>
                    <div className="mobile-brand-sub">Guidance &amp; Disciplinary Portal</div>
                  </div>
                </div>

                <div className="portal-header-bar">
                  <div className="portal-mode-toggle" role="tablist" aria-label="Portal access mode">
                    <span
                      className={`portal-mode-thumb ${portalMode === "informant" ? "is-informant" : "is-authorized"}`}
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      role="tab"
                      aria-selected={portalMode === "authorized"}
                      className={`portal-mode-btn${portalMode === "authorized" ? " active" : ""}`}
                      onClick={() => {
                        if (portalMode !== "authorized") {
                          setAuthTransitionDir("idle");
                          setRoleSwitchDir("idle");
                          setPortalSwitchDir("to-authorized");
                          setPortalMode("authorized");
                          if (portalBodyRef.current) portalBodyRef.current.scrollTop = 0;
                        }
                        setInformantError("");
                      }}
                    >
                      <Lock size={15} />
                      <span>Authorized Personnel</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={portalMode === "informant"}
                      className={`portal-mode-btn${portalMode === "informant" ? " active" : ""}`}
                      onClick={() => {
                        if (portalMode !== "informant") {
                          setAuthTransitionDir("idle");
                          setRoleSwitchDir("idle");
                          setPortalSwitchDir("to-informant");
                          setPortalMode("informant");
                          if (portalBodyRef.current) portalBodyRef.current.scrollTop = 0;
                        }
                        setErrorMessage("");
                      }}
                    >
                      <Megaphone size={15} />
                      <span>Report Incident</span>
                    </button>
                  </div>
                </div>
              </header>

              <div className="portal-body" ref={portalBodyRef}>
                <div className={`portal-body-inner ${portalMode === "informant" ? "is-kiosk-wide" : ""}`}>
            {/* ══════════════════════════════════════════════════════════════════
                MODE A: PUBLIC INFORMANT INTAKE (KIOSK MODE)
               ══════════════════════════════════════════════════════════════════ */}
            {portalMode === "informant" && (
              <div
                key="portal-informant"
                className={`portal-mode-panel gateway-form-surface is-kiosk-surface ${portalSwitchDir === "to-informant" ? "is-slide-from-right" : ""}`}
              >
              {submittedReference ? (
                /* Submission Confirmation & 12-Second Kiosk Privacy Auto-Reset */
                <div className="kiosk-confirmation-card">
                  <div className="kiosk-check-icon">
                    <CheckCircle2 size={36} />
                  </div>
                  <h2 style={{ fontSize: "1.375rem", fontWeight: 700, color: "#0f172a", margin: "4px 0 8px" }}>
                    Incident Report Submitted Successfully
                  </h2>
                  <p style={{ color: "#475569", fontSize: "0.875rem", lineHeight: 1.55, maxWidth: 520, margin: "0 auto" }}>
                    Your report has been securely transmitted to the Guidance and Counseling Office for confidential investigation.
                  </p>

                  <div className="kiosk-reference-box">
                    <span style={{ fontSize: "0.75rem", color: "#64748b", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                      Incident Reference Code
                    </span>
                    <div className="kiosk-ref-num">{submittedReference}</div>
                    <button
                      type="button"
                      className={`auth-btn-ghost${copiedRef ? " success" : ""}`}
                      style={{ marginTop: 8 }}
                      onClick={() => {
                        navigator.clipboard.writeText(submittedReference);
                        setCopiedRef(true);
                        setPortalToast({
                          kind: "success",
                          title: "Copied",
                          message: `Reference code ${submittedReference} copied to clipboard.`,
                        });
                        setTimeout(() => setCopiedRef(false), 2000);
                      }}
                    >
                      {copiedRef ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copiedRef ? "Copied code!" : "Copy reference code"}</span>
                    </button>
                  </div>

                  <div className="auth-alert-box info" style={{ maxWidth: 480, margin: "16px auto", textAlign: "left" }}>
                    <Shield size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div style={{ fontSize: "0.8125rem", color: "#0f766e" }}>
                      <strong>Strict Confidentiality Guaranteed:</strong> Your report is protected under MFMC student safety protocols. Only authorized guidance counselors have access to this case file.
                    </div>
                  </div>

                  {/* Kiosk Auto-Reset Timer */}
                  <div className="kiosk-timer-card">
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, color: "#64748b", fontSize: "0.8125rem", fontWeight: 600 }}>
                      <Clock size={15} />
                      <span>Kiosk Privacy Auto-Reset: Clearing screen in <strong>{countdown}s</strong></span>
                    </div>
                    <div className="kiosk-progress-container">
                      <div
                        className="kiosk-progress-bar"
                        style={{ width: `${(countdown / 12) * 100}%` }}
                      />
                    </div>
                    <p style={{ fontSize: "0.75rem", color: "#94a3b8", margin: "4px 0 12px" }}>
                      Shared workstation security: Resetting automatically to protect informant privacy.
                    </p>
                    <button
                      type="button"
                      className="login-submit"
                      style={{ maxWidth: 260, margin: "0 auto" }}
                      onClick={resetInformantForm}
                    >
                      <RotateCcw size={15} />
                      <span>Done / Clear Form Immediately</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Informant Incident Submission Form */
                <form onSubmit={handleInformantSubmit} noValidate>
                  <div className="gateway-form-head">
                    <div className="gateway-step-pill">
                      <Shield size={12} aria-hidden="true" />
                      <span>Confidential Kiosk Intake · Zero-Account Submission</span>
                    </div>
                    <h2 className="auth-card-title">
                      File a Confidential Incident Report
                    </h2>
                    <p className="auth-card-subtitle">
                      For students, faculty, or witnesses to report campus misconduct safely and securely without creating an account.
                    </p>
                  </div>

                  {/* Section 1: Informant Identity & Confidentiality */}
                  <div className="informant-section">
                    <div className="informant-section-header">
                      <UserRound size={16} />
                      <span>Informant / Reporting Party</span>
                    </div>

                    <label className="confidential-card">
                      <input
                        type="checkbox"
                        checked={isConfidential}
                        onChange={(e) => setIsConfidential(e.target.checked)}
                      />
                      <div>
                        <strong style={{ fontSize: "0.8125rem", color: "#0f766e", display: "block" }}>
                          Submit Report with Confidentiality (Recommended)
                        </strong>
                        <span style={{ fontSize: "0.75rem", color: "#64748b" }}>
                          Your name will not be attached to the incident record. Your report remains completely anonymous to unauthorized parties.
                        </span>
                      </div>
                    </label>

                    {!isConfidential && (
                      <>
                        <div className="informant-grid-2" style={{ marginBottom: 12 }}>
                          <div>
                            <label className="auth-label" htmlFor="informant-name">
                              <span>Full Name <span className="auth-label-required">*</span></span>
                            </label>
                            <div className="auth-input-shell" style={{ marginTop: 4 }}>
                              <input
                                id="informant-name"
                                type="text"
                                className="auth-input"
                                placeholder="Your full name"
                                value={complainantName}
                                onChange={(e) => handleFormalNameInput(e.target, setComplainantName)}
                              />
                            </div>
                          </div>

                          <div>
                            <label className="auth-label" htmlFor="informant-role">
                              <span>Your Role / Relation</span>
                            </label>
                            <UnifiedSelect
                              id="informant-role"
                              className="informant-select"
                              style={{ marginTop: 4 }}
                              value={complainantRole}
                              onChange={(e) => setComplainantRole(e.target.value)}
                            >
                              <option>Student</option>
                              <option>Faculty Member</option>
                              <option>Staff</option>
                              <option>Parent / Guardian</option>
                              <option>Witness / Informant</option>
                              <option>Other</option>
                            </UnifiedSelect>
                          </div>
                        </div>

                        <div className="informant-grid-2" style={{ marginBottom: 12 }}>
                          <div>
                            <label className="auth-label" htmlFor="informant-contact">
                              <span>Contact Number</span>
                            </label>
                            <div className="auth-input-shell" style={{ marginTop: 4 }}>
                              <input
                                id="informant-contact"
                                type="text"
                                className="auth-input"
                                placeholder="09XXXXXXXXX"
                                maxLength={11}
                                value={contactNumber}
                                onChange={(e) => setContactNumber(e.target.value.replace(/\D/g, ""))}
                              />
                            </div>
                          </div>

                          <div>
                            <label className="auth-label" htmlFor="informant-email">
                              <span>Email Address</span>
                            </label>
                            <div className="auth-input-shell" style={{ marginTop: 4 }}>
                              <input
                                id="informant-email"
                                type="email"
                                className="auth-input"
                                placeholder="yourname@gmail.com"
                                value={informantEmail}
                                onChange={(e) => setInformantEmail(e.target.value)}
                              />
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="auth-label" htmlFor="informant-dept">
                            <span>Your Department</span>
                          </label>
                          <UnifiedSelect
                            id="informant-dept"
                            className="informant-select"
                            style={{ marginTop: 4 }}
                            value={complainantDept}
                            onChange={(e) => setComplainantDept(e.target.value)}
                          >
                            <option>Elementary</option>
                            <option>Junior High</option>
                            <option>Senior High</option>
                            <option>College</option>
                          </UnifiedSelect>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Section 2: Respondent / Accused Information */}
                  <div className="informant-section">
                    <div className="informant-section-header respondent">
                      <Users size={16} />
                      <span>Respondent Information (Person/Student Involved)</span>
                    </div>

                    <div className="informant-grid-2" style={{ marginBottom: 12 }}>
                      <div>
                        <label className="auth-label" htmlFor="respondent-name">
                          <span>Respondent Name <span className="auth-label-required">*</span></span>
                        </label>
                        <div className="auth-input-shell" style={{ marginTop: 4 }}>
                          <input
                            id="respondent-name"
                            type="text"
                            className="auth-input"
                            placeholder="Full name of student involved"
                            value={respondentName}
                            onChange={(e) => handleFormalNameInput(e.target, setRespondentName)}
                            required
                          />
                        </div>
                      </div>

                      <div>
                        <label className="auth-label" htmlFor="respondent-dept">
                          <span>Department / Level <span className="auth-label-required">*</span></span>
                        </label>
                        <UnifiedSelect
                          id="respondent-dept"
                          className="informant-select"
                          style={{ marginTop: 4 }}
                          value={respondentDept}
                          onChange={(e) => setRespondentDept(e.target.value)}
                          required
                        >
                          <option>College</option>
                          <option>Senior High</option>
                          <option>Junior High</option>
                          <option>Elementary</option>
                        </UnifiedSelect>
                      </div>
                    </div>

                    <div className="informant-grid-2">
                      <div>
                        <label className="auth-label" htmlFor="respondent-num">
                          <span>{getStudentIdFieldLabel(respondentDept)} (if known)</span>
                        </label>
                        <div className="auth-input-shell" style={{ marginTop: 4 }}>
                          <input
                            id="respondent-num"
                            type="text"
                            inputMode={isDepEdDepartment(respondentDept) ? "numeric" : "text"}
                            maxLength={STUDENT_NUMBER_MAX}
                            className="auth-input"
                            placeholder={getStudentIdPlaceholder(respondentDept)}
                            value={respondentStudentNumber}
                            onChange={(e) =>
                              setRespondentStudentNumber(
                                isDepEdDepartment(respondentDept)
                                  ? e.target.value.replace(/\D/g, "").slice(0, STUDENT_NUMBER_MAX)
                                  : sanitizeStudentNumber(e.target.value),
                              )
                            }
                          />
                        </div>
                      </div>

                      <div>
                        <label className="auth-label" htmlFor="respondent-sec">
                          <span>Section / Program (if known)</span>
                        </label>
                        <div className="auth-input-shell" style={{ marginTop: 4 }}>
                          <input
                            id="respondent-sec"
                            type="text"
                            className="auth-input"
                            placeholder="e.g. BSIT-3A or Grade 10-A"
                            value={respondentSection}
                            onChange={(e) => setRespondentSection(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Section 3: Incident Details */}
                  <div className="informant-section">
                    <div className="informant-section-header incident">
                      <FileText size={16} />
                      <span>Incident Details</span>
                    </div>

                    <div className="informant-grid-2" style={{ marginBottom: 12 }}>
                      <div>
                        <label className="auth-label" htmlFor="incident-date">
                          <span>Date of Incident <span className="auth-label-required">*</span></span>
                        </label>
                        <div style={{ marginTop: 4 }}>
                          <UnifiedDatePicker
                            id="incident-date"
                            value={incidentDate}
                            onChange={(e) => setIncidentDate(e.target.value)}
                            required
                          />
                        </div>
                      </div>

                      <div>
                        <label className="auth-label" htmlFor="incident-time">
                          <span>Time of Incident</span>
                        </label>
                        <div style={{ marginTop: 4 }}>
                          <UnifiedTimePicker
                            id="incident-time"
                            value={incidentTime}
                            onChange={(e) => setIncidentTime(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>

                    <div style={{ marginBottom: 12 }}>
                      <label className="auth-label" htmlFor="incident-loc">
                        <span>Location / Place</span>
                      </label>
                      <UnifiedSelect
                        id="incident-loc"
                        className="informant-select"
                        style={{ marginTop: 4 }}
                        value={incidentLocation}
                        onChange={(e) => setIncidentLocation(e.target.value)}
                      >
                        <option value="">Select location</option>
                        <option>Classroom / Laboratory</option>
                        <option>Hallway / Corridor</option>
                        <option>Canteen / Cafeteria</option>
                        <option>Gymnasium / Sports Ground</option>
                        <option>Restroom / Comfort Room</option>
                        <option>Library / Study Area</option>
                        <option>School Gate / Perimeter</option>
                        <option>Online / Social Media</option>
                        <option>Off Campus</option>
                        <option>Other Location</option>
                      </UnifiedSelect>
                    </div>

                    <div style={{ marginBottom: 12 }}>
                      <label className="auth-label" htmlFor="complaint-category">
                        <span>Nature of Misconduct / Violation Category <span className="auth-label-required">*</span></span>
                      </label>
                      <NatureOfComplaintSelector
                        mode="single"
                        selectId="complaint-category"
                        selectClassName="informant-select"
                        commonTitles={commonNatureTitles}
                        otherRules={otherNatureRules}
                        resolveOffenseTheme={resolveOffenseTheme}
                        selectedValue={natureOfComplaint}
                        onChangeValue={setNatureOfComplaint}
                        required
                      />
                    </div>

                    <div style={{ marginBottom: 12 }}>
                      <label className="auth-label" htmlFor="incident-narration">
                        <span>Detailed Narration of Incident <span className="auth-label-required">*</span></span>
                      </label>
                      <textarea
                        id="incident-narration"
                        className="informant-textarea"
                        style={{ marginTop: 4, minHeight: 110 }}
                        placeholder="Provide an objective description of the incident: what took place, who was involved, where it occurred, any witnesses present, and what immediate action was taken."
                        value={narration}
                        onChange={(e) => setNarration(e.target.value)}
                        required
                      />
                    </div>

                    <div>
                      <label className="auth-label" htmlFor="additional-remarks">
                        <span>Additional Remarks / Context (Optional)</span>
                      </label>
                      <textarea
                        id="additional-remarks"
                        className="informant-textarea"
                        style={{ marginTop: 4, minHeight: 64 }}
                        placeholder="Any additional notes or urgent concerns for the reviewing guidance counselor..."
                        value={additionalRemarks}
                        onChange={(e) => setAdditionalRemarks(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Section 4: Supporting Evidence Upload & P2P Ingestion */}
                  <div className="informant-section">
                    <div className="informant-section-header">
                      <Paperclip size={16} />
                      <span>Supporting Evidence Attachments (Optional)</span>
                    </div>

                    {/* Dedicated P2P Wi-Fi Transfer Card */}
                    <div className="p2p-kiosk-banner">
                      <div className="p2p-kiosk-icon-box">
                        <Smartphone size={24} style={{ color: "#065f46" }} />
                        <span className="p2p-live-beacon" />
                      </div>
                      <div className="p2p-kiosk-body">
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                          <span style={{ fontWeight: 700, fontSize: "0.875rem", color: "#064e3b" }}>
                            Peer-to-Peer (P2P) Phone Transfer
                          </span>
                          <span className="p2p-chip-tag">
                            <Wifi size={11} /> Direct Offline Wi-Fi
                          </span>
                        </div>
                        <p style={{ margin: "3px 0 0", fontSize: "0.78rem", color: "#047857", lineHeight: "1.4" }}>
                          Have photos, incident videos, or documents on your smartphone? Scan a dynamic QR code to stream files straight to this kiosk without cloud storage or mobile data.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="p2p-kiosk-btn"
                        onClick={() => setPhoneModalOpen(true)}
                      >
                        <QrCode size={15} />
                        <span>Scan QR from Phone</span>
                      </button>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "10px", margin: "14px 0 10px" }}>
                      <div style={{ height: "1px", background: "#e2e8f0", flex: 1 }} />
                      <span style={{ fontSize: "0.72rem", color: "#94a3b8", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                        or upload files from this computer
                      </span>
                      <div style={{ height: "1px", background: "#e2e8f0", flex: 1 }} />
                    </div>

                    <div
                      className={`informant-dropzone${dragActive ? " drag-active" : ""}`}
                      onDragEnter={() => setDragActive(true)}
                      onDragLeave={() => setDragActive(false)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={handleFileDrop}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <UploadCloud size={30} style={{ color: "#0f766e", margin: "0 auto 6px" }} />
                      <p style={{ margin: 0, fontSize: "0.8125rem", color: "#334155" }}>
                        Drag & drop evidence files here or <span style={{ color: "#0f766e", fontWeight: 600, textDecoration: "underline" }}>browse files</span>
                      </p>
                      <span style={{ fontSize: "0.72rem", color: "#94a3b8", display: "block", marginTop: 4 }}>
                        Photos, screenshots, documents · Max 10 MB each (JPG, PNG, PDF) · Up to 5 files
                      </span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,application/pdf"
                        style={{ display: "none" }}
                        onChange={handleFileInputChange}
                      />
                    </div>

                    {evidenceFiles.length > 0 && (
                      <div className="informant-file-list">
                        {evidenceFiles.map((file, idx) => (
                          <div className="informant-file-chip" key={idx}>
                            <span>{file.name}</span>
                            <span style={{ color: "#94a3b8" }}>({formatFileSize(file.size)})</span>
                            {(file as TransferredEvidenceFile).sha256Hash && (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "3px",
                                  background: "#ecfdf5",
                                  color: "#047857",
                                  border: "1px solid #a7f3d0",
                                  borderRadius: "4px",
                                  fontSize: "0.6875rem",
                                  fontWeight: 600,
                                  padding: "1px 6px",
                                }}
                                title={`SHA-256: ${(file as TransferredEvidenceFile).sha256Hash}`}
                              >
                                <ShieldCheck size={11} /> Wi-Fi Verified
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeFile(idx);
                              }}
                              aria-label={`Remove ${file.name}`}
                            >
                              <X size={14} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Truthfulness Certification */}
                  <div style={{ margin: "16px 0 20px" }}>
                    <label className="confidential-card" style={{ background: "#ffffff", borderColor: "#cbd5e1" }}>
                      <input
                        type="checkbox"
                        checked={certified}
                        onChange={(e) => setCertified(e.target.checked)}
                        required
                      />
                      <span style={{ fontSize: "0.8125rem", color: "#334155", lineHeight: 1.5 }}>
                        I certify that the information in this report is true and submitted in good faith to the MFMC Guidance Office for confidential investigation.
                      </span>
                    </label>
                  </div>

                  {informantError && (
                    <div className="auth-alert-box danger" role="alert" style={{ marginBottom: 16 }}>
                      <AlertCircle size={18} style={{ flexShrink: 0 }} />
                      <span>{informantError}</span>
                    </div>
                  )}

                  {/* Submit Incident Report */}
                  <div style={{ display: "flex", gap: 12 }}>
                    <button
                      type="submit"
                      className="login-submit"
                      disabled={informantSubmitting}
                      style={{ flex: 1 }}
                    >
                      {informantSubmitting ? (
                        <>
                          <span className="login-spinner" aria-hidden="true" />
                          <span>Submitting report to Guidance Office...</span>
                        </>
                      ) : (
                        <>
                          <Send size={16} />
                          <span>Submit Incident Report</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="auth-btn-ghost"
                      onClick={resetInformantForm}
                      disabled={informantSubmitting}
                      style={{ padding: "0 18px", borderRadius: 10 }}
                    >
                      Clear
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════════
              MODE B: AUTHORIZED PERSONNEL LOGIN (ADMIN & COUNSELOR)
             ══════════════════════════════════════════════════════════════════ */}
          {portalMode === "authorized" && (
            <div
              key="portal-authorized"
              className={`portal-mode-panel gateway-form-surface ${portalSwitchDir === "to-authorized" ? "is-slide-from-left" : ""}`}
            >
              <div key={authFlowViewKey} className={`auth-flow-stage ${authFlowAnimClass}`}>
              {/* Heading and Context */}
              <div className="gateway-form-head">
                <div className="gateway-step-pill">
                  <LockKeyhole size={12} aria-hidden="true" />
                  <span>
                    {passwordRecoveryResult
                      ? "Recovery Complete"
                      : isPasswordRecoveryMode
                        ? "Password Reset"
                        : isRecoveryMode
                          ? "Authenticator Recovery"
                          : requiresTwoFactor
                            ? "Step 2 of 2 · 2FA Verification"
                            : "Step 1 of 2 · Credentials"}
                  </span>
                </div>
                <h2 className="auth-card-title">
                  {passwordRecoveryResult
                    ? "Password Reset Complete"
                    : isPasswordRecoveryMode
                      ? "Reset Your Password"
                      : isRecoveryMode
                        ? "Recover Your Authenticator"
                        : requiresTwoFactor
                          ? "Two-Factor Verification"
                          : "Welcome back, Administrator"}
                </h2>
                <p className="auth-card-subtitle">
                  {passwordRecoveryResult
                    ? `Your password for ${passwordRecoveryResult.username} has been reset. Save the replacement recovery key below.`
                    : isPasswordRecoveryMode
                      ? "Enter your account username, one unused recovery key, and choose a new password."
                      : isRecoveryMode
                        ? "Enter your credentials and one unused recovery key to reset your authenticator app."
                        : requiresTwoFactor
                          ? "Enter the 6-digit verification code from your mobile authenticator app."
                          : "Sign in with your verified credentials to access campus disciplinary records."}
                </p>
              </div>

              {isTwoFactorDesignPreview && (
                <div className="auth-alert-box info" style={{ width: "100%", justifyContent: "center", fontWeight: 600 }}>
                  Design preview · authentication is disabled
                </div>
              )}

              {/* Role Selector Segmented Slider */}
              {!passwordRecoveryResult && !isPasswordRecoveryMode && (!requiresTwoFactor || isRecoveryMode) && (
                <div className="auth-field-group">
                  <div className="auth-segmented-switch" role="tablist" aria-label="Choose account type">
                    <span
                      className={`auth-segmented-thumb ${loginRole === "sub_admin" ? "is-right" : "is-left"}`}
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      role="tab"
                      aria-selected={loginRole === "admin"}
                      className={`auth-segmented-tab${loginRole === "admin" ? " active" : ""}`}
                      onClick={() => {
                        if (loginRole !== "admin") {
                          setRoleSwitchDir("to-super");
                          setLoginRole("admin");
                        }
                      }}
                    >
                      <ShieldCheck size={16} />
                      <span>Super Admin</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={loginRole === "sub_admin"}
                      className={`auth-segmented-tab${loginRole === "sub_admin" ? " active" : ""}`}
                      onClick={() => {
                        if (loginRole !== "sub_admin") {
                          setRoleSwitchDir("to-sub");
                          setLoginRole("sub_admin");
                        }
                      }}
                    >
                      <Users size={16} />
                      <span>Sub Admin</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Login Form Flow */}
              <form onSubmit={handleLoginSubmit} style={{ width: "100%" }} noValidate>
                {passwordRecoveryResult ? (
                  <section aria-label="Password recovery completed" style={{ width: "100%" }}>
                    <div className="auth-alert-box warning">
                      <div>
                        <strong>Important:</strong> Your used recovery key was permanently retired. Store this replacement recovery key securely; it will not be displayed again.
                      </div>
                    </div>
                    <label className="auth-label" htmlFor="replacement-recovery-key">Replacement recovery key</label>
                    <div className="auth-recovery-box" id="replacement-recovery-key">
                      {passwordRecoveryResult.replacementCode}
                    </div>
                    <div className="auth-key-actions">
                      <button
                        type="button"
                        className={`auth-btn-ghost${copiedKey ? " success" : ""}`}
                        onClick={() => {
                          navigator.clipboard.writeText(passwordRecoveryResult.replacementCode);
                          setCopiedKey(true);
                          setPortalToast({
                            kind: "success",
                            title: "Recovery Key Copied",
                            message: "Store your replacement recovery key in a safe offline location.",
                          });
                          setTimeout(() => setCopiedKey(false), 2000);
                        }}
                      >
                        {copiedKey ? <Check size={15} /> : <Copy size={15} />}
                        <span>{copiedKey ? "Copied to clipboard!" : "Copy replacement key"}</span>
                      </button>
                      <button
                        type="button"
                        className="auth-btn-ghost"
                        onClick={() => downloadReplacementKey(passwordRecoveryResult.replacementCode, passwordRecoveryResult.username)}
                      >
                        <Download size={15} />
                        <span>Download Key as .txt</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      className="login-submit"
                      onClick={returnToSignIn}
                      style={{ marginTop: 24 }}
                    >
                      I saved the key — return to sign in
                    </button>
                  </section>
                ) : (
                  <>
                    {(!requiresTwoFactor || isRecoveryMode) ? (
                      <>
                        <div
                          key={roleSwitchDir === "idle" ? "role-idle" : `role-${loginRole}`}
                          className={`auth-role-stage ${
                            roleSwitchDir === "to-sub"
                              ? "is-slide-from-right"
                              : roleSwitchDir === "to-super"
                                ? "is-slide-from-left"
                                : ""
                          }`}
                        >
                          <div className={`auth-role-context ${loginRole === "sub_admin" ? "is-sub-admin" : "is-super-admin"}`}>
                            {loginRole === "admin" ? (
                              <>
                                <ShieldCheck size={14} aria-hidden="true" />
                                <span>Super Admin · Institutional governance across all departments</span>
                              </>
                            ) : (
                              <>
                                <Users size={14} aria-hidden="true" />
                                <span>Sub Admin · Department-scoped guidance &amp; violation monitoring</span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Username or Email Field */}
                        <div className="auth-field-group">
                          <label className="auth-label" htmlFor="login-email">
                            <span>Email or username <span className="auth-label-required">*</span></span>
                          </label>
                          <div className="auth-input-shell">
                            <div className="auth-input-icon">
                              <Mail size={17} />
                            </div>
                            <input
                              id="login-email"
                              type="text"
                              className="auth-input"
                              placeholder={loginRole === "admin" ? "admin@mfmc.edu.ph" : "counselor@mfmc.edu.ph"}
                              value={loginEmail}
                              onChange={(e: ChangeEvent<HTMLInputElement>) => setLoginEmail(e.target.value)}
                              required
                              autoComplete="username"
                            />
                          </div>
                        </div>

                        {/* Password Field */}
                        {!isPasswordRecoveryMode && (
                          <div className="auth-field-group">
                            <div className="auth-label-row">
                              <label className="auth-label" htmlFor="login-password">
                                <span>Password <span className="auth-label-required">*</span></span>
                              </label>
                              {!requiresTwoFactor && (
                                <button
                                  type="button"
                                  className="auth-inline-forgot-btn"
                                  onClick={startPasswordRecovery}
                                >
                                  Forgot password?
                                </button>
                              )}
                            </div>
                            <div className="auth-input-shell">
                              <div className="auth-input-icon">
                                <Lock size={17} />
                              </div>
                              <input
                                id="login-password"
                                type={showPassword ? "text" : "password"}
                                className="auth-input"
                                placeholder="Enter your password"
                                value={loginPassword}
                                onChange={(e: ChangeEvent<HTMLInputElement>) => setLoginPassword(e.target.value)}
                                required
                                autoComplete="current-password"
                              />
                              <button
                                type="button"
                                className="auth-password-toggle"
                                onClick={() => setShowPassword(!showPassword)}
                                aria-label={showPassword ? "Hide password" : "Show password"}
                                aria-pressed={showPassword}
                                tabIndex={-1}
                              >
                                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      /* 2FA Stepper & OTP Code Input */
                      <section className="auth-field-group" aria-label="Two-factor authentication">
                        <div className="auth-stepper" aria-label="Sign-in progress">
                          <div className="auth-stepper-step completed">
                            <span className="auth-stepper-badge"><Check size={13} /></span>
                            <span>Credentials</span>
                          </div>
                          <div className="auth-stepper-line" aria-hidden="true" />
                          <div className="auth-stepper-step active">
                            <span className="auth-stepper-badge">2</span>
                            <span>Authenticator</span>
                          </div>
                        </div>

                        <div className="auth-card-inner">
                          <div className="auth-icon-bubble">
                            <LockKeyhole size={22} />
                          </div>
                          <h2>Enter 6-digit verification code</h2>
                          <p>Open your authenticator app and enter the current code for this account.</p>

                          <div className="auth-account-pill">
                            <ShieldCheck size={14} />
                            <strong>{loginRole === "admin" ? "Super Admin" : "Sub Admin"}</strong>
                            <span>·</span>
                            <span>{loginEmail}</span>
                          </div>

                          <div className="auth-otp-container">
                            {Array.from({ length: 6 }, (_, index) => (
                              <span
                                className={`auth-otp-slot${verificationCode[index] ? " filled" : ""}${verificationCode.length === index ? " active" : ""}`}
                                key={index}
                                aria-hidden="true"
                              >
                                {verificationCode[index] || ""}
                              </span>
                            ))}
                            <input
                              id="login-authenticator-code"
                              className="auth-otp-input"
                              type="text"
                              inputMode="numeric"
                              autoComplete="one-time-code"
                              pattern="[0-9]{6}"
                              maxLength={6}
                              required
                              aria-label="6-digit authenticator code"
                              value={verificationCode}
                              onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                              autoFocus
                            />
                          </div>

                          <div className="auth-subtle-hint">
                            <LockKeyhole size={14} />
                            <span>Security note: This code refreshes every 30 seconds. Do not share your verification code with anyone.</span>
                          </div>
                        </div>

                        <div className="auth-link-row">
                          <button
                            type="button"
                            className="auth-link-btn"
                            onClick={() => { setAuthTransitionDir("forward"); setIsRecoveryMode(true); setVerificationCode(""); setErrorMessage(""); }}
                          >
                            Can't access your phone? Use a recovery key
                          </button>
                          <button
                            type="button"
                            className="auth-btn-ghost"
                            onClick={() => {
                              setAuthTransitionDir("back");
                              setRequiresTwoFactor(false);
                              setIsRecoveryMode(false);
                              setVerificationCode("");
                              setErrorMessage("");
                            }}
                          >
                            <ArrowLeft size={15} /> Back to credentials
                          </button>
                        </div>
                      </section>
                    )}

                    {/* Authenticator Recovery Mode */}
                    {isRecoveryMode && (
                      <div className="auth-field-group" style={{ margin: "14px 0 20px" }}>
                        <div className="auth-alert-box info">
                          <div>Enter one of your 5 single-use emergency recovery keys. Authenticating with this key will initiate a new authenticator setup.</div>
                        </div>
                        <label className="auth-label" htmlFor="login-recovery-code">
                          <span>Emergency Recovery Key <span className="auth-label-required">*</span></span>
                        </label>
                        <div className="auth-input-shell" style={{ marginTop: 4 }}>
                          <div className="auth-input-icon"><KeyRound size={17} /></div>
                          <input
                            id="login-recovery-code"
                            className="auth-input"
                            placeholder="XXXXX-XXXXX-XXXXX"
                            value={verificationCode}
                            onChange={(event) => setVerificationCode(event.target.value.toUpperCase())}
                            autoComplete="one-time-code"
                            required
                            style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.08em", fontWeight: 600 }}
                          />
                        </div>
                        <div className="auth-link-row" style={{ marginTop: 10 }}>
                          <button
                            type="button"
                            className="auth-link-btn"
                            onClick={() => { setAuthTransitionDir("back"); setIsRecoveryMode(false); setVerificationCode(""); setErrorMessage(""); }}
                          >
                            I have my authenticator app · Enter 6-digit code
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Password Recovery Mode */}
                    {isPasswordRecoveryMode && (
                      <div className="auth-field-group" style={{ gap: 14, margin: "12px 0 20px" }}>
                        <div>
                          <label className="auth-label" htmlFor="login-recovery-code">
                            <span>Unused recovery key <span className="auth-label-required">*</span></span>
                          </label>
                          <div className="auth-input-shell" style={{ marginTop: 4 }}>
                            <div className="auth-input-icon"><KeyRound size={17} /></div>
                            <input
                              id="login-recovery-code"
                              className="auth-input"
                              placeholder="XXXXX-XXXXX-XXXXX"
                              value={verificationCode}
                              onChange={(event) => setVerificationCode(event.target.value.toUpperCase())}
                              autoComplete="one-time-code"
                              required
                              style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.08em", fontWeight: 600 }}
                            />
                          </div>
                        </div>

                        <div>
                          <label className="auth-label" htmlFor="recovery-new-password">
                            <span>New password (min. 8 characters) <span className="auth-label-required">*</span></span>
                          </label>
                          <div className="auth-input-shell" style={{ marginTop: 4 }}>
                            <div className="auth-input-icon"><Lock size={17} /></div>
                            <input
                              id="recovery-new-password"
                              type="password"
                              className="auth-input"
                              minLength={8}
                              autoComplete="new-password"
                              placeholder="Create a strong password"
                              value={newPassword}
                              onChange={(event) => setNewPassword(event.target.value)}
                              required
                            />
                          </div>
                        </div>

                        <div>
                          <label className="auth-label" htmlFor="recovery-confirm-password">
                            <span>Confirm new password <span className="auth-label-required">*</span></span>
                          </label>
                          <div className="auth-input-shell" style={{ marginTop: 4 }}>
                            <div className="auth-input-icon"><Lock size={17} /></div>
                            <input
                              id="recovery-confirm-password"
                              type="password"
                              className="auth-input"
                              minLength={8}
                              autoComplete="new-password"
                              placeholder="Repeat new password"
                              value={confirmNewPassword}
                              onChange={(event) => setConfirmNewPassword(event.target.value)}
                              required
                            />
                          </div>
                        </div>

                        <div className="auth-link-row" style={{ marginTop: 6 }}>
                          <button
                            type="button"
                            className="auth-btn-ghost"
                            onClick={returnToSignIn}
                          >
                            <ArrowLeft size={15} /> Back to sign in
                          </button>
                        </div>
                      </div>
                    )}

                    {requiresTwoFactor && !isRecoveryMode && (
                      <div style={{ display: "flex", justifyContent: "center", marginBottom: "14px" }}>
                        <button
                          type="button"
                          className="auth-link-btn"
                          onClick={startPasswordRecovery}
                        >
                          Forgot password? Reset it with a recovery key
                        </button>
                      </div>
                    )}

                    {/* Primary Action Button */}
                    <div className="gateway-submit-wrap">
                      <button
                        className="login-submit gateway-submit-btn"
                        type="submit"
                        disabled={isSubmitting || isTwoFactorDesignPreview}
                        aria-busy={isSubmitting}
                      >
                        {isLoggingIn ? (
                          <>
                            <span className="login-spinner" aria-hidden="true" />
                            <span>Authenticated! Loading...</span>
                          </>
                        ) : isSubmitting ? (
                          <>
                            <span className="login-spinner" aria-hidden="true" />
                            <span>{isPasswordRecoveryMode ? "Resetting password..." : "Signing in..."}</span>
                          </>
                        ) : isTwoFactorDesignPreview ? (
                          "Preview only"
                        ) : isPasswordRecoveryMode ? (
                          "Reset password"
                        ) : isRecoveryMode ? (
                          "Recover account"
                        ) : requiresTwoFactor ? (
                          "Verify & log in"
                        ) : (
                          <>
                            <LogIn size={16} />
                            <span>Sign In to Workspace</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="gateway-assurance-strip" aria-label="Active gateway security controls">
                      <span className="gateway-assurance-chip">
                        <LockKeyhole size={12} aria-hidden="true" />
                        <span>TOTP Anti-Replay</span>
                      </span>
                      <span className="gateway-assurance-chip">
                        <ShieldCheck size={12} aria-hidden="true" />
                        <span>AES-256-GCM Vault</span>
                      </span>
                      <span className="gateway-assurance-chip">
                        <FileText size={12} aria-hidden="true" />
                        <span>SHA-256 Audit Chain</span>
                      </span>
                    </div>
                  </>
                )}
              </form>
              </div>
            </div>
          )}
                </div>
              </div>

              {/* Bottom Security Telemetry Strip */}
              <footer className="gateway-footer">
                <div className="gateway-footer-item">
                  <Shield size={13} aria-hidden="true" />
                  <span>
                    {portalMode === "authorized"
                      ? "Strict Loopback Isolation & Screen-Capture Protection Active"
                      : "SHA-256 Evidence Hashing & 12s Privacy Auto-Reset Active"}
                  </span>
                </div>
                <div className="gateway-footer-meta">
                  MFMC Guidance &amp; Discipline
                </div>
              </footer>
            </div>
          </div>
        </main>
        </div>
      </div>

      <EvidencePhoneUploadModal
        isOpen={phoneModalOpen}
        onClose={() => setPhoneModalOpen(false)}
        onEvidencesAttached={handlePhoneEvidencesAttached}
        maxFiles={5}
        existingCount={evidenceFiles.length}
      />
    </>
  );
};

export default App;
