import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { classifyCaseOffense, formatCaseReference } from "../lib/caseSeverity";
import { createVisibilityRefreshGuard } from "../lib/refreshGuard";
import { useModalClosing } from "../lib/useModalClosing";
import { UnifiedModal } from "./PopupSystem";
import UnifiedSelect from "./UnifiedSelect";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  Calendar,
  Check,
  CheckCheck,
  ChevronRight,
  ExternalLink,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  MapPin,
  Paperclip,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  User,
  Users,
  X,
} from "lucide-react";

export interface IncidentEvidence {
  evidence_id: number;
  file_name: string;
  mime_type: string;
  file_size: number;
  created_at?: string;
}

export interface IncidentParticipant {
  violation_id?: number | null;
  student_id?: number | null;
  name: string;
  department?: string;
  section?: string;
  student_number?: string;
}

export interface IncidentReportItem {
  complaint_id: number;
  case_reference_no: string;
  student_id?: number | null;
  complainant_name: string;
  complainant_gender?: string;
  complainant_student_number?: string;
  relationship?: string;
  complainant_role: string;
  complainant_contact?: string;
  complainant_email?: string;
  complainant_year_level?: string;
  complainant_section?: string;
  complainant_department?: string;
  student_department?: string;
  department: string;
  violation_type: string;
  complaint_details: string;
  date_of_incident: string;
  incident_time?: string;
  incident_location?: string;
  additional_remarks?: string;
  encoded_by?: string;
  date_filed: string;
  is_reviewed: number;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  investigation_status?: string;
  evidence_count: number;
  evidence_files: IncidentEvidence[];
  respondents: IncidentParticipant[];
  victims?: Array<IncidentParticipant & { role?: string }>;
  witnesses?: Array<IncidentParticipant & { witness_role?: string; contact_info?: string }>;
}

export interface DisciplinaryViolationItem {
  violation_id: number;
  violation_type: string;
  specific_violation?: string;
  sanction?: string;
  status: string;
  date_of_incident: string;
  created_at: string;
}

export interface DisciplinaryAlertItem {
  student_identifier: string;
  student_id?: number | null;
  student_number: string;
  student_name: string;
  department: string;
  year_level?: string;
  section?: string;
  gender?: string;
  contact_no?: string;
  infraction_count: number;
  latest_incident_date: string;
  latest_created_at: string;
  acknowledged_infraction_count: number;
  acknowledged_at?: string | null;
  acknowledged_by?: string | null;
  is_acknowledged: number;
  violations: DisciplinaryViolationItem[];
}

type CombinedNotificationItem =
  | { kind: "disciplinary"; data: DisciplinaryAlertItem; sortTime: number }
  | { kind: "incident"; data: IncidentReportItem; sortTime: number };

const formatFileSize = (bytes: number): string => {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
};

const formatRelativeTime = (isoString?: string): string => {
  if (!isoString) return "";
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHour = Math.floor(diffMin / 60);
    const diffDays = Math.floor(diffHour / 24);

    if (diffSec < 60) return "Just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHour < 24) return `${diffHour}h ago`;
    if (diffDays === 1) return "Yesterday";
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return isoString;
  }
};

const getDepartmentColor = (dept?: string) => {
  const d = (dept || "").toLowerCase();
  if (d.includes("elementary")) return { bg: "#fef3c7", text: "#92400e", border: "#fde68a", label: "Elementary" };
  if (d.includes("junior high")) return { bg: "#ccfbf1", text: "#115e59", border: "#99f6e4", label: "Junior High" };
  if (d.includes("senior high")) return { bg: "#dcfce7", text: "#166534", border: "#bbf7d0", label: "Senior High" };
  if (d.includes("college")) return { bg: "#e0e7ff", text: "#3730a3", border: "#c7d2fe", label: "College" };
  return { bg: "#f1f5f9", text: "#334155", border: "#e2e8f0", label: dept || "General" };
};

type DeptFilterKey = "elementary" | "junior_high" | "senior_high" | "college";

const normalizeDeptKey = (raw?: string | null): DeptFilterKey | null => {
  const value = String(raw || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!value) return null;
  if (value.includes("elementary") || value === "elem" || value === "elem dept" || value === "primary") {
    return "elementary";
  }
  if (value.includes("junior high") || value === "jhs" || value === "jh" || value === "jhs dept") {
    return "junior_high";
  }
  if (value.includes("senior high") || value === "shs" || value === "sh" || value === "shs dept") {
    return "senior_high";
  }
  if (value.includes("college") || value === "tertiary" || value === "higher education") {
    return "college";
  }
  return null;
};

const inferDeptKeyFromPath = (pathname: string): DeptFilterKey | null => {
  const p = pathname.toLowerCase();
  if (p.startsWith("/elem") || p.startsWith("/svelem") || p.startsWith("/complain_elem") || p.startsWith("/investigation_elem") || p === "/resolved_elem" || p === "/good_moral_elem" || p.startsWith("/handbook_elem") || p.startsWith("/profile_elem") || p.startsWith("/elementary_profile")) {
    return "elementary";
  }
  if (p.startsWith("/jh") || p.startsWith("/junior_high")) {
    return "junior_high";
  }
  if (p.startsWith("/sh") || p.startsWith("/senior_high")) {
    return "senior_high";
  }
  if (p.startsWith("/c_") || p.startsWith("/ccollege") || p.startsWith("/college_sv") || p.startsWith("/collegedash")) {
    return "college";
  }
  return null;
};

const readNotificationSessionScope = (pathname: string) => {
  if (typeof window === "undefined") {
    return {
      isSuperAdmin: false,
      assignedSubAdminDept: null as DeptFilterKey | null,
      userDepartment: "",
      username: "",
    };
  }
  const role = (sessionStorage.getItem("role") || "").trim().toLowerCase().replace(/[-\s]+/g, "_");
  const accountType = (sessionStorage.getItem("accountType") || "").trim().toLowerCase().replace(/[-\s]+/g, "_");
  const isSuperAdmin =
    accountType !== "sub_admin" &&
    ["admin", "superadmin", "super_admin", "administrator"].includes(role);
  const rawDepartment = (sessionStorage.getItem("department") || "").trim();
  const assignedSubAdminDept = isSuperAdmin
    ? null
    : normalizeDeptKey(rawDepartment) || normalizeDeptKey(role) || inferDeptKeyFromPath(pathname);
  const userDepartment = assignedSubAdminDept
    ? DEPT_FILTER_TO_QUERY[assignedSubAdminDept]
    : rawDepartment;
  const username = (sessionStorage.getItem("username") || sessionStorage.getItem("email") || "").trim();
  return { isSuperAdmin, assignedSubAdminDept, userDepartment, username };
};

const DEPT_FILTER_TO_QUERY: Record<string, string> = {
  elementary: "Elementary",
  junior_high: "Junior High School",
  senior_high: "Senior High School",
  college: "College",
};

const matchesDeptFilter = (department: string | undefined, selectedDeptFilter: string): boolean => {
  if (selectedDeptFilter === "all") return true;
  return normalizeDeptKey(department) === selectedDeptFilter;
};

const matchesIncidentDept = (item: IncidentReportItem, selectedDeptFilter: string): boolean => {
  if (selectedDeptFilter === "all") return true;
  if (matchesDeptFilter(item.department, selectedDeptFilter)) return true;
  if (item.respondents?.some((r) => matchesDeptFilter(r.department, selectedDeptFilter))) return true;
  if (item.victims?.some((v) => matchesDeptFilter(v.department, selectedDeptFilter))) return true;
  if (matchesDeptFilter(item.complainant_department, selectedDeptFilter)) return true;
  if (matchesDeptFilter(item.student_department, selectedDeptFilter)) return true;
  return false;
};

function fallbackRedirect(targetRoute: string) {
  if (window.location.protocol === "file:") {
    window.location.hash = `#${targetRoute}`;
  } else {
    window.location.href = targetRoute;
  }
}

export default function IncidentNotificationMenu() {
  const navigate = useNavigate();
  const location = useLocation();

  // Popover open/close animated states
  const [isOpen, setIsOpen] = useState(false);
  const isOpenRef = useRef(false);
  const hasLoadedRef = useRef(false);
  const [hasFullDataLoaded, setHasFullDataLoaded] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const closeTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  // Data states
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [unreadIncidentsCount, setUnreadIncidentsCount] = useState<number>(0);
  const [unreadDisciplinaryCount, setUnreadDisciplinaryCount] = useState<number>(0);

  const [incidents, setIncidents] = useState<IncidentReportItem[]>([]);
  const [disciplinaryAlerts, setDisciplinaryAlerts] = useState<DisciplinaryAlertItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isMarkingAll, setIsMarkingAll] = useState<boolean>(false);

  // Active modals & lightbox state
  const [selectedIncident, setSelectedIncident] = useState<IncidentReportItem | null>(null);
  const [selectedDisciplinary, setSelectedDisciplinary] = useState<DisciplinaryAlertItem | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const disciplinaryModal = useModalClosing(
    Boolean(selectedDisciplinary),
    () => setSelectedDisciplinary(null),
    true,
    180,
  );
  const incidentModal = useModalClosing(
    Boolean(selectedIncident),
    () => setSelectedIncident(null),
    !previewImage,
    180,
  );

  // Filter tabs
  const [categoryTab, setCategoryTab] = useState<"all" | "infractions" | "incidents">("all");
  const [categorySwitchDir, setCategorySwitchDir] = useState<"none" | "next" | "prev">("none");
  const [activeTab, setActiveTab] = useState<"pending" | "all" | "reviewed">("pending");
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>("all");
  const [priorityOnly, setPriorityOnly] = useState(false);

  const categoryOrder: Array<"all" | "infractions" | "incidents"> = ["all", "infractions", "incidents"];
  const statusOrder: Array<"pending" | "reviewed" | "all"> = ["pending", "reviewed", "all"];
  const handleCategoryChange = (nextTab: "all" | "infractions" | "incidents") => {
    if (nextTab === categoryTab) return;
    const prevIdx = categoryOrder.indexOf(categoryTab);
    const nextIdx = categoryOrder.indexOf(nextTab);
    setCategorySwitchDir(nextIdx >= prevIdx ? "next" : "prev");
    setCategoryTab(nextTab);
  };
  const handleStatusChange = (nextStatus: "pending" | "reviewed" | "all") => {
    if (nextStatus === activeTab) return;
    const prevIdx = statusOrder.indexOf(activeTab);
    const nextIdx = statusOrder.indexOf(nextStatus);
    setCategorySwitchDir(nextIdx >= prevIdx ? "next" : "prev");
    setActiveTab(nextStatus);
  };

  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [updatingStudentId, setUpdatingStudentId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  // Role & Department resolution (synchronized with active sessionStorage & route scope)
  const [identityVersion, setIdentityVersion] = useState(0);
  useEffect(() => {
    const bumpIdentity = () => setIdentityVersion((v) => v + 1);
    window.addEventListener("svms:identity-updated", bumpIdentity);
    window.addEventListener("storage", bumpIdentity);
    return () => {
      window.removeEventListener("svms:identity-updated", bumpIdentity);
      window.removeEventListener("storage", bumpIdentity);
    };
  }, []);

  const sessionScope = useMemo(() => {
    void identityVersion;
    return readNotificationSessionScope(location.pathname);
  }, [identityVersion, location.pathname]);

  const { isSuperAdmin, assignedSubAdminDept, userDepartment, username } = sessionScope;
  const scopeSignature = `${isSuperAdmin ? "admin" : "sub_admin"}|${assignedSubAdminDept || "all"}|${username}`;
  const prevScopeSignatureRef = useRef(scopeSignature);
  useEffect(() => {
    if (prevScopeSignatureRef.current !== scopeSignature) {
      prevScopeSignatureRef.current = scopeSignature;
      hasLoadedRef.current = false;
      setHasFullDataLoaded(false);
      setIncidents([]);
      setDisciplinaryAlerts([]);
      setUnreadCount(0);
      setUnreadIncidentsCount(0);
      setUnreadDisciplinaryCount(0);
      setSelectedIncident(null);
      setSelectedDisciplinary(null);
      setSelectedDeptFilter("all");
    }
  }, [scopeSignature]);

  // Popover animation controllers
  const openNotification = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    setIsClosing(false);
    setIsOpen(true);
  };

  const closeNotification = useCallback(() => {
    if (!isOpenRef.current || closeTimeoutRef.current !== null) return;
    setIsClosing(true);
    closeTimeoutRef.current = window.setTimeout(() => {
      setIsOpen(false);
      setIsClosing(false);
      closeTimeoutRef.current = null;
    }, 180);
  }, []);

  const toggleNotification = () => {
    if (isOpen && !isClosing) {
      closeNotification();
    } else {
      openNotification();
    }
  };

  const openModal = (incident: IncidentReportItem) => {
    setSelectedIncident(incident);
  };

  const openDisciplinaryModal = (alert: DisciplinaryAlertItem) => {
    setSelectedDisciplinary(alert);
  };

  const openLightbox = (url: string) => {
    setPreviewImage(url);
  };

  const closeLightbox = useCallback(() => {
    setPreviewImage(null);
  }, []);

  // Fetch notifications (summary counts only when bell menu is closed to minimize polling cost)
  const fetchNotifications = useCallback(async (silent?: boolean, summaryOnly?: boolean) => {
    if (!isSuperAdmin && !assignedSubAdminDept) {
      setIncidents([]);
      setDisciplinaryAlerts([]);
      setUnreadCount(0);
      setUnreadIncidentsCount(0);
      setUnreadDisciplinaryCount(0);
      setHasFullDataLoaded(false);
      return;
    }
    const resolvedSilent = silent ?? hasLoadedRef.current;
    if (!resolvedSilent) setIsLoading(true);
    try {
      const useSummary = summaryOnly ?? !isOpenRef.current;
      const params = new URLSearchParams();
      if (useSummary) params.set("summary", "1");
      if (!isSuperAdmin && assignedSubAdminDept) {
        params.set("department", DEPT_FILTER_TO_QUERY[assignedSubAdminDept]);
      }
      const queryStr = params.toString();
      const endpoint = queryStr ? `/api/notifications/incidents?${queryStr}` : "/api/notifications/incidents";
      const res = await fetch(endpoint, {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setUnreadCount(typeof data.unread_count === "number" ? data.unread_count : 0);
        setUnreadIncidentsCount(typeof data.unread_incidents_count === "number" ? data.unread_incidents_count : 0);
        setUnreadDisciplinaryCount(
          typeof data.unread_disciplinary_alerts_count === "number" ? data.unread_disciplinary_alerts_count : 0
        );
        if (!data.summary) {
          hasLoadedRef.current = true;
          setHasFullDataLoaded(true);
          setIncidents(Array.isArray(data.incidents) ? data.incidents : []);
          setDisciplinaryAlerts(Array.isArray(data.disciplinary_alerts) ? data.disciplinary_alerts : []);
        }
      }
    } catch (err) {
      console.warn("Failed to fetch notifications:", err);
    } finally {
      if (!resolvedSilent) setIsLoading(false);
    }
  }, [isSuperAdmin, assignedSubAdminDept]);

  useEffect(() => {
    if (!isOpen) return;
    const t = window.setTimeout(() => {
      void fetchNotifications(hasLoadedRef.current, false);
    }, 0);
    return () => window.clearTimeout(t);
  }, [isOpen, fetchNotifications]);

  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void fetchNotifications(false, !isOpenRef.current);
    }, 0);

    // Auto-poll every 25 seconds while tab is visible
    const interval = setInterval(() => {
      if (!document.hidden) void fetchNotifications(true);
    }, 25000);

    const handleWindowFocus = createVisibilityRefreshGuard(() => {
      void fetchNotifications(true);
    }, 5_000);
    const handleIncidentUpdated = () => {
      if (!document.hidden) void fetchNotifications(true);
    };
    const handleSchoolYearChanged = () => {
      void fetchNotifications(false, !isOpenRef.current);
    };
    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("visibilitychange", handleWindowFocus);
    window.addEventListener("svms_incident_updated", handleIncidentUpdated);
    window.addEventListener("svms-school-year-change", handleSchoolYearChanged);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel("svms-notifications");
        channel.onmessage = () => {
          void fetchNotifications(true, !isOpenRef.current);
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      window.clearTimeout(initTimer);
      clearInterval(interval);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("visibilitychange", handleWindowFocus);
      window.removeEventListener("svms_incident_updated", handleIncidentUpdated);
      window.removeEventListener("svms-school-year-change", handleSchoolYearChanged);
      channel?.close();
    };
  }, [fetchNotifications]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.(".svms-modal-backdrop, .incident-modal-backdrop, .incident-lightbox-backdrop, [data-svms-dd-portal]")) {
        return;
      }
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        closeNotification();
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, closeNotification]);

  // Handle escape key for lightbox or notification popover
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (previewImage) {
          closeLightbox();
        } else if (!selectedDisciplinary && !selectedIncident && isOpen) {
          closeNotification();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previewImage, selectedDisciplinary, selectedIncident, isOpen, closeLightbox, closeNotification]);

  // Clear timers on component unmount
  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    };
  }, []);

  // Toggle reviewed status for an incident
  const handleToggleReviewed = async (complaintId: number, currentReviewed: number, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setUpdatingId(complaintId);
    const nextVal = currentReviewed ? 0 : 1;

    try {
      const res = await fetch(`/api/notifications/incidents/${complaintId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_reviewed: nextVal }),
      });

      if (res.ok) {
        setIncidents((prev) =>
          prev.map((item) =>
            item.complaint_id === complaintId
              ? {
                ...item,
                is_reviewed: nextVal,
                reviewed_at: nextVal ? new Date().toISOString() : null,
                reviewed_by: nextVal ? sessionStorage.getItem("username") || "Staff" : null,
              }
              : item
          )
        );
        setUnreadIncidentsCount((prev) => Math.max(0, prev + (nextVal ? -1 : 1)));
        setUnreadCount((prev) => Math.max(0, prev + (nextVal ? -1 : 1)));

        if (selectedIncident && selectedIncident.complaint_id === complaintId) {
          setSelectedIncident({
            ...selectedIncident,
            is_reviewed: nextVal,
            reviewed_at: nextVal ? new Date().toISOString() : null,
            reviewed_by: nextVal ? sessionStorage.getItem("username") || "Staff" : null,
          });
        }

        window.dispatchEvent(new CustomEvent("svms_incident_updated"));
      }
    } catch (err) {
      console.error("Failed to update incident review status:", err);
    } finally {
      setUpdatingId(null);
    }
  };

  // Toggle acknowledge status for a disciplinary alert
  const handleToggleAcknowledgeDisciplinary = async (
    studentIdentifier: string,
    currentAcknowledged: number,
    e?: React.MouseEvent
  ) => {
    if (e) e.stopPropagation();
    setUpdatingStudentId(studentIdentifier);
    const nextVal = currentAcknowledged ? 0 : 1;

    try {
      const res = await fetch(
        `/api/notifications/disciplinary-alerts/${encodeURIComponent(studentIdentifier)}/acknowledge`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_acknowledged: nextVal }),
        }
      );

      if (res.ok) {
        setDisciplinaryAlerts((prev) =>
          prev.map((item) =>
            item.student_identifier === studentIdentifier
              ? {
                ...item,
                is_acknowledged: nextVal,
                acknowledged_at: nextVal ? new Date().toISOString() : null,
                acknowledged_by: nextVal ? sessionStorage.getItem("username") || "Staff" : null,
                acknowledged_infraction_count: nextVal ? item.infraction_count : 0,
              }
              : item
          )
        );

        setUnreadDisciplinaryCount((prev) => Math.max(0, prev + (nextVal ? -1 : 1)));
        setUnreadCount((prev) => Math.max(0, prev + (nextVal ? -1 : 1)));

        if (selectedDisciplinary && selectedDisciplinary.student_identifier === studentIdentifier) {
          setSelectedDisciplinary({
            ...selectedDisciplinary,
            is_acknowledged: nextVal,
            acknowledged_at: nextVal ? new Date().toISOString() : null,
            acknowledged_by: nextVal ? sessionStorage.getItem("username") || "Staff" : null,
            acknowledged_infraction_count: nextVal ? selectedDisciplinary.infraction_count : 0,
          });
        }

        window.dispatchEvent(new CustomEvent("svms_incident_updated"));
      }
    } catch (err) {
      console.error("Failed to toggle disciplinary acknowledgment:", err);
    } finally {
      setUpdatingStudentId(null);
    }
  };

  // Mark all currently scoped category items as read/acknowledged
  const handleMarkAllAsRead = async () => {
    if (isMarkingAll) return;
    if (!isSuperAdmin && !assignedSubAdminDept) return;
    setIsMarkingAll(true);
    const deptQueryValue = isSuperAdmin
      ? (selectedDeptFilter !== "all" ? DEPT_FILTER_TO_QUERY[selectedDeptFilter] : "")
      : (assignedSubAdminDept ? DEPT_FILTER_TO_QUERY[assignedSubAdminDept] : "");
    const deptQuerySuffix = deptQueryValue ? `?department=${encodeURIComponent(deptQueryValue)}` : "";
    const matchesCurrentScope = (dept?: string) =>
      isSuperAdmin
        ? (selectedDeptFilter === "all" || matchesDeptFilter(dept, selectedDeptFilter))
        : (Boolean(assignedSubAdminDept) && normalizeDeptKey(dept) === assignedSubAdminDept);
    const matchesCurrentIncidentScope = (item: IncidentReportItem) =>
      isSuperAdmin
        ? (selectedDeptFilter === "all" || matchesIncidentDept(item, selectedDeptFilter))
        : (Boolean(assignedSubAdminDept) && normalizeDeptKey(item.department) === assignedSubAdminDept);
    try {
      if (categoryTab === "infractions") {
        const res = await fetch(`/api/notifications/disciplinary-alerts/mark-all-read${deptQuerySuffix}`, {
          method: "POST",
        });
        if (res.ok) {
          setDisciplinaryAlerts((prev) =>
            prev.map((item) =>
              matchesCurrentScope(item.department)
                ? {
                  ...item,
                  is_acknowledged: 1,
                  acknowledged_infraction_count: item.infraction_count,
                  acknowledged_at: new Date().toISOString(),
                }
                : item
            )
          );
          if (!isSuperAdmin || !deptQueryValue) {
            setUnreadDisciplinaryCount(0);
            setUnreadCount(unreadIncidentsCount);
          } else {
            void fetchNotifications(true, !isOpenRef.current);
          }
        }
      } else if (categoryTab === "incidents") {
        const res = await fetch(`/api/notifications/incidents/mark-all-read${deptQuerySuffix}`, {
          method: "POST",
        });
        if (res.ok) {
          setIncidents((prev) =>
            prev.map((item) =>
              matchesCurrentIncidentScope(item)
                ? {
                  ...item,
                  is_reviewed: 1,
                  reviewed_at: new Date().toISOString(),
                }
                : item
            )
          );
          if (!isSuperAdmin || !deptQueryValue) {
            setUnreadIncidentsCount(0);
            setUnreadCount(unreadDisciplinaryCount);
          } else {
            void fetchNotifications(true, !isOpenRef.current);
          }
        }
      } else {
        await Promise.all([
          fetch(`/api/notifications/incidents/mark-all-read${deptQuerySuffix}`, { method: "POST" }),
          fetch(`/api/notifications/disciplinary-alerts/mark-all-read${deptQuerySuffix}`, { method: "POST" }),
        ]);
        setIncidents((prev) =>
          prev.map((item) =>
            matchesCurrentIncidentScope(item)
              ? { ...item, is_reviewed: 1, reviewed_at: new Date().toISOString() }
              : item
          )
        );
        setDisciplinaryAlerts((prev) =>
          prev.map((item) =>
            matchesCurrentScope(item.department)
              ? {
                ...item,
                is_acknowledged: 1,
                acknowledged_infraction_count: item.infraction_count,
                acknowledged_at: new Date().toISOString(),
              }
              : item
          )
        );
        if (!isSuperAdmin || !deptQueryValue) {
          setUnreadIncidentsCount(0);
          setUnreadDisciplinaryCount(0);
          setUnreadCount(0);
        } else {
          void fetchNotifications(true, !isOpenRef.current);
        }
      }
      window.dispatchEvent(new CustomEvent("svms_incident_updated"));
    } catch (err) {
      console.error("Failed to mark all as read:", err);
    } finally {
      setIsMarkingAll(false);
    }
  };

  // Department-scoped slices for accurate counts & lists
  const scopedIncidents = useMemo(() => {
    if (!isSuperAdmin) {
      if (!assignedSubAdminDept) return [];
      return incidents.filter((item) => normalizeDeptKey(item.department) === assignedSubAdminDept);
    }
    if (selectedDeptFilter === "all") return incidents;
    return incidents.filter((item) => matchesIncidentDept(item, selectedDeptFilter));
  }, [incidents, selectedDeptFilter, isSuperAdmin, assignedSubAdminDept]);

  const scopedDisciplinaryAlerts = useMemo(() => {
    if (!isSuperAdmin) {
      if (!assignedSubAdminDept) return [];
      return disciplinaryAlerts.filter((item) => normalizeDeptKey(item.department) === assignedSubAdminDept);
    }
    if (selectedDeptFilter === "all") return disciplinaryAlerts;
    return disciplinaryAlerts.filter((item) => matchesDeptFilter(item.department, selectedDeptFilter));
  }, [disciplinaryAlerts, selectedDeptFilter, isSuperAdmin, assignedSubAdminDept]);

  const scopedUnreadDisciplinary = useMemo(
    () => scopedDisciplinaryAlerts.filter((a) => !a.is_acknowledged).length,
    [scopedDisciplinaryAlerts]
  );

  const scopedUnreadIncidents = useMemo(
    () => scopedIncidents.filter((i) => !i.is_reviewed).length,
    [scopedIncidents]
  );

  const scopedUnreadTotal = scopedUnreadDisciplinary + scopedUnreadIncidents;
  const displayUnreadCount = hasFullDataLoaded ? scopedUnreadTotal : unreadCount;
  const displayUnreadIncidents = hasFullDataLoaded ? scopedUnreadIncidents : unreadIncidentsCount;
  const displayUnreadDisciplinary = hasFullDataLoaded ? scopedUnreadDisciplinary : unreadDisciplinaryCount;

  // Filtered by status tab
  const filteredIncidents = useMemo(() => {
    return scopedIncidents.filter((item) => {
      if (activeTab === "pending" && item.is_reviewed === 1) return false;
      if (activeTab === "reviewed" && item.is_reviewed !== 1) return false;
      return true;
    });
  }, [scopedIncidents, activeTab]);

  const filteredDisciplinaryAlerts = useMemo(() => {
    return scopedDisciplinaryAlerts.filter((item) => {
      if (activeTab === "pending" && item.is_acknowledged === 1) return false;
      if (activeTab === "reviewed" && item.is_acknowledged !== 1) return false;
      return true;
    });
  }, [scopedDisciplinaryAlerts, activeTab]);

  // Combined notifications in chronological order
  const combinedItems: CombinedNotificationItem[] = useMemo(() => {
    const list: CombinedNotificationItem[] = [];

    if (categoryTab === "all" || categoryTab === "infractions") {
      filteredDisciplinaryAlerts.forEach((alert) => {
        const d = new Date(alert.latest_created_at || alert.latest_incident_date || 0);
        list.push({ kind: "disciplinary", data: alert, sortTime: isNaN(d.getTime()) ? 0 : d.getTime() });
      });
    }

    if (categoryTab === "all" || categoryTab === "incidents") {
      filteredIncidents.forEach((inc) => {
        if (priorityOnly) {
          const tier = classifyCaseOffense(inc.violation_type, inc.complaint_details, inc.case_reference_no);
          if (tier.code !== "GO") return;
        }
        const d = new Date(inc.date_filed || 0);
        list.push({ kind: "incident", data: inc, sortTime: isNaN(d.getTime()) ? 0 : d.getTime() });
      });
    }

    list.sort((a, b) => b.sortTime - a.sortTime);
    return list;
  }, [filteredDisciplinaryAlerts, filteredIncidents, categoryTab, priorityOnly]);

  // Accurate tab counts for the selected category & department
  const statusCounts = useMemo(() => {
    if (categoryTab === "infractions") {
      const pending = scopedDisciplinaryAlerts.filter((a) => !a.is_acknowledged).length;
      const total = scopedDisciplinaryAlerts.length;
      return { pending, all: total, reviewed: total - pending };
    }
    if (categoryTab === "incidents") {
      const pending = scopedIncidents.filter((i) => !i.is_reviewed).length;
      const total = scopedIncidents.length;
      return { pending, all: total, reviewed: total - pending };
    }
    const pending = scopedUnreadTotal;
    const total = scopedDisciplinaryAlerts.length + scopedIncidents.length;
    return { pending, all: total, reviewed: total - pending };
  }, [categoryTab, scopedDisciplinaryAlerts, scopedIncidents, scopedUnreadTotal]);

  // Route resolvers
  const getComplaintsRoute = (dept?: string) => {
    if (isSuperAdmin) return "/complain";
    const resolvedKey = assignedSubAdminDept || normalizeDeptKey(userDepartment || dept);
    if (resolvedKey === "elementary") return "/complain_elem";
    if (resolvedKey === "junior_high") return "/jh_complain";
    if (resolvedKey === "senior_high") return "/sh_complain";
    if (resolvedKey === "college") return "/c_complain";
    return "/complain";
  };

  const getViolationsRoute = (dept?: string) => {
    const resolvedKey = isSuperAdmin
      ? normalizeDeptKey(dept)
      : (assignedSubAdminDept || normalizeDeptKey(userDepartment || dept));
    if (resolvedKey === "elementary") return "/svelem";
    if (resolvedKey === "junior_high") return "/jh_sv";
    if (resolvedKey === "senior_high") return "/sh_sv";
    if (resolvedKey === "college") return "/c_sv";
    return "/sv";
  };

  const navigateToComplaints = (dept?: string) => {
    closeNotification();
    setSelectedIncident(null);
    const targetRoute = getComplaintsRoute(dept);
    try {
      navigate(targetRoute);
    } catch {
      fallbackRedirect(targetRoute);
    }
  };

  const navigateToViolations = (dept?: string) => {
    closeNotification();
    setSelectedDisciplinary(null);
    const targetRoute = getViolationsRoute(dept);
    try {
      navigate(targetRoute);
    } catch {
      fallbackRedirect(targetRoute);
    }
  };

  const resetFilters = () => {
    setCategorySwitchDir("prev");
    setCategoryTab("all");
    setActiveTab("all");
    setSelectedDeptFilter("all");
  };

  const hasActiveFilters =
    activeTab !== "all" || categoryTab !== "all" || (isSuperAdmin && selectedDeptFilter !== "all");

  return (
    <div className="incident-notify" ref={containerRef}>
      {/* Bell Trigger Button */}
      <button
        type="button"
        className={`incident-notify__btn ${isOpen ? "is-active" : ""}`}
        onClick={toggleNotification}
        aria-label={`Notifications & Alerts${displayUnreadCount > 0 ? ` (${displayUnreadCount} unread)` : ""}`}
        aria-expanded={isOpen}
        title={`Notifications & Alerts${displayUnreadCount > 0
          ? ` (${displayUnreadCount} unread: ${displayUnreadDisciplinary} disciplinary, ${displayUnreadIncidents} incidents)`
          : ""
          }`}
      >
        <Bell size={18} strokeWidth={2.15} className="incident-notify__bell-icon" />
        {displayUnreadCount > 0 && (
          <span className="incident-notify__badge" aria-hidden="true">
            {displayUnreadCount > 99 ? "99+" : displayUnreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Popover Panel */}
      {(isOpen || isClosing) && (
        <div
          className={`incident-notify__popover ${isClosing ? "is-leaving" : "is-entering"}`}
          role="dialog"
          aria-label="Administrative Notifications & Alerts"
        >
          {/* Quiet Editorial Inbox Header */}
          <div className="incident-notify__header">
            <div className="incident-notify__header-top">
              <div className="incident-notify__brand-title-row">
                <span className="incident-notify__header-title">Notifications</span>
                <span className={`incident-notify__count-summary${displayUnreadCount > 0 ? " is-unread" : ""}`}>
                  {displayUnreadCount > 0 ? `${displayUnreadCount} unread` : "All caught up"}
                </span>
              </div>

              <div className="incident-notify__header-actions">
                {displayUnreadCount > 0 && (
                  <button
                    type="button"
                    className="incident-notify__mark-btn"
                    onClick={handleMarkAllAsRead}
                    disabled={isMarkingAll}
                    title="Mark current category notifications as read"
                  >
                    <CheckCheck size={13} />
                    <span>{isMarkingAll ? "Marking…" : "Mark all read"}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="incident-notify__icon-btn"
                  onClick={() => fetchNotifications()}
                  title="Refresh notifications"
                  aria-label="Refresh notifications"
                  disabled={isLoading}
                >
                  <RefreshCw size={14} className={isLoading ? "incident-notify__spin" : ""} />
                </button>
                <button
                  type="button"
                  className="incident-notify__icon-btn"
                  onClick={closeNotification}
                  title="Close panel"
                  aria-label="Close notifications panel"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            {/* Category Underline Tabs */}
            <div className="incident-notify__category-tabs" role="tablist" aria-label="Notification Categories">
              <button
                type="button"
                role="tab"
                aria-selected={categoryTab === "all"}
                className={`incident-notify__cat-btn ${categoryTab === "all" ? "is-active" : ""}`}
                onClick={() => handleCategoryChange("all")}
              >
                <span>All</span>
                {scopedUnreadTotal > 0 && <span className="incident-notify__cat-count">{scopedUnreadTotal}</span>}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={categoryTab === "infractions"}
                className={`incident-notify__cat-btn is-disciplinary ${categoryTab === "infractions" ? "is-active" : ""}`}
                onClick={() => handleCategoryChange("infractions")}
              >
                <span>3+ Infractions</span>
                {scopedUnreadDisciplinary > 0 && (
                  <span className="incident-notify__cat-count is-warn">{scopedUnreadDisciplinary}</span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={categoryTab === "incidents"}
                className={`incident-notify__cat-btn is-incident ${categoryTab === "incidents" ? "is-active" : ""}`}
                onClick={() => handleCategoryChange("incidents")}
              >
                <span>Incidents</span>
                {scopedUnreadIncidents > 0 && (
                  <span className="incident-notify__cat-count is-green">{scopedUnreadIncidents}</span>
                )}
              </button>
            </div>

            {/* Clean Inline Utility Bar */}
            <div className="incident-notify__toolbar" style={{ flexWrap: "wrap" }}>
              <div className="incident-notify__status-pills" role="tablist" aria-label="Review Status Filter">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "pending"}
                  className={`incident-notify__status-pill ${activeTab === "pending" ? "is-active" : ""}`}
                  onClick={() => handleStatusChange("pending")}
                >
                  <span>Pending ({statusCounts.pending})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "reviewed"}
                  className={`incident-notify__status-pill ${activeTab === "reviewed" ? "is-active" : ""}`}
                  onClick={() => handleStatusChange("reviewed")}
                >
                  <span>Reviewed ({statusCounts.reviewed})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "all"}
                  className={`incident-notify__status-pill ${activeTab === "all" ? "is-active" : ""}`}
                  onClick={() => handleStatusChange("all")}
                >
                  <span>All ({statusCounts.all})</span>
                </button>
              </div>

              <button
                type="button"
                className={`incident-notify__mark-btn${priorityOnly ? " is-priority-active" : ""}`}
                aria-pressed={priorityOnly}
                onClick={() => setPriorityOnly((p) => !p)}
                title="Show only Grave Offense (GO) incidents and 3+ Infraction alerts"
              >
                <ShieldAlert size={12} />
                <span>Priority</span>
              </button>

              {isSuperAdmin ? (
                <div className="incident-notify__dept-select-wrap">
                  <UnifiedSelect
                    compact
                    align="right"
                    className="incident-notify__dept-select"
                    aria-label="Filter by department"
                    value={selectedDeptFilter}
                    onChange={(e) => setSelectedDeptFilter(e.target.value)}
                  >
                    <option value="all">All Depts</option>
                    <option value="senior_high">Senior High</option>
                    <option value="college">College</option>
                    <option value="junior_high">Junior High</option>
                    <option value="elementary">Elementary</option>
                  </UnifiedSelect>
                </div>
              ) : (
                <span className="incident-notify__dept-badge" title="Assigned Department">
                  {getDepartmentColor(userDepartment).label}
                </span>
              )}
            </div>
          </div>

          {/* Scrollable Notifications Feed */}
          <div className="incident-notify__list">
            <div
              key={`${categoryTab}-${activeTab}-${selectedDeptFilter}`}
              className={`incident-notify__feed-stage is-dir-${categorySwitchDir}`}
            >
              {isLoading && combinedItems.length === 0 ? (
                <div className="incident-notify__skeleton-list" aria-busy="true" aria-label="Loading notifications">
                  {[0, 1, 2].map((idx) => (
                    <div key={idx} className="incident-notify__skeleton-card">
                      <div className="incident-notify__skeleton-avatar" />
                      <div className="incident-notify__skeleton-lines">
                        <div className="incident-notify__skeleton-line is-lg" />
                        <div className="incident-notify__skeleton-line is-md" />
                        <div className="incident-notify__skeleton-line is-sm" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : combinedItems.length === 0 ? (
                <div className="incident-notify__empty">
                  <div className="incident-notify__empty-icon-wrap">
                    <ShieldCheck size={26} strokeWidth={1.9} />
                  </div>
                  <p className="incident-notify__empty-title">
                    {activeTab === "pending" ? "No pending items to review" : "No matching notifications"}
                  </p>
                  <p className="incident-notify__empty-sub">
                    {categoryTab === "infractions"
                      ? "No students currently trigger the 3+ infractions alert under these filters."
                      : categoryTab === "incidents"
                        ? "No incident submissions match the selected status and department."
                        : "You're up to date across threshold alerts and incident reports."}
                  </p>
                  {hasActiveFilters && statusCounts.all > 0 && (
                    <button type="button" className="incident-notify__empty-reset" onClick={resetFilters}>
                      <RotateCcw size={12} />
                      <span>View all records</span>
                    </button>
                  )}
                </div>
              ) : (
                combinedItems.map((entry) => {
                  if (entry.kind === "disciplinary") {
                    const alert = entry.data;
                    const deptColor = getDepartmentColor(alert.department);
                    const isUnacknowledged = !alert.is_acknowledged;
                    const isBusy = updatingStudentId === alert.student_identifier;

                    return (
                      <article
                        key={`alert-${alert.student_identifier}`}
                        className={`incident-notify__card is-disciplinary ${isUnacknowledged ? "is-unread" : "is-read"}`}
                        onClick={() => openDisciplinaryModal(alert)}
                      >
                        {/* Left Visual Anchor */}
                        <div className="incident-notify__card-icon is-warn" aria-hidden="true">
                          <AlertTriangle size={16} strokeWidth={2.2} />
                        </div>

                        {/* Card Body */}
                        <div className="incident-notify__card-body">
                          <div className="incident-notify__card-head">
                            <div className="incident-notify__card-title-group">
                              <h4 className="incident-notify__card-title">{alert.student_name}</h4>
                              <span className="incident-notify__severity-tag is-warn">
                                {alert.infraction_count} Infractions
                              </span>
                            </div>
                            <div className="incident-notify__card-time-group">
                              <span className="incident-notify__card-time">
                                {formatRelativeTime(alert.latest_created_at || alert.latest_incident_date)}
                              </span>
                              {isUnacknowledged && (
                                <span className="incident-notify__unread-dot is-warn" title="Unacknowledged" />
                              )}
                            </div>
                          </div>

                          <div className="incident-notify__inline-meta">
                            <span>{deptColor.label}</span>
                            {alert.student_number && <span>· {alert.student_number}</span>}
                            {(alert.year_level || alert.section) && (
                              <span>· {[alert.year_level, alert.section].filter(Boolean).join(" ")}</span>
                            )}
                          </div>

                          <p className="incident-notify__card-desc">
                            {alert.violations && alert.violations.length > 0
                              ? `Recent: ${alert.violations.slice(0, 2).map((v) => v.violation_type).join(", ")}${alert.violations.length > 2 ? ` (+${alert.violations.length - 2} more)` : ""}`
                              : `${alert.infraction_count} recorded infractions — counseling review advised.`}
                          </p>

                          <div className="incident-notify__card-actions" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="incident-notify__inspect-link is-warn"
                              onClick={() => openDisciplinaryModal(alert)}
                            >
                              <span>Inspect Record</span>
                              <ChevronRight size={13} />
                            </button>

                            <button
                              type="button"
                              className={`incident-notify__ack-btn ${isUnacknowledged ? "is-unread" : "is-reviewed"}`}
                              onClick={(e) =>
                                handleToggleAcknowledgeDisciplinary(
                                  alert.student_identifier,
                                  alert.is_acknowledged,
                                  e
                                )
                              }
                              disabled={isBusy}
                              title={isUnacknowledged ? "Acknowledge alert" : "Reopen as pending"}
                            >
                              {isUnacknowledged ? <Check size={12} /> : <CheckCheck size={12} />}
                              <span>{isBusy ? "Saving…" : isUnacknowledged ? "Acknowledge" : "Acknowledged"}</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  }

                  // Incident Report Card
                  const incident = entry.data;
                  const matchedRespDept =
                    isSuperAdmin && selectedDeptFilter !== "all"
                      ? incident.respondents?.find((r) => matchesDeptFilter(r.department, selectedDeptFilter))?.department
                      : undefined;
                  const deptColor = getDepartmentColor(matchedRespDept || incident.department);
                  const offenseTheme = classifyCaseOffense(
                    incident.violation_type,
                    incident.complaint_details,
                    incident.case_reference_no
                  );
                  const formattedCaseRef = formatCaseReference(
                    incident.complaint_id,
                    incident.violation_type,
                    incident.complaint_details,
                    incident.case_reference_no
                  );
                  const isUnread = !incident.is_reviewed;
                  const isBusy = updatingId === incident.complaint_id;

                  return (
                    <article
                      key={`incident-${incident.complaint_id}`}
                      className={`incident-notify__card is-incident ${isUnread ? "is-unread" : "is-read"}`}
                      onClick={() => openModal(incident)}
                    >
                      {/* Left Visual Anchor */}
                      <div
                        className="incident-notify__card-icon"
                        style={{
                          backgroundColor: offenseTheme.ui.bg,
                          color: offenseTheme.ui.text,
                          borderColor: offenseTheme.ui.border,
                        }}
                        aria-hidden="true"
                      >
                        <FileText size={16} strokeWidth={2.1} />
                      </div>

                      {/* Card Body */}
                      <div className="incident-notify__card-body">
                        <div className="incident-notify__card-head">
                          <div className="incident-notify__card-title-group">
                            <h4 className="incident-notify__card-title">
                              {incident.violation_type || "Incident Report"}
                            </h4>
                            <span
                              className="incident-notify__case-chip"
                              title={offenseTheme.label}
                              style={{
                                color: offenseTheme.ui.text,
                                backgroundColor: offenseTheme.ui.bg,
                                borderColor: offenseTheme.ui.border,
                              }}
                            >
                              {formattedCaseRef}
                            </span>
                          </div>
                          <div className="incident-notify__card-time-group">
                            <span className="incident-notify__card-time">
                              {formatRelativeTime(incident.date_filed)}
                            </span>
                            {isUnread && <span className="incident-notify__unread-dot" title="Unreviewed" />}
                          </div>
                        </div>

                        <div className="incident-notify__inline-meta">
                          <span>{deptColor.label}</span>
                          <span>· By {incident.complainant_name || "Anonymous"}</span>
                          {incident.incident_location && <span>· {incident.incident_location}</span>}
                          {incident.evidence_count > 0 && <span>· {incident.evidence_count} file(s)</span>}
                        </div>

                        <p className="incident-notify__card-desc is-clamped">
                          {incident.complaint_details || "No narrative details provided."}
                        </p>

                        <div className="incident-notify__card-actions" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="incident-notify__inspect-link"
                            onClick={() => openModal(incident)}
                          >
                            <span>Review Report</span>
                            <ChevronRight size={13} />
                          </button>

                          <button
                            type="button"
                            className={`incident-notify__ack-btn ${isUnread ? "is-unread" : "is-reviewed"}`}
                            onClick={(e) => handleToggleReviewed(incident.complaint_id, incident.is_reviewed, e)}
                            disabled={isBusy}
                            title={isUnread ? "Mark as reviewed" : "Reopen as pending"}
                          >
                            {isUnread ? <Check size={12} /> : <CheckCheck size={12} />}
                            <span>{isBusy ? "Saving…" : isUnread ? "Mark Reviewed" : "Reviewed"}</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </div>

          {/* Popover Footer */}
          <div className="incident-notify__footer">
            <span className="incident-notify__footer-count">
              Showing {combinedItems.length} {combinedItems.length === 1 ? "item" : "items"}
            </span>
            {categoryTab === "infractions" ? (
              <button
                type="button"
                className="incident-notify__open-module-btn"
                onClick={() => navigateToViolations()}
              >
                <span>Student Violations</span>
                <ArrowRight size={13} />
              </button>
            ) : (
              <button
                type="button"
                className="incident-notify__open-module-btn"
                onClick={() => navigateToComplaints()}
              >
                <span>Complaints Module</span>
                <ArrowRight size={13} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* DISCIPLINARY 3+ INFRACTIONS REVIEW MODAL */}
      <UnifiedModal
        open={Boolean(selectedDisciplinary)}
        onClose={disciplinaryModal.requestClose}
        isClosing={disciplinaryModal.isClosing}
        size="lg"
        tone="warning"
        eyebrow="Habitual Infraction Alert"
        icon={<AlertTriangle size={18} strokeWidth={2} />}
        title={
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span>Disciplinary Infractions Review</span>
            {selectedDisciplinary && (
              <span className="incident-notify__severity-tag is-warn">
                {selectedDisciplinary.infraction_count} Infractions
              </span>
            )}
          </span>
        }
        subtitle="Student Disciplinary Profile · Repeated Offense Monitoring"
        headerRight={
          selectedDisciplinary ? (
            <span
              className="incident-modal-dept-pill"
              style={{
                backgroundColor: getDepartmentColor(selectedDisciplinary.department).bg,
                color: getDepartmentColor(selectedDisciplinary.department).text,
                borderColor: getDepartmentColor(selectedDisciplinary.department).border,
              }}
            >
              {getDepartmentColor(selectedDisciplinary.department).label}
            </span>
          ) : undefined
        }
        footer={
          selectedDisciplinary ? (
            <>
              <button
                type="button"
                className="incident-modal-cancel-btn"
                onClick={disciplinaryModal.requestClose}
              >
                Close
              </button>
              <button
                type="button"
                className="incident-modal-primary-btn is-warn"
                onClick={() => navigateToViolations(selectedDisciplinary.department)}
              >
                <span>Go to Student Violations Module</span>
                <ArrowRight size={15} />
              </button>
            </>
          ) : undefined
        }
      >
        {selectedDisciplinary && (
          <div className="incident-modal-body-stack">
            {/* Alert Status Banner */}
            <div
              className={`incident-modal-status-banner ${selectedDisciplinary.is_acknowledged ? "is-reviewed" : "is-pending is-disciplinary-alert"
                }`}
            >
              <div className="incident-modal-status-info">
                {selectedDisciplinary.is_acknowledged ? (
                  <>
                    <CheckCheck size={20} className="text-emerald-700" />
                    <div>
                      <strong>Notice Acknowledged</strong>
                      <p className="text-xs text-emerald-800">
                        Acknowledged by {selectedDisciplinary.acknowledged_by || "Administrator"} on{" "}
                        {selectedDisciplinary.acknowledged_at
                          ? new Date(selectedDisciplinary.acknowledged_at).toLocaleString()
                          : "record"}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <AlertTriangle size={20} className="text-amber-700 flex-shrink-0" />
                    <div>
                      <strong>Disciplinary Threshold Exceeded (3+ Infractions)</strong>
                      <p className="text-xs text-amber-900 font-medium">
                        This student has accumulated {selectedDisciplinary.infraction_count} recorded infractions.
                        Guidance intervention, formal counseling, or a parent/guardian conference is strongly advised.
                      </p>
                    </div>
                  </>
                )}
              </div>

              <button
                type="button"
                className={`incident-modal-status-action-btn ${selectedDisciplinary.is_acknowledged ? "is-revert" : "is-confirm is-warn"
                  }`}
                onClick={(e) =>
                  handleToggleAcknowledgeDisciplinary(
                    selectedDisciplinary.student_identifier,
                    selectedDisciplinary.is_acknowledged,
                    e
                  )
                }
                disabled={updatingStudentId === selectedDisciplinary.student_identifier}
              >
                {selectedDisciplinary.is_acknowledged ? "Mark as Pending" : "Acknowledge Alert"}
              </button>
            </div>

            {/* Student Demographics Card */}
            <div className="incident-modal-section">
              <h3 className="incident-modal-section-title">
                <User size={16} />
                <span>Student Information</span>
              </h3>
              <div className="incident-modal-grid-3">
                <div className="incident-modal-field">
                  <span className="incident-modal-label">Student Name</span>
                  <span className="incident-modal-value font-bold text-slate-900">
                    {selectedDisciplinary.student_name}
                  </span>
                </div>
                <div className="incident-modal-field">
                  <span className="incident-modal-label">Student ID / Number</span>
                  <span className="incident-modal-value font-mono">
                    {selectedDisciplinary.student_number || "Unspecified"}
                  </span>
                </div>
                <div className="incident-modal-field">
                  <span className="incident-modal-label">Department</span>
                  <span className="incident-modal-value">{selectedDisciplinary.department}</span>
                </div>
                {selectedDisciplinary.year_level && (
                  <div className="incident-modal-field">
                    <span className="incident-modal-label">Year Level & Section</span>
                    <span className="incident-modal-value">
                      {selectedDisciplinary.year_level}{" "}
                      {selectedDisciplinary.section ? `(${selectedDisciplinary.section})` : ""}
                    </span>
                  </div>
                )}
                {selectedDisciplinary.gender && (
                  <div className="incident-modal-field">
                    <span className="incident-modal-label">Gender</span>
                    <span className="incident-modal-value">{selectedDisciplinary.gender}</span>
                  </div>
                )}
                {selectedDisciplinary.contact_no && (
                  <div className="incident-modal-field">
                    <span className="incident-modal-label">Contact Number</span>
                    <span className="incident-modal-value font-mono">{selectedDisciplinary.contact_no}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Recorded Violations Breakdown */}
            <div className="incident-modal-section">
              <h3 className="incident-modal-section-title">
                <History size={16} />
                <span>Chronological Violation History ({selectedDisciplinary.violations?.length || 0})</span>
              </h3>

              {selectedDisciplinary.violations && selectedDisciplinary.violations.length > 0 ? (
                <div className="incident-disciplinary-timeline">
                  {selectedDisciplinary.violations.map((v, i) => (
                    <div key={v.violation_id || i} className="incident-disciplinary-timeline-item">
                      <div className="incident-disciplinary-timeline-marker">
                        <span>{i + 1}</span>
                      </div>
                      <div className="incident-disciplinary-timeline-content">
                        <div className="incident-disciplinary-timeline-header">
                          <span className="incident-disciplinary-timeline-type">{v.violation_type}</span>
                          <span className="incident-disciplinary-timeline-date">
                            <Calendar size={11} className="inline mr-1" />
                            {v.date_of_incident || "Date unrecorded"}
                          </span>
                        </div>

                        {v.specific_violation && (
                          <p className="incident-disciplinary-timeline-desc">
                            <strong>Details:</strong> {v.specific_violation}
                          </p>
                        )}

                        <div className="incident-disciplinary-timeline-meta">
                          {v.sanction && (
                            <span className="incident-disciplinary-sanction-pill">
                              <strong>Sanction:</strong> {v.sanction}
                            </span>
                          )}
                          <span
                            className={`incident-disciplinary-status-pill ${v.status === "Resolved" ? "is-resolved" : "is-pending"
                              }`}
                          >
                            Status: {v.status || "Pending"}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 italic p-3 text-center">
                  No individual violation records attached.
                </p>
              )}
            </div>
          </div>
        )}
      </UnifiedModal>

      {/* DETAILED INCIDENT REVIEW MODAL */}
      <UnifiedModal
        open={Boolean(selectedIncident)}
        onClose={incidentModal.requestClose}
        isClosing={incidentModal.isClosing}
        closeOnEscape={false}
        size="lg"
        tone="emerald"
        eyebrow="Incident Submission"
        icon={<FileText size={18} strokeWidth={2} />}
        title={
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span>Incident Report Review</span>
            {selectedIncident && (() => {
              const modalOffenseTheme = classifyCaseOffense(
                selectedIncident.violation_type,
                selectedIncident.complaint_details,
                selectedIncident.case_reference_no
              );
              const modalCaseRef = formatCaseReference(
                selectedIncident.complaint_id,
                selectedIncident.violation_type,
                selectedIncident.complaint_details,
                selectedIncident.case_reference_no
              );
              return (
                <span
                  className="incident-modal-case-no"
                  title={modalOffenseTheme.label}
                  style={{
                    color: modalOffenseTheme.ui.text,
                    backgroundColor: modalOffenseTheme.ui.bg,
                    borderColor: modalOffenseTheme.ui.border,
                  }}
                >
                  {modalCaseRef} • {modalOffenseTheme.shortLabel}
                </span>
              );
            })()}
          </span>
        }
        subtitle={
          selectedIncident
            ? `Filed on ${new Date(selectedIncident.date_filed).toLocaleString()}`
            : undefined
        }
        headerRight={
          selectedIncident ? (
            <span
              className="incident-modal-dept-pill"
              style={{
                backgroundColor: getDepartmentColor(selectedIncident.department).bg,
                color: getDepartmentColor(selectedIncident.department).text,
                borderColor: getDepartmentColor(selectedIncident.department).border,
              }}
            >
              {getDepartmentColor(selectedIncident.department).label}
            </span>
          ) : undefined
        }
        footer={
          selectedIncident ? (
            <>
              <button
                type="button"
                className="incident-modal-cancel-btn"
                onClick={incidentModal.requestClose}
              >
                Close
              </button>
              <button
                type="button"
                className="incident-modal-primary-btn"
                onClick={() => navigateToComplaints(selectedIncident.department)}
              >
                <span>Proceed to Investigation Workflow</span>
                <ArrowRight size={15} />
              </button>
            </>
          ) : undefined
        }
      >
        {selectedIncident && (
          <div className="incident-modal-body-stack">
            {/* Review Status Banner */}
            <div
              className={`incident-modal-status-banner ${selectedIncident.is_reviewed ? "is-reviewed" : "is-pending"
                }`}
            >
              <div className="incident-modal-status-info">
                {selectedIncident.is_reviewed ? (
                  <>
                    <CheckCheck size={18} className="text-emerald-700" />
                    <div>
                      <strong>Report Reviewed</strong>
                      <p className="text-xs text-emerald-800">
                        Acknowledged by {selectedIncident.reviewed_by || "Administrator"} on{" "}
                        {selectedIncident.reviewed_at
                          ? new Date(selectedIncident.reviewed_at).toLocaleString()
                          : "record"}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <AlertCircle size={18} className="text-amber-700" />
                    <div>
                      <strong>Pending Administrative Review</strong>
                      <p className="text-xs text-amber-800">
                        This submission has not yet been processed into a formal investigation.
                      </p>
                    </div>
                  </>
                )}
              </div>

              <button
                type="button"
                className={`incident-modal-status-action-btn ${selectedIncident.is_reviewed ? "is-revert" : "is-confirm"
                  }`}
                onClick={(e) => handleToggleReviewed(selectedIncident.complaint_id, selectedIncident.is_reviewed, e)}
                disabled={updatingId === selectedIncident.complaint_id}
              >
                {selectedIncident.is_reviewed ? "Mark as Pending" : "Acknowledge / Mark as Reviewed"}
              </button>
            </div>

            {/* Informant / Complainant Card */}
            <div className="incident-modal-section">
              <h3 className="incident-modal-section-title">
                <User size={16} />
                <span>Informant / Complainant Details</span>
              </h3>
              <div className="incident-modal-grid-2">
                <div className="incident-modal-field">
                  <span className="incident-modal-label">Full Name</span>
                  <span className="incident-modal-value">
                    {selectedIncident.complainant_name || "Anonymous Informant"}
                  </span>
                </div>
                <div className="incident-modal-field">
                  <span className="incident-modal-label">Role & Affiliation</span>
                  <span className="incident-modal-value">
                    {selectedIncident.complainant_role || "Informant"} •{" "}
                    {selectedIncident.relationship || "Direct Participant"}
                  </span>
                </div>
                {selectedIncident.complainant_student_number && (
                  <div className="incident-modal-field">
                    <span className="incident-modal-label">Student ID / Number</span>
                    <span className="incident-modal-value font-mono">
                      {selectedIncident.complainant_student_number}
                    </span>
                  </div>
                )}
                {selectedIncident.complainant_department && (
                  <div className="incident-modal-field">
                    <span className="incident-modal-label">Department & Section</span>
                    <span className="incident-modal-value">
                      {selectedIncident.complainant_department}{" "}
                      {selectedIncident.complainant_section ? `(${selectedIncident.complainant_section})` : ""}
                    </span>
                  </div>
                )}
                {selectedIncident.complainant_contact && (
                  <div className="incident-modal-field">
                    <span className="incident-modal-label">Contact Number</span>
                    <span className="incident-modal-value font-mono">
                      {selectedIncident.complainant_contact}
                    </span>
                  </div>
                )}
                {selectedIncident.complainant_email && (
                  <div className="incident-modal-field">
                    <span className="incident-modal-label">Email Address</span>
                    <span className="incident-modal-value">{selectedIncident.complainant_email}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Incident Details Card */}
            <div className="incident-modal-section">
              <h3 className="incident-modal-section-title">
                <AlertCircle size={16} />
                <span>Incident Specifics & Violation Nature</span>
              </h3>
              <div className="incident-modal-grid-3">
                <div className="incident-modal-field">
                  <span className="incident-modal-label">Violation Category</span>
                  <span className="incident-modal-value font-semibold text-emerald-900">
                    {selectedIncident.violation_type || "Unspecified"}
                  </span>
                </div>
                <div className="incident-modal-field">
                  <span className="incident-modal-label">Date & Time of Incident</span>
                  <span className="incident-modal-value">
                    <Calendar size={13} className="inline mr-1 text-slate-500" />
                    {selectedIncident.date_of_incident || "Not specified"}
                    {selectedIncident.incident_time ? ` at ${selectedIncident.incident_time}` : ""}
                  </span>
                </div>
                <div className="incident-modal-field">
                  <span className="incident-modal-label">Incident Location</span>
                  <span className="incident-modal-value">
                    <MapPin size={13} className="inline mr-1 text-slate-500" />
                    {selectedIncident.incident_location || "Campus Premises"}
                  </span>
                </div>
              </div>

              {/* Narrative Statement */}
              <div className="incident-modal-field mt-3">
                <span className="incident-modal-label">Informant Narrative / Statement of Incident</span>
                <div className="incident-modal-narrative-box">
                  <p>{selectedIncident.complaint_details}</p>
                </div>
              </div>

              {selectedIncident.additional_remarks && (
                <div className="incident-modal-field mt-2">
                  <span className="incident-modal-label">Additional Remarks / Disclosures</span>
                  <p className="incident-modal-remarks">{selectedIncident.additional_remarks}</p>
                </div>
              )}
            </div>

            {/* Persons Involved */}
            <div className="incident-modal-section">
              <h3 className="incident-modal-section-title">
                <Users size={16} />
                <span>Persons Involved (Respondents & Witnesses)</span>
              </h3>
              <div className="incident-modal-involved-grid">
                <div>
                  <h4 className="incident-modal-subheading">Respondents (Accused)</h4>
                  {selectedIncident.respondents && selectedIncident.respondents.length > 0 ? (
                    <ul className="incident-modal-participant-list">
                      {selectedIncident.respondents.map((resp, i) => (
                        <li key={i} className="incident-modal-participant-item">
                          <span className="incident-modal-participant-name">{resp.name}</span>
                          <span className="incident-modal-participant-meta">
                            {resp.department || "Dept unspecified"} {resp.section ? `• ${resp.section}` : ""}
                            {resp.student_number ? ` • ID: ${resp.student_number}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-500 italic">No specific respondents identified.</p>
                  )}
                </div>

                <div>
                  <h4 className="incident-modal-subheading">Witnesses / Other Parties</h4>
                  {selectedIncident.witnesses && selectedIncident.witnesses.length > 0 ? (
                    <ul className="incident-modal-participant-list">
                      {selectedIncident.witnesses.map((w, i) => (
                        <li key={i} className="incident-modal-participant-item">
                          <span className="incident-modal-participant-name">{w.name}</span>
                          <span className="incident-modal-participant-meta">
                            {w.witness_role || "Witness"} {w.contact_info ? `• ${w.contact_info}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-500 italic">No witnesses listed by informant.</p>
                  )}
                </div>
              </div>
            </div>

            {/* Digital Evidence Locker */}
            <div className="incident-modal-section">
              <h3 className="incident-modal-section-title">
                <Paperclip size={16} />
                <span>Attached Digital Evidence ({selectedIncident.evidence_files?.length || 0})</span>
              </h3>

              {selectedIncident.evidence_files && selectedIncident.evidence_files.length > 0 ? (
                <div className="incident-modal-evidence-grid">
                  {selectedIncident.evidence_files.map((file) => {
                    const isImage = (file.mime_type || "").startsWith("image/");
                    const fileUrl = `/api/complaint-evidence/${file.evidence_id}`;

                    return (
                      <div key={file.evidence_id} className="incident-modal-evidence-card">
                        {isImage ? (
                          <div
                            className="incident-modal-evidence-thumb-wrap"
                            onClick={() => openLightbox(fileUrl)}
                            title="Click to expand full resolution image"
                          >
                            <img
                              src={fileUrl}
                              alt={file.file_name}
                              className="incident-modal-evidence-thumb"
                              loading="lazy"
                              decoding="async"
                            />
                            <div className="incident-modal-evidence-thumb-overlay">
                              <Eye size={16} />
                              <span>Preview</span>
                            </div>
                          </div>
                        ) : (
                          <div className="incident-modal-evidence-doc-placeholder">
                            <FileText size={28} className="text-slate-400" />
                            <span className="text-xs font-mono mt-1 text-slate-600">
                              {file.mime_type || "Document"}
                            </span>
                          </div>
                        )}

                        <div className="incident-modal-evidence-info">
                          <span className="incident-modal-evidence-name" title={file.file_name}>
                            {file.file_name}
                          </span>
                          <span className="incident-modal-evidence-size">{formatFileSize(file.file_size)}</span>
                        </div>

                        <a
                          href={fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="incident-modal-evidence-dl-btn"
                          title="Open or download evidence in new tab"
                        >
                          <ExternalLink size={13} />
                          <span>Open File</span>
                        </a>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="incident-modal-no-evidence">
                  <ImageIcon size={28} className="text-slate-300" />
                  <p className="text-xs text-slate-500 mt-1">
                    No photos, videos, or documents were uploaded for this complaint.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </UnifiedModal>

      {/* Full Image Preview Lightbox */}
      {previewImage &&
        createPortal(
          <div
            className="incident-lightbox-backdrop"
            onClick={closeLightbox}
            role="dialog"
            aria-label="Image preview"
          >
            <button
              type="button"
              className="incident-lightbox-close"
              onClick={closeLightbox}
              aria-label="Close image preview"
            >
              <X size={22} />
            </button>
            <img
              src={previewImage}
              alt="Evidence full view"
              className="incident-lightbox-img"
              decoding="async"
              onClick={(e) => e.stopPropagation()}
            />
          </div>,
          document.body
        )}
    </div>
  );
}
