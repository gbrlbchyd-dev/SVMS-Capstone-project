import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Crown,
  Edit3,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppHeader from "../components/AppHeader";
import RowActionMenu from "../components/RowActionMenu";
import { useSettingsSubmoduleSwitch } from "../lib/settingsNavigation";
import { SettingsBreadcrumb } from "../components/SettingsSubmoduleBar";
import AssociateSuperAdminModal from "../components/auth/AssociateSuperAdminModal";
import SubAdminEnrollmentModal from "../components/auth/SubAdminEnrollmentModal";
import { FloatingPopupToast, PopupAlertBanner, UnifiedModal } from "../components/PopupSystem";
import { useWorkspaceSearchShortcut } from "../components/TableEnhancements";
import { CONTACT_NUMBER_MAX_DIGITS, sanitizeContactNumber } from "../lib/contactNumber";
import { handleFormalNameInput } from "../lib/nameFormat";

interface User {
  id: number;
  employeeId: string;
  username: string;
  fullName: string;
  role: string;
  contact: string;
  address: string;
  profile: string;
  email: string;
  department: string;
  lastLogin: string | null;
  twoFactorEnabled: boolean;
}

interface AdminUserRow {
  id: number;
  employee_id: string | null;
  username: string;
  full_name: string;
  position: string | null;
  contact: string | null;
  address: string | null;
  profile: string | null;
  email: string | null;
  department: string | null;
  last_login?: string | null;
  two_factor_enabled?: number | boolean | null;
}

interface Department {
  id: string;
  name: string;
  badgeLabel: string;
  pillClass: string;
  users: User[];
}

interface AssociateSuperAdmin {
  id: number;
  username: string;
  full_name: string | null;
  email: string | null;
  role: string;
  is_active: number | boolean;
  permanently_disabled: number | boolean;
  two_factor_enabled: number | boolean;
  created_at?: string | null;
}

interface PrimarySuperAdmin {
  id: number;
  username: string;
  full_name: string | null;
  email: string | null;
  role: string;
  two_factor_enabled?: number | boolean;
}

interface ModalState {
  type: "edit" | "transfer" | "delete" | null;
  deptId: string | null;
  user: User | null;
}

type FilterTab = "all" | "super-admins" | "counselors" | "vacant";

const readApiResponse = async <T,>(response: Response, fallbackMessage: string): Promise<T> => {
  const rawText = await response.text();
  let parsed: Record<string, unknown> | null = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }
  if (!response.ok) {
    const serverError = parsed && typeof parsed.error === "string" ? parsed.error : "";
    throw new Error(serverError || fallbackMessage);
  }
  if (!parsed) {
    throw new Error(fallbackMessage);
  }
  return parsed as T;
};

const DEFAULT_DEPARTMENT_GROUPS: Omit<Department, "users">[] = [
  {
    id: "elementary",
    name: "Elementary",
    badgeLabel: "Elementary Department",
    pillClass: "um-dept-pill--elementary",
  },
  {
    id: "junior_high_school",
    name: "Junior High School",
    badgeLabel: "Junior High School Department",
    pillClass: "um-dept-pill--junior",
  },
  {
    id: "senior_high_school",
    name: "Senior High School",
    badgeLabel: "Senior High School Department",
    pillClass: "um-dept-pill--senior",
  },
  {
    id: "college",
    name: "College",
    badgeLabel: "College Department",
    pillClass: "um-dept-pill--college",
  },
];

const parseDatabaseTimestamp = (value: string): Date => {
  const trimmed = value.trim();
  const normalized = trimmed.includes("T") ? trimmed : trimmed.replace(" ", "T");
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized);
  return new Date(hasTimezone ? normalized : `${normalized}Z`);
};

const formatDateTime = (value: string | null | undefined, emptyFallback: string): string => {
  if (!value) return emptyFallback;
  const parsed = parseDatabaseTimestamp(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

const formatLastLogin = (value: string | null): string => formatDateTime(value, "Never signed in");

const formatCreatedAt = (value?: string | null): string => formatDateTime(value, "—");

const getInitials = (name: string): string => {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "GC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export default function UserManagement() {
  const navigate = useNavigate();

  const [depts, setDepts] = useState<Department[]>(
    DEFAULT_DEPARTMENT_GROUPS.map((dept) => ({ ...dept, users: [] })),
  );
  const [activeFilter, setActiveFilter] = useState<FilterTab>("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  useWorkspaceSearchShortcut(searchInputRef, () => setSearchInput(""));
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchInput.trim().toLowerCase()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [modal, setModal] = useState<ModalState>({ type: null, deptId: null, user: null });
  const [form, setForm] = useState({
    employeeId: "",
    username: "",
    fullName: "",
    role: "",
    contact: "",
    address: "",
    profile: "",
    email: "",
    password: "",
  });

  const [toast, setToast] = useState<string | null>(null);
  const [newSubAdminDepartment, setNewSubAdminDepartment] = useState<string | null>(null);
  const [canTransferSubAdminAccounts, setCanTransferSubAdminAccounts] = useState(false);

  const [associateSuperAdmins, setAssociateSuperAdmins] = useState<AssociateSuperAdmin[]>([]);
  const [primarySuperAdmin, setPrimarySuperAdmin] = useState<PrimarySuperAdmin | null>(null);
  const [canManageAssociates, setCanManageAssociates] = useState(false);
  const [canTransferPrimary, setCanTransferPrimary] = useState(false);
  const [associateError, setAssociateError] = useState("");
  const [showAssociateModal, setShowAssociateModal] = useState(false);
  const [updatingAssociateId, setUpdatingAssociateId] = useState<number | null>(null);

  // Dedicated confirmation modal states for Super Admin security actions
  const [associateToToggle, setAssociateToToggle] = useState<{
    account: AssociateSuperAdmin;
    nextActive: boolean;
  } | null>(null);
  const [associateToggleError, setAssociateToggleError] = useState("");
  const [restoredAssociateRecovery, setRestoredAssociateRecovery] = useState<{
    account: AssociateSuperAdmin;
    codes: string[];
    copied?: boolean;
  } | null>(null);

  const [associateToMakePrimary, setAssociateToMakePrimary] = useState<AssociateSuperAdmin | null>(null);
  const [primaryConfirmPassword, setPrimaryConfirmPassword] = useState("");
  const [primaryConfirmTotp, setPrimaryConfirmTotp] = useState("");
  const [primaryTransferError, setPrimaryTransferError] = useState("");

  const [associateToDisable, setAssociateToDisable] = useState<AssociateSuperAdmin | null>(null);
  const [associateDisableError, setAssociateDisableError] = useState("");
  const [associateToDelete, setAssociateToDelete] = useState<AssociateSuperAdmin | null>(null);
  const [associateDeleteError, setAssociateDeleteError] = useState("");

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  const formatAdminUser = (row: AdminUserRow): User => ({
    id: row.id,
    employeeId: row.employee_id || "—",
    username: row.username || "",
    fullName: row.full_name || "",
    role: row.position || "Sub Admin",
    contact: row.contact || "",
    address: row.address || "",
    profile: row.profile || "",
    email: row.email || "",
    department: row.department || "",
    lastLogin: row.last_login ?? null,
    twoFactorEnabled: row.two_factor_enabled === true || Number(row.two_factor_enabled) === 1,
  });

  const groupUsersByDepartment = useCallback((users: User[]): Department[] => {
    const groups: Department[] = DEFAULT_DEPARTMENT_GROUPS.map((dept) => ({
      ...dept,
      users: [],
    }));
    const byName = new Map(groups.map((dept) => [dept.name.toLowerCase(), dept]));
    byName.set("junior high", groups[1]);
    byName.set("senior high", groups[2]);

    for (const user of users) {
      const key = (user.department || "").trim().toLowerCase();
      const target = byName.get(key);
      if (target) {
        target.users.push(user);
      }
    }
    return groups;
  }, []);

  const loadAssociateSuperAdmins = useCallback(async () => {
    try {
      setAssociateError("");
      const response = await fetch("/api/super-admins");
      const data = await readApiResponse<{
        accounts: Array<
          Omit<AssociateSuperAdmin, "permanently_disabled"> & {
            permanently_disabled?: boolean | number;
          }
        >;
        primaryAccount?: PrimarySuperAdmin | null;
        canManageAccess?: boolean;
        canTransferPrimary?: boolean;
      }>(response, "Failed to load associate Super Admin accounts.");
      if (!Array.isArray(data.accounts)) {
        throw new Error("The server returned an invalid associate account list.");
      }
      setAssociateSuperAdmins(
        data.accounts.map((account) => ({
          ...account,
          permanently_disabled: account.permanently_disabled ?? 0,
        })),
      );
      setPrimarySuperAdmin(data.primaryAccount ?? null);
      setCanManageAssociates(Boolean(data.canManageAccess));
      setCanTransferPrimary(Boolean(data.canTransferPrimary));
    } catch (loadError) {
      setAssociateError(
        loadError instanceof Error ? loadError.message : "Failed to load associate Super Admin accounts.",
      );
    }
  }, []);

  const loadUsers = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/admin-users");
      if (!res.ok) {
        const msg = await res.text();
        throw new Error(msg || "Failed to load admin users.");
      }
      const result = (await res.json()) as { accounts: AdminUserRow[]; canTransfer: boolean };
      setCanTransferSubAdminAccounts(Boolean(result.canTransfer));
      const users: User[] = (result.accounts || []).map(formatAdminUser);
      setDepts(groupUsersByDepartment(users));
      await loadAssociateSuperAdmins();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin users.");
    } finally {
      setLoading(false);
    }
  }, [groupUsersByDepartment, loadAssociateSuperAdmins]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => {
      void loadUsers();
    }, 0);
    return () => window.clearTimeout(initialLoad);
  }, [loadUsers]);

  // ── Super Admin Actions ─────────────────────────────────────────────────────
  const confirmToggleAssociateAccess = async () => {
    if (!associateToToggle) return;
    const { account, nextActive } = associateToToggle;
    const wasRevoked = Boolean(account.permanently_disabled);
    try {
      setUpdatingAssociateId(account.id);
      setAssociateToggleError("");
      const response = await fetch(`/api/super-admins/${account.id}/access`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: nextActive }),
      });
      const result = await readApiResponse<{
        error?: string;
        is_active?: number;
        permanently_disabled?: number;
        recoveryCodes?: string[];
      }>(response, "Could not update associate access.");
      setAssociateSuperAdmins((accounts) =>
        accounts.map((item) =>
          item.id === account.id
            ? {
              ...item,
              is_active: result.is_active ?? (nextActive ? 1 : 0),
              permanently_disabled:
                result.permanently_disabled ?? (nextActive ? 0 : item.permanently_disabled),
            }
            : item,
        ),
      );
      setAssociateToToggle(null);
      if (nextActive && Array.isArray(result.recoveryCodes) && result.recoveryCodes.length > 0) {
        setRestoredAssociateRecovery({ account, codes: result.recoveryCodes, copied: false });
      }
      showToast(
        nextActive
          ? wasRevoked
            ? "Revoked Associate Super Admin access restored."
            : "Associate Super Admin access restored."
          : "Associate Super Admin access temporarily suspended.",
      );
    } catch (accessError) {
      setAssociateToggleError(
        accessError instanceof Error ? accessError.message : "Could not update associate access.",
      );
    } finally {
      setUpdatingAssociateId(null);
    }
  };

  const confirmTransferPrimaryPrivileges = async () => {
    if (!associateToMakePrimary) return;
    if (!primaryConfirmPassword) {
      setPrimaryTransferError("Enter your current Primary Super Admin password.");
      return;
    }
    if (!/^\d{6}$/.test(primaryConfirmTotp.trim())) {
      setPrimaryTransferError("Enter a valid 6-digit authenticator code.");
      return;
    }

    try {
      setUpdatingAssociateId(associateToMakePrimary.id);
      setPrimaryTransferError("");
      const response = await fetch(
        `/api/super-admins/${associateToMakePrimary.id}/transfer-primary`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            password: primaryConfirmPassword,
            totpCode: primaryConfirmTotp.trim(),
          }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Could not transfer primary Super Admin privileges.");
      }
      setAssociateToMakePrimary(null);
      setPrimaryConfirmPassword("");
      setPrimaryConfirmTotp("");
      navigate("/", { replace: true });
    } catch (transferError) {
      setPrimaryTransferError(
        transferError instanceof Error
          ? transferError.message
          : "Could not transfer primary Super Admin privileges.",
      );
      setUpdatingAssociateId(null);
    }
  };

  const confirmPermanentDisableAssociate = async () => {
    if (!associateToDisable) return;
    try {
      setUpdatingAssociateId(associateToDisable.id);
      setAssociateDisableError("");
      const response = await fetch(`/api/super-admins/${associateToDisable.id}/permanent-disable`, {
        method: "POST",
      });
      await readApiResponse<{ is_active?: number; permanently_disabled?: number }>(
        response,
        "Could not permanently disable associate access.",
      );
      setAssociateSuperAdmins((accounts) =>
        accounts.map((item) =>
          item.id === associateToDisable.id
            ? { ...item, is_active: 0, permanently_disabled: 1 }
            : item,
        ),
      );
      setAssociateToDisable(null);
      showToast("Associate Super Admin access revoked. You can restore access or delete the account anytime.");
    } catch (disableError) {
      setAssociateDisableError(
        disableError instanceof Error
          ? disableError.message
          : "Could not permanently revoke associate access.",
      );
    } finally {
      setUpdatingAssociateId(null);
    }
  };

  const confirmDeleteAssociate = async () => {
    if (!associateToDelete) return;
    try {
      setUpdatingAssociateId(associateToDelete.id);
      setAssociateDeleteError("");
      const response = await fetch(`/api/super-admins/${associateToDelete.id}`, {
        method: "DELETE",
      });
      await readApiResponse<{ success: boolean }>(
        response,
        "Could not delete the permanently revoked associate account.",
      );
      setAssociateSuperAdmins((accounts) =>
        accounts.filter((item) => item.id !== associateToDelete.id),
      );
      setAssociateToDelete(null);
      showToast("Associate account deleted. Audit history was retained.");
    } catch (deleteError) {
      setAssociateDeleteError(
        deleteError instanceof Error
          ? deleteError.message
          : "Could not delete the associate account.",
      );
    } finally {
      setUpdatingAssociateId(null);
    }
  };

  // ── Department Counselor Actions ────────────────────────────────────────────
  const openEditUser = (deptId: string, user: User) => {
    setModalError(null);
    setForm({
      employeeId: user.employeeId === "—" ? "" : user.employeeId,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      contact: sanitizeContactNumber(user.contact || ""),
      address: user.address,
      profile: user.profile,
      email: user.email,
      password: "",
    });
    setModal({ type: "edit", deptId, user });
  };

  const openTransferUser = (deptId: string, user: User) => {
    setModalError(null);
    setForm({
      employeeId: user.employeeId === "—" ? "" : user.employeeId,
      username: "",
      fullName: "",
      role: user.role || "RGC",
      contact: "",
      address: "",
      profile: "",
      email: "",
      password: "",
    });
    setModal({ type: "transfer", deptId, user });
  };

  const openDeleteUser = (deptId: string, user: User) => {
    setModalError(null);
    setModal({ type: "delete", deptId, user });
  };

  const handleEditUser = async () => {
    if (!modal.user || !modal.deptId) return;
    if (!form.username.trim() || !form.fullName.trim() || !form.role.trim() || !form.email.trim()) {
      setModalError("Please fill in username, full name, title/position, and institutional email.");
      return;
    }

    try {
      setSaving(true);
      setModalError(null);

      const response = await fetch(`/api/admin-users/${modal.user.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: form.username.trim(),
          full_name: form.fullName.trim(),
          role: form.role.trim(),
          contact: form.contact.trim(),
          address: form.address.trim(),
          profile: form.profile.trim(),
          email: form.email.trim(),
        }),
      });

      const data = await readApiResponse<{ account?: AdminUserRow } & Partial<AdminUserRow>>(
        response,
        "Failed to update department counselor account.",
      );
      const accountPayload = data.account ?? (typeof data.id === "number" ? (data as AdminUserRow) : null);
      if (!accountPayload) {
        throw new Error("The server returned an invalid account payload.");
      }

      const updatedUser = formatAdminUser(accountPayload);
      setDepts((prev) =>
        prev.map((d) =>
          d.id === modal.deptId
            ? { ...d, users: d.users.map((u) => (u.id === updatedUser.id ? updatedUser : u)) }
            : d,
        ),
      );
      setModal({ type: null, deptId: null, user: null });
      showToast("Department counselor account updated.");
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to update counselor account.");
    } finally {
      setSaving(false);
    }
  };

  const handleTransferUser = async () => {
    if (!modal.user || !modal.deptId) return;
    const currentAccount = modal.user;
    if (
      !form.username.trim() ||
      !form.fullName.trim() ||
      !form.email.trim() ||
      form.password.length < 8
    ) {
      setModalError(
        "Enter the successor's full name, username, email, and an initial password of at least 8 characters.",
      );
      return;
    }

    try {
      setSaving(true);
      setModalError(null);

      const response = await fetch(`/api/admin-users/${currentAccount.id}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: form.username.trim(),
          full_name: form.fullName.trim(),
          role: form.role.trim(),
          email: form.email.trim(),
          password: form.password,
        }),
      });
      const result = (await response.json()) as { account?: AdminUserRow; error?: string };
      if (!response.ok || !result.account) {
        throw new Error(result.error || "Could not complete counselor handover.");
      }

      const updatedUser = formatAdminUser(result.account);
      setDepts((prev) =>
        prev.map((d) =>
          d.id === modal.deptId
            ? { ...d, users: d.users.map((u) => (u.id === currentAccount.id ? updatedUser : u)) }
            : d,
        ),
      );
      setModal({ type: null, deptId: null, user: null });
      showToast(
        "Counselor handover complete. Former credentials invalidated; successor will enroll 2FA at first sign-in.",
      );
    } catch (transferError) {
      setModalError(
        transferError instanceof Error
          ? transferError.message
          : "Could not complete counselor handover.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!modal.user || !modal.deptId) return;

    try {
      setSaving(true);
      setModalError(null);

      const response = await fetch(`/api/admin-users/${modal.user.id}`, {
        method: "DELETE",
      });

      await readApiResponse<{ success?: boolean }>(
        response,
        "Failed to delete department counselor.",
      );

      const deletedUser = modal.user;
      setDepts((prev) =>
        prev.map((d) => ({
          ...d,
          users: d.users.filter((u) => u.id !== deletedUser.id),
        })),
      );
      setModal({ type: null, deptId: null, user: null });
      showToast("Department counselor account removed.");
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to delete department counselor.");
    } finally {
      setSaving(false);
    }
  };

  // ── Filtering & Derived Counts ──────────────────────────────────────────────
  const filteredAssociates = useMemo(() => {
    if (!debouncedSearch) return associateSuperAdmins;
    return associateSuperAdmins.filter((a) =>
      `${a.full_name || ""} ${a.username || ""} ${a.email || ""}`
        .toLowerCase()
        .includes(debouncedSearch),
    );
  }, [associateSuperAdmins, debouncedSearch]);

  const filteredDepartments = useMemo(() => {
    return depts
      .map((dept) => {
        const hasAnyCounselor = dept.users.length > 0;
        const matchedUsers = !debouncedSearch
          ? dept.users
          : dept.users.filter((u) =>
            `${u.fullName ?? ""} ${u.username ?? ""} ${u.email ?? ""} ${u.role ?? ""} ${dept.name ?? ""}`
              .toLowerCase()
              .includes(debouncedSearch),
          );
        return {
          ...dept,
          hasAnyCounselor,
          users: matchedUsers,
          deptMatchesQuery: !debouncedSearch || String(dept.name ?? "").toLowerCase().includes(debouncedSearch),
        };
      })
      .filter((dept) => {
        if (activeFilter === "counselors") {
          return dept.users.length > 0;
        }
        if (activeFilter === "vacant") {
          return !dept.hasAnyCounselor && dept.deptMatchesQuery;
        }
        if (debouncedSearch) {
          return dept.users.length > 0 || dept.deptMatchesQuery;
        }
        return true;
      });
  }, [activeFilter, debouncedSearch, depts]);

  const totalCounselors = useMemo(
    () => depts.reduce((sum, dept) => sum + dept.users.length, 0),
    [depts],
  );
  const vacantDepartmentsCount = useMemo(
    () => depts.filter((dept) => dept.users.length === 0).length,
    [depts],
  );
  const totalSuperAdminsCount = (primarySuperAdmin ? 1 : 0) + associateSuperAdmins.length;
  const activeAssociatesCount = useMemo(
    () =>
      associateSuperAdmins.filter(
        (account) => Boolean(account.is_active) && !account.permanently_disabled,
      ).length,
    [associateSuperAdmins],
  );

  const showSuperAdminSection = activeFilter === "all" || activeFilter === "super-admins";
  const showDepartmentSection = activeFilter !== "super-admins";

  const totpEnrolledCounselors = useMemo(
    () => depts.reduce((sum, dept) => sum + dept.users.filter((u) => u.twoFactorEnabled).length, 0),
    [depts],
  );

  const settingsSwitch = useSettingsSubmoduleSwitch("super-admin", "users");

  return (
    <div className="um-page">
      <AppHeader moduleName="Super Admin - User Management" accent="#12472d" />

      <div className="um-lower">
        <main className="um-main">
          <div className="um-content">
            {/* Enterprise Header Bar (matches Activity Log & Academic Settings) */}
            <header className="um-header-bar">
              <div className="um-header-left">
                <SettingsBreadcrumb variant="super-admin" currentLabel="User Accounts" />
                <div className="um-header-title-row">
                  <h1 className="um-header-title">User Accounts</h1>
                  <span className="um-header-chip">
                    {totalSuperAdminsCount + totalCounselors} Accounts · {4 - vacantDepartmentsCount}/4 Staffed
                  </span>
                </div>
                <p className="um-header-sub">
                  Manage Super Admin accounts and assign Guidance Counselors to each academic
                  department with two-factor authentication.
                </p>
              </div>

              <div className="um-header-actions svms-common-region" role="group" aria-label="User management actions">
                <button
                  type="button"
                  className="um-btn um-btn-secondary"
                  disabled={loading}
                  onClick={() => void loadUsers()}
                >
                  <RefreshCw size={16} strokeWidth={1.75} />
                  <span>Refresh</span>
                </button>
                {canManageAssociates && (
                  <button
                    type="button"
                    className="um-btn um-btn-primary"
                    onClick={() => setShowAssociateModal(true)}
                  >
                    <UserPlus size={16} strokeWidth={1.75} />
                    <span>Add Associate Super Admin</span>
                  </button>
                )}
              </div>
            </header>

            <div className={`rpt-switch-stage ${settingsSwitch.switchDirClass}`} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {/* Quick-Filter Scope Strip */}
              <section className="um-toolbar" aria-label="Account filters">
                <div className="um-toolbar-left">
                  <div className="um-search-box">
                    <Search size={15} className="um-search-icon" aria-hidden="true" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      className="um-search-input"
                      aria-label="Search user accounts"
                      placeholder="Search name, @username, ID, dept (/ or Ctrl+K)..."
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                    />
                    {searchInput && (
                      <button
                        type="button"
                        className="um-search-clear"
                        onClick={() => setSearchInput("")}
                        aria-label="Clear search"
                        title="Clear search"
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <div className="um-filter-pills" role="tablist" aria-label="Account role filter">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeFilter === "all"}
                      className={`um-filter-pill${activeFilter === "all" ? " is-active" : ""}`}
                      onClick={() => setActiveFilter("all")}
                    >
                      All Accounts
                      <span className="um-pill-count">{totalSuperAdminsCount + totalCounselors}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeFilter === "super-admins"}
                      className={`um-filter-pill${activeFilter === "super-admins" ? " is-active" : ""}`}
                      onClick={() => setActiveFilter("super-admins")}
                    >
                      Super Admins
                      <span className="um-pill-count">{totalSuperAdminsCount}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeFilter === "counselors"}
                      className={`um-filter-pill${activeFilter === "counselors" ? " is-active" : ""}`}
                      onClick={() => setActiveFilter("counselors")}
                    >
                      Department Counselors
                      <span className="um-pill-count">{totalCounselors}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeFilter === "vacant"}
                      className={`um-filter-pill${activeFilter === "vacant" ? " is-active" : ""}`}
                      onClick={() => setActiveFilter("vacant")}
                    >
                      Vacant Departments
                      <span className="um-pill-count">{vacantDepartmentsCount}</span>
                    </button>
                  </div>
                </div>

                <span className="um-toolbar-meta um-mono">
                  2FA Security: Required for All Accounts
                </span>
              </section>

              {error && (
                <PopupAlertBanner
                  kind="error"
                  compact
                  message={error}
                  onDismiss={() => setError(null)}
                />
              )}

              {/* Asymmetric 70% / 30% Desktop Workspace Split */}
              <div key={activeFilter} className="um-split-grid rpt-switch-stage is-switch-fade">
                <div className="um-primary-column">
                  {/* Primary vs. Associate Super Admin Authority Panel */}
                  {showSuperAdminSection && (
                    <section className="um-panel" aria-labelledby="um-super-admin-heading">
                      <div className="um-panel-header">
                        <div className="um-section-title-group">
                          <h2 id="um-super-admin-heading" className="um-section-title">
                            Super Admin Accounts
                          </h2>
                          <p className="um-section-subtitle">
                            Main Super Admin and backup Associate Super Admin accounts
                          </p>
                        </div>
                      </div>

                      <div className="um-panel-body">
                        {associateError && (
                          <PopupAlertBanner
                            kind="error"
                            compact
                            message={associateError}
                            onDismiss={() => setAssociateError("")}
                          />
                        )}

                        {/* Elevated Primary Authority Row */}
                        {primarySuperAdmin && (
                          <article className="um-primary-card" aria-label="Primary Super Admin">
                            <div className="um-primary-identity">
                              <div className="um-primary-top-row">
                                <h3 className="um-primary-name">
                                  {primarySuperAdmin.full_name || primarySuperAdmin.username}
                                </h3>
                                <span className="um-governor-badge">
                                  <Crown size={12} strokeWidth={2} aria-hidden="true" />
                                  Main Super Admin
                                </span>
                              </div>
                              <div className="um-primary-meta">
                                <span className="um-primary-meta-item um-mono">
                                  @{primarySuperAdmin.username}
                                </span>
                                <span className="um-primary-meta-item um-mono">
                                  {primarySuperAdmin.email || "No school email set"}
                                </span>
                              </div>
                            </div>

                            <div className="um-primary-badges">
                              <span className="svms-baseline-text">
                                <span className="svms-baseline-dot is-clean" aria-hidden="true" />
                                <span>Access active</span>
                              </span>
                              {primarySuperAdmin.two_factor_enabled === true ||
                                Number(primarySuperAdmin.two_factor_enabled) === 1 ? (
                                <span className="svms-baseline-text">
                                  <span className="svms-baseline-dot is-clean" aria-hidden="true" />
                                  <span>2FA active</span>
                                </span>
                              ) : (
                                <span className="um-security-badge is-pending">
                                  2FA Pending
                                </span>
                              )}
                            </div>
                          </article>
                        )}

                        <hr className="um-divider" />

                        <div className="um-sub-heading-row">
                          <h3 className="um-sub-heading">
                            Associate Super Admins ({filteredAssociates.length})
                          </h3>
                        </div>

                        {filteredAssociates.length > 0 ? (
                          <div className="um-associates-grid">
                            {filteredAssociates.map((account) => {
                              const isPermanentlyRevoked = Boolean(account.permanently_disabled);
                              const isActive = Boolean(account.is_active) && !isPermanentlyRevoked;
                              const hasTwoFactor =
                                account.two_factor_enabled === true ||
                                Number(account.two_factor_enabled) === 1;
                              const isBusy = updatingAssociateId === account.id;

                              const statusBadge = isPermanentlyRevoked ? (
                                <span className="um-status-pill um-status-revoked">
                                  <span className="um-status-dot" aria-hidden="true" />
                                  Revoked
                                </span>
                              ) : isActive ? (
                                <span className="svms-baseline-text">
                                  <span className="svms-baseline-dot is-clean" aria-hidden="true" />
                                  <span>Access active</span>
                                </span>
                              ) : (
                                <span className="um-status-pill um-status-suspended">
                                  <span className="um-status-dot" aria-hidden="true" />
                                  Suspended
                                </span>
                              );

                              return (
                                <article
                                  key={account.id}
                                  className={`um-associate-card${isPermanentlyRevoked
                                    ? " is-revoked"
                                    : !isActive
                                      ? " is-suspended"
                                      : ""
                                    }`}
                                >
                                  <div className="um-associate-head">
                                    <div className="um-associate-identity">
                                      <h3>{account.full_name || account.username}</h3>
                                      <span className="um-associate-handle">
                                        @{account.username} · Associate Super Admin
                                      </span>
                                    </div>
                                    {statusBadge}
                                  </div>

                                  <div className="um-associate-details">
                                    <div className="um-detail-pair">
                                      <span className="um-detail-label">School Email</span>
                                      <span className="um-detail-value um-mono" title={account.email || "—"}>
                                        {account.email || "—"}
                                      </span>
                                    </div>
                                    <div className="um-detail-pair">
                                      <span className="um-detail-label">Two-Factor</span>
                                      {hasTwoFactor ? (
                                        <span className="svms-baseline-text">
                                          <span className="svms-baseline-dot is-clean" aria-hidden="true" />
                                          <span>2FA active</span>
                                        </span>
                                      ) : (
                                        <span className="um-security-badge is-pending">
                                          2FA Pending
                                        </span>
                                      )}
                                    </div>
                                    <div className="um-detail-pair">
                                      <span className="um-detail-label">Created</span>
                                      <span className="um-detail-value um-mono">
                                        {formatCreatedAt(account.created_at)}
                                      </span>
                                    </div>
                                    <div className="um-detail-pair">
                                      <span className="um-detail-label">Access Level</span>
                                      <span className="um-detail-value">Full Review &amp; Reports</span>
                                    </div>
                                  </div>

                                  {canManageAssociates && (
                                    <div className="um-card-actions" style={{ justifyContent: "space-between" }}>
                                      <button
                                        type="button"
                                        className={`um-btn ${isActive ? "um-btn-secondary" : "um-btn-success-soft"}`}
                                        disabled={isBusy}
                                        onClick={() => {
                                          setAssociateToggleError("");
                                          setAssociateToToggle({ account, nextActive: !isActive });
                                        }}
                                      >
                                        {isActive ? (
                                          <Ban size={15} strokeWidth={1.75} aria-hidden="true" />
                                        ) : (
                                          <RotateCcw size={15} strokeWidth={1.75} aria-hidden="true" />
                                        )}
                                        <span>{isActive ? "Suspend" : "Restore"}</span>
                                      </button>

                                      <RowActionMenu
                                        ariaLabel={`More actions for ${account.full_name || account.username}`}
                                        items={[
                                          {
                                            key: "make-primary",
                                            label: "Make Primary Super Admin",
                                            icon: <ArrowUpRight size={14} aria-hidden="true" />,
                                            disabled: isBusy,
                                            hidden: !(!isPermanentlyRevoked && canTransferPrimary && isActive && hasTwoFactor),
                                            onSelect: () => {
                                              setPrimaryConfirmPassword("");
                                              setPrimaryConfirmTotp("");
                                              setPrimaryTransferError("");
                                              setAssociateToMakePrimary(account);
                                            },
                                          },
                                          {
                                            key: "revoke",
                                            label: "Revoke Access",
                                            icon: <AlertTriangle size={14} aria-hidden="true" />,
                                            tone: "danger",
                                            disabled: isBusy,
                                            hidden: isPermanentlyRevoked,
                                            onSelect: () => {
                                              setAssociateDisableError("");
                                              setAssociateToDisable(account);
                                            },
                                          },
                                          {
                                            key: "delete",
                                            label: "Delete Account",
                                            icon: <Trash2 size={14} aria-hidden="true" />,
                                            tone: "danger",
                                            disabled: isBusy,
                                            hidden: !isPermanentlyRevoked,
                                            onSelect: () => {
                                              setAssociateDeleteError("");
                                              setAssociateToDelete(account);
                                            },
                                          },
                                        ]}
                                      />
                                    </div>
                                  )}
                                </article>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="um-empty-panel">
                            <div>
                              {debouncedSearch
                                ? `No associate accounts match "${searchInput.trim()}".`
                                : "No Associate Super Admins are enrolled yet. Add an associate above to delegate backup oversight protected by 2FA."}
                            </div>
                            {debouncedSearch && (
                              <button
                                type="button"
                                className="um-btn um-btn-secondary"
                                style={{ marginTop: 10 }}
                                onClick={() => {
                                  setSearchInput("");
                                  setActiveFilter("all");
                                }}
                              >
                                Reset Filters
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </section>
                  )}

                  {/* Department Guidance Counselors Matrix */}
                  {showDepartmentSection && (
                    <section className="um-panel" aria-labelledby="um-roster-heading">
                      <div className="um-panel-header">
                        <div className="um-section-title-group">
                          <h2 id="um-roster-heading" className="um-section-title">
                            Department Guidance Counselors
                          </h2>
                          <p className="um-section-subtitle">
                            Assigned Guidance Counselors across the 4 academic departments
                          </p>
                        </div>
                      </div>

                      <div className="um-panel-body">
                        {loading ? (
                          <div className="um-roster-matrix" aria-label="Loading counselor accounts">
                            {[0, 1, 2, 3].map((idx) => (
                              <div key={idx} className="um-dept-card" style={{ gap: 12 }}>
                                <span className="svms-skeleton" style={{ width: "48%", height: 18 }} />
                                <span className="svms-skeleton" style={{ width: "85%", height: 14 }} />
                                <span className="svms-skeleton" style={{ width: "68%", height: 14 }} />
                              </div>
                            ))}
                          </div>
                        ) : filteredDepartments.length === 0 ? (
                          <div className="um-empty-panel">
                            <div>
                              {activeFilter === "vacant" && vacantDepartmentsCount === 0
                                ? "Every academic department currently has an assigned Guidance Counselor."
                                : debouncedSearch
                                  ? `No department counselor records match "${searchInput.trim()}".`
                                  : "No department counselor records match your selected filter."}
                            </div>
                            {(debouncedSearch || activeFilter !== "all") && (
                              <button
                                type="button"
                                className="um-btn um-btn-secondary"
                                style={{ marginTop: 10 }}
                                onClick={() => {
                                  setSearchInput("");
                                  setActiveFilter("all");
                                }}
                              >
                                Reset Filters
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="um-roster-matrix">
                            {filteredDepartments.map((dept) => {
                              const needsCounselorAttention =
                                !dept.hasAnyCounselor || dept.users.some((u) => !u.twoFactorEnabled);
                              return (
                                <article
                                  key={dept.id}
                                  className={`um-dept-card${needsCounselorAttention ? " is-attention" : ""}`}
                                >
                                  <header className="um-dept-card-header">
                                    <div className="um-dept-identity">
                                      <span className={`um-dept-pill ${dept.pillClass}`}>
                                        {dept.badgeLabel}
                                      </span>
                                    </div>
                                    {dept.hasAnyCounselor ? (
                                      <span className="svms-baseline-text">
                                        <span className="svms-baseline-dot is-clean" aria-hidden="true" />
                                        <span>Staffed</span>
                                      </span>
                                    ) : (
                                      <span className="um-status-pill um-status-suspended">
                                        <span className="um-status-dot" aria-hidden="true" />
                                        Vacant
                                      </span>
                                    )}
                                  </header>

                                  <div className="um-dept-card-body">
                                    {dept.users.length === 0 ? (
                                      <div className="um-vacant-state">
                                        <p className="um-vacant-text">
                                          No sub-admin assigned yet — Add a Sub Admin for this
                                          department.
                                        </p>
                                        <button
                                          type="button"
                                          className="um-btn um-btn-primary"
                                          onClick={() => setNewSubAdminDepartment(dept.name)}
                                        >
                                          <Plus size={15} strokeWidth={1.75} />
                                          Add Sub Admin
                                        </button>
                                      </div>
                                    ) : (
                                      dept.users.map((user) => (
                                        <div
                                          key={user.id}
                                          className={`um-counselor-item${!user.twoFactorEnabled ? " is-attention" : ""}`}
                                        >
                                          <div className="um-counselor-top">
                                            <div className="um-counselor-profile">
                                              <span className="um-counselor-avatar" aria-hidden="true">
                                                {getInitials(user.fullName)}
                                              </span>
                                              <div className="um-counselor-name-block">
                                                <h4 className="um-counselor-name">{user.fullName}</h4>
                                                <p className="um-counselor-role">
                                                  {user.role || "Sub Admin"} ·{" "}
                                                  <span className="um-mono">@{user.username}</span>
                                                </p>
                                              </div>
                                            </div>

                                            {user.twoFactorEnabled ? (
                                              <span className="svms-baseline-text">
                                                <span className="svms-baseline-dot is-clean" aria-hidden="true" />
                                                <span>2FA active</span>
                                              </span>
                                            ) : (
                                              <span className="um-security-badge is-pending">
                                                2FA Pending
                                              </span>
                                            )}
                                          </div>

                                          <div className="um-counselor-meta-grid">
                                            <div className="um-detail-pair">
                                              <span className="um-detail-label">Position</span>
                                              <span className="um-detail-value">
                                                {user.role || "Sub Admin"}
                                              </span>
                                            </div>

                                            <div className="um-detail-pair">
                                              <span className="um-detail-label">Last Sign-In</span>
                                              <span className="um-detail-value um-mono">
                                                {formatLastLogin(user.lastLogin)}
                                              </span>
                                            </div>

                                            <div className="um-detail-pair" style={{ gridColumn: "1 / -1" }}>
                                              <span className="um-detail-label">School Email</span>
                                              <span
                                                className="um-detail-value um-mono"
                                                title={user.email || "—"}
                                              >
                                                {user.email || "No school email set"}
                                              </span>
                                            </div>
                                          </div>

                                          <div className="um-card-actions" style={{ justifyContent: "space-between" }}>
                                            <button
                                              type="button"
                                              className="um-btn um-btn-secondary"
                                              onClick={() => openEditUser(dept.id, user)}
                                            >
                                              <Edit3 size={15} strokeWidth={1.75} aria-hidden="true" />
                                              <span>Edit</span>
                                            </button>

                                            <RowActionMenu
                                              ariaLabel={`More actions for ${user.fullName}`}
                                              items={[
                                                {
                                                  key: "replace",
                                                  label: "Replace Counselor",
                                                  icon: <RefreshCw size={14} aria-hidden="true" />,
                                                  hidden: !canTransferSubAdminAccounts,
                                                  onSelect: () => openTransferUser(dept.id, user),
                                                },
                                                {
                                                  key: "delete",
                                                  label: "Delete Counselor",
                                                  icon: <Trash2 size={14} aria-hidden="true" />,
                                                  tone: "danger",
                                                  onSelect: () => openDeleteUser(dept.id, user),
                                                },
                                              ]}
                                            />
                                          </div>
                                        </div>
                                      ))
                                    )}
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </section>
                  )}
                </div>

                {/* Right 30% Account Summary Rail */}
                <aside className="um-rail-column" aria-label="Account summary and security status">
                  <section className="um-panel">
                    <div className="um-rail-panel-header">
                      <h2 className="um-rail-panel-title">Account Summary</h2>
                      <span className="um-status-pill um-status-active">
                        <span className="um-status-dot" aria-hidden="true" />
                        Live
                      </span>
                    </div>
                    <div className="um-rail-panel-body">
                      <ul className="um-kv-list">
                        <li className="um-kv-row">
                          <span className="um-kv-label">Main Super Admin</span>
                          <span className="um-kv-value">{primarySuperAdmin ? "1 Assigned" : "0"}</span>
                        </li>
                        <li className="um-kv-row">
                          <span className="um-kv-label">Active Associates</span>
                          <span className="um-kv-value">
                            {activeAssociatesCount} / {associateSuperAdmins.length}
                          </span>
                        </li>
                        <li className="um-kv-row">
                          <span className="um-kv-label">Assigned Counselors</span>
                          <span className="um-kv-value">{totalCounselors}</span>
                        </li>
                        <li className="um-kv-row">
                          <span className="um-kv-label">Vacant Departments</span>
                          <span className="um-kv-value">{vacantDepartmentsCount} / 4</span>
                        </li>
                        <li className="um-kv-row">
                          <span className="um-kv-label">Counselors with 2FA</span>
                          <span className="um-kv-value">
                            {totalCounselors > 0
                              ? `${totpEnrolledCounselors}/${totalCounselors}`
                              : "—"}
                          </span>
                        </li>
                      </ul>
                    </div>
                  </section>

                  <section className="um-panel">
                    <div className="um-rail-panel-header">
                      <h2 className="um-rail-panel-title">Department 2FA Status</h2>
                    </div>
                    <div className="um-rail-panel-body">
                      <table className="um-matrix-table">
                        <thead>
                          <tr>
                            <th>Department</th>
                            <th>Seats</th>
                            <th>Security</th>
                          </tr>
                        </thead>
                        <tbody>
                          {depts.map((dept) => {
                            const staffCount = dept.users.length;
                            const allEnrolled =
                              staffCount > 0 && dept.users.every((u) => u.twoFactorEnabled);
                            return (
                              <tr key={dept.id}>
                                <td>{dept.badgeLabel}</td>
                                <td className="um-mono">{staffCount}</td>
                                <td>
                                  {staffCount > 0 && allEnrolled ? (
                                    <span className="svms-baseline-text">
                                      <span className="svms-baseline-dot is-clean" aria-hidden="true" />
                                      <span>Verified</span>
                                    </span>
                                  ) : (
                                    <span className="um-security-badge is-pending">
                                      {staffCount === 0 ? "Vacant" : "Pending"}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="um-panel">
                    <div className="um-rail-panel-header">
                      <h2 className="um-rail-panel-title">Account Security Rules</h2>
                    </div>
                    <div className="um-rail-panel-body">
                      <ul className="um-policy-list">
                        <li>
                          <strong>One Main Super Admin:</strong> Only one Main Super Admin can
                          promote, suspend, or remove other admin accounts.
                        </li>
                        <li>
                          <strong>2FA Required:</strong> Every new counselor and associate must
                          verify a 6-digit app code before the account is created.
                        </li>
                        <li>
                          <strong>Safe Account Replacement:</strong> Replacing a counselor keeps
                          all department student cases intact while issuing a fresh login for the new counselor.
                        </li>
                      </ul>
                    </div>
                  </section>
                </aside>
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* Sub-Admin Enrollment Wizard */}
      {newSubAdminDepartment && (
        <SubAdminEnrollmentModal
          department={newSubAdminDepartment}
          onClose={() => setNewSubAdminDepartment(null)}
          onCreated={async () => {
            const deptName = newSubAdminDepartment;
            setNewSubAdminDepartment(null);
            await loadUsers();
            showToast(`Created Sub Admin account with 2FA in ${deptName}.`);
          }}
        />
      )}

      {/* Edit Department Counselor Modal */}
      <UnifiedModal
        open={modal.type === "edit" && Boolean(modal.user)}
        onClose={() => setModal({ type: null, deptId: null, user: null })}
        busy={saving}
        size="lg"
        className="svms-modal-card--w620"
        tone="emerald"
        title="Edit Department Counselor"
        subtitle={
          modal.user ? (
            <>
              Update profile metadata for <strong>{modal.user.fullName}</strong> in{" "}
              <strong>{depts.find((d) => d.id === modal.deptId)?.name}</strong>.
            </>
          ) : undefined
        }
        icon={<Edit3 size={19} />}
        onSubmit={(e) => {
          e.preventDefault();
          void handleEditUser();
        }}
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              disabled={saving}
              onClick={() => setModal({ type: null, deptId: null, user: null })}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="svms-popup-btn svms-popup-btn--primary"
              disabled={saving}
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </>
        }
      >
        <div className="svms-popup-grid">
          <div className="svms-popup-field">
            <label className="svms-popup-label" htmlFor="um-edit-fullname">
              Full Name
            </label>
            <input
              id="um-edit-fullname"
              className="svms-popup-input"
              type="text"
              autoFocus
              value={form.fullName}
              onChange={(e) =>
                handleFormalNameInput(e.target, (fullName) =>
                  setForm((f) => ({ ...f, fullName })),
                )
              }
            />
          </div>
          <div className="svms-popup-field">
            <label className="svms-popup-label" htmlFor="um-edit-role">
              Position
            </label>
            <input
              id="um-edit-role"
              className="svms-popup-input"
              type="text"
              placeholder="Sub Admin"
              value={form.role}
              onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
            />
          </div>
          <div className="svms-popup-field">
            <label className="svms-popup-label" htmlFor="um-edit-username">
              Username
            </label>
            <input
              id="um-edit-username"
              className="svms-popup-input"
              type="text"
              value={form.username}
              onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
            />
          </div>
          <div className="svms-popup-field">
            <label className="svms-popup-label" htmlFor="um-edit-email">
              Institutional Email
            </label>
            <input
              id="um-edit-email"
              className="svms-popup-input"
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            />
          </div>
          <div className="svms-popup-field">
            <label className="svms-popup-label" htmlFor="um-edit-contact">
              Contact Number
            </label>
            <input
              id="um-edit-contact"
              className="svms-popup-input"
              type="text"
              inputMode="numeric"
              maxLength={CONTACT_NUMBER_MAX_DIGITS}
              placeholder="09XXXXXXXXX"
              value={form.contact}
              onChange={(e) => setForm((f) => ({ ...f, contact: sanitizeContactNumber(e.target.value) }))}
            />
          </div>
          <div className="svms-popup-field">
            <label className="svms-popup-label" htmlFor="um-edit-address">
              Office / Address
            </label>
            <input
              id="um-edit-address"
              className="svms-popup-input"
              type="text"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
            />
          </div>
        </div>

        {modalError && <PopupAlertBanner kind="error" compact message={modalError} />}
      </UnifiedModal>

      {/* Replace Department Counselor Modal */}
      <UnifiedModal
        open={modal.type === "transfer" && Boolean(modal.user)}
        onClose={() => setModal({ type: null, deptId: null, user: null })}
        busy={saving}
        size="lg"
        className="svms-modal-card--w620"
        tone="emerald"
        title="Replace Department Counselor"
        subtitle={
          modal.user ? (
            <>
              Assigning a new counselor to replace <strong>{modal.user.fullName}</strong> in{" "}
              <strong>{depts.find((d) => d.id === modal.deptId)?.name}</strong>.
            </>
          ) : undefined
        }
        icon={<RefreshCw size={19} />}
        onSubmit={(e) => {
          e.preventDefault();
          void handleTransferUser();
        }}
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              disabled={saving}
              onClick={() => setModal({ type: null, deptId: null, user: null })}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="svms-popup-btn svms-popup-btn--primary"
              disabled={saving}
            >
              {saving ? "Replacing Counselor..." : "Replace Counselor"}
            </button>
          </>
        }
      >
        <PopupAlertBanner kind="info" compact title="What happens when you replace a counselor">
          Transfers this department&apos;s account to the incoming counselor. All existing student
          violation records, complaints, and investigation notes in this department are kept intact.
          <ul className="modal-banner-list">
            <li>
              Immediately signs out the previous counselor and resets their password and
              authenticator app link.
            </li>
            <li>
              Prompts the new counselor to link their phone authenticator on their first sign-in.
            </li>
          </ul>
        </PopupAlertBanner>

        <div className="svms-popup-grid">
          <div className="svms-popup-field">
            <label className="svms-popup-label" htmlFor="um-transfer-fullname">
              Incoming Counselor Full Name
            </label>
            <input
              id="um-transfer-fullname"
              className="svms-popup-input"
              type="text"
              autoFocus
              placeholder="Full Name"
              value={form.fullName}
              onChange={(e) =>
                handleFormalNameInput(e.target, (fullName) =>
                  setForm((f) => ({ ...f, fullName })),
                )
              }
            />
          </div>
          <div className="svms-popup-field">
            <label className="svms-popup-label" htmlFor="um-transfer-role">
              Title / Position
            </label>
            <input
              id="um-transfer-role"
              className="svms-popup-input"
              type="text"
              placeholder="e.g. RGC"
              value={form.role}
              onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
            />
          </div>
          <div className="svms-popup-field">
            <label className="svms-popup-label" htmlFor="um-transfer-username">
              New Username
            </label>
            <input
              id="um-transfer-username"
              className="svms-popup-input"
              type="text"
              placeholder="Username"
              value={form.username}
              onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
            />
          </div>
          <div className="svms-popup-field">
            <label className="svms-popup-label" htmlFor="um-transfer-email">
              Institutional Email
            </label>
            <input
              id="um-transfer-email"
              className="svms-popup-input"
              type="email"
              placeholder="counselor@school.edu"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            />
          </div>
          <div className="svms-popup-field svms-popup-span-full">
            <label className="svms-popup-label" htmlFor="um-transfer-password">
              Password (min. 8 characters)
            </label>
            <input
              id="um-transfer-password"
              className="svms-popup-input"
              type="password"
              placeholder="At least 8 characters"
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            />
          </div>
        </div>

        {modalError && <PopupAlertBanner kind="error" compact message={modalError} />}
      </UnifiedModal>

      {/* Delete Department Counselor Modal */}
      <UnifiedModal
        open={modal.type === "delete" && Boolean(modal.user)}
        onClose={() => setModal({ type: null, deptId: null, user: null })}
        busy={saving}
        role="alertdialog"
        size="sm"
        tone="danger"
        title="Remove Department Counselor"
        icon={<Trash2 size={19} />}
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              disabled={saving}
              onClick={() => setModal({ type: null, deptId: null, user: null })}
            >
              Cancel
            </button>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--danger"
              disabled={saving}
              onClick={() => void handleDeleteUser()}
            >
              {saving ? "Removing..." : "Remove Counselor"}
            </button>
          </>
        }
      >
        {modal.user && (
          <PopupAlertBanner kind="danger" compact>
            Are you sure you want to remove{" "}
            <strong>{modal.user.fullName || modal.user.username}</strong> from{" "}
            <strong>{depts.find((d) => d.id === modal.deptId)?.name}</strong>? This revokes their
            account sign-in immediately and marks the department vacant until a replacement is
            enrolled.
          </PopupAlertBanner>
        )}

        {modalError && <PopupAlertBanner kind="error" compact message={modalError} />}
      </UnifiedModal>

      {/* Add Associate Super Admin Wizard */}
      {showAssociateModal && (
        <AssociateSuperAdminModal
          onClose={() => setShowAssociateModal(false)}
          onCreated={() => {
            setShowAssociateModal(false);
            void loadAssociateSuperAdmins();
            showToast("Associate Super Admin enrolled with two-factor authentication.");
          }}
        />
      )}

      {/* Make Primary Confirmation Modal (Password + TOTP) */}
      <UnifiedModal
        open={Boolean(associateToMakePrimary)}
        onClose={() => setAssociateToMakePrimary(null)}
        busy={Boolean(associateToMakePrimary && updatingAssociateId === associateToMakePrimary.id)}
        size="md"
        tone="warning"
        title="Transfer Main Super Admin Role"
        subtitle={
          associateToMakePrimary ? (
            <>
              Make{" "}
              <strong>
                {associateToMakePrimary.full_name || associateToMakePrimary.username}
              </strong>{" "}
              the new Main Super Admin?
            </>
          ) : undefined
        }
        icon={<Crown size={19} />}
        onSubmit={(e) => {
          e.preventDefault();
          void confirmTransferPrimaryPrivileges();
        }}
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              disabled={Boolean(associateToMakePrimary && updatingAssociateId === associateToMakePrimary.id)}
              onClick={() => setAssociateToMakePrimary(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="svms-popup-btn svms-popup-btn--warning"
              disabled={Boolean(associateToMakePrimary && updatingAssociateId === associateToMakePrimary.id)}
            >
              {associateToMakePrimary && updatingAssociateId === associateToMakePrimary.id
                ? "Transferring..."
                : "Confirm Make Primary"}
            </button>
          </>
        }
      >
        <PopupAlertBanner
          kind="warning"
          compact
          message="Your account will become an Associate Super Admin, and both accounts will be signed out immediately for security verification."
        />

        <div className="svms-popup-field">
          <label className="svms-popup-label" htmlFor="um-primary-password">
            Your Current Password
          </label>
          <input
            id="um-primary-password"
            className="svms-popup-input"
            type="password"
            autoFocus
            autoComplete="current-password"
            placeholder="Enter Primary Super Admin password"
            value={primaryConfirmPassword}
            onChange={(e) => setPrimaryConfirmPassword(e.target.value)}
          />
        </div>

        <div className="svms-popup-field">
          <label className="svms-popup-label" htmlFor="um-primary-totp">
            6-Digit Authenticator Code
          </label>
          <input
            id="um-primary-totp"
            className="svms-popup-input um-mono"
            type="text"
            inputMode="numeric"
            maxLength={6}
            placeholder="000000"
            value={primaryConfirmTotp}
            onChange={(e) =>
              setPrimaryConfirmTotp(e.target.value.replace(/\D+/g, "").slice(0, 6))
            }
          />
        </div>

        {primaryTransferError && (
          <PopupAlertBanner kind="error" compact message={primaryTransferError} />
        )}
      </UnifiedModal>

      {/* Suspend / Restore Associate Access Modal */}
      <UnifiedModal
        open={Boolean(associateToToggle)}
        onClose={() => setAssociateToToggle(null)}
        busy={Boolean(associateToToggle && updatingAssociateId === associateToToggle.account.id)}
        role="alertdialog"
        size="sm"
        tone={associateToToggle?.nextActive ? "info" : "warning"}
        title={associateToToggle?.nextActive ? "Restore Associate Access" : "Suspend Associate Access"}
        icon={associateToToggle?.nextActive ? <RotateCcw size={19} /> : <Ban size={19} />}
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              disabled={Boolean(associateToToggle && updatingAssociateId === associateToToggle.account.id)}
              onClick={() => setAssociateToToggle(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={`svms-popup-btn ${associateToToggle?.nextActive ? "svms-popup-btn--primary" : "svms-popup-btn--danger"
                }`}
              disabled={Boolean(associateToToggle && updatingAssociateId === associateToToggle.account.id)}
              onClick={() => void confirmToggleAssociateAccess()}
            >
              {associateToToggle && updatingAssociateId === associateToToggle.account.id
                ? "Updating..."
                : associateToToggle?.nextActive
                  ? "Restore Access"
                  : "Suspend Access"}
            </button>
          </>
        }
      >
        {associateToToggle && (
          <PopupAlertBanner kind={associateToToggle.nextActive ? "info" : "warning"} compact>
            {associateToToggle.nextActive ? (
              associateToToggle.account.permanently_disabled ? (
                <>
                  Restore sign-in access for{" "}
                  <strong>
                    {associateToToggle.account.full_name || associateToToggle.account.username}
                  </strong>
                  ? Their password and enrolled two-factor authenticator remain intact, and new
                  emergency recovery keys will be generated immediately.
                </>
              ) : (
                <>
                  Restore sign-in access for{" "}
                  <strong>
                    {associateToToggle.account.full_name || associateToToggle.account.username}
                  </strong>
                  ? Their enrolled two-factor credentials remain intact.
                </>
              )
            ) : (
              <>
                Temporarily suspend sign-in access for{" "}
                <strong>
                  {associateToToggle.account.full_name || associateToToggle.account.username}
                </strong>
                ? Active sessions will be blocked immediately while retaining all historical audit
                logs.
              </>
            )}
          </PopupAlertBanner>
        )}

        {associateToggleError && (
          <PopupAlertBanner kind="error" compact message={associateToggleError} />
        )}
      </UnifiedModal>

      {/* Restored Associate Recovery Keys Modal */}
      <UnifiedModal
        open={Boolean(restoredAssociateRecovery)}
        onClose={() => setRestoredAssociateRecovery(null)}
        size="md"
        tone="emerald"
        title="Associate Access & Recovery Keys Restored"
        icon={<RotateCcw size={19} />}
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              onClick={() => {
                if (!restoredAssociateRecovery) return;
                const text = restoredAssociateRecovery.codes.join("\n");
                void navigator.clipboard?.writeText(text);
                setRestoredAssociateRecovery((prev) => (prev ? { ...prev, copied: true } : prev));
              }}
            >
              {restoredAssociateRecovery?.copied ? "Copied Keys" : "Copy Keys"}
            </button>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--primary"
              onClick={() => setRestoredAssociateRecovery(null)}
            >
              Done
            </button>
          </>
        }
      >
        {restoredAssociateRecovery && (
          <>
            <PopupAlertBanner kind="info" compact>
              Sign-in access for{" "}
              <strong>
                {restoredAssociateRecovery.account.full_name ||
                  restoredAssociateRecovery.account.username}
              </strong>{" "}
              is active again. Save or share these newly issued single-use emergency recovery keys:
            </PopupAlertBanner>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                gap: 8,
              }}
            >
              {restoredAssociateRecovery.codes.map((code) => (
                <code
                  key={code}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    color: "#0f172a",
                    fontFamily: "var(--font-mono)",
                    fontSize: 13,
                    fontWeight: 600,
                    textAlign: "center",
                    letterSpacing: "0.04em",
                  }}
                >
                  {code}
                </code>
              ))}
            </div>
          </>
        )}
      </UnifiedModal>

      {/* Revoke Associate Modal */}
      <UnifiedModal
        open={Boolean(associateToDisable)}
        onClose={() => setAssociateToDisable(null)}
        busy={Boolean(associateToDisable && updatingAssociateId === associateToDisable.id)}
        role="alertdialog"
        size="sm"
        tone="danger"
        title="Remove Associate Access"
        icon={<AlertTriangle size={19} />}
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              disabled={Boolean(associateToDisable && updatingAssociateId === associateToDisable.id)}
              onClick={() => setAssociateToDisable(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--danger"
              disabled={Boolean(associateToDisable && updatingAssociateId === associateToDisable.id)}
              onClick={() => void confirmPermanentDisableAssociate()}
            >
              {associateToDisable && updatingAssociateId === associateToDisable.id
                ? "Removing..."
                : "Remove Access"}
            </button>
          </>
        }
      >
        {associateToDisable && (
          <PopupAlertBanner kind="danger" compact>
            Remove access for{" "}
            <strong>{associateToDisable.full_name || associateToDisable.username}</strong>? This
            signs out active sessions and blocks sign-in until restored or deleted by the Primary
            Super Admin, while keeping past activity records.
          </PopupAlertBanner>
        )}

        {associateDisableError && (
          <PopupAlertBanner kind="error" compact message={associateDisableError} />
        )}
      </UnifiedModal>

      {/* Delete Permanently Revoked Associate Modal */}
      <UnifiedModal
        open={Boolean(associateToDelete)}
        onClose={() => setAssociateToDelete(null)}
        busy={Boolean(associateToDelete && updatingAssociateId === associateToDelete.id)}
        role="alertdialog"
        size="sm"
        tone="danger"
        title="Delete Associate Super Admin Account"
        icon={<Trash2 size={19} />}
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              disabled={Boolean(associateToDelete && updatingAssociateId === associateToDelete.id)}
              onClick={() => setAssociateToDelete(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--danger"
              disabled={Boolean(associateToDelete && updatingAssociateId === associateToDelete.id)}
              onClick={() => void confirmDeleteAssociate()}
            >
              {associateToDelete && updatingAssociateId === associateToDelete.id
                ? "Deleting..."
                : "Delete Account"}
            </button>
          </>
        }
      >
        {associateToDelete && (
          <PopupAlertBanner kind="danger" compact>
            Delete{" "}
            <strong>{associateToDelete.full_name || associateToDelete.username}</strong>{" "}
            permanently? Historical activity logs remain intact with preserved detail notes, while
            this account row is removed.
          </PopupAlertBanner>
        )}

        {associateDeleteError && (
          <PopupAlertBanner kind="error" compact message={associateDeleteError} />
        )}
      </UnifiedModal>

      {toast && (
        <FloatingPopupToast
          kind="success"
          title="User Accounts"
          message={toast}
          durationMs={3600}
          onDismiss={() => setToast(null)}
        />
      )}
    </div>
  );
}
