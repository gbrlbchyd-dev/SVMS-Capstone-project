import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import AppHeader from "../components/AppHeader";
import AdminSidebar, { type SidebarVariant } from "../components/AdminSidebar";
import RowActionMenu from "../components/RowActionMenu";
import { useSettingsSubmoduleSwitch } from "../lib/settingsNavigation";
import { SettingsBreadcrumb } from "../components/SettingsSubmoduleBar";
import { ConfirmPopupModal, FloatingPopupToast } from "../components/PopupSystem";
import { cachedFetchJson } from "../lib/fetchCache";
import { logActivity } from "../lib/logActivity";
import TablePagination from "../components/TablePagination";
import {
  TableLoadingRows,
  TablePanelControls,
  useTableLayoutPrefs,
  useWorkspaceSearchShortcut,
} from "../components/TableEnhancements";
import UnifiedSelect from "../components/UnifiedSelect";

export type ActivityAction = "add" | "edit" | "delete" | "login" | "logout" | "download";

export interface ActivityLogItem {
  id: number;
  rawCreatedAt: string;
  timestampDisplay: string;
  fullTimestamp: string;
  action: ActivityAction;
  performedBy: string;
  department: string;
  affected: string;
  detail: string;
  archivedAt: string | null;
  ipAddress: string;
  prevHash: string;
  entryHash: string;
}

interface ActivityLogResponse {
  id?: number;
  log_id?: number;
  datetime?: string;
  created_at?: string;
  timestamp?: string;
  action?: string;
  user?: string | null;
  performed_by?: string | null;
  performedBy?: string | null;
  performer_type?: string | null;
  performer_name?: string | null;
  performer_department?: string | null;
  affected?: string | null;
  affected_record?: string | null;
  detail?: string | null;
  details?: string | null;
  archived_at?: string | null;
  ip_address?: string | null;
  prev_hash?: string | null;
  entry_hash?: string | null;
}

interface AuditChainVerificationResult {
  valid: boolean;
  totalVerifiedRows: number;
  totalRows?: number;
  headHash?: string;
  genesisHash?: string;
  immutabilityTriggersActive?: boolean;
  tamperedRowId?: number;
  reason?: string;
  verifiedAt?: string;
}

interface SessionSummary {
  operator: string;
  roleLabel: string;
  department: string;
  lastLogin: string;
  lastLogout: string;
}

interface ActivityLogWorkspaceProps {
  moduleName: string;
  accent: string;
  sidebarVariant: SidebarVariant;
  departmentLabel?: string;
}

const ACTION_META: Record<
  ActivityAction,
  { label: string; toneClass: string }
> = {
  add: { label: "Added", toneClass: "is-added" },
  edit: { label: "Edited", toneClass: "is-edited" },
  delete: { label: "Deleted", toneClass: "is-deleted" },
  login: { label: "Login", toneClass: "is-login" },
  logout: { label: "Logout", toneClass: "is-logout" },
  download: { label: "Exported", toneClass: "is-exported" },
};

const FILTER_TABS: Array<{ key: string; label: string }> = [
  { key: "All", label: "All Events" },
  { key: "add", label: "Added" },
  { key: "edit", label: "Edited" },
  { key: "delete", label: "Deleted" },
  { key: "login_logout", label: "Auth" },
  { key: "download", label: "Exported" },
];

const parseDatabaseUtcDate = (value: string) => {
  const normalized = value.includes("T") ? value : value.replace(" ", "T");
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized);
  return new Date(hasTimezone ? normalized : `${normalized}Z`);
};

const pad2 = (n: number) => String(n).padStart(2, "0");

const formatLedgerTimestamp = (value: string | null | undefined) => {
  if (!value) return "--";
  const date = parseDatabaseUtcDate(value);
  if (Number.isNaN(date.getTime())) return value;
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const mins = pad2(date.getMinutes());
  const secs = pad2(date.getSeconds());
  return `${year}-${month}-${day} ${hours}:${mins}:${secs}`;
};

const formatFullLocaleTime = (value: string | null | undefined) => {
  if (!value) return "No record";
  const date = parseDatabaseUtcDate(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
};

const normalizeAction = (raw: string | undefined): ActivityAction => {
  const value = (raw || "add").trim().toLowerCase();
  if (value === "login" || value.includes("sign in") || value.includes("signin")) {
    return "login";
  }
  if (value === "logout" || value.includes("sign out") || value.includes("signout")) {
    return "logout";
  }
  if (value === "download" || value === "export" || value === "exported" || value.includes("download") || value.includes("export")) {
    return "download";
  }
  if (value === "delete" || value === "deleted" || value === "remove" || value === "removed" || value.includes("delete") || value.includes("purge")) {
    return "delete";
  }
  if (
    value === "edit" ||
    value === "edited" ||
    value === "update" ||
    value === "updated" ||
    value === "security" ||
    value === "revoke" ||
    value === "revoked" ||
    value === "acknowledge" ||
    value === "acknowledged" ||
    value === "unacknowledge" ||
    value === "transfer" ||
    value === "transferred" ||
    value === "disable" ||
    value === "enable" ||
    value === "restore" ||
    value.includes("update") ||
    value.includes("edit")
  ) {
    return "edit";
  }
  if (value === "add" || value === "added" || value === "create" || value === "created" || value.startsWith("issued") || value.includes("issue")) {
    return "add";
  }
  return "add";
};

const normalizeActivityDepartment = (
  value: string | null | undefined,
  performerType?: string | null,
) => {
  const department = (value || "").trim().toLowerCase();
  if (department.includes("elementary")) return "Elementary";
  if (department.includes("junior high")) return "Junior High";
  if (department.includes("senior high")) return "Senior High";
  if (department.includes("college")) return "College";
  if (
    performerType === "Admin" ||
    department.includes("super admin") ||
    department.includes("system")
  ) {
    return "Super Admin";
  }
  return "Unassigned";
};

export default function ActivityLogWorkspace({
  moduleName,
  accent,
  sidebarVariant,
  departmentLabel,
}: ActivityLogWorkspaceProps) {
  const sessionRole = (sessionStorage.getItem("role") || localStorage.getItem("role") || "")
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, "_");
  const isSuperAdmin = [
    "admin",
    "administrator",
    "super_admin",
    "superadmin",
    "associate_super_admin",
  ].includes(sessionRole);

  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  useWorkspaceSearchShortcut(searchInputRef, () => setSearch(""));
  const { railCollapsed, toggleRail, dense, toggleDense } = useTableLayoutPrefs("activity-logs");
  const [filter, setFilter] = useState("All");
  const [scope, setScope] = useState<"mine" | "all">(isSuperAdmin ? "all" : "mine");
  const [departmentFilter, setDepartmentFilter] = useState("All Departments");
  const [showArchived, setShowArchived] = useState(false);

  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const fetchSeqRef = useRef(0);
  const [retentionNotice, setRetentionNotice] = useState<{
    kind: "success" | "error";
    title?: string;
    text: string;
  } | null>(null);
  const [confirmPurgeOpen, setConfirmPurgeOpen] = useState(false);
  const [purgingArchived, setPurgingArchived] = useState(false);
  const [chainVerification, setChainVerification] = useState<AuditChainVerificationResult | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);

  const verifyAuditChain = useCallback(async (showBannerNotice = false) => {
    if (!isSuperAdmin) return;
    setVerifyingChain(true);
    try {
      const response = await fetch("/api/admin/audit-logs/verify-chain", {
        cache: "no-store",
        credentials: "include",
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || "Could not verify activity log records.");
      }
      const result: AuditChainVerificationResult = await response.json();
      setChainVerification(result);
      if (showBannerNotice) {
        setRetentionNotice({
          kind: result.valid ? "success" : "error",
          title: result.valid ? "Activity Log Verified" : "Integrity Warning",
          text: result.valid
            ? `Record Check Passed: ${result.totalVerifiedRows} of ${result.totalRows ?? result.totalVerifiedRows} activity records verified intact.`
            : `INTEGRITY WARNING: ${result.reason || `Verification failed at Record #${result.tamperedRowId}`}`,
        });
      }
    } catch (error) {
      if (showBannerNotice) {
        setRetentionNotice({
          kind: "error",
          title: "Verification Failed",
          text: error instanceof Error ? error.message : "Could not verify activity log records.",
        });
      }
    } finally {
      setVerifyingChain(false);
    }
  }, [isSuperAdmin]);

  const [session, setSession] = useState<SessionSummary>({
    operator: "Current Operator",
    roleLabel: isSuperAdmin ? "Super Admin" : "Sub Admin",
    department: departmentLabel || "Unassigned",
    lastLogin: "No record",
    lastLogout: "No record",
  });

  const loadData = useCallback(async () => {
    const requestId = ++fetchSeqRef.current;
    const role = sessionStorage.getItem("role") || localStorage.getItem("role") || "";
    const username = sessionStorage.getItem("username") || localStorage.getItem("username") || "";

    if (!role || !username) {
      setLoading(false);
      setHasLoaded(true);
      return;
    }

    setLoading(true);
    try {
      const profileQuery = new URLSearchParams({ role, username });
      const profile = await cachedFetchJson<{
        id?: number | string;
        full_name?: string | null;
        username?: string | null;
        department?: string | null;
        last_login?: string | null;
        last_logout?: string | null;
      }>(`/api/profile?${profileQuery.toString()}`, { ttlMs: 60_000 });
      if (requestId !== fetchSeqRef.current) return;

      const performerName = String(profile.full_name || profile.username || username);
      const resolvedDepartment =
        departmentLabel ||
        (profile.department ? String(profile.department) : isSuperAdmin ? "System-Wide" : "Department");

      setSession({
        operator: performerName,
        roleLabel: isSuperAdmin ? "Super Admin" : "Department Sub Admin",
        department: resolvedDepartment,
        lastLogin: formatFullLocaleTime(profile.last_login),
        lastLogout: formatFullLocaleTime(profile.last_logout),
      });

      if (!profile.id) throw new Error("Logged-in account ID is missing");

      const effectiveScope = isSuperAdmin ? scope : "mine";
      const logsQuery = new URLSearchParams({
        role,
        username,
        accountId: String(profile.id),
        scope: effectiveScope,
        archived: isSuperAdmin && showArchived ? "only" : "active",
      });

      const logsResponse = await fetch(`/api/activity-logs?${logsQuery.toString()}`, {
        cache: "no-store",
      });
      if (!logsResponse.ok) throw new Error("Failed to load activity logs");
      const data = await logsResponse.json();
      if (requestId !== fetchSeqRef.current) return;

      const normalized: ActivityLogItem[] = (Array.isArray(data) ? data : []).map(
        (row: ActivityLogResponse, idx: number) => {
          const rawTime = row.datetime ?? row.created_at ?? row.timestamp ?? "";
          const performer =
            (row.performer_name && row.performer_name.trim()) ||
            row.performed_by ||
            row.performedBy ||
            row.user ||
            (row.performer_type === "System"
              ? "System"
              : `${row.performer_type ?? ""} ${row.performer_name ?? ""}`.trim()) ||
            "System";

          return {
            id: Number(row.id ?? row.log_id ?? idx + 1),
            rawCreatedAt: rawTime,
            timestampDisplay: formatLedgerTimestamp(rawTime),
            fullTimestamp: formatFullLocaleTime(rawTime),
            action: normalizeAction(row.action),
            performedBy: performer,
            department: normalizeActivityDepartment(row.performer_department, row.performer_type),
            affected: (row.affected ?? row.affected_record ?? "").trim() || "--",
            detail: (row.detail ?? row.details ?? "").trim() || "--",
            archivedAt: row.archived_at ?? null,
            ipAddress: (row.ip_address ?? "127.0.0.1").trim() || "127.0.0.1",
            prevHash: (row.prev_hash ?? "GENESIS").trim() || "GENESIS",
            entryHash: (row.entry_hash ?? "").trim() || "--",
          };
        }
      );

      setLogs(normalized);
      setSelectedId((prev) =>
        prev !== null && normalized.some((item) => item.id === prev)
          ? prev
          : normalized[0]?.id ?? null
      );
      setHasLoaded(true);
      if (isSuperAdmin) {
        void verifyAuditChain(false);
      }
    } catch (error) {
      if (requestId !== fetchSeqRef.current) return;
      console.error("Activity log fetch error:", error);
      setLogs([]);
      setSelectedId(null);
      setHasLoaded(true);
    } finally {
      if (requestId === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [departmentLabel, isSuperAdmin, scope, showArchived, verifyAuditChain]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadData]);

  const deleteArchivedLogs = () => {
    setConfirmPurgeOpen(true);
  };

  const confirmDeleteArchivedLogs = async () => {
    setPurgingArchived(true);
    const role = sessionStorage.getItem("role") || localStorage.getItem("role") || "";
    const username = sessionStorage.getItem("username") || localStorage.getItem("username") || "";
    try {
      const response = await fetch("/api/activity-logs/archived", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, username }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Unable to delete archived logs.");
      setConfirmPurgeOpen(false);
      setRetentionNotice({
        kind: "success",
        title: "Archived Logs Purged",
        text: `${result.deleted || 0} archived record(s) permanently purged.`,
      });
      await loadData();
    } catch (error) {
      setConfirmPurgeOpen(false);
      setRetentionNotice({
        kind: "error",
        title: "Purge Failed",
        text: error instanceof Error ? error.message : "Unable to delete archived logs.",
      });
    } finally {
      setPurgingArchived(false);
    }
  };

  const scopeMatchedLogs = useMemo(() => {
    return logs.filter((log) => {
      const matchDepartment =
        !isSuperAdmin ||
        scope !== "all" ||
        departmentFilter === "All Departments" ||
        String(log.department ?? "").toLowerCase().includes(departmentFilter.toLowerCase());
      return matchDepartment;
    });
  }, [logs, isSuperAdmin, scope, departmentFilter]);

  const actionCounts = useMemo(() => {
    const counts: Record<string, number> = {
      All: scopeMatchedLogs.length,
      add: 0,
      edit: 0,
      delete: 0,
      login_logout: 0,
      download: 0,
    };
    for (const item of scopeMatchedLogs) {
      if (item.action === "login" || item.action === "logout") {
        counts.login_logout += 1;
      } else if (counts[item.action] !== undefined) {
        counts[item.action] += 1;
      }
    }
    return counts;
  }, [scopeMatchedLogs]);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
      setCurrentPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const filteredLogs = useMemo(() => {
    const q = String(debouncedSearch ?? "").trim().toLowerCase();
    return scopeMatchedLogs.filter((log) => {
      const matchFilter =
        filter === "All" ||
        (filter === "login_logout"
          ? log.action === "login" || log.action === "logout"
          : log.action === filter);

      if (!matchFilter) return false;
      if (!q) return true;

      return (
        String(log.id ?? "").includes(q) ||
        String(log.timestampDisplay ?? "").toLowerCase().includes(q) ||
        String(log.performedBy ?? "").toLowerCase().includes(q) ||
        String(log.department ?? "").toLowerCase().includes(q) ||
        String(log.affected ?? "").toLowerCase().includes(q) ||
        String(log.detail ?? "").toLowerCase().includes(q)
      );
    });
  }, [scopeMatchedLogs, filter, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedLogs = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredLogs.slice(start, start + pageSize);
  }, [filteredLogs, safePage, pageSize]);

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(Math.min(Math.max(1, nextPage), totalPages));
    tableScrollRef.current?.scrollTo({ top: 0 });
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setCurrentPage(1);
    tableScrollRef.current?.scrollTo({ top: 0 });
  };

  const selectedLog = useMemo(() => {
    if (filteredLogs.length === 0) return null;
    return filteredLogs.find((item) => item.id === selectedId) ?? filteredLogs[0];
  }, [filteredLogs, selectedId]);

  const mutationTotal = actionCounts.add + actionCounts.edit + actionCounts.delete;
  const showActorColumns = isSuperAdmin && scope === "all";

  const buildActivityLogTabularPayload = (ext: "csv" | "xlsx") => {
    const scopeText = isSuperAdmin
      ? showArchived
        ? "Archived Records (>30 Days)"
        : scope === "all"
          ? "All Activity"
          : "My Activity"
      : `${session.department} Activity`;

    return {
      filename: `MFMC-activity-history-${new Date().toISOString().slice(0, 10)}.${ext}`,
      sheetName: "Activity History",
      eyebrow: "System Activity History",
      title: `Activity History — ${scopeText}`,
      department: isSuperAdmin ? (departmentFilter !== "all" ? departmentFilter : "All Departments") : session.department,
      statusBadge: `${filteredLogs.length} Events`,
      metadata: [
        { label: "Scope", value: scopeText },
        { label: "Exported By", value: session.operator },
        {
          label: "Action Filter",
          value:
            filter === "All"
              ? "All Actions"
              : ACTION_META[filter as ActivityAction]?.label || filter,
        },
        { label: "Total Events", value: String(filteredLogs.length) },
      ],
      kpis: [
        { label: "Filtered Events", value: String(filteredLogs.length) },
        { label: "Record Updates (Add/Edit/Del)", value: String(mutationTotal) },
        { label: "Sign-Ins & Sign-Outs", value: String(actionCounts.login + actionCounts.logout) },
        { label: "File Downloads", value: String(actionCounts.download) },
      ],
      includeCaseLegend: false,
      sectionTitle: "Activity History Records",
      headers: [
        "#",
        "Log ID",
        "Timestamp",
        "Action",
        "Operator",
        "Department",
        "Affected Record",
        "Detail",
      ],
      rows: filteredLogs.map((row, idx) => [
        idx + 1,
        row.id,
        row.timestampDisplay,
        ACTION_META[row.action]?.label || row.action,
        row.performedBy,
        row.department,
        row.affected,
        row.detail,
      ]),
      footerTitle: `Official Activity Audit Log (${scopeText})`,
    };
  };

  const handleExportCsv = async () => {
    if (filteredLogs.length === 0) return;
    const { exportOfficialCsv } = await import("../lib/officialTabularExport");
    await exportOfficialCsv(buildActivityLogTabularPayload("csv"));
    void logActivity({
      action: "download",
      performed_by: session.operator,
      affected: "Activity Audit Log",
      detail: `Exported ${filteredLogs.length} activity audit log record(s) to official CSV (${isSuperAdmin ? scope : session.department})`,
    });
    setRetentionNotice({
      kind: "success",
      title: "CSV Exported",
      text: `Exported ${filteredLogs.length} audit log record(s) in official MFMC CSV format.`,
    });
  };

  const handleExportExcel = async () => {
    if (filteredLogs.length === 0) return;
    const { exportOfficialExcel } = await import("../lib/officialTabularExport");
    await exportOfficialExcel(buildActivityLogTabularPayload("xlsx"));
    void logActivity({
      action: "download",
      performed_by: session.operator,
      affected: "Activity Audit Log",
      detail: `Exported ${filteredLogs.length} activity audit log record(s) to official Excel (${isSuperAdmin ? scope : session.department})`,
    });
    setRetentionNotice({
      kind: "success",
      title: "Excel Exported",
      text: `Exported ${filteredLogs.length} audit log record(s) in official MFMC Excel format.`,
    });
  };

  const settingsSwitch = useSettingsSubmoduleSwitch(sidebarVariant, "activity");

  return (
    <div className="al-shell-root">
      <AppHeader moduleName={moduleName} accent={accent} />

      <div className="al-lower">
        <AdminSidebar variant={sidebarVariant} />

        <main className="al-main" aria-label="Activity audit log workspace">
          <div className="al-workspace">
            {/* Compact Enterprise Header */}
            <header className="al-header-bar">
              <div className="al-header-title-group">
                <SettingsBreadcrumb variant={sidebarVariant} currentLabel="Activity Audit Log" />
                <div className="al-title-row">
                  <h1 className="al-title">Activity History</h1>
                  <span className="al-scope-indicator">
                    {isSuperAdmin
                      ? showArchived
                        ? "Archived (>30d)"
                        : scope === "all"
                          ? "All Activity"
                          : "My Activity"
                      : `${session.department} Activity`}
                  </span>
                </div>
                <p className="al-subtitle">
                  Timeline of added, edited, and deleted records, account sign-ins, and file downloads.
                </p>
              </div>

              <div className="al-header-actions svms-common-region" role="group" aria-label="Activity log actions">
                <button
                  type="button"
                  className="al-btn al-btn-secondary"
                  onClick={loadData}
                  disabled={loading}
                >
                  <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>{loading ? "Refreshing..." : "Refresh"}</span>
                </button>

                {isSuperAdmin && (
                  <button
                    type="button"
                    className="al-btn al-btn-secondary"
                    onClick={() => verifyAuditChain(true)}
                    disabled={verifyingChain}
                    title="Verify that activity records have not been altered or tampered with"
                    style={{
                      borderColor:
                        chainVerification?.valid === false
                          ? "rgba(239, 68, 68, 0.5)"
                          : chainVerification?.valid
                            ? "rgba(16, 185, 129, 0.45)"
                            : undefined,
                    }}
                  >
                    {chainVerification?.valid === false ? (
                      <ShieldAlert size={16} strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>
                      {verifyingChain
                        ? "Checking Records..."
                        : chainVerification?.valid
                          ? `Records Verified (${chainVerification.totalVerifiedRows})`
                          : chainVerification?.valid === false
                            ? `Integrity Warning (#${chainVerification.tamperedRowId})`
                            : "Check Record Integrity"}
                    </span>
                  </button>
                )}

                <RowActionMenu
                  ariaLabel="Activity export and archive controls"
                  title="Export & archive actions"
                  buttonClassName="al-btn al-btn-primary svms-row-kebab-btn"
                  triggerIcon={<SlidersHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />}
                  triggerBadge={showArchived ? "ARCH" : undefined}
                  items={[
                    {
                      key: "export-csv",
                      label: "Export Official CSV",
                      icon: <Download size={14} aria-hidden="true" />,
                      disabled: filteredLogs.length === 0,
                      onSelect: () => void handleExportCsv(),
                    },
                    {
                      key: "export-excel",
                      label: "Export Official Excel",
                      icon: <FileSpreadsheet size={14} aria-hidden="true" />,
                      disabled: filteredLogs.length === 0,
                      onSelect: () => void handleExportExcel(),
                    },
                    {
                      key: "toggle-archived",
                      label: showArchived ? "Return to Active Logs" : "View Archived (>30d)",
                      icon: <Archive size={14} aria-hidden="true" />,
                      hidden: !isSuperAdmin,
                      onSelect: () => {
                        setShowArchived((prev) => !prev);
                        setCurrentPage(1);
                      },
                    },
                    {
                      key: "purge-archived",
                      label: "Delete Old Archive",
                      icon: <Trash2 size={14} aria-hidden="true" />,
                      tone: "danger",
                      hidden: !isSuperAdmin,
                      onSelect: () => deleteArchivedLogs(),
                    },
                  ]}
                />
              </div>
            </header>

            {/* Asymmetric 70% / 30% Workspace Split */}
            <div className={`al-split-grid rpt-switch-stage ${settingsSwitch.switchDirClass}${railCollapsed ? " is-rail-collapsed" : ""}`}>
              {/* ── LEFT 70%: AUDIT LEDGER & CONTROLS ── */}
              <section className="al-panel al-ledger-panel" aria-label="Audit ledger">
                {/* Filter & Search Toolbar */}
                <div className="al-controls-bar">
                  <div className="al-search-box">
                    <Search size={16} strokeWidth={1.75} className="al-search-icon" aria-hidden="true" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      className="al-search-input"
                      placeholder="Filter by ID, actor, record reference, or detail..."
                      title="Press / or Ctrl+K to focus search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      aria-label="Search activity logs"
                    />
                    {search && (
                      <button
                        type="button"
                        className="al-search-clear"
                        onClick={() => setSearch("")}
                        aria-label="Clear search"
                      >
                        <X size={16} strokeWidth={1.75} />
                      </button>
                    )}
                  </div>

                  {isSuperAdmin && (
                    <div className="al-scope-controls">
                      <div className={`al-dept-slot ${scope === "all" ? "is-open" : "is-closed"}`}>
                        <UnifiedSelect
                          className="al-select"
                          value={departmentFilter}
                          onChange={(e) => {
                            setDepartmentFilter(e.target.value);
                            setCurrentPage(1);
                          }}
                          aria-label="Filter by department"
                          disabled={scope !== "all"}
                          tabIndex={scope === "all" ? 0 : -1}
                        >
                          <option value="All Departments">All Departments</option>
                          <option value="Super Admin">Super Admin</option>
                          <option value="Elementary">Elementary</option>
                          <option value="Junior High">Junior High</option>
                          <option value="Senior High">Senior High</option>
                          <option value="College">College</option>
                          <option value="Unassigned">Unassigned</option>
                        </UnifiedSelect>
                      </div>

                      <div className="al-segmented" role="tablist" aria-label="Activity scope">
                        <span
                          className={`al-seg-thumb ${scope === "mine" ? "is-right" : "is-left"}`}
                          aria-hidden="true"
                        />
                        <button
                          type="button"
                          role="tab"
                          aria-selected={scope === "all"}
                          className={`al-seg-btn ${scope === "all" ? "active" : ""}`}
                          onClick={() => {
                            setScope("all");
                            setCurrentPage(1);
                          }}
                        >
                          All Accounts
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={scope === "mine"}
                          className={`al-seg-btn ${scope === "mine" ? "active" : ""}`}
                          onClick={() => {
                            setScope("mine");
                            setCurrentPage(1);
                          }}
                        >
                          My Activity
                        </button>
                      </div>
                    </div>
                  )}

                  <TablePanelControls
                    dense={dense}
                    onToggleDense={toggleDense}
                    railCollapsed={railCollapsed}
                    onToggleRail={toggleRail}
                  />
                </div>

                {/* Action Tab Strip */}
                <div className="al-tabs-strip" role="tablist" aria-label="Filter by event category">
                  {FILTER_TABS.map((tab) => {
                    const count = actionCounts[tab.key] ?? 0;
                    const active = filter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        className={`al-tab-btn ${active ? "active" : ""}`}
                        onClick={() => {
                          setFilter(tab.key);
                          setCurrentPage(1);
                        }}
                      >
                        <span>{tab.label}</span>
                        <span className="al-tab-count">{count}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Compact Precision Ledger Table */}
                <div ref={tableScrollRef} className={`al-ledger-table-wrap ${loading && hasLoaded ? "is-switching" : ""}`}>
                  <table className={`al-ledger-table ${showActorColumns ? "has-actor-cols" : ""}${dense ? " is-dense" : ""}`}>
                    <colgroup>
                      <col style={{ width: "68px" }} />
                      <col style={{ width: "152px" }} />
                      <col style={{ width: "100px" }} />
                      {showActorColumns && <col style={{ width: "160px" }} />}
                      <col style={{ width: "168px" }} />
                      <col />
                      <col style={{ width: "70px" }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th className="is-num">ID</th>
                        <th>Date &amp; Time</th>
                        <th>Action</th>
                        {showActorColumns && <th>Actor &amp; Dept</th>}
                        <th>Affected Record</th>
                        <th>Details</th>
                        <th style={{ textAlign: "right", padding: "12px 12px 12px 6px" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody key={`${scope}-${showArchived ? "arch" : "act"}`} className="al-ledger-tbody">
                      {loading && !hasLoaded ? (
                        <TableLoadingRows colSpan={showActorColumns ? 7 : 6} rows={6} />
                      ) : filteredLogs.length === 0 ? (
                        <tr>
                          <td colSpan={showActorColumns ? 7 : 6} className="al-empty-cell">
                            <div>No matching audit events found for the current filters.</div>
                            {(search || filter !== "All" || departmentFilter !== "All Departments") && (
                              <button
                                type="button"
                                className="al-btn al-btn-secondary"
                                style={{ marginTop: 10 }}
                                onClick={() => {
                                  setSearch("");
                                  setFilter("All");
                                  setDepartmentFilter("All Departments");
                                }}
                              >
                                Reset Filters
                              </button>
                            )}
                          </td>
                        </tr>
                      ) : (
                        paginatedLogs.map((log) => {
                          const meta = ACTION_META[log.action] ?? ACTION_META.add;
                          const isSelected = selectedLog?.id === log.id;
                          const isRoutineEvent =
                            log.action === "login" || log.action === "logout" || log.action === "download";
                          const suppressRepeatedDept = departmentFilter !== "All Departments";
                          return (
                            <tr
                              key={log.id}
                              tabIndex={0}
                              aria-selected={isSelected}
                              className={isSelected ? "is-selected" : ""}
                              onClick={() => setSelectedId(log.id)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setSelectedId(log.id);
                                }
                              }}
                            >
                              <td className="is-num is-mono is-muted">#{log.id}</td>
                              <td className="is-mono">{log.timestampDisplay}</td>
                              <td>
                                {isRoutineEvent ? (
                                  <span className="svms-baseline-text">
                                    <span className="svms-baseline-dot" aria-hidden="true" />
                                    <span>{meta.label}</span>
                                  </span>
                                ) : (
                                  <span className={`al-status-badge ${meta.toneClass}`}>
                                    <span className="al-status-dot" aria-hidden="true" />
                                    {meta.label}
                                  </span>
                                )}
                              </td>
                              {showActorColumns && (
                                <td>
                                  <div className="al-actor-cell" title={`${log.performedBy} · ${log.department}`}>
                                    <span className="al-actor-name">{log.performedBy}</span>
                                    {!suppressRepeatedDept && (
                                      <span className="al-actor-dept">{log.department}</span>
                                    )}
                                  </div>
                                </td>
                              )}
                              <td className="is-mono al-cell-truncate" title={log.affected}>
                                {log.affected}
                              </td>
                              <td className="al-cell-detail">{log.detail}</td>
                              <td style={{ textAlign: "right", whiteSpace: "nowrap", padding: "10px 12px 10px 6px" }} onClick={(e) => e.stopPropagation()}>
                                <RowActionMenu
                                  ariaLabel={`More actions for event #${log.id}`}
                                  items={[
                                    {
                                      key: "inspect",
                                      label: "Inspect Metadata",
                                      icon: <Eye size={14} aria-hidden="true" />,
                                      onSelect: () => setSelectedId(log.id),
                                    },
                                    {
                                      key: "copy-ref",
                                      label: "Copy Affected Record",
                                      icon: <Copy size={14} aria-hidden="true" />,
                                      hidden: !log.affected || log.affected === "—",
                                      onSelect: () => {
                                        try {
                                          void navigator.clipboard?.writeText(log.affected);
                                          setRetentionNotice({
                                            kind: "success",
                                            title: "Copied Reference",
                                            text: `Copied "${log.affected}" from Event #${log.id}.`,
                                          });
                                        } catch {
                                          // clipboard unavailable
                                        }
                                      },
                                    },
                                    {
                                      key: "copy-hash",
                                      label: "Copy SHA-256 Hash",
                                      icon: <ShieldCheck size={14} aria-hidden="true" />,
                                      hidden: !log.entryHash,
                                      onSelect: () => {
                                        try {
                                          void navigator.clipboard?.writeText(log.entryHash);
                                          setRetentionNotice({
                                            kind: "success",
                                            title: "Copied Integrity Hash",
                                            text: `Copied SHA-256 verification hash for Event #${log.id}.`,
                                          });
                                        } catch {
                                          // clipboard unavailable
                                        }
                                      },
                                    },
                                  ]}
                                />
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {!(loading && !hasLoaded) && filteredLogs.length > 0 ? (
                  <TablePagination
                    currentPage={safePage}
                    totalItems={filteredLogs.length}
                    pageSize={pageSize}
                    pageSizeOptions={[10, 15, 25, 50, 100]}
                    itemLabel="audit events"
                    onPageChange={handlePageChange}
                    onPageSizeChange={handlePageSizeChange}
                  />
                ) : (
                  <div className="al-ledger-footer">
                    <span className="al-footer-meta">
                      Showing <strong className="is-num">{filteredLogs.length}</strong> of{" "}
                      <strong className="is-num">{scopeMatchedLogs.length}</strong> audit events
                    </span>
                    <span className="al-footer-hint">Select a row to inspect event metadata</span>
                  </div>
                )}
              </section>

              {/* ── RIGHT 30%: CONTEXTUAL OPERATOR & INSPECTOR RAIL ── */}
              <aside className="al-rail" aria-label="Session context and event inspector">
                {/* Panel 1: Active Operator Session */}
                <section className="al-panel al-rail-panel">
                  <div className="al-panel-head">
                    <h2 className="al-panel-title">Operator Session</h2>
                    <span className="al-status-badge is-added">
                      <span className="al-status-dot" aria-hidden="true" />
                      Active
                    </span>
                  </div>
                  <hr className="al-divider" />
                  <dl className="al-kv-list">
                    <div className="al-kv-row">
                      <dt>Account</dt>
                      <dd>{session.operator}</dd>
                    </div>
                    <div className="al-kv-row">
                      <dt>Privilege</dt>
                      <dd>{session.roleLabel}</dd>
                    </div>
                    <div className="al-kv-row">
                      <dt>Department</dt>
                      <dd>{session.department}</dd>
                    </div>
                    <div className="al-kv-row">
                      <dt>Last Sign-In</dt>
                      <dd className="is-mono">{session.lastLogin}</dd>
                    </div>
                    <div className="al-kv-row">
                      <dt>Last Sign-Out</dt>
                      <dd className="is-mono">{session.lastLogout}</dd>
                    </div>
                  </dl>
                </section>

                {/* Panel 2: Activity Summary */}
                <section className="al-panel al-rail-panel">
                  <div className="al-panel-head">
                    <h2 className="al-panel-title">Activity Summary</h2>
                    <span className="al-meta-caption">{showArchived ? "Archived" : "Active"}</span>
                  </div>
                  <hr className="al-divider" />
                  <dl className="al-kv-list">
                    <div className="al-kv-row">
                      <dt>Visible Events</dt>
                      <dd className="is-num is-strong">{filteredLogs.length}</dd>
                    </div>
                    <div className="al-kv-row">
                      <dt>Record Changes</dt>
                      <dd className="is-num">{mutationTotal}</dd>
                    </div>
                    <div className="al-kv-row">
                      <dt>Authentication Events</dt>
                      <dd className="is-num">{actionCounts.login_logout}</dd>
                    </div>
                    <div className="al-kv-row">
                      <dt>Document Exports</dt>
                      <dd className="is-num">{actionCounts.download}</dd>
                    </div>
                    {isSuperAdmin && chainVerification && (
                      <>
                        <div className="al-kv-row">
                          <dt>Record Integrity</dt>
                          <dd>
                            <span
                              className={`al-status-badge ${chainVerification.valid ? "is-added" : "is-deleted"}`}
                            >
                              <span className="al-status-dot" aria-hidden="true" />
                              {chainVerification.valid
                                ? `Verified (${chainVerification.totalVerifiedRows})`
                                : `Issue (#${chainVerification.tamperedRowId})`}
                            </span>
                          </dd>
                        </div>
                        <div className="al-kv-row">
                          <dt>Edit Protection</dt>
                          <dd className="is-mono">
                            {chainVerification.immutabilityTriggersActive ? "Protected" : "Unverified"}
                          </dd>
                        </div>
                      </>
                    )}
                  </dl>
                </section>

                {/* Panel 3: Selected Audit Event Inspector */}
                <section className="al-panel al-rail-panel al-inspector-panel">
                  <div className="al-panel-head">
                    <h2 className="al-panel-title">Activity Details</h2>
                    {selectedLog && (
                      <span className="is-mono al-meta-caption">#{selectedLog.id}</span>
                    )}
                  </div>
                  <hr className="al-divider" />

                  {selectedLog ? (
                    <div className="al-inspector-body">
                      <dl className="al-kv-list">
                        <div className="al-kv-row">
                          <dt>Action Type</dt>
                          <dd>
                            <span className={`al-status-badge ${ACTION_META[selectedLog.action].toneClass}`}>
                              <span className="al-status-dot" aria-hidden="true" />
                              {ACTION_META[selectedLog.action].label}
                            </span>
                          </dd>
                        </div>
                        <div className="al-kv-row">
                          <dt>Date &amp; Time</dt>
                          <dd className="is-mono">{selectedLog.timestampDisplay}</dd>
                        </div>
                        <div className="al-kv-row">
                          <dt>Done By</dt>
                          <dd className="is-mono">{selectedLog.performedBy}</dd>
                        </div>
                        <div className="al-kv-row">
                          <dt>Department</dt>
                          <dd>{selectedLog.department}</dd>
                        </div>
                        <div className="al-kv-row">
                          <dt>IP Address</dt>
                          <dd className="is-mono">{selectedLog.ipAddress}</dd>
                        </div>
                      </dl>

                      <hr className="al-divider" />

                      <div className="al-inspector-block">
                        <span className="al-block-label">Affected Record</span>
                        <div className="al-mono-box">{selectedLog.affected}</div>
                      </div>

                      <div className="al-inspector-block">
                        <span className="al-block-label">Details</span>
                        <p className="al-detail-copy">{selectedLog.detail}</p>
                      </div>

                      <details className="al-inspector-block">
                        <summary className="al-block-label" style={{ cursor: "pointer", userSelect: "none" }}>
                          Technical Verification Code (SHA-256)
                        </summary>
                        <div className="al-mono-box" style={{ fontSize: "12px", wordBreak: "break-all", marginTop: "6px" }}>
                          <div><strong>Prev:</strong> {selectedLog.prevHash}</div>
                          <div style={{ marginTop: "4px" }}><strong>Hash:</strong> {selectedLog.entryHash}</div>
                        </div>
                      </details>
                    </div>
                  ) : (
                    <p className="al-empty-inspector">
                      Select any activity row on the left to view its full details.
                    </p>
                  )}
                </section>
              </aside>
            </div>
          </div>
        </main>
      </div>

      {retentionNotice && (
        <FloatingPopupToast
          kind={retentionNotice.kind}
          title={retentionNotice.title}
          message={retentionNotice.text}
          onDismiss={() => setRetentionNotice(null)}
        />
      )}

      <ConfirmPopupModal
        open={confirmPurgeOpen}
        kind="danger"
        title="Delete Old Archived Logs"
        message="Permanently delete all activity records archived for more than 30 days? This action cannot be undone."
        confirmLabel="Delete Archived Logs"
        busy={purgingArchived}
        onConfirm={() => void confirmDeleteArchivedLogs()}
        onCancel={() => setConfirmPurgeOpen(false)}
      />
    </div>
  );
}

