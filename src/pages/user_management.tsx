import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Crown,
  Edit3,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppHeader from "../components/AppHeader";
import AdminSidebar from "../components/AdminSidebar";
import { useSettingsSubmoduleSwitch } from "../lib/settingsNavigation";
import AssociateSuperAdminModal from "../components/auth/AssociateSuperAdminModal";
import SubAdminEnrollmentModal from "../components/auth/SubAdminEnrollmentModal";
import { FloatingPopupToast } from "../components/PopupSystem";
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
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const formatAdminUser = (row: AdminUserRow): User => ({
    id: row.id,
    employeeId: row.employee_id || "—",
    username: row.username || "",
    fullName: row.full_name || "",
    role: row.position || "Guidance Counselor",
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
      contact: user.contact,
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

      const data = await readApiResponse<{ account?: AdminUserRow }>(
        response,
        "Failed to update department counselor account.",
      );
      if (!data.account) {
        throw new Error("The server returned an invalid account payload.");
      }

      const updatedUser = formatAdminUser(data.account);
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

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to delete department counselor.");
      }

      const deletedUser = modal.user;
      setDepts((prev) =>
        prev.map((d) =>
          d.id === modal.deptId
            ? { ...d, users: d.users.filter((u) => u.id !== deletedUser.id) }
            : d,
        ),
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
  const filteredDepartments = useMemo(() => {
    return depts
      .map((dept) => ({
        ...dept,
        hasAnyCounselor: dept.users.length > 0,
      }))
      .filter((dept) => {
        if (activeFilter === "counselors") {
          return dept.users.length > 0;
        }
        if (activeFilter === "vacant") {
          return !dept.hasAnyCounselor;
        }
        return true;
      });
  }, [activeFilter, depts]);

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
        (account) => Boolean(account.is_active) && !Boolean(account.permanently_disabled),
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
      <AppHeader moduleName="Super Admin - User Management" accent="#22c55e" />

      <div className="um-lower">
        <AdminSidebar variant="super-admin" />

        <main className="um-main">
          <div className="um-content">
            {/* Enterprise Header Bar (matches Activity Log & Academic Settings) */}
            <header className="um-header-bar">
              <div className="um-header-left">
                <div className="um-header-title-row">
                  <h1 className="um-header-title">User & Authority Management</h1>
                  <span className="um-header-chip">
                    {totalSuperAdminsCount + totalCounselors} Accounts · {4 - vacantDepartmentsCount}/4 Staffed
                  </span>
                </div>
                <p className="um-header-sub">
                  Administer Super Admin authorities and department Guidance Counselor seats with
                  mandatory two-factor enrollment.
                </p>
              </div>

              <div className="um-header-actions">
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

                <span className="um-toolbar-meta um-mono">
                  TOTP Handover Policy: Enforced
                </span>
              </section>

              {error && (
                <div className="modal-banner is-danger" role="alert">
                  {error}
                </div>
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
                            Super Admin Authority
                          </h2>
                          <p className="um-section-subtitle">
                            Primary governance seat and delegated Associate Super Admin accounts
                          </p>
                        </div>
                      </div>

                      <div className="um-panel-body">
                        {associateError && (
                          <div className="modal-banner is-danger" role="alert">
                            {associateError}
                          </div>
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
                                  Primary Authority
                                </span>
                              </div>
                              <div className="um-primary-meta">
                                <span className="um-primary-meta-item um-mono">
                                  @{primarySuperAdmin.username}
                                </span>
                                <span className="um-primary-meta-item um-mono">
                                  {primarySuperAdmin.email || "No institutional email set"}
                                </span>
                              </div>
                            </div>

                            <div className="um-primary-badges">
                              <span className="um-status-pill um-status-active">
                                <span className="um-status-dot" aria-hidden="true" />
                                Access Active
                              </span>
                              <span
                                className={`um-security-badge ${primarySuperAdmin.two_factor_enabled === true ||
                                  Number(primarySuperAdmin.two_factor_enabled) === 1
                                  ? "is-enrolled"
                                  : "is-pending"
                                  }`}
                              >
                                {primarySuperAdmin.two_factor_enabled === true ||
                                  Number(primarySuperAdmin.two_factor_enabled) === 1
                                  ? "TOTP Enrolled"
                                  : "2FA Pending"}
                              </span>
                            </div>
                          </article>
                        )}

                        <hr className="um-divider" />

                        <div className="um-sub-heading-row">
                          <h3 className="um-sub-heading">
                            Associate Super Admins ({associateSuperAdmins.length})
                          </h3>
                        </div>

                        {associateSuperAdmins.length > 0 ? (
                          <div className="um-associates-grid">
                            {associateSuperAdmins.map((account) => {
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
                                <span className="um-status-pill um-status-active">
                                  <span className="um-status-dot" aria-hidden="true" />
                                  Access Active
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
                                      <span className="um-detail-label">Institutional Email</span>
                                      <span className="um-detail-value um-mono" title={account.email || "—"}>
                                        {account.email || "—"}
                                      </span>
                                    </div>
                                    <div className="um-detail-pair">
                                      <span className="um-detail-label">Two-Factor</span>
                                      <span>
                                        <span
                                          className={`um-security-badge ${hasTwoFactor ? "is-enrolled" : "is-pending"
                                            }`}
                                        >
                                          {hasTwoFactor ? "TOTP Enrolled" : "2FA Pending"}
                                        </span>
                                      </span>
                                    </div>
                                    <div className="um-detail-pair">
                                      <span className="um-detail-label">Created</span>
                                      <span className="um-detail-value um-mono">
                                        {formatCreatedAt(account.created_at)}
                                      </span>
                                    </div>
                                    <div className="um-detail-pair">
                                      <span className="um-detail-label">Governance Scope</span>
                                      <span className="um-detail-value">Delegated Review & Audit</span>
                                    </div>
                                  </div>

                                  {canManageAssociates && (
                                    <div className="um-card-actions">
                                      {!isPermanentlyRevoked &&
                                        canTransferPrimary &&
                                        isActive &&
                                        hasTwoFactor && (
                                          <button
                                            type="button"
                                            className="um-btn um-btn-amber"
                                            disabled={isBusy}
                                            onClick={() => {
                                              setPrimaryConfirmPassword("");
                                              setPrimaryConfirmTotp("");
                                              setPrimaryTransferError("");
                                              setAssociateToMakePrimary(account);
                                            }}
                                          >
                                            <ArrowUpRight size={15} strokeWidth={1.75} />
                                            Make Primary
                                          </button>
                                        )}

                                      {!isPermanentlyRevoked && (
                                        <button
                                          type="button"
                                          className={`um-btn ${isActive ? "um-btn-secondary" : "um-btn-success-soft"
                                            }`}
                                          disabled={isBusy}
                                          onClick={() => {
                                            setAssociateToggleError("");
                                            setAssociateToToggle({ account, nextActive: !isActive });
                                          }}
                                        >
                                          {isActive ? (
                                            <Ban size={15} strokeWidth={1.75} />
                                          ) : (
                                            <RotateCcw size={15} strokeWidth={1.75} />
                                          )}
                                          {isActive ? "Suspend" : "Restore"}
                                        </button>
                                      )}

                                      {!isPermanentlyRevoked ? (
                                        <button
                                          type="button"
                                          className="um-btn um-btn-danger-soft"
                                          disabled={isBusy}
                                          onClick={() => {
                                            setAssociateDisableError("");
                                            setAssociateToDisable(account);
                                          }}
                                        >
                                          <AlertTriangle size={15} strokeWidth={1.75} />
                                          Revoke
                                        </button>
                                      ) : (
                                        <>
                                          <button
                                            type="button"
                                            className="um-btn um-btn-success-soft"
                                            disabled={isBusy}
                                            onClick={() => {
                                              setAssociateToggleError("");
                                              setAssociateToToggle({ account, nextActive: true });
                                            }}
                                          >
                                            <RotateCcw size={15} strokeWidth={1.75} />
                                            Restore
                                          </button>
                                          <button
                                            type="button"
                                            className="um-btn um-btn-danger"
                                            disabled={isBusy}
                                            onClick={() => {
                                              setAssociateDeleteError("");
                                              setAssociateToDelete(account);
                                            }}
                                          >
                                            <Trash2 size={15} strokeWidth={1.75} />
                                            Delete Account
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  )}
                                </article>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="um-empty-panel">
                            No Associate Super Admins are enrolled yet. Add an associate above to
                            delegate backup oversight protected by 2FA.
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
                            Assigned Sub-Admin counselor seats and succession handover across 4
                            academic departments
                          </p>
                        </div>
                      </div>

                      <div className="um-panel-body">
                        {loading ? (
                          <div className="um-empty-panel">Loading department governance roster...</div>
                        ) : filteredDepartments.length === 0 ? (
                          <div className="um-empty-panel">
                            {activeFilter === "vacant" && vacantDepartmentsCount === 0
                              ? "Every academic department currently has an enrolled Guidance Counselor."
                              : "No department counselor records match your selected filter."}
                          </div>
                        ) : (
                          <div className="um-roster-matrix">
                            {filteredDepartments.map((dept) => (
                              <article key={dept.id} className="um-dept-card">
                                <header className="um-dept-card-header">
                                  <div className="um-dept-identity">
                                    <span className={`um-dept-pill ${dept.pillClass}`}>
                                      {dept.badgeLabel}
                                    </span>
                                  </div>
                                  <span
                                    className={`um-status-pill ${dept.hasAnyCounselor
                                      ? "um-status-active"
                                      : "um-status-suspended"
                                      }`}
                                  >
                                    <span className="um-status-dot" aria-hidden="true" />
                                    {dept.hasAnyCounselor ? "Staffed" : "Vacant"}
                                  </span>
                                </header>

                                <div className="um-dept-card-body">
                                  {dept.users.length === 0 ? (
                                    <div className="um-vacant-state">
                                      <p className="um-vacant-text">
                                        Position Vacant — Enroll a department guidance counselor with
                                        authenticator-enforced onboarding.
                                      </p>
                                      <button
                                        type="button"
                                        className="um-btn um-btn-primary"
                                        onClick={() => setNewSubAdminDepartment(dept.name)}
                                      >
                                        <Plus size={15} strokeWidth={1.75} />
                                        Enroll Counselor with 2FA
                                      </button>
                                    </div>
                                  ) : (
                                    dept.users.map((user) => (
                                      <div key={user.id} className="um-counselor-item">
                                        <div className="um-counselor-top">
                                          <div className="um-counselor-profile">
                                            <span className="um-counselor-avatar" aria-hidden="true">
                                              {getInitials(user.fullName)}
                                            </span>
                                            <div className="um-counselor-name-block">
                                              <h4 className="um-counselor-name">{user.fullName}</h4>
                                              <p className="um-counselor-role">
                                                {user.role || "Guidance Counselor"} ·{" "}
                                                <span className="um-mono">@{user.username}</span>
                                              </p>
                                            </div>
                                          </div>

                                          <span
                                            className={`um-security-badge ${user.twoFactorEnabled ? "is-enrolled" : "is-pending"
                                              }`}
                                          >
                                            {user.twoFactorEnabled ? "TOTP Enrolled" : "2FA Pending"}
                                          </span>
                                        </div>

                                        <div className="um-counselor-meta-grid">
                                          <div className="um-detail-pair">
                                            <span className="um-detail-label">Employee ID</span>
                                            <span className="um-detail-value um-mono">
                                              {user.employeeId || "—"}
                                            </span>
                                          </div>

                                          <div className="um-detail-pair">
                                            <span className="um-detail-label">Last Sign-In</span>
                                            <span className="um-detail-value um-mono">
                                              {formatLastLogin(user.lastLogin)}
                                            </span>
                                          </div>

                                          <div className="um-detail-pair" style={{ gridColumn: "1 / -1" }}>
                                            <span className="um-detail-label">Institutional Email</span>
                                            <span
                                              className="um-detail-value um-mono"
                                              title={user.email || "—"}
                                            >
                                              {user.email || "No institutional email set"}
                                            </span>
                                          </div>
                                        </div>

                                        <div className="um-card-actions">
                                          {canTransferSubAdminAccounts && (
                                            <button
                                              type="button"
                                              className="um-btn um-btn-secondary"
                                              onClick={() => openTransferUser(dept.id, user)}
                                            >
                                              <RefreshCw size={15} strokeWidth={1.75} />
                                              Succession / Handover
                                            </button>
                                          )}

                                          <button
                                            type="button"
                                            className="um-btn um-btn-secondary"
                                            onClick={() => openEditUser(dept.id, user)}
                                          >
                                            <Edit3 size={15} strokeWidth={1.75} />
                                            Edit
                                          </button>

                                          <button
                                            type="button"
                                            className="um-btn um-btn-danger-soft"
                                            onClick={() => openDeleteUser(dept.id, user)}
                                          >
                                            <Trash2 size={15} strokeWidth={1.75} />
                                            Delete
                                          </button>
                                        </div>
                                      </div>
                                    ))
                                  )}
                                </div>
                              </article>
                            ))}
                          </div>
                        )}
                      </div>
                    </section>
                  )}
                </div>

                {/* Right 30% Contextual Governance Rail */}
                <aside className="um-rail-column" aria-label="Governance telemetry and compliance">
                  <section className="um-panel">
                    <div className="um-rail-panel-header">
                      <h2 className="um-rail-panel-title">Governance Summary</h2>
                      <span className="um-status-pill um-status-active">
                        <span className="um-status-dot" aria-hidden="true" />
                        Live
                      </span>
                    </div>
                    <div className="um-rail-panel-body">
                      <ul className="um-kv-list">
                        <li className="um-kv-row">
                          <span className="um-kv-label">Primary Authority</span>
                          <span className="um-kv-value">{primarySuperAdmin ? "1 Assigned" : "0"}</span>
                        </li>
                        <li className="um-kv-row">
                          <span className="um-kv-label">Active Associates</span>
                          <span className="um-kv-value">
                            {activeAssociatesCount} / {associateSuperAdmins.length}
                          </span>
                        </li>
                        <li className="um-kv-row">
                          <span className="um-kv-label">Enrolled Counselors</span>
                          <span className="um-kv-value">{totalCounselors}</span>
                        </li>
                        <li className="um-kv-row">
                          <span className="um-kv-label">Vacant Departments</span>
                          <span className="um-kv-value">{vacantDepartmentsCount} / 4</span>
                        </li>
                        <li className="um-kv-row">
                          <span className="um-kv-label">Counselor TOTP Coverage</span>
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
                      <h2 className="um-rail-panel-title">Department 2FA Matrix</h2>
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
                                  <span
                                    className={`um-security-badge ${staffCount === 0
                                      ? "is-pending"
                                      : allEnrolled
                                        ? "is-enrolled"
                                        : "is-pending"
                                      }`}
                                  >
                                    {staffCount === 0
                                      ? "Vacant"
                                      : allEnrolled
                                        ? "Verified"
                                        : "Pending"}
                                  </span>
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
                      <h2 className="um-rail-panel-title">Authority & Access Policy</h2>
                    </div>
                    <div className="um-rail-panel-body">
                      <ul className="um-policy-list">
                        <li>
                          <strong>Single Primary Authority:</strong> Only one Primary Super Admin
                          holds promotion and revocation keys at any time.
                        </li>
                        <li>
                          <strong>Mandatory TOTP Enrollment:</strong> Every new Sub-Admin and Associate
                          must verify a 6-digit authenticator code prior to activation.
                        </li>
                        <li>
                          <strong>Auditable Handover:</strong> Counselor succession preserves case
                          continuity while issuing a clean credential set.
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
            showToast(`Enrolled Sub Admin with 2FA in ${deptName}.`);
          }}
        />
      )}

      {/* Edit Department Counselor Modal */}
      {modal.type === "edit" && modal.user && (
        <div
          className="modal-overlay"
          onClick={() => !saving && setModal({ type: null, deptId: null, user: null })}
        >
          <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
            <h2>Edit Department Counselor</h2>
            <p>
              Update profile metadata for <strong>{modal.user.fullName}</strong> in{" "}
              <strong>{depts.find((d) => d.id === modal.deptId)?.name}</strong>.
            </p>

            <div className="modal-grid-2">
              <div className="modal-field">
                <label htmlFor="um-edit-fullname">Full Name</label>
                <input
                  id="um-edit-fullname"
                  type="text"
                  value={form.fullName}
                  onChange={(e) =>
                    handleFormalNameInput(e.target, (fullName) =>
                      setForm((f) => ({ ...f, fullName })),
                    )
                  }
                />
              </div>
              <div className="modal-field">
                <label htmlFor="um-edit-role">Title / Position</label>
                <input
                  id="um-edit-role"
                  type="text"
                  placeholder="e.g. RGC"
                  value={form.role}
                  onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                />
              </div>
              <div className="modal-field">
                <label htmlFor="um-edit-username">Username</label>
                <input
                  id="um-edit-username"
                  type="text"
                  value={form.username}
                  onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                />
              </div>
              <div className="modal-field">
                <label htmlFor="um-edit-email">Institutional Email</label>
                <input
                  id="um-edit-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                />
              </div>
              <div className="modal-field">
                <label htmlFor="um-edit-contact">Contact Number</label>
                <input
                  id="um-edit-contact"
                  type="text"
                  value={form.contact}
                  onChange={(e) => setForm((f) => ({ ...f, contact: e.target.value }))}
                />
              </div>
              <div className="modal-field">
                <label htmlFor="um-edit-address">Office / Address</label>
                <input
                  id="um-edit-address"
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                />
              </div>
            </div>

            {modalError && (
              <div className="modal-error" role="alert">
                {modalError}
              </div>
            )}

            <div className="modal-buttons">
              <button
                type="button"
                className="modal-btn-cancel"
                disabled={saving}
                onClick={() => setModal({ type: null, deptId: null, user: null })}
              >
                Cancel
              </button>
              <button
                type="button"
                className="modal-btn-confirm"
                disabled={saving}
                onClick={() => void handleEditUser()}
              >
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Counselor Succession & Account Handover Modal */}
      {modal.type === "transfer" && modal.user && (
        <div
          className="modal-overlay"
          onClick={() => !saving && setModal({ type: null, deptId: null, user: null })}
        >
          <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
            <h2>Counselor Succession / Handover</h2>
            <p>
              Transferring <strong>{modal.user.fullName}</strong>'s{" "}
              <strong>{depts.find((d) => d.id === modal.deptId)?.name}</strong> department account
              to an incoming counselor.
            </p>

            <div className="modal-banner is-info">
              <strong>Successor Provisioning:</strong> Transfers this department's management rights
              to the new counselor. Historical violation dockets, complaints, and investigation notes
              are permanently preserved under this department.
              <ul className="modal-banner-list">
                <li>
                  Automatically invalidates the former counselor's active sessions, password, and
                  TOTP secret.
                </li>
                <li>
                  Prompts the successor to register a fresh authenticator on their first sign-in.
                </li>
              </ul>
            </div>

            <div className="modal-grid-2">
              <div className="modal-field">
                <label htmlFor="um-transfer-fullname">Incoming Counselor Full Name</label>
                <input
                  id="um-transfer-fullname"
                  type="text"
                  placeholder="Full Name"
                  value={form.fullName}
                  onChange={(e) =>
                    handleFormalNameInput(e.target, (fullName) =>
                      setForm((f) => ({ ...f, fullName })),
                    )
                  }
                />
              </div>
              <div className="modal-field">
                <label htmlFor="um-transfer-role">Title / Position</label>
                <input
                  id="um-transfer-role"
                  type="text"
                  placeholder="e.g. RGC"
                  value={form.role}
                  onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                />
              </div>
              <div className="modal-field">
                <label htmlFor="um-transfer-username">New Username</label>
                <input
                  id="um-transfer-username"
                  type="text"
                  placeholder="Username"
                  value={form.username}
                  onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                />
              </div>
              <div className="modal-field">
                <label htmlFor="um-transfer-email">Institutional Email</label>
                <input
                  id="um-transfer-email"
                  type="email"
                  placeholder="counselor@school.edu"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                />
              </div>
            </div>

            <div className="modal-field">
              <label htmlFor="um-transfer-password">Initial Temporary Password (min. 8 characters)</label>
              <input
                id="um-transfer-password"
                type="password"
                placeholder="At least 8 characters"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              />
            </div>

            {modalError && (
              <div className="modal-error" role="alert">
                {modalError}
              </div>
            )}

            <div className="modal-buttons">
              <button
                type="button"
                className="modal-btn-cancel"
                disabled={saving}
                onClick={() => setModal({ type: null, deptId: null, user: null })}
              >
                Cancel
              </button>
              <button
                type="button"
                className="modal-btn-confirm"
                disabled={saving}
                onClick={() => void handleTransferUser()}
              >
                {saving ? "Completing Handover..." : "Complete Handover"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Department Counselor Modal */}
      {modal.type === "delete" && modal.user && (
        <div
          className="modal-overlay"
          onClick={() => !saving && setModal({ type: null, deptId: null, user: null })}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Remove Department Counselor</h2>
            <div className="modal-banner is-danger">
              Are you sure you want to remove{" "}
              <strong>{modal.user.fullName || modal.user.username}</strong> from{" "}
              <strong>{depts.find((d) => d.id === modal.deptId)?.name}</strong>? This revokes their
              account sign-in immediately and marks the department vacant until a replacement is
              enrolled.
            </div>

            {modalError && (
              <div className="modal-error" role="alert">
                {modalError}
              </div>
            )}

            <div className="modal-buttons">
              <button
                type="button"
                className="modal-btn-cancel"
                disabled={saving}
                onClick={() => setModal({ type: null, deptId: null, user: null })}
              >
                Cancel
              </button>
              <button
                type="button"
                className="modal-btn-danger"
                disabled={saving}
                onClick={() => void handleDeleteUser()}
              >
                {saving ? "Removing..." : "Remove Counselor"}
              </button>
            </div>
          </div>
        </div>
      )}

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
      {associateToMakePrimary && (
        <div
          className="modal-overlay"
          onClick={() =>
            updatingAssociateId !== associateToMakePrimary.id && setAssociateToMakePrimary(null)
          }
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Transfer Primary Authority</h2>
            <p>
              Transfer Primary System Governor authority to{" "}
              <strong>
                {associateToMakePrimary.full_name || associateToMakePrimary.username}
              </strong>
              ?
            </p>
            <div className="modal-banner is-warning">
              Your account will become an Associate Super Admin, and both accounts will be signed out
              immediately for security verification.
            </div>

            <div className="modal-field">
              <label htmlFor="um-primary-password">Your Current Password</label>
              <input
                id="um-primary-password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter Primary Super Admin password"
                value={primaryConfirmPassword}
                onChange={(e) => setPrimaryConfirmPassword(e.target.value)}
              />
            </div>

            <div className="modal-field">
              <label htmlFor="um-primary-totp">6-Digit Authenticator Code</label>
              <input
                id="um-primary-totp"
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
              <div className="modal-error" role="alert">
                {primaryTransferError}
              </div>
            )}

            <div className="modal-buttons">
              <button
                type="button"
                className="modal-btn-cancel"
                disabled={updatingAssociateId === associateToMakePrimary.id}
                onClick={() => setAssociateToMakePrimary(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="modal-btn-confirm"
                disabled={updatingAssociateId === associateToMakePrimary.id}
                onClick={() => void confirmTransferPrimaryPrivileges()}
              >
                {updatingAssociateId === associateToMakePrimary.id
                  ? "Transferring..."
                  : "Confirm Make Primary"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Suspend / Restore Associate Access Modal */}
      {associateToToggle && (
        <div
          className="modal-overlay"
          onClick={() =>
            updatingAssociateId !== associateToToggle.account.id && setAssociateToToggle(null)
          }
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{associateToToggle.nextActive ? "Restore Associate Access" : "Suspend Associate Access"}</h2>
            <div
              className={`modal-banner ${associateToToggle.nextActive ? "is-info" : "is-warning"}`}
            >
              {associateToToggle.nextActive ? (
                Boolean(associateToToggle.account.permanently_disabled) ? (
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
            </div>

            {associateToggleError && (
              <div className="modal-error" role="alert">
                {associateToggleError}
              </div>
            )}

            <div className="modal-buttons">
              <button
                type="button"
                className="modal-btn-cancel"
                disabled={updatingAssociateId === associateToToggle.account.id}
                onClick={() => setAssociateToToggle(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={
                  associateToToggle.nextActive ? "modal-btn-confirm" : "modal-btn-danger"
                }
                disabled={updatingAssociateId === associateToToggle.account.id}
                onClick={() => void confirmToggleAssociateAccess()}
              >
                {updatingAssociateId === associateToToggle.account.id
                  ? "Updating..."
                  : associateToToggle.nextActive
                    ? "Restore Access"
                    : "Suspend Access"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restored Associate Recovery Keys Modal */}
      {restoredAssociateRecovery && (
        <div className="modal-overlay" onClick={() => setRestoredAssociateRecovery(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Associate Access &amp; Recovery Keys Restored</h2>
            <div className="modal-banner is-info">
              Sign-in access for{" "}
              <strong>
                {restoredAssociateRecovery.account.full_name ||
                  restoredAssociateRecovery.account.username}
              </strong>{" "}
              is active again. Save or share these newly issued single-use emergency recovery keys:
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                gap: 8,
                margin: "12px 0 18px",
              }}
            >
              {restoredAssociateRecovery.codes.map((code) => (
                <code
                  key={code}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 6,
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

            <div className="modal-buttons">
              <button
                type="button"
                className="modal-btn-cancel"
                onClick={() => {
                  const text = restoredAssociateRecovery.codes.join("\n");
                  void navigator.clipboard?.writeText(text);
                  setRestoredAssociateRecovery((prev) => (prev ? { ...prev, copied: true } : prev));
                }}
              >
                {restoredAssociateRecovery.copied ? "Copied Keys" : "Copy Keys"}
              </button>
              <button
                type="button"
                className="modal-btn-confirm"
                onClick={() => setRestoredAssociateRecovery(null)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revoke Associate Modal */}
      {associateToDisable && (
        <div
          className="modal-overlay"
          onClick={() =>
            updatingAssociateId !== associateToDisable.id && setAssociateToDisable(null)
          }
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Revoke Associate Access</h2>
            <div className="modal-banner is-danger">
              Revoke{" "}
              <strong>{associateToDisable.full_name || associateToDisable.username}</strong>? This
              invalidates all active sessions and emergency recovery keys and blocks sign-in until
              restored or permanently deleted by the Primary Super Admin, while preserving historical
              audit records.
            </div>

            {associateDisableError && (
              <div className="modal-error" role="alert">
                {associateDisableError}
              </div>
            )}

            <div className="modal-buttons">
              <button
                type="button"
                className="modal-btn-cancel"
                disabled={updatingAssociateId === associateToDisable.id}
                onClick={() => setAssociateToDisable(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="modal-btn-danger"
                disabled={updatingAssociateId === associateToDisable.id}
                onClick={() => void confirmPermanentDisableAssociate()}
              >
                {updatingAssociateId === associateToDisable.id
                  ? "Revoking..."
                  : "Revoke Access"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Permanently Revoked Associate Modal */}
      {associateToDelete && (
        <div
          className="modal-overlay"
          onClick={() => updatingAssociateId !== associateToDelete.id && setAssociateToDelete(null)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Delete Associate Super Admin Account</h2>
            <div className="modal-banner is-danger">
              Delete{" "}
              <strong>{associateToDelete.full_name || associateToDelete.username}</strong>{" "}
              permanently? Historical activity logs remain intact with preserved detail notes, while
              this account row is removed.
            </div>

            {associateDeleteError && (
              <div className="modal-error" role="alert">
                {associateDeleteError}
              </div>
            )}

            <div className="modal-buttons">
              <button
                type="button"
                className="modal-btn-cancel"
                disabled={updatingAssociateId === associateToDelete.id}
                onClick={() => setAssociateToDelete(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="modal-btn-danger"
                disabled={updatingAssociateId === associateToDelete.id}
                onClick={() => void confirmDeleteAssociate()}
              >
                {updatingAssociateId === associateToDelete.id
                  ? "Deleting..."
                  : "Delete Account"}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <FloatingPopupToast
          kind="success"
          title="Account Governance"
          message={toast}
          onDismiss={() => setToast(null)}
        />
      )}
    </div>
  );
}
