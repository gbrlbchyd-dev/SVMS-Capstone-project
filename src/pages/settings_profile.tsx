import {
  Building2,
  Check,
  Clock,
  Copy,
  Download,
  Edit3,
  KeyRound,
  Lock,
  LogOut,
  PenTool,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from "lucide-react";
import { recordServerTimeOffset, useTotpCountdown } from "../lib/totpTimer";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import AdminSidebar, { type SidebarVariant } from "../components/AdminSidebar";
import AppHeader from "../components/AppHeader";
import RowActionMenu from "../components/RowActionMenu";
import { useSettingsSubmoduleSwitch } from "../lib/settingsNavigation";
import { SettingsBreadcrumb } from "../components/SettingsSubmoduleBar";
import {
  ConfirmPopupModal,
  FloatingPopupToast,
  PopupAlertBanner,
  UnifiedModal,
  type PopupKind,
} from "../components/PopupSystem";
import SecurityPasswordModal from "../components/SecurityPasswordModal";
import StudentDatabaseImportModal from "../components/StudentDatabaseImportModal";
import { formatFormalNameInput, handleFormalNameInput } from "../lib/nameFormat";
import { CONTACT_NUMBER_MAX_DIGITS, sanitizeContactNumber } from "../lib/contactNumber";
import {
  DEFAULT_RECOVERY_KEY_LENGTH,
  RECOVERY_KEY_LENGTH_OPTIONS,
  formatRecoveryKeyPreview,
} from "../lib/recoveryKeyOptions";
import UnifiedSelect from "../components/UnifiedSelect";

export interface SettingsProfileProps {
  moduleName?: string;
  accent?: string;
  forcedSidebarVariant?: SidebarVariant;
  forcedDepartment?: string;
}

// ─── INTERFACES ───────────────────────────────────────────────────────────────

interface ProfileData {
  id: number | null;
  name: string;
  employeeId: string;
  username: string;
  position: string;
  role: string;
  designation: string;
  phone: string;
  email: string;
  address: string;
  photoUrl?: string;
  department: string;
  signatureData?: string | null;
  officeHours?: string;
  officeVenue?: string;
  remainingRecoveryKeys: number;
  recoveryKeyLength: number;
  twoFactorEnabled: boolean;
  lastLogin: string;
}

interface CaseloadSummary {
  activeInvestigations: number;
  pendingSanctions: number;
  scheduledConferences: number;
  department: string;
}

interface CounselorRosterItem {
  department: string;
  assigned: boolean;
  counselorId: number | null;
  fullName: string;
  employeeId: string;
  email: string;
  isOnline: boolean;
  twoFactorEnabled: boolean;
  openCases: number;
  designation: string;
  lastLogin: string | null;
}

interface WorkstationAudit {
  localIp: string;
  os: string;
  browser: string;
  loginTimestamp: string;
  otherSessionsCount: number;
}

interface DatabaseInfo {
  sizeBytes: number;
  sizeFormatted: string;
  lastModified: string;
  filename: string;
}

interface InstitutionalSettings {
  institutionName: string;
  institutionSubhead: string;
  institutionPresident: string;
  institutionSealText: string;
}

// Styles live in Section 17 of src/styles.css (.ps-shell-root)

// ─── HELPER: TRIM CANVAS ALPHA ────────────────────────────────────────────────

function trimCanvasTransparentPixels(sourceCanvas: HTMLCanvasElement): string {
  const ctx = sourceCanvas.getContext("2d");
  if (!ctx) return sourceCanvas.toDataURL("image/png");
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha > 18) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }

  if (!found) return sourceCanvas.toDataURL("image/png");

  const pad = 10;
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropWidth = Math.min(width - cropX, maxX - minX + pad * 2);
  const cropHeight = Math.min(height - cropY, maxY - minY + pad * 2);

  const trimmed = document.createElement("canvas");
  trimmed.width = cropWidth;
  trimmed.height = cropHeight;
  const trimCtx = trimmed.getContext("2d");
  if (!trimCtx) return sourceCanvas.toDataURL("image/png");

  trimCtx.drawImage(sourceCanvas, cropX, cropY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
  return trimmed.toDataURL("image/png");
}

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────

export default function AdminProfileSettings({
  moduleName,
  accent,
  forcedSidebarVariant,
  forcedDepartment,
}: SettingsProfileProps = {}) {
  const navigate = useNavigate();
  const workstationSectionRef = useRef<HTMLElement | null>(null);

  // Profile State
  const [profile, setProfile] = useState<ProfileData>({
    id: null,
    name: "",
    employeeId: "",
    username: "",
    position: "",
    role: "Administrator",
    designation: "Chief Disciplinary Administrator",
    phone: "",
    email: "",
    address: "",
    department: "",
    signatureData: null,
    officeHours: "Mon-Fri 1:00 PM - 4:00 PM",
    officeVenue: "Guidance Office",
    remainingRecoveryKeys: 5,
    recoveryKeyLength: DEFAULT_RECOVERY_KEY_LENGTH,
    twoFactorEnabled: false,
    lastLogin: "",
  });

  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [toastNotice, setToastNotice] = useState<{
    kind: PopupKind;
    title?: string;
    message: string;
  } | null>(null);
  const [confirmAction, setConfirmAction] = useState<null | "remove-signature" | "terminate-sessions" | "restore-backup">(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Sub-Admin Caseload Intelligence
  const [caseload, setCaseload] = useState<CaseloadSummary>({
    activeInvestigations: 0,
    pendingSanctions: 0,
    scheduledConferences: 0,
    department: "",
  });

  // Super Admin Oversight
  const [roster, setRoster] = useState<CounselorRosterItem[]>([]);
  const [databaseInfo, setDatabaseInfo] = useState<DatabaseInfo | null>(null);
  const [instSettings, setInstSettings] = useState<InstitutionalSettings>({
    institutionName: "Marcelino Fule Memorial College",
    institutionSubhead: "Student Disciplinary Board & Guidance Office",
    institutionPresident: "Dr. Marcelino Fule",
    institutionSealText: "Official MFMC Institutional Seal",
  });

  // Workstation Audit
  const [workstation, setWorkstation] = useState<WorkstationAudit>({
    localIp: "127.0.0.1",
    os: "Windows 11",
    browser: "Google Chrome",
    loginTimestamp: "",
    otherSessionsCount: 0,
  });

  // Modal States
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPasswordInput, setCurrentPasswordInput] = useState("");
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [confirmPasswordInput, setConfirmPasswordInput] = useState("");
  const [passwordModalMessage, setPasswordModalMessage] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  // Signature Pad Modal
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [signatureTab, setSignatureTab] = useState<"draw" | "upload">("draw");
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [hasInkStroke, setHasInkStroke] = useState(false);
  const [savingSignature, setSavingSignature] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  // Recovery Keys Modal & Parameterized Length Settings
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);
  const [recoveryStep, setRecoveryStep] = useState<"auth" | "display">("auth");
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [recoveryTotp, setRecoveryTotp] = useState("");
  const [selectedRecoveryKeyLength, setSelectedRecoveryKeyLength] = useState<number>(DEFAULT_RECOVERY_KEY_LENGTH);
  const [policySuperKeyLength, setPolicySuperKeyLength] = useState<number>(DEFAULT_RECOVERY_KEY_LENGTH);
  const [policySubKeyLength, setPolicySubKeyLength] = useState<number>(DEFAULT_RECOVERY_KEY_LENGTH);
  const [savingRecoveryPolicy, setSavingRecoveryPolicy] = useState(false);
  const [freshRecoveryKeys, setFreshRecoveryKeys] = useState<string[]>([]);
  const [generatedRecoveryKeyLength, setGeneratedRecoveryKeyLength] = useState<number>(DEFAULT_RECOVERY_KEY_LENGTH);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [copiedKeys, setCopiedKeys] = useState(false);

  // 2FA Migration Modal
  const [showMigrateModal, setShowMigrateModal] = useState(false);
  const totpSecondsLeft = useTotpCountdown(showMigrateModal);
  const [migrateStep, setMigrateStep] = useState<1 | 2>(1);
  const [migratePassword, setMigratePassword] = useState("");
  const [migrateCurrentTotp, setMigrateCurrentTotp] = useState("");
  const [migrateChallengeToken, setMigrateChallengeToken] = useState("");
  const [migrateQrCode, setMigrateQrCode] = useState("");
  const [migrateSecret, setMigrateSecret] = useState("");
  const [migrateNewTotp, setMigrateNewTotp] = useState("");
  const [migrateBusy, setMigrateBusy] = useState(false);
  const [migrateError, setMigrateError] = useState<string | null>(null);

  // Database Backup & Encrypted Restore Modal (.svms-enc)
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [backupTab, setBackupTab] = useState<"export" | "restore">("export");
  const [backupPassword, setBackupPassword] = useState("");
  const [backupTotp, setBackupTotp] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [restoreFileBase64, setRestoreFileBase64] = useState("");
  const [restoreFileName, setRestoreFileName] = useState("");
  const [restoreVerificationResult, setRestoreVerificationResult] = useState<{
    valid: boolean;
    restored?: boolean;
    magicHeader: string;
    uncompressedBytes: number;
    sha256Checksum: string;
  } | null>(null);

  // Student Masterlist Import Modal (Super Admin Settings)
  const [showStudentImportModal, setShowStudentImportModal] = useState(false);
  const [studentMasterlistCount, setStudentMasterlistCount] = useState<number>(0);

  // Institutional Settings Modal
  const [showInstModal, setShowInstModal] = useState(false);
  const [instDraft, setInstDraft] = useState<InstitutionalSettings>({ ...instSettings });
  const [savingInst, setSavingInst] = useState(false);

  // Editable Credentials Popup Modal
  const [isEditingCredentials, setIsEditingCredentials] = useState(false);
  const [isClosingCredentials, setIsClosingCredentials] = useState(false);
  const [credentialsError, setCredentialsError] = useState<string | null>(null);
  const closeCredentialsTimerRef = useRef<number | null>(null);
  const [credentialDraft, setCredentialDraft] = useState({
    fullName: "",
    username: "",
    designation: "",
    officeHours: "",
    officeVenue: "",
    contact: "",
    address: "",
  });
  const [savingCredentials, setSavingCredentials] = useState(false);

  const storedRole = (sessionStorage.getItem("role") || "").toLowerCase();
  const roleLower = profile.role.toLowerCase();
  const isSubRole = roleLower.includes("sub") || storedRole.includes("sub");
  const isSuperAdmin =
    !isSubRole &&
    (roleLower.includes("super") ||
      roleLower === "admin" ||
      roleLower === "administrator" ||
      storedRole.includes("super") ||
      storedRole === "admin");

  const deptLower = (
    forcedDepartment ||
    profile.department ||
    sessionStorage.getItem("department") ||
    ""
  ).toLowerCase();
  const sidebarVariant: SidebarVariant = forcedSidebarVariant
    ? forcedSidebarVariant
    : isSuperAdmin
      ? "super-admin"
      : deptLower.includes("elementary")
        ? "elementary"
        : deptLower.includes("junior high")
          ? "junior-high"
          : deptLower.includes("senior high")
            ? "senior-high"
            : deptLower.includes("college")
              ? "college"
              : "super-admin";
  const resolvedDepartment = forcedDepartment || profile.department || "";
  const headerModuleName =
    moduleName ?? `${isSuperAdmin ? "Super Admin" : "Sub Admin"} - Profile`;
  const headerAccent = accent ?? "#12472d";
  const settingsSwitch = useSettingsSubmoduleSwitch(sidebarVariant, "profile");
  const profileInitials =
    (profile.name || profile.username || "AD")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "AD";

  // ─── FETCH INITIAL DATA ───────────────────────────────────────────────────

  const loadProfileData = useCallback(async () => {
    setLoadingProfile(true);
    setProfileLoadError(null);
    try {
      const res = await fetch("/api/profile");
      if (res.ok) {
        const data = await res.json();
        setProfile({
          id: data.id,
          name: data.full_name || data.username || "",
          employeeId: data.employee_id || data.teacher_id || "",
          username: data.username || "",
          position: data.position || data.role || "",
          role: data.role || "Administrator",
          designation: data.designation || (data.role?.includes("sub") ? "Registered Guidance Counselor (RGC)" : "Chief Disciplinary Administrator"),
          phone: data.contact || "",
          email: data.email || "",
          address: data.address || "",
          photoUrl: data.profile || "",
          department: data.department || "",
          signatureData: data.signature_data || null,
          officeHours: data.office_hours || "Mon-Fri 1:00 PM - 4:00 PM",
          officeVenue: data.office_venue || "Guidance Office",
          remainingRecoveryKeys: data.remaining_recovery_keys ?? 5,
          recoveryKeyLength: Number(data.recovery_key_length) || DEFAULT_RECOVERY_KEY_LENGTH,
          twoFactorEnabled: !!data.two_factor_enabled,
          lastLogin: data.last_login ? new Date(data.last_login).toLocaleString() : "First session recorded",
        });
        const ownLength = Number(data.recovery_key_length) || DEFAULT_RECOVERY_KEY_LENGTH;
        setSelectedRecoveryKeyLength(ownLength);

        fetch("/api/auth/recovery/settings", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((policy: { superAdminKeyLength?: number; subAdminKeyLength?: number; recoveryKeyLength?: number } | null) => {
            if (!policy) return;
            if (typeof policy.superAdminKeyLength === "number") {
              setPolicySuperKeyLength(policy.superAdminKeyLength);
            }
            if (typeof policy.subAdminKeyLength === "number") {
              setPolicySubKeyLength(policy.subAdminKeyLength);
            }
            if (typeof policy.recoveryKeyLength === "number") {
              setSelectedRecoveryKeyLength(policy.recoveryKeyLength);
            }
          })
          .catch(() => {
            // Non-blocking fallback to profile length
          });

        if (data.full_name) {
          sessionStorage.setItem("fullName", data.full_name);
        }
        if (data.username) {
          sessionStorage.setItem("username", data.username);
        }

        setCredentialDraft({
          fullName: formatFormalNameInput(data.full_name || ""),
          username: data.username || "",
          designation: data.designation || (data.role?.includes("sub") ? "Registered Guidance Counselor (RGC)" : "Chief Disciplinary Administrator"),
          officeHours: data.office_hours || "Mon-Fri 1:00 PM - 4:00 PM",
          officeVenue: data.office_venue || "Guidance Office",
          contact: sanitizeContactNumber(data.contact || ""),
          address: data.address || "",
        });

        // If sub-admin, load caseload intelligence
        const fetchedRole = (data.role || "").toLowerCase();
        const fetchedDept = (data.department || "").toLowerCase();
        const isFetchedSubAdmin =
          fetchedRole.includes("sub") ||
          (Boolean(fetchedDept) && !fetchedDept.includes("super")) ||
          (sessionStorage.getItem("role") || "").toLowerCase().includes("sub");
        if (isFetchedSubAdmin) {
          fetch(`/api/profile/caseload-summary?department=${encodeURIComponent(data.department || "")}`)
            .then((r) => r.ok ? r.json() : null)
            .then((caseData) => {
              if (caseData) setCaseload(caseData);
            })
            .catch(console.error);
        } else {
          // If super admin, load counselor roster & database info & institutional settings
          fetch("/api/admin/counselor-roster")
            .then((r) => r.ok ? r.json() : null)
            .then((rosterData) => {
              if (rosterData?.roster) setRoster(rosterData.roster);
            })
            .catch(console.error);

          fetch("/api/admin/database-info")
            .then((r) => r.ok ? r.json() : null)
            .then((dbData) => {
              if (dbData) setDatabaseInfo(dbData);
            })
            .catch(console.error);

          fetch("/api/students")
            .then((r) => r.ok ? r.json() : null)
            .then((studentsData) => {
              if (Array.isArray(studentsData)) {
                setStudentMasterlistCount(studentsData.length);
              }
            })
            .catch(console.error);

          fetch("/api/admin/institutional-settings")
            .then((r) => r.ok ? r.json() : null)
            .then((instData) => {
              if (instData) {
                setInstSettings(instData);
                setInstDraft(instData);
              }
            })
            .catch(console.error);
        }
      } else {
        setProfileLoadError("Could not load profile details and security configuration.");
      }
    } catch (e) {
      console.error("Failed to load profile:", e);
      setProfileLoadError("Could not connect to the profile service. Please retry.");
    } finally {
      setLoadingProfile(false);
    }

    // Workstation audit
    fetch("/api/auth/sessions/current")
      .then((r) => r.ok ? r.json() : null)
      .then((ws) => {
        if (ws) setWorkstation(ws);
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadProfileData();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadProfileData]);

  const closeCredentialsModal = useCallback(
    (force = false) => {
      if (!isEditingCredentials || isClosingCredentials || (!force && savingCredentials)) return;
      setIsClosingCredentials(true);
      if (closeCredentialsTimerRef.current !== null) {
        window.clearTimeout(closeCredentialsTimerRef.current);
      }
      closeCredentialsTimerRef.current = window.setTimeout(() => {
        setIsEditingCredentials(false);
        setIsClosingCredentials(false);
        setCredentialsError(null);
        closeCredentialsTimerRef.current = null;
      }, 180);
    },
    [isClosingCredentials, isEditingCredentials, savingCredentials],
  );

  const openCredentialsModal = () => {
    if (closeCredentialsTimerRef.current !== null) {
      window.clearTimeout(closeCredentialsTimerRef.current);
      closeCredentialsTimerRef.current = null;
    }
    setCredentialDraft({
      fullName: formatFormalNameInput(profile.name || ""),
      username: profile.username || "",
      designation:
        profile.designation ||
        (isSubRole ? "Registered Guidance Counselor (RGC)" : "Chief Disciplinary Administrator"),
      officeHours: profile.officeHours || "Mon-Fri 1:00 PM - 4:00 PM",
      officeVenue: profile.officeVenue || "Guidance Office",
      contact: sanitizeContactNumber(profile.phone || ""),
      address: profile.address || "",
    });
    setCredentialsError(null);
    setIsClosingCredentials(false);
    setIsEditingCredentials(true);
  };

  useEffect(() => {
    return () => {
      if (closeCredentialsTimerRef.current !== null) {
        window.clearTimeout(closeCredentialsTimerRef.current);
      }
    };
  }, []);

  // ─── CANVAS DRAWING LOGIC ──────────────────────────────────────────────────

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    setHasInkStroke(false);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const getCanvasPos = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    setIsDrawing(true);
    setHasInkStroke(true);
    const { x, y } = getCanvasPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
  };

  const drawInk = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = getCanvasPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  // ─── SAVE SIGNATURE ────────────────────────────────────────────────────────

  const handleAdoptSignature = async () => {
    let finalSignatureUrl: string | null = null;
    if (signatureTab === "draw") {
      if (!hasInkStroke) {
        showErrorToast("Please draw your signature before adopting.");
        return;
      }
      const canvas = canvasRef.current;
      if (!canvas) return;
      finalSignatureUrl = trimCanvasTransparentPixels(canvas);
    } else {
      finalSignatureUrl = uploadPreview;
    }

    if (!finalSignatureUrl || savingSignature) return;

    setSavingSignature(true);
    try {
      const res = await fetch("/api/profile/signature", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signatureData: finalSignatureUrl }),
      });
      if (res.ok) {
        setProfile((prev) => ({ ...prev, signatureData: finalSignatureUrl }));
        setShowSignatureModal(false);
        setUploadPreview(null);
        setHasInkStroke(false);
        showSuccessToast("Official digital signature successfully adopted!");
      } else {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        showErrorToast(errData.error || "Could not save digital signature.");
      }
    } catch (e) {
      console.error("Signature save error:", e);
      showErrorToast("Could not save digital signature.");
    } finally {
      setSavingSignature(false);
    }
  };

  const handleRemoveSignature = () => {
    setConfirmAction("remove-signature");
  };

  const executeRemoveSignature = async () => {
    setConfirmBusy(true);
    try {
      const res = await fetch("/api/profile/signature", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signatureData: null }),
      });
      if (res.ok) {
        setProfile((prev) => ({ ...prev, signatureData: null }));
        setConfirmAction(null);
        showSuccessToast("Digital signature removed.");
      } else {
        setConfirmAction(null);
        showErrorToast("Could not remove digital signature.");
      }
    } catch (e) {
      console.error(e);
      setConfirmAction(null);
      showErrorToast("Could not remove digital signature.");
    } finally {
      setConfirmBusy(false);
    }
  };

  // ─── HANDLE UPLOAD PNG ─────────────────────────────────────────────────────

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.includes("png")) {
      showErrorToast("Please upload a transparent .png file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const tempCanvas = document.createElement("canvas");
        tempCanvas.width = img.naturalWidth;
        tempCanvas.height = img.naturalHeight;
        const ctx = tempCanvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          const trimmed = trimCanvasTransparentPixels(tempCanvas);
          setUploadPreview(trimmed);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  // ─── SAVE CREDENTIALS & CONSULTATION HOURS ─────────────────────────────────

  const handleSaveCredentials = async () => {
    const normalizedName = formatFormalNameInput(credentialDraft.fullName.trim());
    if (!normalizedName) {
      const msg = "Full name cannot be empty.";
      setCredentialsError(msg);
      showErrorToast(msg);
      return;
    }

    const trimmedUsername = credentialDraft.username.trim();
    if (isSuperAdmin) {
      if (!trimmedUsername) {
        const msg = "Username cannot be empty.";
        setCredentialsError(msg);
        showErrorToast(msg);
        return;
      }
      if (/\s/.test(trimmedUsername)) {
        const msg = "Username cannot contain spaces.";
        setCredentialsError(msg);
        showErrorToast(msg);
        return;
      }
    }

    setCredentialsError(null);
    setSavingCredentials(true);
    try {
      const payload = {
        ...credentialDraft,
        fullName: normalizedName,
        ...(isSuperAdmin ? { username: trimmedUsername } : { username: undefined }),
      };
      const res = await fetch("/api/profile/credentials", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await res.json().catch(() => ({}))) as {
        error?: string;
        fullName?: string;
        username?: string;
      };
      if (!res.ok) {
        const errMsg = result.error || "Failed to update profile and credentials.";
        setCredentialsError(errMsg);
        showErrorToast(errMsg);
        return;
      }
      const savedName = result.fullName || normalizedName;
      const savedUsername = result.username || (isSuperAdmin ? trimmedUsername : profile.username);
      setProfile((prev) => ({
        ...prev,
        name: savedName,
        username: savedUsername,
        designation: credentialDraft.designation,
        officeHours: credentialDraft.officeHours,
        officeVenue: credentialDraft.officeVenue,
        phone: credentialDraft.contact,
        address: credentialDraft.address,
      }));
      setCredentialDraft((prev) => ({
        ...prev,
        fullName: savedName,
        username: savedUsername,
      }));
      sessionStorage.setItem("fullName", savedName);
      if (isSuperAdmin && savedUsername) {
        sessionStorage.setItem("username", savedUsername);
      }
      window.dispatchEvent(new Event("svms:identity-updated"));
      if (isEditingCredentials) {
        closeCredentialsModal(true);
      }
      showSuccessToast("Profile credentials updated successfully!");
    } catch (e) {
      console.error(e);
      const errMsg = "Failed to update profile and credentials.";
      setCredentialsError(errMsg);
      showErrorToast(errMsg);
    } finally {
      setSavingCredentials(false);
    }
  };

  // ─── WORKSTATION REVOCATION ────────────────────────────────────────────────

  const handleTerminateOtherSessions = () => {
    setConfirmAction("terminate-sessions");
  };

  const executeTerminateOtherSessions = async () => {
    setConfirmBusy(true);
    try {
      const res = await fetch("/api/auth/sessions/other", { method: "DELETE" });
      if (res.ok) {
        const data = await res.json();
        setWorkstation((prev) => ({ ...prev, otherSessionsCount: 0 }));
        setConfirmAction(null);
        showSuccessToast(`Terminated ${data.terminatedCount || 0} other active workstation session(s).`);
      } else {
        setConfirmAction(null);
        showErrorToast("Could not revoke other active sessions.");
      }
    } catch (e) {
      console.error(e);
      setConfirmAction(null);
      showErrorToast("Could not revoke other active sessions.");
    } finally {
      setConfirmBusy(false);
    }
  };

  // ─── RECOVERY KEYS REGENERATION ───────────────────────────────────────────

  const handleSaveRecoveryLengthPolicy = async (target: "own" | "super_admin" | "sub_admin", nextLength: number) => {
    setSavingRecoveryPolicy(true);
    try {
      const payload =
        target === "super_admin"
          ? { superAdminKeyLength: nextLength }
          : target === "sub_admin"
            ? { subAdminKeyLength: nextLength }
            : { recoveryKeyLength: nextLength };
      const res = await fetch("/api/auth/recovery/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showErrorToast(data.error || "Failed to update recovery key length preference.");
        return;
      }
      if (typeof data.superAdminKeyLength === "number") {
        setPolicySuperKeyLength(data.superAdminKeyLength);
      }
      if (typeof data.subAdminKeyLength === "number") {
        setPolicySubKeyLength(data.subAdminKeyLength);
      }
      if (typeof data.recoveryKeyLength === "number") {
        setSelectedRecoveryKeyLength(data.recoveryKeyLength);
        setProfile((prev) => ({ ...prev, recoveryKeyLength: data.recoveryKeyLength }));
      }
      setToastNotice({
        kind: "success",
        title: "Recovery Key Policy Saved",
        message: `Recovery key length saved (${nextLength} characters per key).`,
      });
    } catch {
      showErrorToast("Could not save recovery key length setting.");
    } finally {
      setSavingRecoveryPolicy(false);
    }
  };

  const handleRegenerateRecovery = async (e: FormEvent) => {
    e.preventDefault();
    setRecoveryBusy(true);
    setRecoveryError(null);
    try {
      const res = await fetch("/api/auth/recovery/regenerate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: recoveryPassword,
          totpCode: recoveryTotp,
          recoveryKeyLength: selectedRecoveryKeyLength,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRecoveryError(data.error || "Failed to regenerate recovery keys.");
      } else {
        const appliedLen = Number(data.recoveryKeyLength || selectedRecoveryKeyLength);
        setFreshRecoveryKeys(data.recoveryCodes);
        setGeneratedRecoveryKeyLength(appliedLen);
        setProfile((prev) => ({
          ...prev,
          remainingRecoveryKeys: data.recoveryCodes.length,
          recoveryKeyLength: appliedLen,
        }));
        if (isSuperAdmin) {
          setPolicySuperKeyLength(appliedLen);
        } else {
          setPolicySubKeyLength(appliedLen);
        }
        setRecoveryStep("display");
      }
    } catch {
      setRecoveryError("Could not connect to authentication vault.");
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleDownloadRecoveryTxt = () => {
    const textContent = `======================================================
SVMS MFMC - EMERGENCY SINGLE-USE RECOVERY KEYS
Account: ${profile.username} (${profile.role})
Generated: ${new Date().toLocaleString()}
======================================================
IMPORTANT NOTICE:
Each key can only be used ONCE to authenticate if you lose
access to your 2FA authenticator app. Store this in a secure
password vault or physical safe.
------------------------------------------------------
${freshRecoveryKeys.map((k, idx) => `${idx + 1}. ${k}`).join("\n")}
======================================================`;

    const blob = new Blob([textContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `svms-recovery-keys-${profile.username}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyRecoveryKeys = () => {
    navigator.clipboard.writeText(freshRecoveryKeys.join("\n"));
    setCopiedKeys(true);
    setTimeout(() => setCopiedKeys(false), 2500);
  };

  // ─── 2FA MIGRATION WIZARD ─────────────────────────────────────────────────

  const handleMigrateInit = async (e: FormEvent) => {
    e.preventDefault();
    setMigrateBusy(true);
    setMigrateError(null);
    try {
      const res = await fetch("/api/auth/2fa/migrate-init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: migratePassword, totpCode: migrateCurrentTotp }),
      });
      const data = await res.json();
      if (data.serverTimeMs) recordServerTimeOffset(data.serverTimeMs);
      if (!res.ok) {
        setMigrateError(data.error || "Verification failed.");
      } else {
        setMigrateChallengeToken(data.challengeToken);
        setMigrateSecret(data.secret);
        setMigrateQrCode(data.qrCode);
        setMigrateStep(2);
      }
    } catch {
      setMigrateError("Failed to initiate migration.");
    } finally {
      setMigrateBusy(false);
    }
  };

  const handleMigrateConfirm = async (e: FormEvent) => {
    e.preventDefault();
    setMigrateBusy(true);
    setMigrateError(null);
    try {
      const res = await fetch("/api/auth/2fa/migrate-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeToken: migrateChallengeToken, newTotpCode: migrateNewTotp }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMigrateError(data.error || "Invalid code from new device.");
      } else {
        setShowMigrateModal(false);
        setMigrateStep(1);
        setMigratePassword("");
        setMigrateCurrentTotp("");
        setMigrateNewTotp("");
        showSuccessToast("2FA successfully migrated to your new device!");
      }
    } catch {
      setMigrateError("Failed to confirm migration.");
    } finally {
      setMigrateBusy(false);
    }
  };

  // ─── ENCRYPTED DATABASE BACKUP (.svms-enc) & RESTORE ──────────────────────

  const handleDownloadBackup = async (e: FormEvent) => {
    e.preventDefault();
    setBackupBusy(true);
    setBackupError(null);
    try {
      const res = await fetch("/api/admin/database-backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: backupPassword,
          totpCode: backupTotp.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setBackupError(data.error || "Password or TOTP verification failed.");
      } else {
        const blob = await res.blob();
        const dateStr = new Date().toISOString().split("T")[0];
        const filename = `svms-mfmc-backup-${dateStr}.svms-enc`;
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
        setShowBackupModal(false);
        setBackupPassword("");
        setBackupTotp("");
        showSuccessToast("Encrypted database backup (.svms-enc) downloaded.");
      }
    } catch {
      setBackupError("Encrypted backup generation failed.");
    } finally {
      setBackupBusy(false);
    }
  };

  const handleEncryptedFileSelect = (file: File | null) => {
    setBackupError(null);
    setRestoreVerificationResult(null);
    if (!file) {
      setRestoreFileBase64("");
      setRestoreFileName("");
      return;
    }
    setRestoreFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      setRestoreFileBase64(base64);
    };
    reader.readAsDataURL(file);
  };

  const handleVerifyOrRestoreBackup = async (mode: "verify" | "restore", confirmedRestore = false) => {
    if (!restoreFileBase64 || !backupPassword) {
      setBackupError("Select a .svms-enc file and enter the encryption password.");
      return;
    }
    if (mode === "restore" && !confirmedRestore) {
      setConfirmAction("restore-backup");
      return;
    }
    setBackupBusy(true);
    setBackupError(null);
    try {
      const res = await fetch("/api/admin/backup/restore-encrypted", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: backupPassword,
          totpCode: backupTotp.trim() || undefined,
          fileBase64: restoreFileBase64,
          mode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBackupError(data.error || "Could not verify or decrypt .svms-enc archive.");
        setRestoreVerificationResult(null);
      } else {
        setRestoreVerificationResult(data);
        if (mode === "restore") {
          showSuccessToast("Encrypted .svms-enc database snapshot verified and restored!");
        } else {
          showSuccessToast("Backup file verified successfully.");
        }
      }
    } catch {
      setBackupError("Failed to process .svms-enc backup archive.");
    } finally {
      setBackupBusy(false);
    }
  };

  // ─── MASTER INSTITUTIONAL SETTINGS ────────────────────────────────────────

  const handleSaveInstitutional = async (e: FormEvent) => {
    e.preventDefault();
    setSavingInst(true);
    try {
      const res = await fetch("/api/admin/institutional-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(instDraft),
      });
      if (res.ok) {
        setInstSettings({ ...instDraft });
        setShowInstModal(false);
        showSuccessToast("Institutional letterhead and seal settings updated!");
      } else {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        showErrorToast(errData.error || "Could not update institutional settings.");
      }
    } catch (e) {
      console.error(e);
      showErrorToast("Could not update institutional settings.");
    } finally {
      setSavingInst(false);
    }
  };

  // ─── PASSWORD CHANGE ──────────────────────────────────────────────────────

  const handleSavePassword = async () => {
    if (!currentPasswordInput || !newPasswordInput) {
      setPasswordModalMessage("Please fill out all password fields.");
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordModalMessage("New password confirmation does not match.");
      return;
    }
    setSavingPassword(true);
    try {
      const res = await fetch("/api/profile/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: currentPasswordInput, newPassword: newPasswordInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPasswordModalMessage(data.error || "Password change failed.");
      } else {
        setShowPasswordModal(false);
        setCurrentPasswordInput("");
        setNewPasswordInput("");
        setConfirmPasswordInput("");
        showSuccessToast("Password updated successfully! Other sessions revoked.");
      }
    } catch {
      setPasswordModalMessage("Could not update password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const showSuccessToast = (msg: string, title = "Settings Updated") => {
    setToastNotice({ kind: "success", title, message: msg });
  };

  const showErrorToast = (msg: string, title = "Action Blocked") => {
    setToastNotice({ kind: "error", title, message: msg });
  };

  const isInitialLoading = loadingProfile && !profile.username;
  const recoveryBadgeTone =
    profile.remainingRecoveryKeys >= 3
      ? "green"
      : profile.remainingRecoveryKeys >= 1
        ? "amber"
        : "red";
  const scheduleHoursTrimmed = credentialDraft.officeHours.trim();
  const scheduleVenueTrimmed = credentialDraft.officeVenue.trim();
  const scheduleDirty =
    scheduleHoursTrimmed !== (profile.officeHours || "").trim() ||
    scheduleVenueTrimmed !== (profile.officeVenue || "").trim();
  const canSaveSchedule =
    !savingCredentials && Boolean(scheduleHoursTrimmed) && Boolean(scheduleVenueTrimmed) && scheduleDirty;
  const canAdoptSignature =
    !savingSignature && (signatureTab === "draw" ? hasInkStroke : Boolean(uploadPreview));
  const canCheckBackup =
    !backupBusy && Boolean(restoreFileBase64) && Boolean(backupPassword.trim());
  const canRestoreBackup =
    canCheckBackup && backupTotp.trim().length === 6;

  return (
    <div className="ps-app ps-shell-root">
      <AppHeader moduleName={headerModuleName} accent={headerAccent} />

      <div className="ps-lower">
        <AdminSidebar variant={sidebarVariant} />

        <main className="ps-main" aria-label="Profile and system security workspace">
          <div className="ps-workspace">
            {/* Compact Enterprise Header Bar */}
            <header className="ps-header-bar">
              <div className="ps-header-left">
                <SettingsBreadcrumb variant={sidebarVariant} currentLabel="Profile & Account Security" />
                <div className="ps-header-title-row">
                  <h1 className="ps-header-title">Profile &amp; Account Security</h1>
                </div>
                <p className="ps-header-sub">
                  <span className="ps-header-scope">
                    {isSuperAdmin
                      ? "Super Admin · Institutional Oversight"
                      : `${resolvedDepartment || "Department"} · Sub Admin`}
                  </span>
                  <span>
                    — Manage verified credentials, signatory seal, security controls, and active sessions.
                  </span>
                </p>
              </div>

              <div className="ps-header-actions svms-common-region" role="group" aria-label="Profile settings actions">
                <button
                  type="button"
                  className="ps-btn ps-btn-outline"
                  disabled={loadingProfile}
                  onClick={() => void loadProfileData()}
                >
                  <RefreshCw size={16} strokeWidth={1.75} />
                  <span>{loadingProfile ? "Refreshing..." : "Refresh"}</span>
                </button>
                <button
                  type="button"
                  className="ps-btn ps-btn-primary"
                  onClick={openCredentialsModal}
                >
                  <Edit3 size={16} strokeWidth={1.75} />
                  <span>Edit Credentials</span>
                </button>
              </div>
            </header>

            {profileLoadError && (
              <PopupAlertBanner
                kind="error"
                compact
                message={
                  <span className="ps-error-row">
                    <span>{profileLoadError}</span>
                    <button
                      type="button"
                      className="svms-popup-btn svms-popup-btn--secondary svms-popup-btn--sm"
                      onClick={() => void loadProfileData()}
                    >
                      Retry
                    </button>
                  </span>
                }
              />
            )}

            {/* Security Posture Strip (4 Fitts-compliant quick-action tiles) */}
            <div className="svms-posture-strip" role="region" aria-label="Account security posture summary">
              <button
                type="button"
                className={`svms-posture-tile${!isInitialLoading && !profile.twoFactorEnabled ? " is-attention" : ""}`}
                onClick={() => {
                  setMigrateStep(1);
                  setMigratePassword("");
                  setMigrateCurrentTotp("");
                  setMigrateNewTotp("");
                  setMigrateError(null);
                  setShowMigrateModal(true);
                }}
              >
                <span className="svms-posture-tile__copy">
                  <span className="svms-posture-tile__label">Authenticator (2FA)</span>
                  <span className="svms-posture-tile__val">
                    {isInitialLoading ? "—" : profile.twoFactorEnabled ? "Protected" : "Setup Pending"}
                  </span>
                </span>
                <span className="svms-posture-tile__icon" aria-hidden="true">
                  <Smartphone size={17} strokeWidth={1.85} />
                </span>
              </button>

              <button
                type="button"
                className={`svms-posture-tile${!isInitialLoading && profile.remainingRecoveryKeys <= 2 ? " is-attention" : ""}`}
                onClick={() => {
                  setRecoveryStep("auth");
                  setRecoveryPassword("");
                  setRecoveryTotp("");
                  setRecoveryError(null);
                  setSelectedRecoveryKeyLength(profile.recoveryKeyLength || DEFAULT_RECOVERY_KEY_LENGTH);
                  setShowRecoveryModal(true);
                }}
              >
                <span className="svms-posture-tile__copy">
                  <span className="svms-posture-tile__label">Recovery Key Vault</span>
                  <span className="svms-posture-tile__val">
                    {isInitialLoading ? "—" : `${profile.remainingRecoveryKeys} / 5 keys`}
                  </span>
                </span>
                <span className="svms-posture-tile__icon" aria-hidden="true">
                  <KeyRound size={17} strokeWidth={1.85} />
                </span>
              </button>

              <button
                type="button"
                className="svms-posture-tile"
                onClick={() => {
                  setHasInkStroke(false);
                  setUploadPreview(null);
                  setShowSignatureModal(true);
                  setTimeout(clearCanvas, 100);
                }}
              >
                <span className="svms-posture-tile__copy">
                  <span className="svms-posture-tile__label">Digital Signature</span>
                  <span className="svms-posture-tile__val">
                    {isInitialLoading ? "—" : profile.signatureData ? "Optional · On File" : "Optional (Wet Ink)"}
                  </span>
                </span>
                <span className="svms-posture-tile__icon" aria-hidden="true">
                  <PenTool size={17} strokeWidth={1.85} />
                </span>
              </button>

              <button
                type="button"
                className={`svms-posture-tile${workstation.otherSessionsCount > 0 ? " is-attention" : ""}`}
                onClick={() => workstationSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
              >
                <span className="svms-posture-tile__copy">
                  <span className="svms-posture-tile__label">Other Terminals</span>
                  <span className="svms-posture-tile__val">
                    {isInitialLoading ? "—" : `${workstation.otherSessionsCount} active`}
                  </span>
                </span>
                <span className="svms-posture-tile__icon" aria-hidden="true">
                  <ShieldCheck size={17} strokeWidth={1.85} />
                </span>
              </button>
            </div>

            {/* Asymmetric 70% / 30% Desktop Split */}
            <div className={`ps-split-grid rpt-switch-stage ${settingsSwitch.switchDirClass}`}>
              {/* LEFT 70%: PROFILE DETAILS & SYSTEM SECURITY */}
              <div className="ps-primary-column">
                <section className="ps-panel" aria-labelledby="ps-identity-heading">
                  <div className="ps-panel-header">
                    <div className="ps-panel-title-wrap">
                      <h2 id="ps-identity-heading" className="ps-panel-title">
                        Profile Details
                      </h2>
                      <p className="ps-panel-sub">
                        Verified account identity, department assignment, and official digital
                        signatory seal
                      </p>
                    </div>
                    <span className="ps-badge slate">
                      {profile.role || "Administrator"}
                    </span>
                  </div>

                  <div className="ps-panel-body">
                    <div className="ps-identity-strip">
                      <div className="ps-initials-mark" aria-hidden="true">
                        {isInitialLoading ? "··" : profileInitials}
                      </div>
                      <div className="ps-identity-summary">
                        {isInitialLoading ? (
                          <>
                            <span className="ps-skeleton-bar ps-skeleton-bar--title" />
                            <span className="ps-skeleton-bar ps-skeleton-bar--sub" />
                          </>
                        ) : (
                          <>
                            <div className="ps-name-row">
                              <span className="ps-full-name">
                                {profile.name || profile.username || "—"}
                              </span>
                              {isSuperAdmin && profile.employeeId && (
                                <span className="ps-badge slate ps-mono">
                                  ID: {profile.employeeId}
                                </span>
                              )}
                            </div>
                            <div className="ps-designation-line">
                              {profile.designation || profile.position || "Guidance & Disciplinary Officer"}
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="ps-meta-grid">
                      {isInitialLoading ? (
                        <>
                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">Username</span>
                            <span className="ps-skeleton-bar ps-skeleton-bar--val" />
                          </div>
                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">Department</span>
                            <span className="ps-skeleton-bar ps-skeleton-bar--val" />
                          </div>
                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">Contact Number</span>
                            <span className="ps-skeleton-bar ps-skeleton-bar--val" />
                          </div>
                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">Email Address</span>
                            <span className="ps-skeleton-bar ps-skeleton-bar--val" />
                          </div>
                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">Office Venue</span>
                            <span className="ps-skeleton-bar ps-skeleton-bar--val" />
                          </div>
                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">Office Hours</span>
                            <span className="ps-skeleton-bar ps-skeleton-bar--val" />
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">Username</span>
                            <span className="ps-meta-val ps-mono">@{profile.username || "—"}</span>
                          </div>

                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">Department</span>
                            <span className="ps-meta-val">
                              {resolvedDepartment || "Institutional Oversight"}
                            </span>
                          </div>

                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">Contact Number</span>
                            <span className="ps-meta-val ps-mono">{profile.phone || "—"}</span>
                          </div>

                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">Email Address</span>
                            <span className="ps-meta-val ps-mono">{profile.email || "—"}</span>
                          </div>

                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">Office Venue</span>
                            <span className="ps-meta-val">{profile.officeVenue || "Guidance Office"}</span>
                          </div>

                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">Office Hours</span>
                            <span className="ps-meta-val ps-mono-nums">{profile.officeHours || "Mon-Fri 1-4 PM"}</span>
                          </div>
                        </>
                      )}
                    </div>

                    <hr className="ps-divider" />

                    {/* Optional Digital Signatory Seal */}
                    <div>
                      <div className="ps-sig-header-row">
                        <h3 className="ps-sig-heading">Digital Signatory Seal</h3>
                        {profile.signatureData ? (
                          <span className="svms-baseline-text">
                            <span className="svms-baseline-dot is-clean" aria-hidden="true" />
                            <span>Active on PDFs (optional)</span>
                          </span>
                        ) : (
                          <span className="svms-baseline-muted">
                            Optional · Wet signature used by default
                          </span>
                        )}
                      </div>

                      <div className="ps-sig-row">
                        <div className="ps-sig-preview-card">
                          {profile.signatureData ? (
                            <img
                              src={profile.signatureData}
                              alt="Administrator Digital Signature"
                              className="ps-sig-img"
                            />
                          ) : (
                            <div className="ps-sig-empty">
                              <p className="ps-sig-empty-title">
                                Optional · Wet Ink Default
                              </p>
                              <span className="ps-sig-empty-sub">
                                Leave empty to sign printed PDFs manually
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="ps-sig-actions">
                          <button
                            type="button"
                            className="ps-btn ps-btn-primary ps-btn-sm"
                            onClick={() => {
                              setHasInkStroke(false);
                              setUploadPreview(null);
                              setShowSignatureModal(true);
                              setTimeout(clearCanvas, 100);
                            }}
                          >
                            <PenTool size={15} strokeWidth={1.75} />
                            {profile.signatureData
                              ? "Update / Re-draw Signature"
                              : "Add Optional Signature"}
                          </button>

                          {profile.signatureData && (
                            <button
                              type="button"
                              className="ps-btn ps-btn-danger ps-btn-sm"
                              onClick={handleRemoveSignature}
                            >
                              <Trash2 size={15} strokeWidth={1.75} />
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Panel 2: System Security & Recovery */}
                <section className="ps-panel" aria-labelledby="ps-security-heading">
                  <div className="ps-panel-header">
                    <div className="ps-panel-title-wrap">
                      <h2 id="ps-security-heading" className="ps-panel-title">
                        System Security &amp; Recovery
                      </h2>
                      <p className="ps-panel-sub">
                        Authentication protection, recovery vault policies, and database maintenance
                      </p>
                    </div>
                  </div>

                  <div className="ps-panel-body">
                    <p className="ps-group-heading">Authentication &amp; Access</p>
                    <div className="ps-setting-row">
                      <div className="ps-setting-copy">
                        <div className="ps-setting-title-line">
                          <span className="ps-setting-title">Account Password</span>
                        </div>
                        <p className="ps-setting-desc">
                          Update your account password to keep your sign-in protected.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="ps-btn ps-btn-outline ps-btn-sm"
                        onClick={() => setShowPasswordModal(true)}
                      >
                        <Lock size={15} strokeWidth={1.75} />
                        Change Password
                      </button>
                    </div>

                    <hr className="ps-divider" />

                    <div className="ps-setting-row">
                      <div className="ps-setting-copy">
                        <div className="ps-setting-title-line">
                          <span className="ps-setting-title">Authenticator (2FA)</span>
                          {profile.twoFactorEnabled ? (
                            <span className="svms-baseline-text">
                              <span className="svms-baseline-dot is-clean" aria-hidden="true" />
                              <span>2FA active</span>
                            </span>
                          ) : (
                            <span className="ps-badge amber">
                              <span className="ps-status-dot" aria-hidden="true" />
                              Setup Pending
                            </span>
                          )}
                        </div>
                        <p className="ps-setting-desc">
                          Move your 2-step authenticator app to a new mobile device after verifying
                          your current code.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="ps-btn ps-btn-outline ps-btn-sm"
                        onClick={() => {
                          setMigrateStep(1);
                          setMigratePassword("");
                          setMigrateCurrentTotp("");
                          setMigrateNewTotp("");
                          setMigrateError(null);
                          setShowMigrateModal(true);
                        }}
                      >
                        <Smartphone size={15} strokeWidth={1.75} />
                        Migrate 2FA Device
                      </button>
                    </div>

                    <hr className="ps-divider" />

                    <p className="ps-group-heading">Data &amp; Recovery Vault</p>
                    <div className="ps-setting-row">
                      <div className="ps-setting-copy">
                        <div className="ps-setting-title-line">
                          <span className="ps-setting-title">Emergency Recovery Key Vault</span>
                          {profile.remainingRecoveryKeys >= 3 ? (
                            <span className="svms-baseline-muted ps-mono">
                              {profile.remainingRecoveryKeys} / 5 Available · {profile.recoveryKeyLength} chars
                            </span>
                          ) : (
                            <span className={`ps-badge ${recoveryBadgeTone} ps-mono`}>
                              Low Vault: {profile.remainingRecoveryKeys} / 5 Available
                            </span>
                          )}
                        </div>
                        <p className="ps-setting-desc">
                          Single-use emergency recovery keys grant sign-in access if your authenticator
                          device is lost or de-synced.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="ps-btn ps-btn-outline ps-btn-sm"
                        onClick={() => {
                          setRecoveryStep("auth");
                          setRecoveryPassword("");
                          setRecoveryTotp("");
                          setRecoveryError(null);
                          setSelectedRecoveryKeyLength(profile.recoveryKeyLength || DEFAULT_RECOVERY_KEY_LENGTH);
                          setShowRecoveryModal(true);
                        }}
                      >
                        <RefreshCw size={15} strokeWidth={1.75} />
                        Regenerate Recovery Keys
                      </button>
                    </div>

                    <hr className="ps-divider" />

                    <div className="ps-setting-row">
                      <div className="ps-setting-copy">
                        <div className="ps-setting-title-line">
                          <span className="ps-setting-title">Recovery Key Length Preference</span>
                          <span className="ps-badge slate ps-mono">
                            {formatRecoveryKeyPreview(isSuperAdmin ? policySuperKeyLength : selectedRecoveryKeyLength)}
                          </span>
                        </div>
                        <p className="ps-setting-desc">
                          {isSuperAdmin
                            ? "Default format for newly generated Super Admin and Sub-Admin vaults."
                            : "Default format for newly generated or replaced recovery keys."}
                        </p>
                      </div>
                      <div className="ps-policy-controls">
                        {isSuperAdmin ? (
                          <>
                            <div className="ps-policy-field">
                              <label htmlFor="ps-policy-super-len" className="ps-policy-label">
                                Super Admin Keys
                              </label>
                              <UnifiedSelect
                                id="ps-policy-super-len"
                                value={String(policySuperKeyLength)}
                                disabled={savingRecoveryPolicy}
                                onChange={(e) => void handleSaveRecoveryLengthPolicy("super_admin", Number(e.target.value))}
                              >
                                {RECOVERY_KEY_LENGTH_OPTIONS.map((opt) => (
                                  <option key={opt.length} value={opt.length}>
                                    {opt.label}
                                  </option>
                                ))}
                              </UnifiedSelect>
                            </div>
                            <div className="ps-policy-field">
                              <label htmlFor="ps-policy-sub-len" className="ps-policy-label">
                                Sub Admin Keys
                              </label>
                              <UnifiedSelect
                                id="ps-policy-sub-len"
                                value={String(policySubKeyLength)}
                                disabled={savingRecoveryPolicy}
                                onChange={(e) => void handleSaveRecoveryLengthPolicy("sub_admin", Number(e.target.value))}
                              >
                                {RECOVERY_KEY_LENGTH_OPTIONS.map((opt) => (
                                  <option key={opt.length} value={opt.length}>
                                    {opt.label}
                                  </option>
                                ))}
                              </UnifiedSelect>
                            </div>
                          </>
                        ) : (
                          <div className="ps-policy-field ps-policy-field--single">
                            <label htmlFor="ps-policy-own-len" className="ps-policy-label">
                              Sub Admin Key Length
                            </label>
                            <UnifiedSelect
                              id="ps-policy-own-len"
                              value={String(selectedRecoveryKeyLength)}
                              disabled={savingRecoveryPolicy}
                              onChange={(e) => void handleSaveRecoveryLengthPolicy("own", Number(e.target.value))}
                            >
                              {RECOVERY_KEY_LENGTH_OPTIONS.map((opt) => (
                                <option key={opt.length} value={opt.length}>
                                  {opt.label}
                                </option>
                              ))}
                            </UnifiedSelect>
                          </div>
                        )}
                      </div>
                    </div>

                    {isSuperAdmin && (
                      <>
                        <hr className="ps-divider" />
                        <div className="ps-setting-row">
                          <div className="ps-setting-copy">
                            <div className="ps-setting-title-line">
                              <span className="ps-setting-title">Student Masterlist Database</span>
                              <span className="ps-badge slate ps-mono">
                                {studentMasterlistCount} Enrolled Student{studentMasterlistCount === 1 ? "" : "s"}
                              </span>
                            </div>
                            <p className="ps-setting-desc">
                              Upload or sync the student masterlist in any supported format (`.xlsx`, `.csv`, or spreadsheet paste) so student fields auto-fill across all forms.
                            </p>
                          </div>
                          <button
                            type="button"
                            className="ps-btn ps-btn-primary ps-btn-sm"
                            onClick={() => setShowStudentImportModal(true)}
                          >
                            <Upload size={15} strokeWidth={1.75} />
                            Upload Masterlist
                          </button>
                        </div>

                        <hr className="ps-divider" />
                        <div className="ps-setting-row">
                          <div className="ps-setting-copy">
                            <div className="ps-setting-title-line">
                              <span className="ps-setting-title">Encrypted Database Backup (.svms-enc)</span>
                              <span className="ps-badge slate ps-mono">
                                Size: {databaseInfo?.sizeFormatted || "1.4 MB"}
                              </span>
                            </div>
                            <p className="ps-setting-desc">
                              Download an encrypted backup copy of the system database, or verify and restore an existing `.svms-enc` backup file.
                            </p>
                          </div>
                          <button
                            type="button"
                            className="ps-btn ps-btn-primary ps-btn-sm"
                            onClick={() => {
                              setBackupPassword("");
                              setBackupTotp("");
                              setBackupError(null);
                              setRestoreVerificationResult(null);
                              setShowBackupModal(true);
                            }}
                          >
                            <Download size={15} strokeWidth={1.75} />
                            Database Backup (.svms-enc)
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </section>
              </div>

              {/* RIGHT 30% RAIL: SYSTEM AUTHORITY / CASELOAD & WORKSTATION */}
              <aside className="ps-rail-column" aria-label="Operational context and terminal audit">
                <section className="ps-panel">
                  {isSuperAdmin ? (
                    <>
                      <div className="ps-panel-header" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
                        <div className="ps-panel-title-wrap">
                          <h2 className="ps-panel-title">Department Counselors Overview</h2>
                          <p className="ps-panel-sub">
                            Admin role and assigned counselors across 4 departments
                          </p>
                        </div>
                        <div style={{ flexShrink: 0 }}>
                          <RowActionMenu
                            ariaLabel="Counselor oversight actions"
                            title="Manage counselor accounts"
                            items={[
                              {
                                key: "manage-users",
                                label: "Manage User Accounts",
                                icon: <Lock size={14} aria-hidden="true" />,
                                onSelect: () => navigate("/user-management"),
                              },
                            ]}
                          />
                        </div>
                      </div>

                      <div className="ps-panel-body">
                        <div className="ps-authority-banner">
                          <p className="ps-authority-title">Main Super Admin Access</p>
                          <p className="ps-authority-desc">
                            Authorized for school-wide disciplinary review, behavioral contracts,
                            suspension notices, and final case resolutions.
                          </p>
                        </div>

                        <hr className="ps-divider" />

                        <div className="ps-roster-head">
                          <strong className="ps-roster-title">
                            4-Department Counselor Roster
                          </strong>
                          <span className="ps-roster-count">
                            {roster.length} Units
                          </span>
                        </div>

                        <div className="ps-roster-list">
                          {roster.map((c) => (
                            <div key={c.department} className="ps-roster-item">
                              <div className="ps-roster-person-wrap">
                                <div className="ps-roster-dept">{c.department}</div>
                                <div className="ps-roster-name">
                                  {c.assigned ? (
                                    <span className="ps-roster-person">{formatFormalNameInput(c.fullName)}</span>
                                  ) : (
                                    <span>Unassigned / Vacant</span>
                                  )}
                                </div>
                              </div>

                              <div className="ps-roster-stats">
                                {c.twoFactorEnabled ? (
                                  <span className="svms-baseline-muted">2FA</span>
                                ) : (
                                  <span className="ps-badge amber">No 2FA</span>
                                )}
                                <span className="ps-badge slate ps-mono">{c.openCases}</span>
                                <div
                                  className={`ps-dot ${c.isOnline ? "online" : ""}`}
                                  title={c.isOnline ? "Counselor Active on Session" : "Offline"}
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        <hr className="ps-divider" />

                        <div className="ps-setting-row">
                          <div className="ps-letterhead-copy">
                            <div className="ps-meta-label">Master Institutional Letterhead</div>
                            <div className="ps-letterhead-title">
                              {instSettings.institutionName} · Pres. {instSettings.institutionPresident}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="ps-btn ps-btn-outline ps-btn-sm"
                            onClick={() => {
                              setInstDraft({ ...instSettings });
                              setShowInstModal(true);
                            }}
                          >
                            <Edit3 size={14} strokeWidth={1.75} />
                            Edit
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="ps-panel-header">
                        <div className="ps-panel-title-wrap">
                          <h2 className="ps-panel-title">Department Caseload</h2>
                          <p className="ps-panel-sub">
                            Active case workload and scheduled consultation hours
                          </p>
                        </div>
                        <span className="ps-badge slate">
                          {resolvedDepartment || "Guidance Office"}
                        </span>
                      </div>

                      <div className="ps-panel-body">
                        <ul className="ps-kv-list">
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Active Investigations</span>
                            <span className="ps-kv-val">{caseload.activeInvestigations}</span>
                          </li>
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Pending Actions</span>
                            <span className="ps-kv-val">{caseload.pendingSanctions}</span>
                          </li>
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Parent Conferences</span>
                            <span className="ps-kv-val">{caseload.scheduledConferences}</span>
                          </li>
                        </ul>

                        <hr className="ps-divider" />

                        <div>
                          <div className="ps-schedule-title">
                            Designated Consultation Hours
                          </div>
                          <p className="ps-schedule-desc">
                            Pre-populates appointment slots on Parent Summons notices and Behavioral
                            Contracts.
                          </p>

                          <div className="ps-schedule-grid">
                            <div>
                              <label htmlFor="ps-rail-hours" className="ps-field-label">Consultation Hours</label>
                              <input
                                id="ps-rail-hours"
                                className="ps-input"
                                value={credentialDraft.officeHours}
                                onChange={(e) =>
                                  setCredentialDraft({
                                    ...credentialDraft,
                                    officeHours: e.target.value,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label htmlFor="ps-rail-venue" className="ps-field-label">Room / Venue</label>
                              <input
                                id="ps-rail-venue"
                                className="ps-input"
                                value={credentialDraft.officeVenue}
                                onChange={(e) =>
                                  setCredentialDraft({
                                    ...credentialDraft,
                                    officeVenue: e.target.value,
                                  })
                                }
                              />
                            </div>
                          </div>

                          <button
                            type="button"
                            className="ps-btn ps-btn-primary ps-btn-sm ps-btn-full"
                            disabled={!canSaveSchedule}
                            title={
                              !scheduleDirty
                                ? "Edit consultation hours or room to enable saving"
                                : "Save updated conference schedule"
                            }
                            onClick={handleSaveCredentials}
                          >
                            <Save size={15} strokeWidth={1.75} />
                            {savingCredentials ? "Saving..." : "Update Conference Schedule"}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </section>

                {/* Rail Panel 2: Active Workstation Audit */}
                <section ref={workstationSectionRef} className="ps-panel" aria-labelledby="ps-workstation-heading">
                  <div className="ps-panel-header">
                    <div className="ps-panel-title-wrap">
                      <h2 id="ps-workstation-heading" className="ps-panel-title">
                        Workstation &amp; Active Sessions
                      </h2>
                      <p className="ps-panel-sub">
                        Current device details and active login sessions
                      </p>
                    </div>
                    <span className="ps-badge slate">Current</span>
                  </div>

                  <div className="ps-panel-body">
                    <ul className="ps-kv-list">
                      {isInitialLoading ? (
                        <>
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Local IP Address</span>
                            <span className="ps-skeleton-bar ps-skeleton-bar--kv" />
                          </li>
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Operating System</span>
                            <span className="ps-skeleton-bar ps-skeleton-bar--kv" />
                          </li>
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Browser Engine</span>
                            <span className="ps-skeleton-bar ps-skeleton-bar--kv" />
                          </li>
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Other Terminals</span>
                            <span className="ps-skeleton-bar ps-skeleton-bar--kv" />
                          </li>
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Last Sign-In</span>
                            <span className="ps-skeleton-bar ps-skeleton-bar--kv" />
                          </li>
                        </>
                      ) : (
                        <>
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Local IP Address</span>
                            <span className="ps-kv-val">{workstation.localIp}</span>
                          </li>
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Operating System</span>
                            <span className="ps-kv-val">{workstation.os}</span>
                          </li>
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Browser Engine</span>
                            <span className="ps-kv-val">{workstation.browser}</span>
                          </li>
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Other Terminals</span>
                            <span className="ps-kv-val">
                              {workstation.otherSessionsCount === 0
                                ? "0 active"
                                : `${workstation.otherSessionsCount} active`}
                            </span>
                          </li>
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Last Sign-In</span>
                            <span className="ps-kv-val">
                              {profile.lastLogin || workstation.loginTimestamp || "Current"}
                            </span>
                          </li>
                        </>
                      )}
                    </ul>

                    <hr className="ps-divider" />

                    <button
                      type="button"
                      className="ps-btn ps-btn-danger ps-btn-sm ps-btn-full"
                      disabled={workstation.otherSessionsCount === 0}
                      title={
                        workstation.otherSessionsCount === 0
                          ? "No other active terminals to terminate"
                          : "Sign out all other active workstation sessions"
                      }
                      onClick={handleTerminateOtherSessions}
                    >
                      <LogOut size={15} strokeWidth={1.75} />
                      {workstation.otherSessionsCount === 0
                        ? "No Other Active Sessions"
                        : "Terminate All Other Sessions"}
                    </button>
                  </div>
                </section>
              </aside>
            </div>
          </div>
        </main>
      </div>

      {/* ── MODAL: EDIT PROFILE & CREDENTIALS ── */}
      <UnifiedModal
        open={isEditingCredentials}
        isClosing={isClosingCredentials}
        onClose={() => closeCredentialsModal()}
        busy={savingCredentials}
        size="lg"
        className="svms-modal-card--w620"
        tone="emerald"
        title="Edit Profile & Credentials"
        subtitle={`Update your display identity${isSuperAdmin ? ", account username," : ""} and administrative consultation details.`}
        icon={<Edit3 size={18} />}
        onSubmit={(e) => {
          e.preventDefault();
          void handleSaveCredentials();
        }}
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              disabled={savingCredentials}
              onClick={() => closeCredentialsModal()}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="svms-popup-btn svms-popup-btn--primary"
              disabled={savingCredentials}
            >
              <Save size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>{savingCredentials ? "Saving..." : "Save Credentials"}</span>
            </button>
          </>
        }
      >
        {credentialsError && (
          <PopupAlertBanner
            kind="error"
            compact
            message={credentialsError}
            onDismiss={() => setCredentialsError(null)}
          />
        )}

        <div className="svms-popup-grid">
          <div className="svms-popup-field">
            <label htmlFor="ps-cred-fullname" className="svms-popup-label">
              Full Name
            </label>
            <input
              id="ps-cred-fullname"
              className="svms-popup-input"
              placeholder="e.g. Juan Dela Cruz"
              autoComplete="name"
              autoFocus
              value={credentialDraft.fullName}
              onChange={(e) => {
                setCredentialsError(null);
                handleFormalNameInput(e.target, (fullName) =>
                  setCredentialDraft((prev) => ({ ...prev, fullName })),
                );
              }}
            />
          </div>

          {isSuperAdmin && (
            <div className="svms-popup-field">
              <label htmlFor="ps-cred-username" className="svms-popup-label">
                Username
              </label>
              <input
                id="ps-cred-username"
                className="svms-popup-input ps-mono"
                placeholder="e.g. SuperAdmin or superadmin"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={credentialDraft.username}
                onChange={(e) => {
                  setCredentialsError(null);
                  setCredentialDraft((prev) => ({ ...prev, username: e.target.value }));
                }}
              />
              <span className="svms-popup-hint">
                Capitalization is optional and saved exactly as typed.
              </span>
            </div>
          )}

          <div className="svms-popup-field">
            <label htmlFor="ps-cred-designation" className="svms-popup-label">
              Designation / Title
            </label>
            <input
              id="ps-cred-designation"
              className="svms-popup-input"
              value={credentialDraft.designation}
              onChange={(e) => {
                setCredentialsError(null);
                setCredentialDraft((prev) => ({ ...prev, designation: e.target.value }));
              }}
            />
          </div>

          <div className="svms-popup-field">
            <label htmlFor="ps-cred-venue" className="svms-popup-label">
              Office Venue
            </label>
            <input
              id="ps-cred-venue"
              className="svms-popup-input"
              value={credentialDraft.officeVenue}
              onChange={(e) => {
                setCredentialsError(null);
                setCredentialDraft((prev) => ({ ...prev, officeVenue: e.target.value }));
              }}
            />
          </div>

          <div className="svms-popup-field">
            <label htmlFor="ps-cred-hours" className="svms-popup-label">
              Consultation Hours
            </label>
            <input
              id="ps-cred-hours"
              className="svms-popup-input"
              value={credentialDraft.officeHours}
              onChange={(e) => {
                setCredentialsError(null);
                setCredentialDraft((prev) => ({ ...prev, officeHours: e.target.value }));
              }}
            />
          </div>

          <div className="svms-popup-field">
            <label htmlFor="ps-cred-contact" className="svms-popup-label">
              Contact Number
            </label>
            <input
              id="ps-cred-contact"
              type="text"
              inputMode="numeric"
              maxLength={CONTACT_NUMBER_MAX_DIGITS}
              placeholder="09XXXXXXXXX"
              className="svms-popup-input"
              value={credentialDraft.contact}
              onChange={(e) => {
                setCredentialsError(null);
                setCredentialDraft((prev) => ({
                  ...prev,
                  contact: sanitizeContactNumber(e.target.value),
                }));
              }}
            />
          </div>
        </div>
      </UnifiedModal>

      {/* ── MODAL: SIGNATURE DRAW / UPLOAD PAD ── */}
      <UnifiedModal
        open={showSignatureModal}
        onClose={() => !savingSignature && setShowSignatureModal(false)}
        busy={savingSignature}
        size="md"
        tone="emerald"
        title="Authorized Digital Signatory Hub"
        subtitle="Optionally draw your signature or upload a transparent PNG; leave empty to sign printed PDFs with wet ink."
        icon={<PenTool size={18} />}
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              disabled={savingSignature}
              onClick={() => setShowSignatureModal(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--primary"
              disabled={!canAdoptSignature}
              title={
                !canAdoptSignature
                  ? signatureTab === "draw"
                    ? "Draw your signature on the canvas first"
                    : "Upload a transparent .png signature image first"
                  : undefined
              }
              onClick={handleAdoptSignature}
            >
              {savingSignature ? "Saving Signature..." : "Save Optional Signature"}
            </button>
          </>
        }
      >
        <div className="ps-tabs" role="tablist" aria-label="Signature input mode">
          <button
            type="button"
            role="tab"
            aria-selected={signatureTab === "draw"}
            className={`ps-tab${signatureTab === "draw" ? " active" : ""}`}
            onClick={() => setSignatureTab("draw")}
          >
            Draw Ink Signature
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={signatureTab === "upload"}
            className={`ps-tab${signatureTab === "upload" ? " active" : ""}`}
            onClick={() => setSignatureTab("upload")}
          >
            Upload Transparent PNG
          </button>
        </div>

        {signatureTab === "draw" ? (
          <>
            <div className="ps-canvas-container">
              <canvas
                ref={canvasRef}
                width={480}
                height={180}
                style={{ touchAction: "none", userSelect: "none" }}
                onMouseDown={startDrawing}
                onMouseMove={drawInk}
                onMouseUp={stopDrawing}
                onMouseLeave={stopDrawing}
                onTouchStart={startDrawing}
                onTouchMove={drawInk}
                onTouchEnd={stopDrawing}
              />
            </div>
            <div className="ps-canvas-bar">
              <span className="svms-popup-hint">
                {hasInkStroke
                  ? "Signature ready. Click Adopt Official Signature to save."
                  : "Draw your signature smoothly with mouse or stylus."}
              </span>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--secondary svms-popup-btn--sm"
                disabled={!hasInkStroke || savingSignature}
                onClick={clearCanvas}
              >
                Clear Canvas
              </button>
            </div>
          </>
        ) : (
          <div>
            <input
              type="file"
              id="sig-upload-input"
              accept=".png"
              className="ps-visually-hidden"
              onChange={handleFileUpload}
            />
            <label htmlFor="sig-upload-input" className="ps-dropzone">
              <Upload size={28} className="ps-dropzone-icon" aria-hidden="true" />
              <p className="ps-dropzone-title">
                Click to browse or drop transparent .png
              </p>
              <span className="ps-dropzone-hint">
                Signatures are automatically trimmed of transparent whitespace
              </span>
            </label>

            {uploadPreview && (
              <div className="ps-dropzone-preview">
                <p className="ps-dropzone-preview-label">
                  Trimmed Preview:
                </p>
                <img src={uploadPreview} alt="Trimmed preview" className="ps-dropzone-preview-img" />
              </div>
            )}
          </div>
        )}
      </UnifiedModal>

      {/* ── MODAL: REGENERATE RECOVERY KEYS ── */}
      <UnifiedModal
        open={showRecoveryModal}
        onClose={() => setShowRecoveryModal(false)}
        busy={recoveryBusy}
        size="md"
        tone="warning"
        title="Emergency Recovery Key Vault"
        subtitle={
          recoveryStep === "auth"
            ? "Confirm your credentials and current 2FA code to issue 5 fresh single-use keys."
            : "Store these keys in an encrypted vault or physical safe. Each key can only be used once."
        }
        icon={<ShieldAlert size={18} />}
        onSubmit={recoveryStep === "auth" ? handleRegenerateRecovery : undefined}
        footer={
          recoveryStep === "auth" ? (
            <>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--secondary"
                disabled={recoveryBusy}
                onClick={() => setShowRecoveryModal(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="svms-popup-btn svms-popup-btn--primary"
                disabled={recoveryBusy || !recoveryPassword || recoveryTotp.trim().length !== 6}
              >
                {recoveryBusy ? "Verifying..." : "Regenerate 5 Keys"}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--secondary"
                onClick={() => setShowRecoveryModal(false)}
              >
                Done
              </button>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--secondary"
                onClick={handleCopyRecoveryKeys}
              >
                {copiedKeys ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                <span>{copiedKeys ? "Copied All" : "Copy All Keys"}</span>
              </button>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--primary"
                onClick={handleDownloadRecoveryTxt}
              >
                <Download size={14} aria-hidden="true" />
                <span>Download .txt Vault</span>
              </button>
            </>
          )
        }
      >
        {recoveryStep === "auth" ? (
          <>
            <PopupAlertBanner
              kind="warning"
              compact
              message="Regenerating recovery keys invalidates all previous keys immediately."
            />

            {recoveryError && (
              <PopupAlertBanner
                kind="error"
                compact
                message={recoveryError}
                onDismiss={() => setRecoveryError(null)}
              />
            )}

            <div className="svms-popup-field">
              <label className="svms-popup-label" htmlFor="ps-rec-length">
                Recovery Key Length
              </label>
              <UnifiedSelect
                id="ps-rec-length"
                value={String(selectedRecoveryKeyLength)}
                onChange={(e) => setSelectedRecoveryKeyLength(Number(e.target.value))}
              >
                {RECOVERY_KEY_LENGTH_OPTIONS.map((opt) => (
                  <option key={opt.length} value={opt.length}>
                    {opt.label}
                  </option>
                ))}
              </UnifiedSelect>
              <span className="svms-popup-hint ps-mono">
                Format preview: {formatRecoveryKeyPreview(selectedRecoveryKeyLength)}
              </span>
            </div>

            <div className="svms-popup-field">
              <label className="svms-popup-label" htmlFor="ps-rec-password">
                Account Password
              </label>
              <input
                id="ps-rec-password"
                type="password"
                required
                autoFocus
                className="svms-popup-input"
                placeholder="Enter current password"
                value={recoveryPassword}
                onChange={(e) => setRecoveryPassword(e.target.value)}
              />
            </div>

            <div className="svms-popup-field">
              <label className="svms-popup-label" htmlFor="ps-rec-totp">
                6-Digit Authenticator Code
              </label>
              <input
                id="ps-rec-totp"
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                className="svms-popup-input ps-mono"
                placeholder="e.g. 123456"
                value={recoveryTotp}
                onChange={(e) => setRecoveryTotp(e.target.value)}
              />
            </div>
          </>
        ) : (
          <>
            <PopupAlertBanner
              kind="success"
              compact
              title={`${freshRecoveryKeys.length} Fresh Emergency Recovery Keys Generated (${generatedRecoveryKeyLength} chars each)`}
              message="Store these in an encrypted password manager or print them for safekeeping. Each key can only be used once."
            />

            <div className="ps-vault-grid">
              {freshRecoveryKeys.map((key, idx) => (
                <code key={idx} className="ps-vault-code">
                  {key}
                </code>
              ))}
            </div>
          </>
        )}
      </UnifiedModal>

      {/* ── MODAL: 2FA DEVICE MIGRATION WIZARD ── */}
      <UnifiedModal
        open={showMigrateModal}
        onClose={() => setShowMigrateModal(false)}
        busy={migrateBusy}
        size="md"
        tone="emerald"
        title="Migrate 2FA to New Device"
        subtitle={
          migrateStep === 1
            ? "Authenticate with your current password and current 2FA code to begin device migration."
            : "Scan this QR code with Google Authenticator or Duo on your new device."
        }
        icon={<RefreshCw size={18} />}
        subHeader={
          <div className="ps-step-strip" aria-label="Migration steps">
            <div className={`ps-step-item${migrateStep === 1 ? " is-active" : " is-complete"}`}>
              <span className="ps-step-num">1</span>
              <span>Verify Identity</span>
            </div>
            <div className={`ps-step-item${migrateStep === 2 ? " is-active" : ""}`}>
              <span className="ps-step-num">2</span>
              <span>Pair New Device</span>
            </div>
          </div>
        }
        onSubmit={migrateStep === 1 ? handleMigrateInit : handleMigrateConfirm}
        footer={
          migrateStep === 1 ? (
            <>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--secondary"
                disabled={migrateBusy}
                onClick={() => setShowMigrateModal(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="svms-popup-btn svms-popup-btn--primary"
                disabled={migrateBusy || !migratePassword || migrateCurrentTotp.trim().length !== 6}
              >
                {migrateBusy ? "Verifying..." : "Continue to QR Setup"}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--secondary"
                disabled={migrateBusy}
                onClick={() => setMigrateStep(1)}
              >
                Back
              </button>
              <button
                type="submit"
                className="svms-popup-btn svms-popup-btn--primary"
                disabled={migrateBusy || migrateNewTotp.trim().length !== 6}
              >
                {migrateBusy ? "Activating..." : "Complete Device Migration"}
              </button>
            </>
          )
        }
      >
        {migrateError && (
          <PopupAlertBanner
            kind="error"
            compact
            message={migrateError}
            onDismiss={() => setMigrateError(null)}
          />
        )}

        {migrateStep === 1 ? (
          <>
            <div className="svms-popup-field">
              <label className="svms-popup-label" htmlFor="ps-mig-password">
                Account Password
              </label>
              <input
                id="ps-mig-password"
                type="password"
                required
                autoFocus
                className="svms-popup-input"
                value={migratePassword}
                onChange={(e) => setMigratePassword(e.target.value)}
              />
            </div>
            <div className="svms-popup-field">
              <div className="assoc-otp-label-row">
                <label className="svms-popup-label" htmlFor="ps-mig-curr-totp">
                  Current 6-Digit Authenticator Code
                </label>
                <span className={`auth-totp-timer${totpSecondsLeft <= 5 ? " is-expiring" : ""}`}>
                  <Clock size={12} />
                  <span>{totpSecondsLeft}s</span>
                </span>
              </div>
              <input
                id="ps-mig-curr-totp"
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                className="svms-popup-input ps-mono"
                placeholder="123456"
                value={migrateCurrentTotp}
                onChange={(e) => setMigrateCurrentTotp(e.target.value)}
              />
            </div>
          </>
        ) : (
          <div className="ps-totp-center">
            {migrateQrCode && (
              <div className="ps-qr-frame">
                <img src={migrateQrCode} alt="TOTP QR Code" className="ps-qr-img" />
              </div>
            )}

            <div className="ps-manual-secret-wrap">
              <div className="ps-manual-secret-label">Manual Setup Key:</div>
              <code className="ps-manual-secret">
                {migrateSecret}
              </code>
            </div>

            <div className="svms-popup-field ps-totp-field-center">
              <div className="assoc-otp-label-row">
                <label className="svms-popup-label" htmlFor="ps-mig-new-totp">
                  Enter 6-Digit Code from New Device
                </label>
                <span className={`auth-totp-timer${totpSecondsLeft <= 5 ? " is-expiring" : ""}`}>
                  <Clock size={12} />
                  <span>{totpSecondsLeft}s</span>
                </span>
              </div>
              <input
                id="ps-mig-new-totp"
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                className="svms-popup-input ps-mono ps-totp-code-input"
                placeholder="e.g. 654321"
                value={migrateNewTotp}
                onChange={(e) => setMigrateNewTotp(e.target.value)}
              />
            </div>
          </div>
        )}
      </UnifiedModal>

      {/* ── MODAL: ENCRYPTED DATABASE BACKUP & RESTORE (.svms-enc) ── */}
      <UnifiedModal
        open={showBackupModal}
        onClose={() => setShowBackupModal(false)}
        busy={backupBusy}
        size="md"
        tone="emerald"
        title="Encrypted Database Backup (.svms-enc)"
        icon={<Download size={18} />}
        onSubmit={backupTab === "export" ? handleDownloadBackup : undefined}
        subHeader={
          <div className="ps-modal-tabs" role="tablist" aria-label="Backup vault action">
            <button
              type="button"
              role="tab"
              aria-selected={backupTab === "export"}
              className={`ps-modal-tab${backupTab === "export" ? " is-active" : ""}`}
              onClick={() => {
                setBackupTab("export");
                setBackupError(null);
              }}
            >
              Export Encrypted (.svms-enc)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={backupTab === "restore"}
              className={`ps-modal-tab${backupTab === "restore" ? " is-active" : ""}`}
              onClick={() => {
                setBackupTab("restore");
                setBackupError(null);
              }}
            >
              Verify / Restore (.svms-enc)
            </button>
          </div>
        }
        footer={
          backupTab === "export" ? (
            <>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--secondary"
                disabled={backupBusy}
                onClick={() => setShowBackupModal(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="svms-popup-btn svms-popup-btn--primary"
                disabled={backupBusy || !backupPassword.trim()}
              >
                {backupBusy ? "Encrypting Snapshot..." : "Encrypt & Download .svms-enc"}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--secondary"
                disabled={backupBusy}
                onClick={() => setShowBackupModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--secondary"
                onClick={() => handleVerifyOrRestoreBackup("verify")}
                disabled={!canCheckBackup}
              >
                {backupBusy ? "Checking..." : "Check Backup File"}
              </button>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--primary"
                onClick={() => handleVerifyOrRestoreBackup("restore")}
                disabled={!canRestoreBackup}
              >
                {backupBusy ? "Restoring..." : "Decrypt & Restore Database"}
              </button>
            </>
          )
        }
      >
        {backupTab === "export" ? (
          <>
            <p className="ps-modal-copy">
              Creates a compressed, password-protected backup file (<code>.svms-enc</code>) of the system database.
            </p>

            {backupError && (
              <PopupAlertBanner
                kind="error"
                compact
                message={backupError}
                onDismiss={() => setBackupError(null)}
              />
            )}

            <div className="svms-popup-field">
              <label className="svms-popup-label" htmlFor="ps-bak-exp-password">
                Super Admin Password (Used to Confirm &amp; Lock Backup)
              </label>
              <input
                id="ps-bak-exp-password"
                type="password"
                required
                className="svms-popup-input"
                placeholder="Enter Super Admin password"
                value={backupPassword}
                onChange={(e) => setBackupPassword(e.target.value)}
              />
            </div>

            <div className="svms-popup-field">
              <label className="svms-popup-label" htmlFor="ps-bak-exp-totp">
                6-Digit Authenticator Code (Optional if 2FA active on session)
              </label>
              <input
                id="ps-bak-exp-totp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                className="svms-popup-input ps-mono"
                placeholder="e.g. 123456"
                value={backupTotp}
                onChange={(e) => setBackupTotp(e.target.value)}
              />
            </div>
          </>
        ) : (
          <>
            <p className="ps-modal-copy">
              Check an encrypted <code>.svms-enc</code> backup file before restoring, or restore it to replace the active database.
            </p>

            {backupError && (
              <PopupAlertBanner
                kind="error"
                compact
                message={backupError}
                onDismiss={() => setBackupError(null)}
              />
            )}

            {restoreVerificationResult && (
              <PopupAlertBanner
                kind="success"
                compact
                title={restoreVerificationResult.restored ? "Database Restored Successfully" : "Backup File Verified"}
                message={
                  <>
                    <div>
                      Header: <code>{restoreVerificationResult.magicHeader}</code> • Uncompressed Size:{" "}
                      <code>{(restoreVerificationResult.uncompressedBytes / 1024).toFixed(1)} KB</code>
                    </div>
                    <div className="ps-restore-checksum">
                      SHA-256: <code>{restoreVerificationResult.sha256Checksum}</code>
                    </div>
                  </>
                }
              />
            )}

            <div className="svms-popup-field">
              <label className="svms-popup-label" htmlFor="ps-bak-res-file">
                Encrypted Backup File (<code>.svms-enc</code>)
              </label>
              <input
                id="ps-bak-res-file"
                type="file"
                accept=".svms-enc,application/octet-stream"
                className="svms-popup-input ps-file-input"
                onChange={(e) => handleEncryptedFileSelect(e.target.files?.[0] || null)}
              />
              {restoreFileName && (
                <span className="svms-popup-hint">
                  Selected: <strong>{restoreFileName}</strong>
                </span>
              )}
            </div>

            <div className="svms-popup-field">
              <label className="svms-popup-label" htmlFor="ps-bak-res-password">
                Super Admin Decryption Password
              </label>
              <input
                id="ps-bak-res-password"
                type="password"
                className="svms-popup-input"
                placeholder="Enter password used when encrypting"
                value={backupPassword}
                onChange={(e) => setBackupPassword(e.target.value)}
              />
            </div>

            <div className="svms-popup-field">
              <label className="svms-popup-label" htmlFor="ps-bak-res-totp">
                6-Digit Authenticator Code (Required for Restore)
              </label>
              <input
                id="ps-bak-res-totp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                className="svms-popup-input ps-mono"
                placeholder="e.g. 123456"
                value={backupTotp}
                onChange={(e) => setBackupTotp(e.target.value)}
              />
            </div>
          </>
        )}
      </UnifiedModal>

      {/* ── MODAL: INSTITUTIONAL SETTINGS ── */}
      <UnifiedModal
        open={showInstModal}
        onClose={() => setShowInstModal(false)}
        busy={savingInst}
        size="md"
        tone="emerald"
        title="Master Institutional Letterhead & Seal"
        subtitle="Configure the official header and signatory details printed on generated PDF dossiers."
        icon={<Building2 size={18} />}
        onSubmit={handleSaveInstitutional}
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              disabled={savingInst}
              onClick={() => setShowInstModal(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="svms-popup-btn svms-popup-btn--primary"
              disabled={savingInst}
            >
              {savingInst ? "Saving..." : "Save Settings"}
            </button>
          </>
        }
      >
        <div className="svms-popup-field">
          <label className="svms-popup-label" htmlFor="ps-inst-name">
            Institution Header
          </label>
          <input
            id="ps-inst-name"
            className="svms-popup-input"
            value={instDraft.institutionName}
            onChange={(e) => setInstDraft({ ...instDraft, institutionName: e.target.value })}
          />
        </div>

        <div className="svms-popup-field">
          <label className="svms-popup-label" htmlFor="ps-inst-subhead">
            Department Subhead
          </label>
          <input
            id="ps-inst-subhead"
            className="svms-popup-input"
            value={instDraft.institutionSubhead}
            onChange={(e) => setInstDraft({ ...instDraft, institutionSubhead: e.target.value })}
          />
        </div>

        <div className="svms-popup-field">
          <label className="svms-popup-label" htmlFor="ps-inst-president">
            College President Signatory Name
          </label>
          <input
            id="ps-inst-president"
            className="svms-popup-input"
            value={instDraft.institutionPresident}
            onChange={(e) => setInstDraft({ ...instDraft, institutionPresident: e.target.value })}
          />
        </div>
      </UnifiedModal>

      {/* ── MODAL: PASSWORD MODAL ── */}
      <SecurityPasswordModal
        open={showPasswordModal}
        currentPassword={currentPasswordInput}
        newPassword={newPasswordInput}
        confirmPassword={confirmPasswordInput}
        message={passwordModalMessage}
        busy={savingPassword}
        onCurrentPasswordChange={setCurrentPasswordInput}
        onNewPasswordChange={setNewPasswordInput}
        onConfirmPasswordChange={setConfirmPasswordInput}
        onClose={() => {
          setShowPasswordModal(false);
          setPasswordModalMessage(null);
        }}
        onSubmit={handleSavePassword}
      />

      {/* ── MODAL: STUDENT MASTERLIST DATABASE IMPORT (SUPER ADMIN) ── */}
      <StudentDatabaseImportModal
        isOpen={showStudentImportModal}
        onClose={() => setShowStudentImportModal(false)}
        onImportSuccess={(summary) => {
          showSuccessToast(
            `Student masterlist synced! Added ${summary.insertedCount} new and updated ${summary.updatedCount} existing student record(s).`
          );
          void loadProfileData();
        }}
      />

      {toastNotice && (
        <FloatingPopupToast
          kind={toastNotice.kind}
          title={toastNotice.title}
          message={toastNotice.message}
          onDismiss={() => setToastNotice(null)}
        />
      )}

      <ConfirmPopupModal
        open={confirmAction === "remove-signature"}
        kind="danger"
        title="Remove Digital Signature"
        message="Remove your optional digital signature? Printed PDFs will continue leaving space for a physical wet signature."
        confirmLabel="Remove Signature"
        busy={confirmBusy}
        onConfirm={() => void executeRemoveSignature()}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmPopupModal
        open={confirmAction === "terminate-sessions"}
        kind="warning"
        title="Terminate Other Active Sessions"
        message="This will immediately sign out all other workstation terminals logged in to your account."
        confirmLabel="Terminate Sessions"
        busy={confirmBusy}
        onConfirm={() => void executeTerminateOtherSessions()}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmPopupModal
        open={confirmAction === "restore-backup"}
        kind="warning"
        title="Restore Encrypted Database Snapshot"
        message="Restore this .svms-enc snapshot over the active SQLite database? A pre-restore safety copy will be created automatically."
        confirmLabel="Restore Snapshot"
        onConfirm={() => {
          setConfirmAction(null);
          void handleVerifyOrRestoreBackup("restore", true);
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
