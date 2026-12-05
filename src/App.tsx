import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { ChangeEvent, DragEvent, FormEvent } from "react";
import logo from "./assets/marcellino.png";
import SvmsBootSplashPanel from "./components/SvmsBootSplashPanel";
import { isRouteWarmed, preloadRouteModule } from "./lib/routePreload";
import { CONTACT_NUMBER_MAX_DIGITS, sanitizeContactNumber } from "./lib/contactNumber";
import { handleFormalNameInput } from "./lib/nameFormat";
import {
  getManualTotpOffsetSeconds,
  getTotpUtcSyncStatus,
  recordServerTimeOffset,
  setManualTotpOffsetSeconds,
  syncTotpWithServer,
  useTotpCountdown,
} from "./lib/totpTimer";
import {
  getStudentIdFieldLabel,
  getStudentIdMaxLength,
  getStudentIdPlaceholder,
  isDepEdDepartment,
  sanitizeStudentNumber,
  validateStudentNumberForDepartment,
} from "./lib/studentNumber";
import { SHS_STRAND_OPTIONS, isSeniorHighDepartment } from "./lib/shsStrands";
import StagePipelineRail from "./components/StagePipelineRail";
import UnifiedSelect from "./components/UnifiedSelect";
import { useHandbookOffenseOptions } from "./lib/handbookOffensesClient";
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
import type { TransferredEvidenceFile } from "./components/EvidencePhoneUploadModal";
import { FloatingPopupToast, type PopupKind } from "./components/PopupSystem";

const UnifiedDatePicker = lazy(() =>
  import("./components/UnifiedDateTimePicker").then((m) => ({ default: m.UnifiedDatePicker })),
);
const UnifiedTimePicker = lazy(() =>
  import("./components/UnifiedDateTimePicker").then((m) => ({ default: m.UnifiedTimePicker })),
);
const NatureOfComplaintSelector = lazy(() => import("./components/NatureOfComplaintSelector"));
const InitialSuperAdminSetup = lazy(() => import("./components/auth/InitialSuperAdminSetup"));
const AuthenticatorEnrollment = lazy(() => import("./components/auth/AuthenticatorEnrollment"));
const EvidencePhoneUploadModal = lazy(() => import("./components/EvidencePhoneUploadModal"));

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

const MAX_INFORMANT_EVIDENCE_FILES = 10;

const formatFileSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

interface LoginAttemptStatus {
  role: "admin" | "sub_admin";
  identifier: string;
  failedAttempts: number;
  maxAttempts: number;
  attemptsRemaining: number;
  locked: boolean;
  lockedUntilMs: number;
  updatedAt: number;
}

const formatLockoutClock = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

function LoginAttemptIndicator({
  status,
  lockoutSecondsRemaining,
  variant = "inline",
}: {
  status: LoginAttemptStatus;
  lockoutSecondsRemaining: number;
  variant?: "inline" | "dialog";
}) {
  const isLocked = status.locked || lockoutSecondsRemaining > 0;
  const isCritical = isLocked || status.failedAttempts >= 4;
  const roleLabel = status.role === "admin" ? "Super Admin" : "Sub Admin";
  const badgeText = isLocked
    ? `${status.failedAttempts} / ${status.maxAttempts} · Locked`
    : `${status.failedAttempts} / ${status.maxAttempts} attempt${status.failedAttempts === 1 ? "" : "s"}`;

  return (
    <div
      className={`${variant === "dialog" ? "login-dialog-attempts" : "auth-attempt-indicator"} ${isLocked ? "is-locked" : isCritical ? "is-critical" : "is-warn"
        }`}
      data-testid={variant === "inline" ? "login-attempt-indicator" : undefined}
      role="status"
      aria-live="polite"
    >
      <div className="auth-attempt-head">
        <span className="auth-attempt-role">
          {isLocked ? <LockKeyhole size={13} aria-hidden="true" /> : <AlertCircle size={13} aria-hidden="true" />}
          <span className="auth-attempt-role-text">
            {roleLabel}
            {status.identifier ? ` · ${status.identifier}` : ""}
          </span>
        </span>
        <span className="auth-attempt-badge">{badgeText}</span>
      </div>
      <div className="auth-attempt-meter" aria-hidden="true">
        {Array.from({ length: status.maxAttempts }, (_, index) => (
          <span
            key={index}
            className={`auth-attempt-pip ${index < status.failedAttempts ? (isCritical ? "is-danger" : "is-filled") : ""
              }`}
          />
        ))}
      </div>
    </div>
  );
}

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

const preloadDashboardRoute = (route: string): Promise<void> => preloadRouteModule(route);

const normalizeAttemptIdentifier = (raw: string) => {
  const trimmed = raw.trim();
  return trimmed.includes("@") ? trimmed.toLowerCase() : trimmed;
};

const buildAttemptKey = (role: "admin" | "sub_admin", identifier: string) =>
  `${role}:${normalizeAttemptIdentifier(identifier) || "__active__"}`;

const App: React.FC = () => {
  const navigate = useNavigate();

  // ─── Dual-Portal Master State ──────────────────────────────
  const [portalMode, setPortalMode] = useState<"informant" | "authorized">("authorized");
  const [portalSwitchDir, setPortalSwitchDir] = useState<"idle" | "to-informant" | "to-authorized">("idle");
  const portalBodyRef = useRef<HTMLDivElement>(null);

  // ─── Informant Kiosk Form State ────────────────────────────
  const [informantStep, setInformantStep] = useState<1 | 2>(1);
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
  const [respondentStrand, setRespondentStrand] = useState("");
  const [respondentSection, setRespondentSection] = useState("");

  const [incidentDate, setIncidentDate] = useState("");
  const [incidentTime, setIncidentTime] = useState("");
  const [incidentLocation, setIncidentLocation] = useState("");
  const [natureOfComplaint, setNatureOfComplaint] = useState("Bullying / Harassment");
  const {
    commonTitles: commonNatureTitles,
    otherRules: otherNatureRules,
    resolveOffenseTheme,
  } = useHandbookOffenseOptions(undefined, portalMode === "informant");
  const [narration, setNarration] = useState("");
  const [additionalRemarks, setAdditionalRemarks] = useState("");
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const [evidencePreviewUrls, setEvidencePreviewUrls] = useState<string[]>([]);
  const evidenceUrlsRef = useRef<string[]>([]);
  const [certified, setCertified] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [informantSubmitting, setInformantSubmitting] = useState(false);
  const [informantError, setInformantError] = useState("");
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [portalToast, setPortalToast] = useState<{ kind: PopupKind; title?: string; message: string } | null>(null);

  // Kiosk Confirmation & Privacy Timer
  const [submittedReference, setSubmittedReference] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(12);
  const [timerPaused, setTimerPaused] = useState(false);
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
  const [attemptStatusByKey, setAttemptStatusByKey] = useState<Record<string, LoginAttemptStatus>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [requiresTwoFactor, setRequiresTwoFactor] = useState(isTwoFactorDesignPreview);
  const [twoFactorChallengeToken, setTwoFactorChallengeToken] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [isPasswordRecoveryMode, setIsPasswordRecoveryMode] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [recoveryKeySavedAck, setRecoveryKeySavedAck] = useState(false);
  const totpSecondsLeft = useTotpCountdown(requiresTwoFactor && !isRecoveryMode && !isPasswordRecoveryMode);
  const [totpSyncInfo, setTotpSyncInfo] = useState(() => getTotpUtcSyncStatus());
  const [showClockCalibrator, setShowClockCalibrator] = useState(false);
  const [resyncingTotp, setResyncingTotp] = useState(false);

  useEffect(() => {
    if (!requiresTwoFactor || isRecoveryMode || isPasswordRecoveryMode) return;
    let active = true;
    void syncTotpWithServer().then(() => {
      if (active) setTotpSyncInfo(getTotpUtcSyncStatus());
    });
    return () => {
      active = false;
    };
  }, [requiresTwoFactor, isRecoveryMode, isPasswordRecoveryMode]);
  const [passwordRecoveryResult, setPasswordRecoveryResult] = useState<PasswordRecoveryResult | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [enrollmentFlow, setEnrollmentFlow] = useState<EnrollmentFlow | null>(null);
  const [bootstrapRequired, setBootstrapRequired] = useState<boolean | null>(() => {
    try {
      return localStorage.getItem("svms_has_admin") === "1" ? false : null;
    } catch {
      return null;
    }
  });
  const [activeSchoolYear, setActiveSchoolYear] = useState<string>("2026-2027");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/bootstrap-status", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as {
          required?: boolean;
          activeSchoolYear?: string;
          serverTimeMs?: number;
          error?: string;
        };
        if (!response.ok) throw new Error(data.error || "Could not check initial account setup.");
        if (data.serverTimeMs) {
        recordServerTimeOffset(data.serverTimeMs, (data as { utcSynced?: boolean }).utcSynced);
        setTotpSyncInfo(getTotpUtcSyncStatus());
      }
        if (!cancelled) {
          const isRequired = Boolean(data.required);
          try {
            if (isRequired) localStorage.removeItem("svms_has_admin");
            else localStorage.setItem("svms_has_admin", "1");
          } catch {
            // Ignore localStorage restrictions
          }
          setBootstrapRequired(isRequired);
          if (data.activeSchoolYear) setActiveSchoolYear(data.activeSchoolYear);
        }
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

  const normalizedLoginIdentifier = normalizeAttemptIdentifier(loginEmail);

  const activeAttemptStatus = (() => {
    if (normalizedLoginIdentifier) {
      const exact = attemptStatusByKey[buildAttemptKey(loginRole, normalizedLoginIdentifier)];
      if (exact) return exact;
      return null;
    }
    const candidates = Object.values(attemptStatusByKey)
      .filter((entry) => entry.role === loginRole && entry.locked && entry.lockedUntilMs > nowMs)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return candidates[0] || null;
  })();

  const lockoutSecondsRemaining =
    activeAttemptStatus && activeAttemptStatus.lockedUntilMs > nowMs
      ? Math.max(1, Math.ceil((activeAttemptStatus.lockedUntilMs - nowMs) / 1000))
      : 0;

  const hasActiveLockout = Object.values(attemptStatusByKey).some((entry) => entry.lockedUntilMs > nowMs);

  useEffect(() => {
    if (!hasActiveLockout) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      setAttemptStatusByKey((prev) => {
        let changed = false;
        const next: typeof prev = {};
        for (const [k, entry] of Object.entries(prev)) {
          if (entry.locked && entry.lockedUntilMs > 0 && entry.lockedUntilMs <= current) {
            changed = true;
          } else {
            next[k] = entry;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveLockout]);

  useEffect(() => {
    if (portalMode !== "authorized" || !normalizedLoginIdentifier) return;
    const scope = !requiresTwoFactor ? "login" : isRecoveryMode ? "recover" : "login-2fa";
    const key = buildAttemptKey(loginRole, normalizedLoginIdentifier);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const reqStartedAt = Date.now();
      fetch(
        `/api/login/rate-status?identifier=${encodeURIComponent(normalizedLoginIdentifier)}&scope=${encodeURIComponent(scope)}`,
        { signal: controller.signal, cache: "no-store" },
      )
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (
            status: {
              locked?: boolean;
              failedAttempts?: number;
              maxAttempts?: number;
              attemptsRemaining?: number;
              retryAfterSeconds?: number;
              lockedUntil?: number;
            } | null,
          ) => {
            if (!status) return;
            const failed = Number(status.failedAttempts || 0);
            const max = Number(status.maxAttempts || 5);
            const waitSec = Number(status.retryAfterSeconds || 0);
            setAttemptStatusByKey((prev) => {
              if (prev[key] && prev[key].updatedAt > reqStartedAt) {
                return prev;
              }
              if (failed <= 0 && !status.locked) {
                if (!prev[key]) return prev;
                const copy = { ...prev };
                delete copy[key];
                return copy;
              }
              return {
                ...prev,
                [key]: {
                  role: loginRole,
                  identifier: normalizedLoginIdentifier,
                  failedAttempts: failed,
                  maxAttempts: max,
                  attemptsRemaining: Math.max(0, Number(status.attemptsRemaining ?? max - failed)),
                  locked: Boolean(status.locked),
                  lockedUntilMs: status.locked && waitSec > 0 ? Date.now() + waitSec * 1000 : 0,
                  updatedAt: Date.now(),
                },
              };
            });
          },
        )
        .catch(() => {
          // Ignore aborted / offline rate status checks
        });
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [portalMode, loginRole, normalizedLoginIdentifier, requiresTwoFactor, isRecoveryMode]);

  const applyEvidenceFiles = useCallback((nextFiles: File[]) => {
    evidenceUrlsRef.current.forEach((url) => {
      if (url) URL.revokeObjectURL(url);
    });
    const nextUrls = nextFiles.map((file) =>
      file.type.startsWith("image/") ? URL.createObjectURL(file) : "",
    );
    evidenceUrlsRef.current = nextUrls;
    setEvidenceFiles(nextFiles);
    setEvidencePreviewUrls(nextUrls);
  }, []);

  useEffect(() => {
    return () => {
      evidenceUrlsRef.current.forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
    };
  }, []);

  const resetInformantForm = useCallback(() => {
    setInformantStep(1);
    setSubmittedReference(null);
    setTimerPaused(false);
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
    setRespondentStrand("");
    setRespondentSection("");
    setIncidentDate("");
    setIncidentTime("");
    setIncidentLocation("");
    setNatureOfComplaint("Bullying / Harassment");
    setNarration("");
    setAdditionalRemarks("");
    applyEvidenceFiles([]);
    setCertified(false);
    setInformantError("");
    setCountdown(12);
  }, [applyEvidenceFiles]);

  // Kiosk 12-second countdown effect
  useEffect(() => {
    if (!submittedReference || timerPaused) return;
    const timer = window.setTimeout(() => {
      if (countdown <= 1) {
        resetInformantForm();
      } else {
        setCountdown((prev) => prev - 1);
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [submittedReference, timerPaused, countdown, resetInformantForm]);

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
    applyEvidenceFiles([...evidenceFiles, ...validFiles].slice(0, MAX_INFORMANT_EVIDENCE_FILES));
  };

  const handlePhoneEvidencesAttached = (files: TransferredEvidenceFile[]) => {
    if (!files || files.length === 0) return;
    applyEvidenceFiles([...evidenceFiles, ...files].slice(0, MAX_INFORMANT_EVIDENCE_FILES));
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
    applyEvidenceFiles(evidenceFiles.filter((_, i) => i !== index));
  };

  const handleAdvanceInformantStep = () => {
    setInformantError("");
    if (!isConfidential && contactNumber.trim() && !/^09\d{9}$/.test(contactNumber.trim())) {
      reportInformantIssue("Contact number must be 11 digits starting with 09.");
      return;
    }
    if (!isConfidential && informantEmail.trim() && !/^[^\s@]+@gmail\.com$/.test(informantEmail.trim())) {
      reportInformantIssue("Contact email must be a valid @gmail.com address.");
      return;
    }
    if (!respondentName.trim()) {
      reportInformantIssue("Please provide the full name of the student or respondent involved.");
      return;
    }
    if (respondentStudentNumber.trim()) {
      const respIdErr = validateStudentNumberForDepartment(respondentStudentNumber, respondentDept);
      if (respIdErr) {
        reportInformantIssue(respIdErr);
        return;
      }
    }
    setInformantStep(2);
    if (portalBodyRef.current) portalBodyRef.current.scrollTop = 0;
  };

  const handleInformantSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setInformantError("");

    if (!respondentName.trim()) {
      setInformantStep(1);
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
        is_anonymous: isConfidential,
        complainant_name: isConfidential ? "Anonymous Informant" : (complainantName.trim() || "Anonymous Informant"),
        complainant_role: isConfidential ? "Anonymous Informant" : (complainantRole || "Student"),
        complainant_contact: isConfidential ? "" : contactNumber.trim(),
        complainant_email: isConfidential ? "" : informantEmail.trim(),
        complainant_department: isConfidential ? "" : complainantDept,
        complainant_section: isConfidential ? "" : informantSection.trim(),
        is_affected_person: isConfidential ? 0 : 1,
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
            student_number: sanitizeStudentNumber(respondentStudentNumber, respondentDept),
            department: respondentDept || "",
            strand: isSeniorHighDepartment(respondentDept) ? respondentStrand.trim() : "",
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

  const navigateWithTransition = async (path: string) => {
    const documentWithViewTransition = document as Document & {
      startViewTransition?: (update: () => void) => void;
    };

    if (!isRouteWarmed(path)) {
      await preloadDashboardRoute(path);
    }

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

      if (!requiresTwoFactor && twoFactorChallengeToken) {
        setTwoFactorChallengeToken("");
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
              : twoFactorChallengeToken
                ? {
                    challengeToken: twoFactorChallengeToken,
                    code: verificationCode,
                    clockOffsetSec: getManualTotpOffsetSeconds(),
                  }
                : {
                    email: loginEmail,
                    password: loginPassword,
                    code: verificationCode,
                    clockOffsetSec: getManualTotpOffsetSeconds(),
                  }
            : { email: loginEmail, password: loginPassword },
        ),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({})) as {
          error?: string;
          challengeExpired?: boolean;
          locked?: boolean;
          failedAttempts?: number;
          maxAttempts?: number;
          attemptsRemaining?: number;
          retryAfterSeconds?: number;
        };
        const trackerKey = buildAttemptKey(loginRole, loginEmail);
        const maxAttempts = Number(errData.maxAttempts || 5);
        if (response.status === 429 || errData.locked) {
          const waitSec = Math.max(1, Number(errData.retryAfterSeconds) || 900);
          const now = Date.now();
          setNowMs(now);
          setAttemptStatusByKey((prev) => ({
            ...prev,
            [trackerKey]: {
              role: loginRole,
              identifier: normalizeAttemptIdentifier(loginEmail),
              failedAttempts: Number(errData.failedAttempts || maxAttempts),
              maxAttempts,
              attemptsRemaining: 0,
              locked: true,
              lockedUntilMs: now + waitSec * 1000,
              updatedAt: now,
            },
          }));
          setErrorMessage(
            errData.error ||
            `Maximum ${maxAttempts} consecutive failed attempts reached. Login temporarily locked for 15 minutes.`,
          );
          return;
        }
        if (response.status === 401 && errData.challengeExpired) {
          setRequiresTwoFactor(false);
          setTwoFactorChallengeToken("");
          setVerificationCode("");
          setErrorMessage(errData.error || "Your two-factor verification step expired. Please sign in again.");
          return;
        }
        if (response.status === 401) {
          const remaining =
            typeof errData.attemptsRemaining === "number" ? errData.attemptsRemaining : null;
          const failed =
            typeof errData.failedAttempts === "number"
              ? errData.failedAttempts
              : remaining !== null
                ? Math.max(1, maxAttempts - remaining)
                : null;
          if (failed !== null && remaining !== null) {
            const now = Date.now();
            setAttemptStatusByKey((prev) => ({
              ...prev,
              [trackerKey]: {
                role: loginRole,
                identifier: normalizeAttemptIdentifier(loginEmail),
                failedAttempts: failed,
                maxAttempts,
                attemptsRemaining: remaining,
                locked: false,
                lockedUntilMs: 0,
                updatedAt: now,
              },
            }));
          }
          const baseErrorMsg = requiresTwoFactor
            ? (errData.error || "That authenticator code is invalid or expired. Check the code and try again.")
            : (errData.error && !/Invalid account credentials/i.test(errData.error)
              ? errData.error
              : "That email or password doesn't look right. Please try again.");
          const hasAttemptText = /wrong attempt\s+\d+\s+of\s+\d+/i.test(baseErrorMsg);
          const remainingSuffix =
            !hasAttemptText && failed !== null && remaining !== null
              ? ` (Wrong attempt ${failed} of ${maxAttempts} · ${remaining} remaining before lockout.)`
              : "";
          setErrorMessage(`${baseErrorMsg}${remainingSuffix}`);
          return;
        }
        setErrorMessage(errData.error || "We couldn't log you in right now. Please try again in a moment.");
        return;
      }
      {
        const trackerKey = buildAttemptKey(loginRole, loginEmail);
        setAttemptStatusByKey((prev) => {
          if (!prev[trackerKey]) return prev;
          const copy = { ...prev };
          delete copy[trackerKey];
          return copy;
        });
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
        serverTimeMs?: number;
      };
      if (data.serverTimeMs) {
        recordServerTimeOffset(data.serverTimeMs, (data as { utcSynced?: boolean }).utcSynced);
        setTotpSyncInfo(getTotpUtcSyncStatus());
      }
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
        setTwoFactorChallengeToken(data.challengeToken || "");
        setRequiresTwoFactor(true);
        setVerificationCode("");
        const targetRoute = getDashboardRoute(
          (data.department || "").toString(),
          (data.role || "").toString().trim().toLowerCase(),
        );
        void preloadDashboardRoute(targetRoute);
        return;
      }
      setRequiresTwoFactor(false);
      setTwoFactorChallengeToken("");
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
      await navigateWithTransition(getDashboardRoute(dept, role));
    } catch (error) {
      console.error("Error during login:", error);
      setErrorMessage("Something went wrong. Please check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  /* TOTP countdown is synchronized cleanly by useTotpCountdown */

  if (bootstrapRequired === null) {
    return <SvmsBootSplashPanel statusLabel="Verifying vault" progressPercent={96} />;
  }
  if (bootstrapRequired) {
    return (
      <Suspense fallback={<SvmsBootSplashPanel statusLabel="Loading initial setup" progressPercent={96} />}>
        <InitialSuperAdminSetup
          onComplete={() => {
            try {
              localStorage.setItem("svms_has_admin", "1");
            } catch {
              // Ignore localStorage restrictions
            }
            setBootstrapRequired(false);
          }}
        />
      </Suspense>
    );
  }
  if (enrollmentFlow) {
    return (
      <Suspense fallback={<SvmsBootSplashPanel statusLabel="Loading security setup" progressPercent={96} />}>
        <AuthenticatorEnrollment {...enrollmentFlow} />
      </Suspense>
    );
  }

  const formatRecoveryKeyInput = (raw: string) =>
    raw
      .replace(/[^A-Za-z0-9]/g, "")
      .toUpperCase()
      .slice(0, 15)
      .replace(/(.{5})(?=.)/g, "$1-");

  const startPasswordRecovery = () => {
    setRoleSwitchDir("idle");
    setAuthTransitionDir("forward");
    setRequiresTwoFactor(false);
    setTwoFactorChallengeToken("");
    setIsRecoveryMode(false);
    setIsPasswordRecoveryMode(true);
    setVerificationCode("");
    setNewPassword("");
    setConfirmNewPassword("");
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setRecoveryKeySavedAck(false);
    setPasswordRecoveryResult(null);
    setErrorMessage("");
  };

  const returnToSignIn = () => {
    setRoleSwitchDir("idle");
    setAuthTransitionDir("back");
    setRequiresTwoFactor(false);
    setTwoFactorChallengeToken("");
    setIsRecoveryMode(false);
    setIsPasswordRecoveryMode(false);
    setVerificationCode("");
    setNewPassword("");
    setConfirmNewPassword("");
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setRecoveryKeySavedAck(false);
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
            {activeAttemptStatus && (activeAttemptStatus.failedAttempts > 0 || lockoutSecondsRemaining > 0) && (
              <LoginAttemptIndicator
                status={activeAttemptStatus}
                lockoutSecondsRemaining={lockoutSecondsRemaining}
                variant="dialog"
              />
            )}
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
                    <span className="diag-status-text">Campus Server Ready</span>
                  </div>
                  <div className="diag-chips">
                    <span className="diag-chip"><Lock size={12} /> Local Network Only</span>
                    <span className="diag-chip academic-year">SY {activeSchoolYear}</span>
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
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                                <button
                                  type="button"
                                  className={`auth-btn-ghost${copiedRef ? " success" : ""}`}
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
                                <button
                                  type="button"
                                  className="auth-btn-ghost"
                                  onClick={() => {
                                    const content = [
                                      "MARCELINO FULE MEMORIAL COLLEGE — SVMS",
                                      "CONFIDENTIAL INCIDENT REPORT RECEIPT",
                                      "=======================================",
                                      `Reference Code : ${submittedReference}`,
                                      `Submitted At   : ${new Date().toLocaleString()}`,
                                      `Reporting Mode : ${isConfidential ? "Anonymous / Confidential" : (complainantName.trim() || "Identified Reporter")}`,
                                      `Department     : ${respondentDept}`,
                                      `Category       : ${natureOfComplaint}`,
                                      "=======================================",
                                      "Present this reference code at the Guidance Office for follow-up.",
                                    ].join("\n");
                                    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
                                    const url = URL.createObjectURL(blob);
                                    const a = document.createElement("a");
                                    a.href = url;
                                    a.download = `svms-incident-${submittedReference}.txt`;
                                    document.body.appendChild(a);
                                    a.click();
                                    a.remove();
                                    URL.revokeObjectURL(url);
                                  }}
                                >
                                  <Download size={14} />
                                  <span>Download Receipt (.txt)</span>
                                </button>
                              </div>
                            </div>

                            <div className="auth-alert-box info" style={{ maxWidth: 480, margin: "16px auto", textAlign: "left" }}>
                              <Shield size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                              <div style={{ fontSize: "0.8125rem", color: "#0f766e" }}>
                                <strong>Strict Confidentiality Guaranteed:</strong> Write down or photograph your reference code before the kiosk clears.
                              </div>
                            </div>

                            {/* Kiosk Auto-Reset Timer */}
                            <div className="kiosk-timer-card">
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, flexWrap: "wrap", color: "#64748b", fontSize: "0.8125rem", fontWeight: 600 }}>
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                  <Clock size={15} />
                                  <span>
                                    {timerPaused
                                      ? `Auto-reset paused (${countdown}s left)`
                                      : <>Kiosk Privacy Auto-Reset: Clearing screen in <strong>{countdown}s</strong></>}
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  className="kiosk-quick-chip"
                                  onClick={() => setTimerPaused((p) => !p)}
                                >
                                  {timerPaused ? "Resume timer" : "Pause timer"}
                                </button>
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
                              <div className="gateway-form-eyebrow">
                                <Shield size={12} aria-hidden="true" />
                                <span>Guidance Office · Confidential Report Intake</span>
                              </div>
                              <h2 className="auth-card-title">
                                File an Incident Report
                              </h2>
                              <p className="auth-card-subtitle">
                                Submit a confidential campus incident report directly to the Guidance Office without signing in.
                              </p>
                            </div>

                            <StagePipelineRail
                              variant="kiosk"
                              ariaLabel="Incident report stages"
                              activeStep={informantStep}
                              onSelectStep={(nextStep) => {
                                if (nextStep === 1) {
                                  setInformantStep(1);
                                  if (portalBodyRef.current) portalBodyRef.current.scrollTop = 0;
                                } else {
                                  handleAdvanceInformantStep();
                                }
                              }}
                              stages={[
                                {
                                  id: "parties",
                                  stepNumber: 1,
                                  label: "Parties Involved",
                                  subtitle: "Reporter & respondent info",
                                  done: Boolean(respondentName.trim()),
                                },
                                {
                                  id: "incident",
                                  stepNumber: 2,
                                  label: "Incident & Evidence",
                                  subtitle: "Timeline, narration & submit",
                                  done: Boolean(incidentDate && narration.trim() && certified),
                                },
                              ]}
                            />

                            {informantStep === 1 && (
                              <div className="portal-mode-panel is-slide-from-left">
                                {/* Section 01: Informant Identity & Confidentiality */}
                                <div className="informant-section is-first">
                                  <div className="informant-section-header">
                                    <span className="informant-section-title-wrap">
                                      <UserRound size={15} />
                                      <span>01 · Reporting Party</span>
                                    </span>
                                    <span
                                      className={`kiosk-identity-tag${isConfidential ? " is-anon" : ""}`}
                                    >
                                      {isConfidential ? "Anonymous" : "Identified"}
                                    </span>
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
                                        Your name will not be attached to the incident record. Your report remains anonymous to unauthorized parties.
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
                                              inputMode="numeric"
                                              className="auth-input"
                                              placeholder="09XXXXXXXXX"
                                              maxLength={CONTACT_NUMBER_MAX_DIGITS}
                                              value={contactNumber}
                                              onChange={(e) => setContactNumber(sanitizeContactNumber(e.target.value))}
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

                                {/* Section 02: Respondent / Accused Information */}
                                <div className="informant-section">
                                  <div className="informant-section-header respondent">
                                    <span className="informant-section-title-wrap">
                                      <Users size={15} />
                                      <span>02 · Respondent Information</span>
                                    </span>
                                  </div>

                                  <div style={{ marginBottom: 12 }}>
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

                                  <div style={{ marginBottom: 12 }}>
                                    <span className="auth-label">
                                      <span>Department / Level <span className="auth-label-required">*</span></span>
                                    </span>
                                    <div className="kiosk-dept-pills" role="radiogroup" aria-label="Respondent department">
                                      {(["Elementary", "Junior High", "Senior High", "College"] as const).map((dept) => (
                                        <button
                                          key={dept}
                                          type="button"
                                          role="radio"
                                          aria-checked={respondentDept === dept}
                                          className={`kiosk-dept-pill${respondentDept === dept ? " is-active" : ""}`}
                                          onClick={() => {
                                            setRespondentDept(dept);
                                            if (!isSeniorHighDepartment(dept)) {
                                              setRespondentStrand("");
                                            }
                                            setRespondentStudentNumber((prev) => sanitizeStudentNumber(prev, dept));
                                          }}
                                        >
                                          {dept}
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  {isSeniorHighDepartment(respondentDept) && (
                                    <div style={{ marginBottom: 12 }}>
                                      <label className="auth-label" htmlFor="respondent-strand">
                                        <span>Senior High Strand (if known)</span>
                                      </label>
                                      <UnifiedSelect
                                        id="respondent-strand"
                                        className="informant-select"
                                        style={{ marginTop: 4 }}
                                        value={respondentStrand}
                                        onChange={(e) => setRespondentStrand(e.target.value)}
                                      >
                                        <option value="">Select SHS strand</option>
                                        {SHS_STRAND_OPTIONS.map((opt) => (
                                          <option key={opt.code} value={opt.code}>
                                            {opt.label}
                                          </option>
                                        ))}
                                      </UnifiedSelect>
                                    </div>
                                  )}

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
                                          maxLength={getStudentIdMaxLength(respondentDept)}
                                          className="auth-input"
                                          placeholder={getStudentIdPlaceholder(respondentDept)}
                                          value={respondentStudentNumber}
                                          onChange={(e) =>
                                            setRespondentStudentNumber(
                                              sanitizeStudentNumber(e.target.value, respondentDept),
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
                                          placeholder="e.g. BSIT-3A or Grade 11-A"
                                          value={respondentSection}
                                          onChange={(e) => setRespondentSection(e.target.value)}
                                        />
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {informantError && (
                                  <div className="auth-alert-box danger" role="alert" style={{ marginBottom: 14 }}>
                                    <AlertCircle size={18} style={{ flexShrink: 0 }} />
                                    <span>{informantError}</span>
                                  </div>
                                )}

                                <div style={{ display: "flex", gap: 10 }}>
                                  <button
                                    type="button"
                                    className="login-submit gateway-submit-btn"
                                    style={{ flex: 1 }}
                                    onClick={handleAdvanceInformantStep}
                                  >
                                    <span>Continue to Incident &amp; Evidence</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="auth-btn-ghost"
                                    onClick={resetInformantForm}
                                    style={{ padding: "0 18px", borderRadius: 12 }}
                                  >
                                    Clear
                                  </button>
                                </div>
                              </div>
                            )}

                            {informantStep === 2 && (
                              <div className="portal-mode-panel is-slide-from-right">
                                <div className="kiosk-context-pill">
                                  <span>
                                    {isConfidential ? "Anonymous Reporter" : (complainantName.trim() || "Identified Reporter")}
                                    {" · "}
                                    Regarding: <strong>{respondentName.trim()}</strong> ({respondentDept}{isSeniorHighDepartment(respondentDept) && respondentStrand ? ` · ${respondentStrand}` : ""})
                                  </span>
                                  <button
                                    type="button"
                                    className="kiosk-quick-chip"
                                    onClick={() => setInformantStep(1)}
                                  >
                                    Edit
                                  </button>
                                </div>

                                {/* Section 03: Incident Details */}
                                <div className="informant-section is-first">
                                  <div className="informant-section-header incident">
                                    <span className="informant-section-title-wrap">
                                      <FileText size={15} />
                                      <span>03 · Incident Details</span>
                                    </span>
                                  </div>

                                  <div className="informant-grid-2" style={{ marginBottom: 12 }}>
                                    <div>
                                      <div className="auth-label-row">
                                        <label className="auth-label" htmlFor="incident-date">
                                          <span>Date of Incident <span className="auth-label-required">*</span></span>
                                        </label>
                                        <button
                                          type="button"
                                          className="kiosk-quick-chip"
                                          onClick={() => {
                                            const now = new Date();
                                            const yyyy = now.getFullYear();
                                            const mm = String(now.getMonth() + 1).padStart(2, "0");
                                            const dd = String(now.getDate()).padStart(2, "0");
                                            setIncidentDate(`${yyyy}-${mm}-${dd}`);
                                          }}
                                        >
                                          Today
                                        </button>
                                      </div>
                                      <div style={{ marginTop: 4 }}>
                                        <Suspense fallback={<input className="informant-input" readOnly value={incidentDate} placeholder="YYYY-MM-DD" />}>
                                          <UnifiedDatePicker
                                            id="incident-date"
                                            value={incidentDate}
                                            onChange={(e) => setIncidentDate(e.target.value)}
                                            required
                                          />
                                        </Suspense>
                                      </div>
                                    </div>

                                    <div>
                                      <div className="auth-label-row">
                                        <label className="auth-label" htmlFor="incident-time">
                                          <span>Time of Incident</span>
                                        </label>
                                        <button
                                          type="button"
                                          className="kiosk-quick-chip"
                                          onClick={() => {
                                            const now = new Date();
                                            const hh = String(now.getHours()).padStart(2, "0");
                                            const min = String(now.getMinutes()).padStart(2, "0");
                                            setIncidentTime(`${hh}:${min}`);
                                          }}
                                        >
                                          Just Now
                                        </button>
                                      </div>
                                      <div style={{ marginTop: 4 }}>
                                        <Suspense fallback={<input className="informant-input" readOnly value={incidentTime} placeholder="HH:MM" />}>
                                          <UnifiedTimePicker
                                            id="incident-time"
                                            value={incidentTime}
                                            onChange={(e) => setIncidentTime(e.target.value)}
                                          />
                                        </Suspense>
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
                                      <span>Violation Category <span className="auth-label-required">*</span></span>
                                    </label>
                                    <div style={{ marginTop: 4 }}>
                                      <Suspense fallback={<select className="informant-select" disabled><option>{natureOfComplaint}</option></select>}>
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
                                      </Suspense>
                                    </div>
                                  </div>

                                  <div style={{ marginBottom: 12 }}>
                                    <label className="auth-label" htmlFor="incident-narration">
                                      <span>Detailed Narration of Incident <span className="auth-label-required">*</span></span>
                                    </label>
                                    <textarea
                                      id="incident-narration"
                                      className="informant-textarea"
                                      style={{ marginTop: 4, minHeight: 100 }}
                                      placeholder="Provide an objective description: what took place, who was involved, where it occurred, and any witnesses present."
                                      value={narration}
                                      onChange={(e) => setNarration(e.target.value)}
                                      required
                                    />
                                    <div className="kiosk-narration-hint">
                                      <span>Tip: Include who, where, what happened, and any witnesses present.</span>
                                      <span className={`kiosk-narration-count${narration.trim().length >= 20 ? " is-ready" : ""}`}>
                                        {narration.trim().length} chars
                                      </span>
                                    </div>
                                  </div>

                                  <div>
                                    <label className="auth-label" htmlFor="additional-remarks">
                                      <span>Additional Remarks (Optional)</span>
                                    </label>
                                    <textarea
                                      id="additional-remarks"
                                      className="informant-textarea"
                                      style={{ marginTop: 4, minHeight: 60 }}
                                      placeholder="Any additional notes or urgent concerns for the reviewing guidance counselor..."
                                      value={additionalRemarks}
                                      onChange={(e) => setAdditionalRemarks(e.target.value)}
                                    />
                                  </div>
                                </div>

                                {/* Section 04: Supporting Evidence Upload & P2P Ingestion */}
                                <div className="informant-section">
                                  <div className="informant-section-header">
                                    <span className="informant-section-title-wrap">
                                      <Paperclip size={15} />
                                      <span>04 · Supporting Evidence (Optional)</span>
                                    </span>
                                    <span
                                      style={{
                                        fontSize: "0.6875rem",
                                        fontWeight: 700,
                                        padding: "2px 8px",
                                        borderRadius: "4px",
                                        background: evidenceFiles.length > 0 ? "#dcfce7" : "#f1f5f9",
                                        color: evidenceFiles.length > 0 ? "#15803d" : "#475569",
                                        border: `1px solid ${evidenceFiles.length > 0 ? "#86efac" : "#cbd5e1"}`,
                                        fontVariantNumeric: "tabular-nums",
                                      }}
                                    >
                                      {evidenceFiles.length} / {MAX_INFORMANT_EVIDENCE_FILES} attached
                                    </span>
                                  </div>

                                  <div className="p2p-kiosk-banner is-compact">
                                    <div className="p2p-kiosk-icon-box">
                                      <Smartphone size={20} style={{ color: "#065f46" }} />
                                      <span className="p2p-live-beacon" />
                                    </div>
                                    <div className="p2p-kiosk-body">
                                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                        <span style={{ fontWeight: 700, fontSize: "0.84rem", color: "#064e3b" }}>
                                          Peer-to-Peer Phone Transfer
                                        </span>
                                        <span className="p2p-chip-tag">
                                          <Wifi size={10} /> Offline LAN Sync
                                        </span>
                                      </div>
                                      <p style={{ margin: "2px 0 0", fontSize: "0.75rem", color: "#047857", lineHeight: "1.35" }}>
                                        Scan a QR code from your smartphone to stream photos, videos, or PDFs directly to this kiosk.
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      className="p2p-kiosk-btn"
                                      onClick={() => setPhoneModalOpen(true)}
                                    >
                                      <QrCode size={14} />
                                      <span>Scan QR</span>
                                    </button>
                                  </div>

                                  <div
                                    className={`informant-dropzone${dragActive ? " drag-active" : ""}`}
                                    onDragEnter={() => setDragActive(true)}
                                    onDragLeave={() => setDragActive(false)}
                                    onDragOver={(e) => e.preventDefault()}
                                    onDrop={handleFileDrop}
                                    onClick={() => fileInputRef.current?.click()}
                                  >
                                    <UploadCloud size={26} style={{ color: "#0f766e", margin: "0 auto 4px" }} />
                                    <p style={{ margin: 0, fontSize: "0.8rem", color: "#334155" }}>
                                      Drag &amp; drop evidence here or <span style={{ color: "#0f766e", fontWeight: 600, textDecoration: "underline" }}>browse computer</span>
                                    </p>
                                    <span style={{ fontSize: "0.71rem", color: "#94a3b8", display: "block", marginTop: 3 }}>
                                      JPG, PNG, PDF, MP4 · Max 10 MB each · Up to {MAX_INFORMANT_EVIDENCE_FILES} files
                                    </span>
                                    <input
                                      ref={fileInputRef}
                                      type="file"
                                      multiple
                                      accept="image/png,image/jpeg,application/pdf,video/mp4"
                                      style={{ display: "none" }}
                                      onChange={handleFileInputChange}
                                    />
                                  </div>

                                  {evidenceFiles.length > 0 && (
                                    <div className="informant-file-list">
                                      {evidenceFiles.map((file, idx) => (
                                        <div className="informant-file-chip" key={`${file.name}-${file.size}-${idx}`}>
                                          {evidencePreviewUrls[idx] ? (
                                            <img
                                              src={evidencePreviewUrls[idx]}
                                              alt={file.name}
                                              className="informant-file-thumb"
                                            />
                                          ) : (
                                            <span className="informant-file-icon" aria-hidden="true">
                                              <FileText size={14} />
                                            </span>
                                          )}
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
                                <div style={{ margin: "12px 0 16px" }}>
                                  <label className="confidential-card" style={{ background: "#ffffff", borderColor: "#cbd5e1", marginBottom: 0 }}>
                                    <input
                                      type="checkbox"
                                      checked={certified}
                                      onChange={(e) => setCertified(e.target.checked)}
                                      required
                                    />
                                    <span style={{ fontSize: "0.8rem", color: "#334155", lineHeight: 1.45 }}>
                                      I certify that the information in this report is true and submitted in good faith to the MFMC Guidance Office for confidential investigation.
                                    </span>
                                  </label>
                                </div>

                                {informantError && (
                                  <div className="auth-alert-box danger" role="alert" style={{ marginBottom: 14 }}>
                                    <AlertCircle size={18} style={{ flexShrink: 0 }} />
                                    <span>{informantError}</span>
                                  </div>
                                )}

                                <div style={{ display: "flex", gap: 10 }}>
                                  <button
                                    type="button"
                                    className="auth-btn-ghost"
                                    onClick={() => {
                                      setInformantError("");
                                      setInformantStep(1);
                                      if (portalBodyRef.current) portalBodyRef.current.scrollTop = 0;
                                    }}
                                    disabled={informantSubmitting}
                                    style={{ padding: "0 16px", borderRadius: 12 }}
                                  >
                                    <ArrowLeft size={15} /> Back
                                  </button>
                                  <button
                                    type="submit"
                                    className="login-submit gateway-submit-btn"
                                    disabled={informantSubmitting}
                                    style={{ flex: 1 }}
                                  >
                                    {informantSubmitting ? (
                                      <>
                                        <span className="login-spinner" aria-hidden="true" />
                                        <span>Submitting report...</span>
                                      </>
                                    ) : (
                                      <>
                                        <Send size={16} />
                                        <span>Submit Incident Report</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}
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
                                <label className="auth-recovery-ack">
                                  <input
                                    type="checkbox"
                                    checked={recoveryKeySavedAck}
                                    onChange={(e) => setRecoveryKeySavedAck(e.target.checked)}
                                  />
                                  <span>
                                    I have copied or downloaded this replacement recovery key and stored it in a safe place.
                                  </span>
                                </label>
                                <button
                                  type="button"
                                  className="login-submit gateway-submit-btn"
                                  onClick={returnToSignIn}
                                  disabled={!recoveryKeySavedAck}
                                  style={{ marginTop: 16, opacity: recoveryKeySavedAck ? 1 : 0.55 }}
                                >
                                  Return to Sign In
                                </button>
                              </section>
                            ) : (
                              <>
                                {(!requiresTwoFactor || isRecoveryMode) ? (
                                  <>
                                    {isRecoveryMode && requiresTwoFactor && loginEmail.trim() && loginPassword ? (
                                      <div className="auth-verified-account-bar">
                                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                          <ShieldCheck size={14} style={{ color: "#15803d", flexShrink: 0 }} />
                                          <span>
                                            <strong>{loginRole === "admin" ? "Super Admin" : "Sub Admin"}</strong> · {loginEmail}
                                          </span>
                                        </span>
                                        <button
                                          type="button"
                                          className="kiosk-quick-chip"
                                          onClick={() => {
                                            setRequiresTwoFactor(false);
                                            setTwoFactorChallengeToken("");
                                            setIsRecoveryMode(false);
                                            setVerificationCode("");
                                          }}
                                        >
                                          Edit credentials
                                        </button>
                                      </div>
                                    ) : (
                                      <>
                                        {isPasswordRecoveryMode ? (
                                          <div className="auth-verified-account-bar">
                                            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                              <ShieldCheck size={14} style={{ color: "#15803d", flexShrink: 0 }} />
                                              <span>
                                                Resetting: <strong>{loginRole === "admin" ? "Super Admin" : "Sub Admin"}</strong> account
                                              </span>
                                            </span>
                                            <button
                                              type="button"
                                              className="kiosk-quick-chip"
                                              onClick={() => setLoginRole((prev) => (prev === "admin" ? "sub_admin" : "admin"))}
                                            >
                                              Switch role
                                            </button>
                                          </div>
                                        ) : (
                                          <div
                                            key={roleSwitchDir === "idle" ? "role-idle" : `role-${loginRole}`}
                                            className={`auth-role-stage ${roleSwitchDir === "to-sub"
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
                                                  <span>Super Admin · Full access across all school levels</span>
                                                </>
                                              ) : (
                                                <>
                                                  <Users size={14} aria-hidden="true" />
                                                  <span>Sub Admin · Department counselor for one school level</span>
                                                </>
                                              )}
                                            </div>
                                          </div>
                                        )}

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
                                                onMouseDown={(event) => event.preventDefault()}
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
                                    )}
                                  </>
                                ) : (
                                  /* Streamlined 2FA 3+3 OTP Input with Live Countdown */
                                  <section className="auth-field-group" aria-label="Two-factor authentication">
                                    <div className="auth-totp-bar">
                                      <span className="auth-totp-account">
                                        <ShieldCheck size={14} style={{ color: "#15803d", flexShrink: 0 }} />
                                        <span>
                                          <strong>{loginRole === "admin" ? "Super Admin" : "Sub Admin"}</strong>
                                          {loginEmail ? ` · ${loginEmail}` : ""}
                                        </span>
                                      </span>
                                      <button
                                        type="button"
                                        className={`auth-totp-timer${totpSecondsLeft <= 5 ? " is-expiring" : ""}`}
                                        onClick={() => setShowClockCalibrator((prev) => !prev)}
                                        title={totpSyncInfo.utcSynced
                                          ? "Synchronized with authoritative UTC · Click to fine-tune clock offset"
                                          : "Using workstation clock · Click to sync or adjust clock offset"}
                                        style={{ cursor: "pointer" }}
                                      >
                                        <Clock size={12} />
                                        <span>Refreshes in {totpSecondsLeft}s</span>
                                      </button>
                                    </div>

                                    {showClockCalibrator && (
                                      <div className="auth-totp-calibrator" role="region" aria-label="Authenticator timer synchronization">
                                        <span>
                                          {totpSyncInfo.utcSynced ? "UTC Synced" : "Local Clock"}
                                          {totpSyncInfo.manualOffsetSec !== 0
                                            ? (` (${totpSyncInfo.manualOffsetSec > 0 ? "+" : ""}${totpSyncInfo.manualOffsetSec}s trim)`)
                                            : ""}
                                        </span>
                                        <div className="auth-totp-calibrator__actions">
                                          <button
                                            type="button"
                                            className="kiosk-quick-chip"
                                            onClick={() => {
                                              const next = getManualTotpOffsetSeconds() - 1;
                                              setManualTotpOffsetSeconds(next);
                                              setTotpSyncInfo(getTotpUtcSyncStatus());
                                            }}
                                          >
                                            -1s
                                          </button>
                                          <button
                                            type="button"
                                            className="kiosk-quick-chip"
                                            onClick={() => {
                                              const next = getManualTotpOffsetSeconds() + 1;
                                              setManualTotpOffsetSeconds(next);
                                              setTotpSyncInfo(getTotpUtcSyncStatus());
                                            }}
                                          >
                                            +1s
                                          </button>
                                          {totpSyncInfo.manualOffsetSec !== 0 && (
                                            <button
                                              type="button"
                                              className="kiosk-quick-chip"
                                              onClick={() => {
                                                setManualTotpOffsetSeconds(0);
                                                setTotpSyncInfo(getTotpUtcSyncStatus());
                                              }}
                                            >
                                              Reset
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            className="kiosk-quick-chip"
                                            disabled={resyncingTotp}
                                            onClick={async () => {
                                              setResyncingTotp(true);
                                              await syncTotpWithServer();
                                              setTotpSyncInfo(getTotpUtcSyncStatus());
                                              setResyncingTotp(false);
                                            }}
                                          >
                                            {resyncingTotp ? "Syncing..." : "Resync UTC"}
                                          </button>
                                        </div>
                                      </div>
                                    )}

                                    <div className="auth-otp-container">
                                      {[0, 1, 2].map((index) => (
                                        <span
                                          className={`auth-otp-slot${verificationCode[index] ? " filled" : ""}${verificationCode.length === index ? " active" : ""}`}
                                          key={index}
                                          aria-hidden="true"
                                        >
                                          {verificationCode[index] || ""}
                                        </span>
                                      ))}
                                      <span className="auth-otp-sep" aria-hidden="true">·</span>
                                      {[3, 4, 5].map((index) => (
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
                                  </section>
                                )}

                                {/* Authenticator Recovery Mode */}
                                {isRecoveryMode && (
                                  <div className="auth-field-group" style={{ margin: "8px 0 16px" }}>
                                    <div className="auth-alert-box info">
                                      <div>
                                        <strong>2-Step Recovery:</strong> 1. Verify one single-use emergency key · 2. Re-bind a new authenticator app.
                                      </div>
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
                                        maxLength={17}
                                        value={verificationCode}
                                        onChange={(event) => setVerificationCode(formatRecoveryKeyInput(event.target.value))}
                                        autoComplete="one-time-code"
                                        required
                                        style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.08em", fontWeight: 600 }}
                                      />
                                    </div>
                                  </div>
                                )}

                                {/* Password Recovery Mode */}
                                {isPasswordRecoveryMode && (
                                  <div className="auth-field-group" style={{ gap: 14, margin: "10px 0 18px" }}>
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
                                          maxLength={17}
                                          value={verificationCode}
                                          onChange={(event) => setVerificationCode(formatRecoveryKeyInput(event.target.value))}
                                          autoComplete="one-time-code"
                                          required
                                          style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.08em", fontWeight: 600 }}
                                        />
                                      </div>
                                    </div>

                                    <div>
                                      <label className="auth-label" htmlFor="recovery-new-password">
                                        <span>New password <span className="auth-label-required">*</span></span>
                                      </label>
                                      <div className="auth-input-shell" style={{ marginTop: 4 }}>
                                        <div className="auth-input-icon"><Lock size={17} /></div>
                                        <input
                                          id="recovery-new-password"
                                          type={showNewPassword ? "text" : "password"}
                                          className="auth-input"
                                          minLength={8}
                                          autoComplete="new-password"
                                          placeholder="Create a strong password (min. 8 chars)"
                                          value={newPassword}
                                          onChange={(event) => setNewPassword(event.target.value)}
                                          required
                                        />
                                        <button
                                          type="button"
                                          className="auth-password-toggle"
                                          onMouseDown={(event) => event.preventDefault()}
                                          onClick={() => setShowNewPassword((prev) => !prev)}
                                          aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                                          aria-pressed={showNewPassword}
                                          tabIndex={-1}
                                        >
                                          {showNewPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                                        </button>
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
                                          type={showConfirmPassword ? "text" : "password"}
                                          className="auth-input"
                                          minLength={8}
                                          autoComplete="new-password"
                                          placeholder="Repeat new password"
                                          value={confirmNewPassword}
                                          onChange={(event) => setConfirmNewPassword(event.target.value)}
                                          required
                                        />
                                        <button
                                          type="button"
                                          className="auth-password-toggle"
                                          onMouseDown={(event) => event.preventDefault()}
                                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                                          aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                                          aria-pressed={showConfirmPassword}
                                          tabIndex={-1}
                                        >
                                          {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                                        </button>
                                      </div>

                                      {(newPassword.length > 0 || confirmNewPassword.length > 0) && (
                                        <div className="auth-pw-checks">
                                          <span className={`auth-pw-pill ${newPassword.length >= 8 ? "is-ok" : ""}`}>
                                            {newPassword.length >= 8 ? <Check size={11} /> : null} 8+ characters
                                          </span>
                                          {confirmNewPassword.length > 0 && (
                                            <span className={`auth-pw-pill ${newPassword === confirmNewPassword ? "is-ok" : "is-err"}`}>
                                              {newPassword === confirmNewPassword ? <Check size={11} /> : null}
                                              {newPassword === confirmNewPassword ? "Passwords match" : "Passwords do not match"}
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                )}

                                {activeAttemptStatus && (activeAttemptStatus.failedAttempts > 0 || lockoutSecondsRemaining > 0) && (
                                  <LoginAttemptIndicator
                                    status={activeAttemptStatus}
                                    lockoutSecondsRemaining={lockoutSecondsRemaining}
                                    variant="inline"
                                  />
                                )}

                                {/* Primary Action Button */}
                                <div className="gateway-submit-wrap">
                                  <button
                                    className="login-submit gateway-submit-btn"
                                    type="submit"
                                    disabled={isSubmitting || isTwoFactorDesignPreview || lockoutSecondsRemaining > 0}
                                    aria-busy={isSubmitting}
                                  >
                                    {lockoutSecondsRemaining > 0 ? (
                                      <span>Locked · Retry in {formatLockoutClock(lockoutSecondsRemaining)}</span>
                                    ) : isLoggingIn ? (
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
                                        <span>Sign In</span>
                                      </>
                                    )}
                                  </button>
                                </div>

                                {/* Secondary Navigation Links cleanly below CTA */}
                                {requiresTwoFactor && !isRecoveryMode && (
                                  <div className="auth-link-row">
                                    <button
                                      type="button"
                                      className="auth-link-btn"
                                      onClick={() => { setAuthTransitionDir("forward"); setIsRecoveryMode(true); setVerificationCode(""); setErrorMessage(""); }}
                                    >
                                      Can&apos;t access your phone? Use a recovery key
                                    </button>
                                    <button
                                      type="button"
                                      className="auth-link-btn"
                                      onClick={startPasswordRecovery}
                                    >
                                      Forgot password? Reset with recovery key
                                    </button>
                                    <button
                                      type="button"
                                      className="auth-btn-ghost"
                                      onClick={() => {
                                        setAuthTransitionDir("back");
                                        setRequiresTwoFactor(false);
                                        setTwoFactorChallengeToken("");
                                        setIsRecoveryMode(false);
                                        setVerificationCode("");
                                        setErrorMessage("");
                                      }}
                                    >
                                      <ArrowLeft size={15} /> Back to credentials
                                    </button>
                                  </div>
                                )}

                                {isRecoveryMode && (
                                  <div className="auth-link-row">
                                    <button
                                      type="button"
                                      className="auth-link-btn"
                                      onClick={() => { setAuthTransitionDir("back"); setIsRecoveryMode(false); setVerificationCode(""); setErrorMessage(""); }}
                                    >
                                      I have my authenticator app · Enter 6-digit code
                                    </button>
                                  </div>
                                )}

                                {isPasswordRecoveryMode && (
                                  <div className="auth-link-row">
                                    <button
                                      type="button"
                                      className="auth-btn-ghost"
                                      onClick={returnToSignIn}
                                    >
                                      <ArrowLeft size={15} /> Back to sign in
                                    </button>
                                  </div>
                                )}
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

      {phoneModalOpen && (
        <Suspense fallback={null}>
          <EvidencePhoneUploadModal
            isOpen={phoneModalOpen}
            onClose={() => setPhoneModalOpen(false)}
            onEvidencesAttached={handlePhoneEvidencesAttached}
            maxFiles={MAX_INFORMANT_EVIDENCE_FILES}
            existingCount={evidenceFiles.length}
          />
        </Suspense>
      )}
    </>
  );
};

export default App;
