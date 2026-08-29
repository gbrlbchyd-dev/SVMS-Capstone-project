import { type ChangeEvent, type DragEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

// ─── TYPES ────────────────────────────────────────────────────────────────────

interface ProfileData {
  name: string;
  employeeId: string;
  username: string;
  position: string;
  phone: string;
  email: string;
  address: string;
  photoUrl?: string;
}

interface RoleData {
  role: string;
  department: string;
  dateVerified: string;
  verifiedBy: string;
}

interface SecurityData {
  email: string;
  password: string;
  twoFactorEnabled: boolean;
  lastLogin: string;
}

// ─── CSS ──────────────────────────────────────────────────────────────────────

const css = `
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap');

*{ margin:0; padding:0; box-sizing:border-box; }

:root{
  --green-dark:#1a4d1a; --green-mid:#2e7d2e; --green-light:#e8f5e8;
  --border:#dfe7df; --sidebar-bg:#fff;
  --topbar-height:50px;
  --sidebar-width:64px; --sidebar-expand:220px;
  --sidebar-icon:#6b7280; --sidebar-hover:#045d08;
  --radius-sm:4px; --radius-md:8px; --radius-lg:12px;
}

body{ background:#f2f5f2; font-family:'IBM Plex Sans',sans-serif; }

.ps-app{ display:flex; flex-direction:column; min-height:100vh; }

/* ── FIXED TOPBAR ── */
.ps-topbar{
  position:fixed;
  top:0; left:0; right:0;
  height:var(--topbar-height);
  background:#045d08;
  z-index:100;
}

.ps-lower{ display:flex; flex:1; padding-top:var(--topbar-height); }

/* ── FIXED SIDEBAR (ported from Dashboard) ── */
.sve-sidebar{
  position:fixed;
  top:var(--topbar-height);
  left:0;
  bottom:0;
  width:var(--sidebar-width);
  background:var(--sidebar-bg);
  border-right:1px solid #ddd;
  overflow:hidden;
  transition:width 0.2s ease;
  display:flex;
  flex-direction:column;
  z-index:90;
}
.sve-sidebar:hover{ width:var(--sidebar-expand); }
.sve-sidebar:not(:hover) .sve-s-item{ justify-content:center; padding:12px 0; }
.sve-sidebar:hover .sve-s-item{ justify-content:flex-start; padding:12px 20px; }
.sve-sidebar:not(:hover) .sve-s-label,
.sve-sidebar:not(:hover) .sve-s-arrow{ opacity:0; max-width:0; overflow:hidden; }
.sve-sidebar:hover .sve-s-label,
.sve-sidebar:hover .sve-s-arrow{ opacity:1; max-width:400px; }
.sve-sidebar-nav{ display:flex; flex-direction:column; padding:16px 0; flex:1; overflow-y:auto; }
.sve-s-group{ width:100%; display:flex; flex-direction:column; }
.sve-s-item{
  display:flex; align-items:center; gap:14px; width:100%;
  padding:12px 20px; background:none; border:none; color:#333;
  text-decoration:none; cursor:pointer; transition:0.15s ease;
  font-size:14px; text-align:left;
}
.sve-s-item:hover{ background:rgba(4,93,8,0.08); color:var(--sidebar-hover); }
.sve-s-item.active{ background:rgba(4,93,8,0.12); color:var(--sidebar-hover); border-left:3px solid var(--sidebar-hover); font-weight:600; }
.sve-s-icon{ width:24px; height:24px; display:flex; align-items:center; justify-content:center; flex-shrink:0; color:var(--sidebar-icon); font-size:18px; }
.sve-s-item:hover .sve-s-icon,
.sve-s-item.active .sve-s-icon{ color:var(--sidebar-hover); }
.sve-s-label{ white-space:nowrap; display:flex; align-items:center; gap:8px; transition:opacity 0.2s ease, max-width 0.2s ease; width:100%; }
.sve-s-arrow{ margin-left:auto; font-size:10px; transition:opacity 0.2s ease, max-width 0.2s ease; }
.sve-s-submenu{ background:rgba(4,93,8,0.05); display:flex; flex-direction:column; width:100%; }
.sve-s-sub{ padding:10px 55px; font-size:13px; color:#4b5563; cursor:pointer; transition:background 0.12s, color 0.12s; }
.sve-s-sub:hover{ background:rgba(4,93,8,0.08); color:var(--sidebar-hover); }
.sve-sidebar-bottom{ padding-bottom:10px; flex-shrink:0; }

/* ── MAIN CONTENT ── */
.ps-wrapper{
  flex:1;
  margin-left:var(--sidebar-width);
  min-width:0;
  transition:margin-left 0.2s ease;
}
.ps-main{ padding:25px; overflow-x:hidden; }

.ps-grid-top{ display:grid; grid-template-columns:1.4fr 1fr; gap:20px; margin-bottom:20px; }
.ps-grid-bottom{ display:grid; grid-template-columns:1fr 1fr; gap:20px; align-items:stretch; }
.ps-grid-bottom .ps-card{ display:flex; flex-direction:column; }
@media(max-width:900px){
  .ps-grid-top,.ps-grid-bottom{ grid-template-columns:1fr; }
}

.ps-card{
  background:#fff; border:1px solid var(--border); border-radius:var(--radius-lg);
  padding:24px; box-shadow:0 1px 3px rgba(0,0,0,0.03);
}

.ps-card-header{
  display:flex; align-items:center; gap:8px; margin-bottom:20px;
}
.ps-card-header h3{
  font-size:15px; font-weight:600; color:#1a3d1a;
}
.ps-back-btn{
  background:none; border:none; cursor:pointer; color:#6b7280;
  font-size:16px; display:flex; align-items:center; margin-right:2px;
}

/* PROFILE CARD */
.ps-profile-body{ display:flex; gap:22px; align-items:flex-start; }
.ps-avatar-wrap{ display:flex; flex-direction:column; align-items:center; gap:12px; flex-shrink:0; }
.ps-avatar{
  width:92px; height:92px; border-radius:50%; object-fit:cover;
  background:#d9d9d9; border:1px solid #eee;
}
.ps-change-photo{
  display:flex; align-items:center; gap:6px; background:#fff;
  border:1px solid #2d6a2d; color:#2d6a2d; font-size:12px; font-weight:500;
  padding:6px 12px; border-radius:20px; cursor:pointer; white-space:nowrap;
}
.ps-change-photo:hover{ background:var(--green-light); }

.photo-modal-overlay{
  position:fixed;
  inset:0;
  background:rgba(0,0,0,0.35);
  display:flex;
  align-items:center;
  justify-content:center;
  z-index:200;
}
.photo-modal{
  width:min(520px,calc(100% - 40px));
  background:#fff;
  border-radius:16px;
  box-shadow:0 18px 50px rgba(0,0,0,0.18);
  padding:24px;
}
.photo-modal-header{
  margin-bottom:20px;
}
.photo-modal-header h3{
  margin:0;
  font-size:18px;
  color:#111;
}
.photo-dropzone{
  min-height:220px;
  border:2px dashed #d1d5db;
  border-radius:14px;
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
  gap:10px;
  text-align:center;
  padding:24px;
  color:#4b5563;
  cursor:pointer;
}
.photo-preview{
  max-width:100%;
  max-height:260px;
  border-radius:14px;
  object-fit:cover;
}
.photo-modal-actions{
  display:flex;
  justify-content:flex-end;
  gap:12px;
  margin-top:20px;
}
.ps-cancel-btn{
  background:#f3f4f6;
  border:1px solid #d1d5db;
  border-radius:999px;
  color:#111827;
  padding:10px 18px;
  cursor:pointer;
}
.ps-cancel-btn:hover{
  background:#e5e7eb;
}

.ps-profile-info{ flex:1; min-width:0; }
.ps-profile-name{ font-size:19px; font-weight:700; color:#111; margin-bottom:4px; }
.ps-profile-sub{ font-size:13px; color:#555; margin-bottom:2px; }
.ps-profile-divider{ border:none; border-top:1px solid #eee; margin:12px 0; }
.ps-contact-row{ display:flex; align-items:center; gap:8px; font-size:13px; color:#333; margin-bottom:8px; }
.ps-contact-icon{ color:#2d6a2d; flex-shrink:0; }

/* ROLE INFORMATION CARD */
.ps-vrow{ display:flex; align-items:center; justify-content:space-between; padding:9px 0; border-bottom:1px solid #f0f4f0; }
.ps-vrow:last-child{ border-bottom:none; }
.ps-vrow-label{ font-size:13px; color:#555; }
.ps-vrow-value{ font-size:13px; font-weight:500; color:#222; }
.ps-pill{
  display:inline-flex; align-items:center; gap:5px; font-size:12px; font-weight:600;
  padding:3px 10px; border-radius:20px;
}
.ps-pill.green{ background:#e8f5e8; color:#1c7a1c; }
.ps-pill.blue{ background:#ddeeff; color:#185FA5; }

/* SECURITY CARD */
.ps-srow{ display:flex; align-items:center; justify-content:space-between; padding:9px 0; }
.ps-srow-label{ font-size:13px; color:#555; }
.ps-srow-value{ font-size:13px; font-weight:500; color:#222; display:flex; align-items:center; gap:8px; }
.ps-eye-btn{ background:none; border:none; cursor:pointer; color:#6b7280; padding:0; display:flex; }
.ps-badge-enabled{ background:#e8f5e8; color:#1c7a1c; font-size:11px; font-weight:600; padding:2px 10px; border-radius:12px; }

.ps-card-body{ flex:1; }
.ps-outline-btn{
  display:flex; align-items:center; justify-content:center; gap:8px;
  width:100%; margin-top:16px; padding:10px; background:#fff;
  border:1px solid #2d6a2d; color:#2d6a2d; font-size:13px; font-weight:600;
  border-radius:var(--radius-md); cursor:pointer; transition:background 0.15s;
}
.ps-outline-btn:hover{ background:var(--green-light); }

/* 2FA CARD */
.ps-2fa-body{ display:flex; gap:20px; align-items:center; }
.ps-2fa-text{ flex:1; min-width:0; }
.ps-2fa-desc{ font-size:13px; color:#666; line-height:1.5; margin:8px 0 16px; }
.ps-2fa-status{ font-size:13px; color:#333; display:flex; align-items:center; gap:8px; }

.ps-2fa-art{
  width:130px; height:130px; flex-shrink:0; border-radius:var(--radius-lg);
  background:linear-gradient(135deg,#eef7ee,#f5faf5);
  display:flex; align-items:center; justify-content:center; position:relative;
}
.ps-2fa-phone{
  width:58px; height:96px; border:3px solid #2d6a2d; border-radius:12px;
  background:#fff; display:flex; flex-direction:column; align-items:center;
  justify-content:center; gap:6px;
}
.ps-2fa-lock{ color:#2d6a2d; }
.ps-2fa-code{
  background:#2d6a2d; color:#fff; font-size:10px; font-weight:700;
  padding:2px 6px; border-radius:4px; letter-spacing:1px;
}
`;

// ─── SIDEBAR ICONS (ported from Dashboard) ────────────────────────────────────

const IconHome = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
  </svg>
);
const IconReports = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
    <line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
  </svg>
);
const IconDept = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><rect x="9" y="14" width="6" height="7"/>
  </svg>
);
const IconBook = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
  </svg>
);
const IconSettings = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3"/>
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
  </svg>
);
const IconLogout = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
  </svg>
);
const IconPhone = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
  </svg>
);
const IconMail = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 4h16v16H4z" opacity="0"/><path d="M22 6l-10 7L2 6"/><rect x="2" y="4" width="20" height="16" rx="2"/>
  </svg>
);
const IconPin = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
  </svg>
);
const IconEye = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
  </svg>
);
const IconCamera = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>
  </svg>
);
const IconGear = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3"/>
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
  </svg>
);
const IconShield = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2d6a2d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
  </svg>
);
const IconLock = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2d6a2d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
  </svg>
);
const IconCheck = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12"/>
  </svg>
);
const IconBriefcase = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
  </svg>
);

// ─── DEFAULT MOCK DATA (Admin managing Student Violation) ─────────────────────

const DEFAULT_PROFILE: ProfileData = {
  name: "",
  employeeId: "",
  username: "",
  position: "",
  phone: "",
  email: "",
  address: "",
};

const DEFAULT_ROLE: RoleData = {
  role: "",
  department: "",
  dateVerified: "",
  verifiedBy: "",
};

const DEFAULT_SECURITY: SecurityData = {
  email: "",
  password: "",
  twoFactorEnabled: false,
  lastLogin: "",
};

const formatLoginTime = (value: string | undefined | null): string => {
  if (!value) return "";
  const parsed = Date.parse(value);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toLocaleString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  }
  return value;
};

// ─── MAIN EXPORT ──────────────────────────────────────────────────────────────

export default function AdminProfileSettings() {
  const navigate = useNavigate();

  const [profile, setProfile] = useState<ProfileData>(DEFAULT_PROFILE);
  const [roleInfo, setRoleInfo] = useState<RoleData>(DEFAULT_ROLE);
  const [security, setSecurity] = useState<SecurityData>(DEFAULT_SECURITY);
  const [showPassword, setShowPassword] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [currentPasswordInput, setCurrentPasswordInput] = useState("");
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [confirmNewPasswordInput, setConfirmNewPasswordInput] = useState("");
  const [securityMessage, setSecurityMessage] = useState<string | null>(null);
  const [savingSecurity, setSavingSecurity] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<string>("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoSaveMessage, setPhotoSaveMessage] = useState<string | null>(null);
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const normalizeRoleForProfile = (rawRole: string) => {
    const normalized = rawRole.toString().trim().toLowerCase();
    if (normalized === "admin" || normalized === "administrator") return "admin";
    if (
      normalized === "sub_admin" ||
      normalized === "sub-admin" ||
      normalized === "sub admin" ||
      normalized === "subadmin"
    )
      return "sub_admin";

    return normalized;
  };

  useEffect(() => {
    const roleRaw =
      localStorage.getItem("role") ||
      localStorage.getItem("userRole") ||
      localStorage.getItem("roleName") ||
      "";
    const username =
      localStorage.getItem("username") ||
      localStorage.getItem("email") ||
      localStorage.getItem("user") ||
      localStorage.getItem("user_name") ||
      localStorage.getItem("userEmail") ||
      "";
    const role = normalizeRoleForProfile(roleRaw);

    console.log("settings_profile mounting", { roleRaw, role, username });

    if (!role || !username) {
      setFetchError("Missing login profile data. Please sign in again.");
      setLoadingProfile(false);
      console.warn("Profile fetch skipped because role or username is missing", { role, username });
      return;
    }

    const fetchProfile = async () => {
      setLoadingProfile(true);
      setFetchError(null);

      try {
        const query = new URLSearchParams({ role, username }).toString();
        console.log("fetching profile", { role, username, query });
        const response = await fetch(`/api/profile?${query}`);
        if (!response.ok) {
          const errorText = await response.text();
          const message = `Failed to load profile: ${response.status} ${errorText}`;
          console.error(message);
          setFetchError(message);
          setLoadingProfile(false);
          return;
        }

        const data = await response.json();
        console.log("profile data loaded", data);
        setProfile({
          name: data.full_name || data.username || data.email || "",
          employeeId: data.teacher_id || data.username || "",
          username: data.username || "",
          position: data.position || data.role || "",
          phone: data.contact || "",
          email: data.email || "",
          address: data.address || "",
          photoUrl: data.profile || "",
        });
        setRoleInfo({
          role: data.position || data.role || "",
          department: data.department || "",
          dateVerified: data.date_verified || "",
          verifiedBy: data.verified_by || "",
        });
        setSecurity({
          email: data.email || "",
          password: data.password || "",
          twoFactorEnabled:
            typeof data.two_factor_enabled === "boolean"
              ? data.two_factor_enabled
              : data.two_factor_enabled === 1 || data.two_factor_enabled === "1"
              ? true
              : typeof data.twoFactorEnabled === "boolean"
              ? data.twoFactorEnabled
              : DEFAULT_SECURITY.twoFactorEnabled,
          lastLogin: formatLoginTime(data.last_login || data.lastLogin || ""),
        });
        setLoadingProfile(false);
      } catch (error) {
        console.error("Profile fetch error", error);
        setFetchError((error as Error)?.message || "Failed to load profile.");
        setLoadingProfile(false);
      }
    };

    fetchProfile();
  }, []);

  const openPhotoPicker = () => {
    setShowPhotoModal(true);
  };

  const closePhotoModal = () => {
    setShowPhotoModal(false);
    setSelectedPhoto(null);
    setPreviewPhoto("");
    setPhotoSaveMessage(null);
  };

  const processSelectedFile = (file: File | null) => {
    if (!file) {
      setSelectedPhoto(null);
      setPreviewPhoto("");
      setPhotoSaveMessage(null);
      return;
    }

    if (!file.type.startsWith("image/")) {
      setPhotoSaveMessage("Please choose an image file.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setSelectedPhoto(file);
      setPreviewPhoto(result);
      setPhotoSaveMessage("Preview ready. Click Save as Profile to update.");
    };
    reader.readAsDataURL(file);
  };

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    processSelectedFile(event.target.files?.[0] ?? null);
  };

  const handlePhotoDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    processSelectedFile(event.dataTransfer.files?.[0] ?? null);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
  };

  const handleSavePhoto = async () => {
    if (!previewPhoto) {
      setPhotoSaveMessage("Select a photo before saving.");
      return;
    }

    setUploadingPhoto(true);
    setPhotoSaveMessage(null);

    const roleRaw =
      localStorage.getItem("role") ||
      localStorage.getItem("userRole") ||
      localStorage.getItem("roleName") ||
      "";
    const username =
      localStorage.getItem("username") ||
      localStorage.getItem("email") ||
      localStorage.getItem("user") ||
      localStorage.getItem("user_name") ||
      localStorage.getItem("userEmail") ||
      "";
    const role = normalizeRoleForProfile(roleRaw);

    if (!role || !username) {
      setPhotoSaveMessage("Cannot save profile photo: missing login data.");
      setUploadingPhoto(false);
      return;
    }

    try {
      const response = await fetch("/api/profile/photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, username, photo: previewPhoto }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        const message = `Could not save profile photo: ${response.status} ${errorText}`;
        console.error(message);
        setPhotoSaveMessage(message);
        setUploadingPhoto(false);
        return;
      }

      setProfile((prev) => ({ ...prev, photoUrl: previewPhoto }));
      setSelectedPhoto(null);
      setPreviewPhoto("");
      setPhotoSaveMessage("Profile photo saved successfully.");
      setShowPhotoModal(false);
    } catch (error) {
      console.error("Profile photo upload failed", error);
      setPhotoSaveMessage("Failed to save profile photo.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const openSecurityModal = () => {
    setShowSecurityModal(true);
    setSecurityMessage(null);
  };

  const closeSecurityModal = () => {
    setShowSecurityModal(false);
    setCurrentPasswordInput("");
    setNewPasswordInput("");
    setConfirmNewPasswordInput("");
    setSecurityMessage(null);
  };

  const handleSaveSecurity = async () => {
    if (!newPasswordInput.trim()) {
      setSecurityMessage("Enter a new password.");
      return;
    }

    if (newPasswordInput !== confirmNewPasswordInput) {
      setSecurityMessage("New password and confirmation do not match.");
      return;
    }

    if (!currentPasswordInput.trim()) {
      setSecurityMessage("Enter your current password to confirm.");
      return;
    }

    setSavingSecurity(true);
    setSecurityMessage(null);

    const roleRaw =
      localStorage.getItem("role") ||
      localStorage.getItem("userRole") ||
      localStorage.getItem("roleName") ||
      "";
    const username =
      localStorage.getItem("username") ||
      localStorage.getItem("email") ||
      localStorage.getItem("user") ||
      localStorage.getItem("user_name") ||
      localStorage.getItem("userEmail") ||
      "";
    const role = normalizeRoleForProfile(roleRaw);

    if (!role || !username) {
      setSecurityMessage("Cannot update password: missing login data.");
      setSavingSecurity(false);
      return;
    }

    try {
      const response = await fetch("/api/profile/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          username,
          currentPassword: currentPasswordInput,
          newPassword: newPasswordInput,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        setSecurityMessage(`Could not update password: ${response.status} ${errorText}`);
        return;
      }

      const data = await response.json();
      setSecurity((prev) => ({ ...prev, password: data.password || newPasswordInput }));
      setSecurityMessage("Password updated successfully.");
      closeSecurityModal();
    } catch (error) {
      console.error("Security update failed", error);
      setSecurityMessage("Failed to update password.");
    } finally {
      setSavingSecurity(false);
    }
  };

  // ── sidebar state (ported from Dashboard) ────────────────────────────────────
  const [activeNav, setActiveNav] = useState("Settings");
  const [reportsOpen, setReportsOpen]       = useState(false);
  const [departmentOpen, setDepartmentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen]     = useState(true);
  const [sidebarHovered, setSidebarHovered] = useState(false);

  return (
    <>
      <style>{css}</style>
      <div className="ps-app">

        {/* ── FIXED TOP BAR ── */}
        <header className="ps-topbar" />

        <div className="ps-lower">

          {/* ── FIXED SIDEBAR (ported from Dashboard) ── */}
          <aside
            className="sve-sidebar"
            onMouseEnter={() => setSidebarHovered(true)}
            onMouseLeave={() => {
              setSidebarHovered(false);
              setReportsOpen(false);
              setDepartmentOpen(false);
              setSettingsOpen(false);
            }}
          >
            <nav className="sve-sidebar-nav">
              <Link
                to="/dash"
                className={`sve-s-item ${activeNav==="Home" ? "active" : ""}`}
                onClick={() => setActiveNav("Home")}
              >
                <span className="sve-s-icon"><IconHome /></span>
                <span className="sve-s-label">Home</span>
              </Link>

              <div className="sve-s-group">
                <button type="button"
                  className={`sve-s-item ${activeNav==="Reports" ? "active" : ""}`}
                  onClick={() => { setReportsOpen(!reportsOpen); setDepartmentOpen(false); setSettingsOpen(false); setActiveNav("Reports"); }}
                >
                  <span className="sve-s-icon"><IconReports /></span>
                  <span className="sve-s-label">Reports<span className="sve-s-arrow">{reportsOpen?"▲":"▼"}</span></span>
                </button>
                {reportsOpen && sidebarHovered && (
                  <div className="sve-s-submenu">
                    {[{name:"Student Violation",path:"/sv"},{name:"Investigation",path:"/investigation"},{name:"Complainant",path:"/complain"}].map(r=>(
                      <div key={r.name} className="sve-s-sub" onClick={()=>navigate(r.path)}>{r.name}</div>
                    ))}
                  </div>
                )}
              </div>

              <div className="sve-s-group">
                <button type="button"
                  className={`sve-s-item ${activeNav==="Department" ? "active" : ""}`}
                  onClick={() => { setDepartmentOpen(!departmentOpen); setReportsOpen(false); setSettingsOpen(false); setActiveNav("Department"); }}
                >
                  <span className="sve-s-icon"><IconDept /></span>
                  <span className="sve-s-label">Department<span className="sve-s-arrow">{departmentOpen?"▲":"▼"}</span></span>
                </button>
                {departmentOpen && sidebarHovered && (
                  <div className="sve-s-submenu">
                    {[{name:"Elementary",path:"/elementary"},{name:"Junior High",path:"/jh"},{name:"Senior High",path:"/sh"},{name:"College",path:"/college"}].map(d=>(
                      <div key={d.name} className="sve-s-sub" onClick={()=>navigate(d.path)}>{d.name}</div>
                    ))}
                  </div>
                )}
              </div>

              <Link
                to="/handbook"
                className={`sve-s-item ${activeNav==="Student Handbook" ? "active" : ""}`}
                onClick={() => setActiveNav("Student Handbook")}
              >
                <span className="sve-s-icon"><IconBook /></span>
                <span className="sve-s-label">Student Handbook</span>
              </Link>

              <div className="sve-s-group">
                <button type="button"
                  className={`sve-s-item ${activeNav==="Settings" ? "active" : ""}`}
                  onClick={() => { setSettingsOpen(!settingsOpen); setReportsOpen(false); setDepartmentOpen(false); setActiveNav("Settings"); }}
                >
                  <span className="sve-s-icon"><IconSettings /></span>
                  <span className="sve-s-label">Settings<span className="sve-s-arrow">{settingsOpen?"▲":"▼"}</span></span>
                </button>
                {settingsOpen && sidebarHovered && (
                  <div className="sve-s-submenu">
                    {[{name:"Profile",path:"/settings_profile"},{name:"Activity Log",path:"/user_log"},{name:"Academic Settings",path:"/academic-settings"},{name:"User Management",path:"/user-management"}].map(item=>(
                      <div key={item.name} className="sve-s-sub" onClick={()=>navigate(item.path)}>{item.name}</div>
                    ))}
                  </div>
                )}
              </div>
            </nav>

            <div className="sve-sidebar-bottom">
              <button type="button" className="sve-s-item" onClick={()=>navigate("/login")}>
                <span className="sve-s-icon"><IconLogout /></span>
                <span className="sve-s-label">Log Out</span>
              </button>
            </div>
          </aside>

          {/* ── SCROLLABLE MAIN CONTENT ── */}
          <div className="ps-wrapper">
            <main className="ps-main">

              <div className="ps-grid-top">
                {/* PROFILE INFORMATION */}
                <div className="ps-card">
                  <div className="ps-card-header">
                   
                    <h3>Profile Information</h3>
                  </div>

                  <div className="ps-profile-body">
                    <div className="ps-avatar-wrap">
                      {previewPhoto ? (
                        <img className="ps-avatar" src={previewPhoto} alt="Profile preview" />
                      ) : profile.photoUrl ? (
                        <img className="ps-avatar" src={profile.photoUrl} alt={profile.name} />
                      ) : (
                        <div className="ps-avatar" />
                      )}
                      <button
                        type="button"
                        className="ps-change-photo"
                        onClick={openPhotoPicker}
                      >
                        <IconCamera /> Change Photo
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        style={{ display: "none" }}
                        onChange={handlePhotoChange}
                      />
                      {photoSaveMessage && (
                        <p style={{ fontSize: "12px", marginTop: "8px", color: "#1f2937" }}>
                          {photoSaveMessage}
                        </p>
                      )}

                      {showPhotoModal && (
                        <div className="photo-modal-overlay" onClick={closePhotoModal}>
                          <div className="photo-modal" onClick={(event) => event.stopPropagation()}>
                            <div className="photo-modal-header">
                              <h3>Update Profile Photo</h3>
                            </div>
                            <div
                              className="photo-dropzone"
                              onDrop={handlePhotoDrop}
                              onDragOver={handleDragOver}
                              onClick={() => fileInputRef.current?.click()}
                            >
                              {previewPhoto ? (
                                <img className="photo-preview" src={previewPhoto} alt="Preview" />
                              ) : (
                                <>
                                  <p>Drag and drop a file, or click to browse</p>
                                  <p>PNG, JPG, JPEG — up to 5MB</p>
                                </>
                              )}
                            </div>
                            <div className="photo-modal-actions">
                              <button type="button" className="ps-cancel-btn" onClick={closePhotoModal}>
                                Close
                              </button>
                              <button
                                type="button"
                                className="ps-outline-btn"
                                onClick={handleSavePhoto}
                                disabled={uploadingPhoto || !previewPhoto}
                              >
                                {uploadingPhoto ? "Saving..." : "Save as Profile"}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {showSecurityModal && (
                        <div className="photo-modal-overlay" onClick={closeSecurityModal}>
                          <div className="photo-modal" onClick={(event) => event.stopPropagation()}>
                            <div className="photo-modal-header">
                              <h3>Update Password</h3>
                            </div>
                            <div style={{ display: "grid", gap: "14px" }}>
                              <label style={{ display: "block", fontSize: "13px", color: "#334155" }}>
                                Current Password
                                <input
                                  type="password"
                                  value={currentPasswordInput}
                                  onChange={(e) => setCurrentPasswordInput(e.target.value)}
                                  style={{
                                    width: "100%",
                                    marginTop: "8px",
                                    padding: "10px 12px",
                                    borderRadius: "10px",
                                    border: "1px solid #d1d5db",
                                  }}
                                />
                              </label>
                              <label style={{ display: "block", fontSize: "13px", color: "#334155" }}>
                                New Password
                                <input
                                  type="password"
                                  value={newPasswordInput}
                                  onChange={(e) => setNewPasswordInput(e.target.value)}
                                  style={{
                                    width: "100%",
                                    marginTop: "8px",
                                    padding: "10px 12px",
                                    borderRadius: "10px",
                                    border: "1px solid #d1d5db",
                                  }}
                                />
                              </label>
                              <label style={{ display: "block", fontSize: "13px", color: "#334155" }}>
                                Confirm New Password
                                <input
                                  type="password"
                                  value={confirmNewPasswordInput}
                                  onChange={(e) => setConfirmNewPasswordInput(e.target.value)}
                                  style={{
                                    width: "100%",
                                    marginTop: "8px",
                                    padding: "10px 12px",
                                    borderRadius: "10px",
                                    border: "1px solid #d1d5db",
                                  }}
                                />
                              </label>
                              {securityMessage && (
                                <p style={{ fontSize: "13px", color: "#1f2937", margin: 0 }}>
                                  {securityMessage}
                                </p>
                              )}
                            </div>
                            <div className="photo-modal-actions">
                              <button type="button" className="ps-cancel-btn" onClick={closeSecurityModal}>
                                Cancel
                              </button>
                              <button
                                type="button"
                                className="ps-outline-btn"
                                onClick={handleSaveSecurity}
                                disabled={savingSecurity}
                              >
                                {savingSecurity ? "Saving..." : "Save Password"}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="ps-profile-info">
                      {loadingProfile ? (
                        <p className="ps-profile-sub">Loading profile...</p>
                      ) : fetchError ? (
                        <p className="ps-profile-sub" style={{ color: "#b91c1c" }}>
                          {fetchError}
                        </p>
                      ) : null}
                      <p className="ps-profile-name">{profile.name}</p>
                      <p className="ps-profile-sub">{profile.employeeId}</p>
                      <p className="ps-profile-sub">{profile.position}</p>
                      <hr className="ps-profile-divider" />
                      <div className="ps-contact-row">
                        <span className="ps-contact-icon"><IconPhone /></span>
                        <span>{profile.phone}</span>
                      </div>
                      <div className="ps-contact-row">
                        <span className="ps-contact-icon"><IconMail /></span>
                        <span>{profile.email}</span>
                      </div>
                      <div className="ps-contact-row">
                        <span className="ps-contact-icon"><IconPin /></span>
                        <span>{profile.address}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ROLE INFORMATION */}
                <div className="ps-card">
                  <div className="ps-card-header">
                    <h3>Role Information</h3>
                  </div>

                  <div className="ps-vrow">
                    <span className="ps-vrow-label">Role</span>
                    <span className="ps-pill blue"><IconBriefcase /> {roleInfo.role}</span>
                  </div>
                  <div className="ps-vrow">
                    <span className="ps-vrow-label">Department</span>
                    <span className="ps-vrow-value">{roleInfo.department}</span>
                  </div>
                  <div className="ps-vrow">
                    <span className="ps-vrow-label">Date Verified</span>
                    <span className="ps-vrow-value">{roleInfo.dateVerified}</span>
                  </div>
                  <div className="ps-vrow">
                    <span className="ps-vrow-label">Verified By</span>
                    <span className="ps-vrow-value">{roleInfo.verifiedBy}</span>
                  </div>
                </div>
              </div>

              <div className="ps-grid-bottom">
                {/* SECURITY */}
                <div className="ps-card">
                  <div className="ps-card-header">
                    <IconShield />
                    <h3>Security</h3>
                  </div>

                  <div className="ps-card-body">
                  
                    <div className="ps-srow">
                      <span className="ps-srow-label">Password</span>
                      <span className="ps-srow-value">
                        {showPassword ? security.password : security.password ? "••••••••" : "Not fetched"}
                        <button
                          type="button"
                          className="ps-eye-btn"
                          onClick={() => setShowPassword(!showPassword)}
                          title={showPassword ? "Hide password" : "Show password"}
                        >
                          <IconEye />
                        </button>
                      </span>
                    </div>
                    <div className="ps-srow">
                      <span className="ps-srow-label">Two-Factor Authentication (OTP)</span>
                      <span className="ps-badge-enabled">
                        {security.twoFactorEnabled ? "Enabled" : "Disabled"}
                      </span>
                    </div>
                    <div className="ps-srow">
                      <span className="ps-srow-label">Last Login</span>
                      <span className="ps-srow-value">
                        {security.lastLogin || "No previous login recorded"}
                      </span>
                    </div>
                  </div>

                  <button type="button" className="ps-outline-btn" onClick={openSecurityModal}>
                    <IconGear /> Manage Security
                  </button>
                </div>

                {/* TWO-FACTOR AUTHENTICATION */}
                <div className="ps-card">
                  <div className="ps-card-header">
                    <IconLock />
                    <h3>Two-Factor Authentication (OTP)</h3>
                  </div>

                  <div className="ps-card-body">
                    <div className="ps-2fa-body">
                      <div className="ps-2fa-text">
                        <p className="ps-2fa-desc">
                          Add an extra layer of security to your account by enabling OTP verification.
                        </p>
                        <div className="ps-2fa-status">
                          <span>Status:</span>
                          <span className="ps-badge-enabled">
                            {security.twoFactorEnabled ? "Enabled" : "Disabled"}
                          </span>
                        </div>
                      </div>

                      <div className="ps-2fa-art">
                        <div className="ps-2fa-phone">
                          <span className="ps-2fa-lock"><IconLock /></span>
                          <span className="ps-2fa-code">123456</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <button type="button" className="ps-outline-btn">
                    <IconGear /> Manage OTP Settings
                  </button>
                </div>
              </div>

            </main>
          </div>

        </div>
      </div>
    </>
  );
}