import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Edit3,
  Lock,
  LogOut,
  PenTool,
  RefreshCw,
  Save,
  ShieldAlert,
  Smartphone,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import AdminSidebar, { type SidebarVariant } from "../components/AdminSidebar";
import AppHeader from "../components/AppHeader";
import { useSettingsSubmoduleSwitch } from "../lib/settingsNavigation";
import { ConfirmPopupModal, FloatingPopupToast, type PopupKind } from "../components/PopupSystem";
import SecurityPasswordModal from "../components/SecurityPasswordModal";
import StudentDatabaseImportModal from "../components/StudentDatabaseImportModal";
import { formatFormalNameInput, handleFormalNameInput } from "../lib/nameFormat";
import { UnifiedDatePicker } from "../components/UnifiedDateTimePicker";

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
  prcLicenseNo?: string;
  prcValidityDate?: string;
  officeHours?: string;
  officeVenue?: string;
  remainingRecoveryKeys: number;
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
  prcLicenseNo: string;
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
    prcLicenseNo: "",
    prcValidityDate: "",
    officeHours: "Mon-Fri 1:00 PM - 4:00 PM",
    officeVenue: "Guidance Office",
    remainingRecoveryKeys: 5,
    twoFactorEnabled: false,
    lastLogin: "",
  });

  const [loadingProfile, setLoadingProfile] = useState(true);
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  // Recovery Keys Modal
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);
  const [recoveryStep, setRecoveryStep] = useState<"auth" | "display">("auth");
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [recoveryTotp, setRecoveryTotp] = useState("");
  const [freshRecoveryKeys, setFreshRecoveryKeys] = useState<string[]>([]);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [copiedKeys, setCopiedKeys] = useState(false);

  // 2FA Migration Modal
  const [showMigrateModal, setShowMigrateModal] = useState(false);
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
    prcLicenseNo: "",
    prcValidityDate: "",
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
    moduleName ?? `${isSuperAdmin ? "Super Admin" : "Counselor"} - Profile`;
  const headerAccent = accent ?? (sidebarVariant === "super-admin" ? "#22c55e" : "#166534");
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
          prcLicenseNo: data.prc_license_no || "",
          prcValidityDate: data.prc_validity_date || "",
          officeHours: data.office_hours || "Mon-Fri 1:00 PM - 4:00 PM",
          officeVenue: data.office_venue || "Guidance Office",
          remainingRecoveryKeys: data.remaining_recovery_keys ?? 5,
          twoFactorEnabled: !!data.two_factor_enabled,
          lastLogin: data.last_login ? new Date(data.last_login).toLocaleString() : "First session recorded",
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
          prcLicenseNo: data.prc_license_no || "",
          prcValidityDate: data.prc_validity_date || "",
          officeHours: data.office_hours || "Mon-Fri 1:00 PM - 4:00 PM",
          officeVenue: data.office_venue || "Guidance Office",
          contact: data.contact || "",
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
      }
    } catch (e) {
      console.error("Failed to load profile:", e);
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
    loadProfileData();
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
      }, 200);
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
      prcLicenseNo: profile.prcLicenseNo || "",
      prcValidityDate: profile.prcValidityDate || "",
      officeHours: profile.officeHours || "Mon-Fri 1:00 PM - 4:00 PM",
      officeVenue: profile.officeVenue || "Guidance Office",
      contact: profile.phone || "",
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

  useEffect(() => {
    if (!isEditingCredentials || isClosingCredentials || savingCredentials) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeCredentialsModal();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeCredentialsModal, isClosingCredentials, isEditingCredentials, savingCredentials]);

  // ─── CANVAS DRAWING LOGIC ──────────────────────────────────────────────────

  const clearCanvas = () => {
    const canvas = canvasRef.current;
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
      const canvas = canvasRef.current;
      if (!canvas) return;
      finalSignatureUrl = trimCanvasTransparentPixels(canvas);
    } else {
      finalSignatureUrl = uploadPreview;
    }

    if (!finalSignatureUrl) return;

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
        showSuccessToast("Official digital signature successfully adopted!");
      }
    } catch (e) {
      console.error("Signature save error:", e);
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
        prcLicenseNo: credentialDraft.prcLicenseNo,
        prcValidityDate: credentialDraft.prcValidityDate,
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

  const handleRegenerateRecovery = async (e: FormEvent) => {
    e.preventDefault();
    setRecoveryBusy(true);
    setRecoveryError(null);
    try {
      const res = await fetch("/api/auth/recovery/regenerate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: recoveryPassword, totpCode: recoveryTotp }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRecoveryError(data.error || "Failed to regenerate recovery keys.");
      } else {
        setFreshRecoveryKeys(data.recoveryCodes);
        setProfile((prev) => ({ ...prev, remainingRecoveryKeys: data.recoveryCodes.length }));
        setRecoveryStep("display");
      }
    } catch (err) {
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
        showSuccessToast("AES-256-GCM encrypted snapshot (.svms-enc) downloaded!");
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
          showSuccessToast("SVMSENC1 AES-256-GCM envelope & AuthTag verified!");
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
      }
    } catch (e) {
      console.error(e);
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
                <div className="ps-header-title-row">
                  <h1 className="ps-header-title">Profile & Account Security</h1>
                  <span className="ps-header-chip">
                    {isSuperAdmin
                      ? "System Authority"
                      : `${resolvedDepartment || "Department"} Counselor`}
                  </span>
                </div>
                <p className="ps-header-sub">
                  Manage verified administrative credentials, official signatory seal, system security
                  controls, and active sessions.
                </p>
              </div>

              <div className="ps-header-actions">
                {isSuperAdmin && (
                  <button
                    type="button"
                    className="ps-btn ps-btn-outline"
                    onClick={() => setShowStudentImportModal(true)}
                    style={{
                      background: "#eff6ff",
                      borderColor: "#bfdbfe",
                      color: "#1d4ed8",
                    }}
                    title="Upload student masterlist database in any format (.xlsx, .xls, .ods, .csv, .tsv, .json, .sql, .sqlite, .db, .xml, .html, .txt, or clipboard paste)"
                  >
                    <Database size={16} strokeWidth={1.75} />
                    <span>Upload Student Masterlist</span>
                  </button>
                )}
                <button
                  type="button"
                  className="ps-btn ps-btn-outline"
                  disabled={loadingProfile}
                  onClick={() => void loadProfileData()}
                >
                  <RefreshCw size={16} strokeWidth={1.75} />
                  <span>Refresh</span>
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
                    <span className={`ps-badge ${isSuperAdmin ? "green" : "blue"}`}>
                      <span className="ps-status-dot" aria-hidden="true" />
                      {profile.role || "Administrator"}
                    </span>
                  </div>

                  <div className="ps-panel-body">
                    <div className="ps-identity-strip">
                      <div className="ps-initials-mark" aria-hidden="true">
                        {profileInitials}
                      </div>
                      <div className="ps-identity-summary">
                        <div className="ps-name-row">
                          <span className="ps-full-name">
                            {profile.name || profile.username || "—"}
                          </span>
                          <span className="ps-badge slate ps-mono">
                            ID: {profile.employeeId || "—"}
                          </span>
                        </div>
                        <div className="ps-designation-line">
                          {profile.designation || profile.position || "Guidance & Disciplinary Officer"}
                        </div>
                      </div>
                    </div>

                    <div className="ps-meta-grid">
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

                      <div className="ps-meta-cell full">
                        <span className="ps-meta-label">Email Address</span>
                        <span className="ps-meta-val ps-mono">{profile.email || "—"}</span>
                      </div>

                      <div className="ps-meta-cell">
                        <span className="ps-meta-label">Office Venue</span>
                        <span className="ps-meta-val">{profile.officeVenue || "Guidance Office"}</span>
                      </div>

                      <div className="ps-meta-cell">
                        <span className="ps-meta-label">Office Hours</span>
                        <span className="ps-meta-val">{profile.officeHours || "Mon-Fri 1-4 PM"}</span>
                      </div>

                      {!isSuperAdmin && (
                        <>
                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">PRC License No.</span>
                            <span className="ps-meta-val ps-mono">
                              {profile.prcLicenseNo || "—"}
                            </span>
                          </div>
                          <div className="ps-meta-cell">
                            <span className="ps-meta-label">License Validity</span>
                            <span className="ps-meta-val ps-mono">
                              {profile.prcValidityDate || "—"}
                            </span>
                          </div>
                        </>
                      )}
                    </div>

                    <hr className="ps-divider" />

                    {/* Official Digital Signatory Seal */}
                    <div>
                      <div className="ps-sig-header-row">
                        <h3 className="ps-sig-heading">Official Digital Signatory Seal</h3>
                        <span className={`ps-badge ${profile.signatureData ? "green" : "slate"}`}>
                          <span className="ps-status-dot" aria-hidden="true" />
                          {profile.signatureData
                            ? "Verified Signatory for Official Documents"
                            : "No Signature on File"}
                        </span>
                      </div>

                      <div className="ps-sig-preview-card">
                        {profile.signatureData ? (
                          <img
                            src={profile.signatureData}
                            alt="Administrator Digital Signature"
                            className="ps-sig-img"
                          />
                        ) : (
                          <div style={{ textAlign: "center", color: "#64748b", fontSize: 12.5 }}>
                            <p style={{ margin: "0 0 2px", fontWeight: 600 }}>
                              No digital signature adopted yet.
                            </p>
                            <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                              Required for Parent Summons, Behavioral Contracts & Clearance Letters
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="ps-sig-actions">
                        <button
                          type="button"
                          className="ps-btn ps-btn-primary ps-btn-sm"
                          onClick={() => {
                            setShowSignatureModal(true);
                            setTimeout(clearCanvas, 100);
                          }}
                        >
                          <PenTool size={15} strokeWidth={1.75} />
                          {profile.signatureData
                            ? "Update / Re-draw Signature"
                            : "Adopt Digital Signature"}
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
                </section>

                {/* Panel 2: System Security & Recovery */}
                <section className="ps-panel" aria-labelledby="ps-security-heading">
                  <div className="ps-panel-header">
                    <div className="ps-panel-title-wrap">
                      <h2 id="ps-security-heading" className="ps-panel-title">
                        System Security & Recovery
                      </h2>
                      <p className="ps-panel-sub">
                        Password protection, authenticator device migration, recovery vault, and
                        database backup
                      </p>
                    </div>
                    <span className="ps-badge green ps-mono">scrypt 64MB</span>
                  </div>

                  <div className="ps-panel-body">
                    <div className="ps-setting-row">
                      <div className="ps-setting-copy">
                        <div className="ps-setting-title-line">
                          <span className="ps-setting-title">Account Password</span>
                        </div>
                        <p className="ps-setting-desc">
                          Update your institutional sign-in password protected with salted scrypt
                          key derivation.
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
                          <span className="ps-badge green">
                            <span className="ps-status-dot" aria-hidden="true" />
                            TOTP SHA-1 Active
                          </span>
                        </div>
                        <p className="ps-setting-desc">
                          Migrate your time-based one-time password authenticator credential to a
                          new mobile device after verifying your current code.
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

                    <div className="ps-setting-row">
                      <div className="ps-setting-copy">
                        <div className="ps-setting-title-line">
                          <span className="ps-setting-title">Emergency Recovery Key Vault</span>
                          <span className="ps-badge amber ps-mono">
                            {profile.remainingRecoveryKeys} / 5 Available
                          </span>
                        </div>
                        <p className="ps-setting-desc">
                          Single-use emergency recovery keys grant access if your authenticator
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
                          setShowRecoveryModal(true);
                        }}
                      >
                        <RefreshCw size={15} strokeWidth={1.75} />
                        Regenerate Recovery Keys
                      </button>
                    </div>

                    {isSuperAdmin && (
                      <>
                        <hr className="ps-divider" />
                        <div className="ps-setting-row">
                          <div className="ps-setting-copy">
                            <div className="ps-setting-title-line">
                              <span className="ps-setting-title">Student Masterlist Database</span>
                              <span className="ps-badge blue ps-mono">
                                {studentMasterlistCount} Enrolled Student{studentMasterlistCount === 1 ? "" : "s"}
                              </span>
                            </div>
                            <p className="ps-setting-desc">
                              Upload or sync the institutional student masterlist in any format (`.xlsx`, `.xls`, `.ods`, `.csv`, `.tsv`, `.json`, `.sql`, `.sqlite`/`.db`, `.xml`, `.html`, `.txt`, or direct spreadsheet paste) so student fields auto-fill across all forms when a student is selected.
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
                              <span className="ps-setting-title">Encrypted Database Snapshot Vault (.svms-enc)</span>
                              <span className="ps-badge green ps-mono">
                                AES-256-GCM • {databaseInfo?.sizeFormatted || "1.4 MB"}
                              </span>
                            </div>
                            <p className="ps-setting-desc">
                              Export or verify an `AES-256-GCM` encrypted, WAL-checkpointed, gzip-compressed `.svms-enc` binary envelope (`SVMSENC1` header + `scrypt` key derivation + 128-bit GCM authentication tag).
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
                            Encrypted Vault (.svms-enc)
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
                      <div className="ps-panel-header">
                        <div className="ps-panel-title-wrap">
                          <h2 className="ps-panel-title">System Authority & Oversight</h2>
                          <p className="ps-panel-sub">
                            Primary authority level and 4-department counselor roster
                          </p>
                        </div>
                        <span className="ps-badge green">Primary Authority</span>
                      </div>

                      <div className="ps-panel-body">
                        <div className="ps-authority-banner">
                          <p className="ps-authority-title">Primary Disciplinary Authority</p>
                          <p className="ps-authority-desc">
                            Authorized for Level 3 & 4 sanctions, behavioral contracts, suspension
                            directives, and board dismissals.
                          </p>
                        </div>

                        <hr className="ps-divider" />

                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: 8,
                          }}
                        >
                          <strong style={{ fontSize: 12.5, color: "#0f172a" }}>
                            4-Department Counselor Roster
                          </strong>
                          <span className="ps-mono" style={{ fontSize: 11, color: "#64748b" }}>
                            {roster.length} Units
                          </span>
                        </div>

                        <div className="ps-roster-list">
                          {roster.map((c) => (
                            <div key={c.department} className="ps-roster-item">
                              <div style={{ minWidth: 0 }}>
                                <div className="ps-roster-dept">{c.department}</div>
                                <div className="ps-roster-name ps-mono">
                                  {c.assigned
                                    ? `${c.fullName} (${c.employeeId})`
                                    : "Unassigned / Vacant"}
                                </div>
                              </div>

                              <div className="ps-roster-stats">
                                <span className={`ps-badge ${c.twoFactorEnabled ? "green" : "amber"}`}>
                                  {c.twoFactorEnabled ? "2FA" : "No 2FA"}
                                </span>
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
                          <div style={{ minWidth: 0, flex: "1 1 180px" }}>
                            <div className="ps-meta-label">Master Institutional Letterhead</div>
                            <div style={{ fontSize: 12.5, fontWeight: 600, color: "#0f172a" }}>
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
                        <span className="ps-badge green">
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
                            <span className="ps-kv-label">Pending Sanctions</span>
                            <span className="ps-kv-val">{caseload.pendingSanctions}</span>
                          </li>
                          <li className="ps-kv-row">
                            <span className="ps-kv-label">Parent Conferences</span>
                            <span className="ps-kv-val">{caseload.scheduledConferences}</span>
                          </li>
                        </ul>

                        <hr className="ps-divider" />

                        <div>
                          <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0f172a", marginBottom: 4 }}>
                            Designated Consultation Hours
                          </div>
                          <p style={{ margin: "0 0 10px", fontSize: 12, color: "#64748b", lineHeight: 1.45 }}>
                            Pre-populates appointment slots on Parent Summons notices and Behavioral
                            Contracts.
                          </p>

                          <div style={{ display: "grid", gap: 8, marginBottom: 10 }}>
                            <div>
                              <label className="ps-field-label">Consultation Hours</label>
                              <input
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
                              <label className="ps-field-label">Room / Venue</label>
                              <input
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
                            className="ps-btn ps-btn-primary ps-btn-sm"
                            style={{ width: "100%" }}
                            disabled={savingCredentials}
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
                <section className="ps-panel" aria-labelledby="ps-workstation-heading">
                  <div className="ps-panel-header">
                    <div className="ps-panel-title-wrap">
                      <h2 id="ps-workstation-heading" className="ps-panel-title">
                        Workstation & Active Sessions
                      </h2>
                      <p className="ps-panel-sub">
                        Current terminal telemetry and remote session controls
                      </p>
                    </div>
                    <span className="ps-badge slate">Current</span>
                  </div>

                  <div className="ps-panel-body">
                    <ul className="ps-kv-list">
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
                    </ul>

                    <hr className="ps-divider" />

                    <button
                      type="button"
                      className="ps-btn ps-btn-danger ps-btn-sm"
                      style={{ width: "100%" }}
                      onClick={handleTerminateOtherSessions}
                    >
                      <LogOut size={15} strokeWidth={1.75} />
                      Terminate All Other Sessions
                    </button>
                  </div>
                </section>
              </aside>
            </div>
          </div>
        </main>
      </div>

      {/* ── MODAL: EDIT PROFILE & CREDENTIALS ── */}
      {isEditingCredentials && (
        <div
          className={`ps-modal-overlay ${isClosingCredentials ? "is-closing" : ""}`}
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              closeCredentialsModal();
            }
          }}
        >
          <div
            className={`ps-modal-dialog ps-modal-dialog--wide ${isClosingCredentials ? "is-closing" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="ps-edit-credentials-title"
          >
            <div className="ps-modal-header">
              <h3 id="ps-edit-credentials-title">
                <Edit3 size={18} color="#166534" />
                <span>Edit Profile &amp; Credentials</span>
              </h3>
              <button
                type="button"
                className="ps-modal-close"
                aria-label="Close credentials modal"
                disabled={savingCredentials}
                onClick={() => closeCredentialsModal()}
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveCredentials();
              }}
            >
              <div className="ps-modal-body">
                <p style={{ margin: "0 0 14px", fontSize: 13, color: "#475569", lineHeight: 1.5 }}>
                  Update your display identity{isSuperAdmin ? ", account username," : ""} and administrative consultation details.
                </p>

                {credentialsError && (
                  <div
                    role="alert"
                    style={{
                      background: "#fef2f2",
                      border: "1px solid #fecaca",
                      color: "#b91c1c",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      marginBottom: "14px",
                      fontSize: "12.5px",
                      fontWeight: 500,
                    }}
                  >
                    {credentialsError}
                  </div>
                )}

                <div className="ps-inline-editor-grid">
                  <div>
                    <label htmlFor="ps-cred-fullname" className="ps-field-label">
                      Full Name
                    </label>
                    <input
                      id="ps-cred-fullname"
                      className="ps-input"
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
                    <div>
                      <label htmlFor="ps-cred-username" className="ps-field-label">
                        Username
                      </label>
                      <input
                        id="ps-cred-username"
                        className="ps-input ps-mono"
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
                      <span className="ps-field-hint">
                        Capitalization is optional and saved exactly as typed.
                      </span>
                    </div>
                  )}

                  <div>
                    <label htmlFor="ps-cred-designation" className="ps-field-label">
                      Designation / Title
                    </label>
                    <input
                      id="ps-cred-designation"
                      className="ps-input"
                      value={credentialDraft.designation}
                      onChange={(e) => {
                        setCredentialsError(null);
                        setCredentialDraft((prev) => ({ ...prev, designation: e.target.value }));
                      }}
                    />
                  </div>

                  <div>
                    <label htmlFor="ps-cred-venue" className="ps-field-label">
                      Office Venue
                    </label>
                    <input
                      id="ps-cred-venue"
                      className="ps-input"
                      value={credentialDraft.officeVenue}
                      onChange={(e) => {
                        setCredentialsError(null);
                        setCredentialDraft((prev) => ({ ...prev, officeVenue: e.target.value }));
                      }}
                    />
                  </div>

                  <div>
                    <label htmlFor="ps-cred-hours" className="ps-field-label">
                      Consultation Hours
                    </label>
                    <input
                      id="ps-cred-hours"
                      className="ps-input"
                      value={credentialDraft.officeHours}
                      onChange={(e) => {
                        setCredentialsError(null);
                        setCredentialDraft((prev) => ({ ...prev, officeHours: e.target.value }));
                      }}
                    />
                  </div>

                  <div>
                    <label htmlFor="ps-cred-contact" className="ps-field-label">
                      Contact Number
                    </label>
                    <input
                      id="ps-cred-contact"
                      className="ps-input"
                      value={credentialDraft.contact}
                      onChange={(e) => {
                        setCredentialsError(null);
                        setCredentialDraft((prev) => ({ ...prev, contact: e.target.value }));
                      }}
                    />
                  </div>

                  {!isSuperAdmin && (
                    <>
                      <div>
                        <label htmlFor="ps-cred-prc-no" className="ps-field-label">
                          PRC License Number
                        </label>
                        <input
                          id="ps-cred-prc-no"
                          className="ps-input"
                          value={credentialDraft.prcLicenseNo}
                          onChange={(e) => {
                            setCredentialsError(null);
                            setCredentialDraft((prev) => ({
                              ...prev,
                              prcLicenseNo: e.target.value,
                            }));
                          }}
                        />
                      </div>
                      <div>
                        <label htmlFor="ps-cred-prc-validity" className="ps-field-label">
                          License Validity Date
                        </label>
                        <UnifiedDatePicker
                          id="ps-cred-prc-validity"
                          value={credentialDraft.prcValidityDate}
                          onChange={(e) => {
                            setCredentialsError(null);
                            setCredentialDraft((prev) => ({
                              ...prev,
                              prcValidityDate: e.target.value,
                            }));
                          }}
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="ps-modal-footer">
                <button
                  type="button"
                  className="ps-btn ps-btn-outline"
                  disabled={savingCredentials}
                  onClick={() => closeCredentialsModal()}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ps-btn ps-btn-primary"
                  disabled={savingCredentials}
                >
                  <Save size={15} strokeWidth={1.75} />
                  {savingCredentials ? "Saving..." : "Save Credentials"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: SIGNATURE DRAW / UPLOAD PAD ── */}
      {showSignatureModal && (
        <div className="ps-modal-overlay" onClick={() => setShowSignatureModal(false)}>
          <div className="ps-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="ps-modal-header">
              <h3>
                <PenTool size={18} color="#166534" />
                <span>Authorized Digital Signatory Hub</span>
              </h3>
              <button
                type="button"
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b" }}
                onClick={() => setShowSignatureModal(false)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="ps-modal-body">
              <div className="ps-tabs">
                <button
                  type="button"
                  className={`ps-tab ${signatureTab === "draw" ? "active" : ""}`}
                  onClick={() => setSignatureTab("draw")}
                >
                  Draw Ink Signature
                </button>
                <button
                  type="button"
                  className={`ps-tab ${signatureTab === "upload" ? "active" : ""}`}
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
                      onMouseDown={startDrawing}
                      onMouseMove={drawInk}
                      onMouseUp={stopDrawing}
                      onMouseLeave={stopDrawing}
                      onTouchStart={startDrawing}
                      onTouchMove={drawInk}
                      onTouchEnd={stopDrawing}
                    />
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: "10px" }}>
                    <span style={{ fontSize: "11px", color: "#64748b" }}>
                      Draw your signature smoothly with mouse or stylus.
                    </span>
                    <button
                      type="button"
                      className="ps-btn ps-btn-outline ps-btn-sm"
                      onClick={clearCanvas}
                    >
                      Clear Canvas
                    </button>
                  </div>
                </>
              ) : (
                <div style={{ textAlign: "center", padding: "16px 0" }}>
                  <input
                    type="file"
                    id="sig-upload-input"
                    accept=".png"
                    style={{ display: "none" }}
                    onChange={handleFileUpload}
                  />
                  <label
                    htmlFor="sig-upload-input"
                    style={{
                      display: "block",
                      border: "2px dashed #cbd5e1",
                      borderRadius: "14px",
                      padding: "26px",
                      cursor: "pointer",
                      background: "#f8fafc"
                    }}
                  >
                    <Upload size={32} color="#166534" style={{ margin: "0 auto 8px" }} />
                    <p style={{ margin: "0 0 4px", fontWeight: 600, color: "#0f172a" }}>
                      Click to browse or drop transparent .png
                    </p>
                    <span style={{ fontSize: "11px", color: "#64748b" }}>
                      Signatures are automatically trimmed of transparent whitespace
                    </span>
                  </label>

                  {uploadPreview && (
                    <div style={{ marginTop: "14px", padding: "10px", background: "#f1f5f9", borderRadius: "10px" }}>
                      <p style={{ fontSize: "11px", fontWeight: 600, color: "#166534", margin: "0 0 6px" }}>
                        Trimmed Preview:
                      </p>
                      <img src={uploadPreview} alt="Trimmed preview" style={{ maxHeight: "70px", maxWidth: "90%" }} />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="ps-modal-footer">
              <button
                type="button"
                className="ps-btn ps-btn-outline"
                onClick={() => setShowSignatureModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ps-btn ps-btn-primary"
                onClick={handleAdoptSignature}
              >
                Adopt Official Signature
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: REGENERATE RECOVERY KEYS ── */}
      {showRecoveryModal && (
        <div className="ps-modal-overlay" onClick={() => setShowRecoveryModal(false)}>
          <div className="ps-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="ps-modal-header">
              <h3>
                <ShieldAlert size={18} color="#d97706" />
                <span>Emergency Recovery Key Vault</span>
              </h3>
              <button
                type="button"
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b" }}
                onClick={() => setShowRecoveryModal(false)}
              >
                <X size={20} />
              </button>
            </div>

            {recoveryStep === "auth" ? (
              <form onSubmit={handleRegenerateRecovery}>
                <div className="ps-modal-body">
                  <p style={{ margin: "0 0 16px", fontSize: "13px", color: "#475569", lineHeight: 1.5 }}>
                    Regenerating recovery keys invalidates all previous keys immediately. Confirm your credentials and current 2FA authenticator code to proceed.
                  </p>

                  {recoveryError && (
                    <div style={{ background: "#fee2e2", color: "#b91c1c", padding: "10px 14px", borderRadius: "8px", marginBottom: "14px", fontSize: "12.5px" }}>
                      {recoveryError}
                    </div>
                  )}

                  <div style={{ display: "grid", gap: "12px" }}>
                    <div>
                      <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                        Account Password
                      </label>
                      <input
                        type="password"
                        required
                        className="ps-input"
                        placeholder="Enter current password"
                        value={recoveryPassword}
                        onChange={(e) => setRecoveryPassword(e.target.value)}
                      />
                    </div>

                    <div>
                      <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                        6-Digit Authenticator Code (TOTP)
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        className="ps-input"
                        placeholder="e.g. 123456"
                        value={recoveryTotp}
                        onChange={(e) => setRecoveryTotp(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div className="ps-modal-footer">
                  <button
                    type="button"
                    className="ps-btn ps-btn-outline"
                    onClick={() => setShowRecoveryModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="ps-btn ps-btn-primary"
                    disabled={recoveryBusy}
                  >
                    {recoveryBusy ? "Verifying..." : "Regenerate 5 Keys"}
                  </button>
                </div>
              </form>
            ) : (
              <div>
                <div className="ps-modal-body">
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#15803d", fontWeight: 700, marginBottom: "8px" }}>
                    <CheckCircle2 size={18} />
                    <span>5 Fresh Emergency Recovery Keys Generated</span>
                  </div>
                  <p style={{ margin: "0 0 14px", fontSize: "12px", color: "#475569" }}>
                    Store these in an encrypted password manager or print them for safekeeping. Each key can only be used once.
                  </p>

                  <div className="ps-vault-keys">
                    {freshRecoveryKeys.map((key, idx) => (
                      <div key={idx} className="ps-key-chip">{key}</div>
                    ))}
                  </div>
                </div>

                <div className="ps-modal-footer">
                  <button
                    type="button"
                    className="ps-btn ps-btn-outline"
                    onClick={handleCopyRecoveryKeys}
                  >
                    {copiedKeys ? <Check size={14} /> : <Copy size={14} />}
                    {copiedKeys ? "Copied All!" : "Copy All Keys"}
                  </button>
                  <button
                    type="button"
                    className="ps-btn ps-btn-primary"
                    onClick={handleDownloadRecoveryTxt}
                  >
                    <Download size={14} /> Download .txt Vault
                  </button>
                  <button
                    type="button"
                    className="ps-btn ps-btn-outline"
                    onClick={() => setShowRecoveryModal(false)}
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL: 2FA DEVICE MIGRATION WIZARD ── */}
      {showMigrateModal && (
        <div className="ps-modal-overlay" onClick={() => setShowMigrateModal(false)}>
          <div className="ps-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="ps-modal-header">
              <h3>
                <RefreshCw size={18} color="#166534" />
                <span>Migrate 2FA to New Device</span>
              </h3>
              <button
                type="button"
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b" }}
                onClick={() => setShowMigrateModal(false)}
              >
                <X size={20} />
              </button>
            </div>

            {migrateStep === 1 ? (
              <form onSubmit={handleMigrateInit}>
                <div className="ps-modal-body">
                  <p style={{ margin: "0 0 16px", fontSize: "13px", color: "#475569" }}>
                    Step 1 of 2: Authenticate with your current password and current 2FA code to begin device migration.
                  </p>

                  {migrateError && (
                    <div style={{ background: "#fee2e2", color: "#b91c1c", padding: "10px 14px", borderRadius: "8px", marginBottom: "14px", fontSize: "12.5px" }}>
                      {migrateError}
                    </div>
                  )}

                  <div style={{ display: "grid", gap: "12px" }}>
                    <div>
                      <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                        Account Password
                      </label>
                      <input
                        type="password"
                        required
                        className="ps-input"
                        value={migratePassword}
                        onChange={(e) => setMigratePassword(e.target.value)}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                        Current 6-Digit Authenticator Code
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        className="ps-input"
                        placeholder="123456"
                        value={migrateCurrentTotp}
                        onChange={(e) => setMigrateCurrentTotp(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div className="ps-modal-footer">
                  <button
                    type="button"
                    className="ps-btn ps-btn-outline"
                    onClick={() => setShowMigrateModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="ps-btn ps-btn-primary"
                    disabled={migrateBusy}
                  >
                    {migrateBusy ? "Verifying..." : "Continue to QR Setup"}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleMigrateConfirm}>
                <div className="ps-modal-body" style={{ textAlign: "center" }}>
                  <p style={{ margin: "0 0 14px", fontSize: "13px", color: "#475569" }}>
                    Step 2 of 2: Scan this QR code with Google Authenticator or Duo on your new device.
                  </p>

                  {migrateError && (
                    <div style={{ background: "#fee2e2", color: "#b91c1c", padding: "10px 14px", borderRadius: "8px", marginBottom: "14px", fontSize: "12.5px" }}>
                      {migrateError}
                    </div>
                  )}

                  {migrateQrCode && (
                    <div style={{ margin: "14px auto", padding: "10px", background: "#ffffff", border: "1px solid #cbd5e1", borderRadius: "14px", display: "inline-block" }}>
                      <img src={migrateQrCode} alt="TOTP QR Code" style={{ width: "200px", height: "200px", display: "block" }} />
                    </div>
                  )}

                  <div style={{ marginBottom: "16px" }}>
                    <div style={{ fontSize: "11px", color: "#64748b", marginBottom: "4px" }}>Manual Setup Key:</div>
                    <code style={{ background: "#f1f5f9", padding: "4px 8px", borderRadius: "6px", fontSize: "12px", letterSpacing: "1px" }}>
                      {migrateSecret}
                    </code>
                  </div>

                  <div style={{ textAlign: "left", maxWidth: "260px", margin: "0 auto" }}>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                      Enter 6-Digit Code from New Device:
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      className="ps-input"
                      placeholder="e.g. 654321"
                      style={{ textAlign: "center", fontSize: "16px", letterSpacing: "2px" }}
                      value={migrateNewTotp}
                      onChange={(e) => setMigrateNewTotp(e.target.value)}
                    />
                  </div>
                </div>

                <div className="ps-modal-footer">
                  <button
                    type="button"
                    className="ps-btn ps-btn-outline"
                    onClick={() => setMigrateStep(1)}
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    className="ps-btn ps-btn-primary"
                    disabled={migrateBusy}
                  >
                    {migrateBusy ? "Activating..." : "Complete Device Migration"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL: ENCRYPTED DATABASE BACKUP & RESTORE (.svms-enc) ── */}
      {showBackupModal && (
        <div className="ps-modal-overlay" onClick={() => setShowBackupModal(false)}>
          <div className="ps-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="ps-modal-header">
              <h3>
                <Download size={18} color="#166534" />
                <span>AES-256-GCM Encrypted Snapshot Vault (.svms-enc)</span>
              </h3>
              <button
                type="button"
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b" }}
                onClick={() => setShowBackupModal(false)}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ display: "flex", gap: "8px", padding: "12px 20px 0", borderBottom: "1px solid #e2e8f0" }}>
              <button
                type="button"
                onClick={() => { setBackupTab("export"); setBackupError(null); }}
                style={{
                  padding: "8px 14px",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  border: "none",
                  borderBottom: backupTab === "export" ? "2px solid #166534" : "2px solid transparent",
                  background: "transparent",
                  color: backupTab === "export" ? "#166534" : "#64748b",
                  cursor: "pointer",
                }}
              >
                Export Encrypted (.svms-enc)
              </button>
              <button
                type="button"
                onClick={() => { setBackupTab("restore"); setBackupError(null); }}
                style={{
                  padding: "8px 14px",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  border: "none",
                  borderBottom: backupTab === "restore" ? "2px solid #166534" : "2px solid transparent",
                  background: "transparent",
                  color: backupTab === "restore" ? "#166534" : "#64748b",
                  cursor: "pointer",
                }}
              >
                Verify / Restore (.svms-enc)
              </button>
            </div>

            {backupTab === "export" ? (
              <form onSubmit={handleDownloadBackup}>
                <div className="ps-modal-body">
                  <p style={{ margin: "0 0 14px", fontSize: "13px", color: "#475569" }}>
                    Checkpoints the SQLite WAL journal, compresses the database with gzip, derives a 256-bit key from your password via <code>crypto.scryptSync</code>, and seals the payload in an <code>SVMSENC1</code> <strong>AES-256-GCM</strong> envelope.
                  </p>

                  {backupError && (
                    <div style={{ background: "#fee2e2", color: "#b91c1c", padding: "10px 14px", borderRadius: "8px", marginBottom: "14px", fontSize: "12.5px" }}>
                      {backupError}
                    </div>
                  )}

                  <div style={{ marginBottom: "12px" }}>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                      Super Admin Password (Used for Re-Auth &amp; AES-256-GCM Key Derivation)
                    </label>
                    <input
                      type="password"
                      required
                      className="ps-input"
                      placeholder="Enter Super Admin password"
                      value={backupPassword}
                      onChange={(e) => setBackupPassword(e.target.value)}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                      6-Digit Authenticator Code (Optional if 2FA active on session)
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      className="ps-input"
                      placeholder="e.g. 123456"
                      value={backupTotp}
                      onChange={(e) => setBackupTotp(e.target.value)}
                    />
                  </div>
                </div>

                <div className="ps-modal-footer">
                  <button
                    type="button"
                    className="ps-btn ps-btn-outline"
                    onClick={() => setShowBackupModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="ps-btn ps-btn-primary"
                    disabled={backupBusy}
                  >
                    {backupBusy ? "Encrypting Snapshot..." : "Encrypt & Download .svms-enc"}
                  </button>
                </div>
              </form>
            ) : (
              <div>
                <div className="ps-modal-body">
                  <p style={{ margin: "0 0 14px", fontSize: "13px", color: "#475569" }}>
                    Verify the <code>SVMSENC1</code> magic header and 128-bit GCM authentication tag of an encrypted <code>.svms-enc</code> archive, or restore it to the active SQLite database.
                  </p>

                  {backupError && (
                    <div style={{ background: "#fee2e2", color: "#b91c1c", padding: "10px 14px", borderRadius: "8px", marginBottom: "14px", fontSize: "12.5px" }}>
                      {backupError}
                    </div>
                  )}

                  {restoreVerificationResult && (
                    <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#065f46", padding: "10px 14px", borderRadius: "8px", marginBottom: "14px", fontSize: "12px" }}>
                      <div><strong>{restoreVerificationResult.restored ? "Database Restored Successfully" : "SVMSENC1 Envelope Verified"}</strong></div>
                      <div>Header: <code>{restoreVerificationResult.magicHeader}</code> • Uncompressed Size: <code>{(restoreVerificationResult.uncompressedBytes / 1024).toFixed(1)} KB</code></div>
                      <div style={{ wordBreak: "break-all" }}>SHA-256: <code>{restoreVerificationResult.sha256Checksum}</code></div>
                    </div>
                  )}

                  <div style={{ marginBottom: "12px" }}>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                      Encrypted Backup File (<code>.svms-enc</code>)
                    </label>
                    <input
                      type="file"
                      accept=".svms-enc,application/octet-stream"
                      className="ps-input"
                      onChange={(e) => handleEncryptedFileSelect(e.target.files?.[0] || null)}
                    />
                    {restoreFileName && (
                      <div style={{ fontSize: "11.5px", color: "#475569", marginTop: "4px" }}>
                        Selected: <strong>{restoreFileName}</strong>
                      </div>
                    )}
                  </div>

                  <div style={{ marginBottom: "12px" }}>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                      Super Admin Decryption Password
                    </label>
                    <input
                      type="password"
                      className="ps-input"
                      placeholder="Enter password used when encrypting"
                      value={backupPassword}
                      onChange={(e) => setBackupPassword(e.target.value)}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                      6-Digit Authenticator Code (Required for Restore)
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      className="ps-input"
                      placeholder="e.g. 123456"
                      value={backupTotp}
                      onChange={(e) => setBackupTotp(e.target.value)}
                    />
                  </div>
                </div>

                <div className="ps-modal-footer">
                  <button
                    type="button"
                    className="ps-btn ps-btn-outline"
                    onClick={() => handleVerifyOrRestoreBackup("verify")}
                    disabled={backupBusy}
                  >
                    {backupBusy ? "Verifying..." : "Verify Envelope Only"}
                  </button>
                  <button
                    type="button"
                    className="ps-btn ps-btn-primary"
                    onClick={() => handleVerifyOrRestoreBackup("restore")}
                    disabled={backupBusy}
                  >
                    {backupBusy ? "Restoring..." : "Decrypt & Restore Database"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL: INSTITUTIONAL SETTINGS ── */}
      {showInstModal && (
        <div className="ps-modal-overlay" onClick={() => setShowInstModal(false)}>
          <div className="ps-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="ps-modal-header">
              <h3>
                <Building2 size={18} color="#166534" />
                <span>Master Institutional Letterhead & Seal</span>
              </h3>
              <button
                type="button"
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b" }}
                onClick={() => setShowInstModal(false)}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveInstitutional}>
              <div className="ps-modal-body">
                <div style={{ display: "grid", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                      Institution Header
                    </label>
                    <input
                      className="ps-input"
                      value={instDraft.institutionName}
                      onChange={(e) => setInstDraft({ ...instDraft, institutionName: e.target.value })}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                      Department Subhead
                    </label>
                    <input
                      className="ps-input"
                      value={instDraft.institutionSubhead}
                      onChange={(e) => setInstDraft({ ...instDraft, institutionSubhead: e.target.value })}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                      College President Signatory Name
                    </label>
                    <input
                      className="ps-input"
                      value={instDraft.institutionPresident}
                      onChange={(e) => setInstDraft({ ...instDraft, institutionPresident: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="ps-modal-footer">
                <button
                  type="button"
                  className="ps-btn ps-btn-outline"
                  onClick={() => setShowInstModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ps-btn ps-btn-primary"
                  disabled={savingInst}
                >
                  {savingInst ? "Saving..." : "Save Settings"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
        message="Are you sure you want to remove your official digital signature on file?"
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
