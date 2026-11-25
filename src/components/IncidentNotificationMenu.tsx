import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { classifyCaseOffense, formatCaseReference } from "../lib/caseSeverity";
import { createVisibilityRefreshGuard } from "../lib/refreshGuard";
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
  victims?: any[];
  witnesses?: any[];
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

const matchesDeptFilter = (department: string | undefined, selectedDeptFilter: string): boolean => {
  if (selectedDeptFilter === "all") return true;
  const itemDept = (department || "").toLowerCase();
  if (selectedDeptFilter === "elementary") return itemDept.includes("elementary");
  if (selectedDeptFilter === "junior_high") return itemDept.includes("junior high");
  if (selectedDeptFilter === "senior_high") return itemDept.includes("senior high");
  if (selectedDeptFilter === "college") return itemDept.includes("college");
  return true;
};

export default function IncidentNotificationMenu() {
  const navigate = useNavigate();

  // Popover open/close animated states
  const [isOpen, setIsOpen] = useState(false);
  const isOpenRef = useRef(false);
  isOpenRef.current = isOpen;
  const [isClosing, setIsClosing] = useState(false);
  const closeTimeoutRef = useRef<number | null>(null);

  // Data states
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [unreadIncidentsCount, setUnreadIncidentsCount] = useState<number>(0);
  const [unreadDisciplinaryCount, setUnreadDisciplinaryCount] = useState<number>(0);

  const [incidents, setIncidents] = useState<IncidentReportItem[]>([]);
  const [disciplinaryAlerts, setDisciplinaryAlerts] = useState<DisciplinaryAlertItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isMarkingAll, setIsMarkingAll] = useState<boolean>(false);

  // Incident Modal open/close animated states
  const [selectedIncident, setSelectedIncident] = useState<IncidentReportItem | null>(null);
  const [modalIncident, setModalIncident] = useState<IncidentReportItem | null>(null);
  const [isModalClosing, setIsModalClosing] = useState(false);
  const modalCloseTimeoutRef = useRef<number | null>(null);

  // Disciplinary Alert Modal open/close animated states
  const [selectedDisciplinary, setSelectedDisciplinary] = useState<DisciplinaryAlertItem | null>(null);
  const [modalDisciplinary, setModalDisciplinary] = useState<DisciplinaryAlertItem | null>(null);
  const [isDisciplinaryClosing, setIsDisciplinaryClosing] = useState(false);
  const disciplinaryCloseTimeoutRef = useRef<number | null>(null);

  // Lightbox open/close animated states
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [isLightboxClosing, setIsLightboxClosing] = useState(false);
  const lightboxCloseTimeoutRef = useRef<number | null>(null);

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

  // Role & Department resolution
  const userRole = (sessionStorage.getItem("role") || localStorage.getItem("role") || "").toLowerCase();
  const isSuperAdmin = ["admin", "superadmin", "super_admin", "administrator"].includes(userRole);
  const userDepartment = sessionStorage.getItem("department") || localStorage.getItem("department") || "";

  // Popover animation controllers
  const openNotification = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    setIsClosing(false);
    setIsOpen(true);
  };

  const closeNotification = () => {
    if (!isOpen || isClosing) return;
    setIsClosing(true);
    closeTimeoutRef.current = window.setTimeout(() => {
      setIsOpen(false);
      setIsClosing(false);
      closeTimeoutRef.current = null;
    }, 180);
  };

  const toggleNotification = () => {
    if (isOpen && !isClosing) {
      closeNotification();
    } else {
      openNotification();
    }
  };

  // Incident Modal animation controllers
  const openModal = (incident: IncidentReportItem) => {
    if (modalCloseTimeoutRef.current) {
      clearTimeout(modalCloseTimeoutRef.current);
      modalCloseTimeoutRef.current = null;
    }
    setModalIncident(incident);
    setSelectedIncident(incident);
    setIsModalClosing(false);
  };

  const closeModal = () => {
    if (!modalIncident || isModalClosing) return;
    setIsModalClosing(true);
    modalCloseTimeoutRef.current = window.setTimeout(() => {
      setSelectedIncident(null);
      setModalIncident(null);
      setIsModalClosing(false);
      modalCloseTimeoutRef.current = null;
    }, 180);
  };

  // Disciplinary Modal animation controllers
  const openDisciplinaryModal = (alert: DisciplinaryAlertItem) => {
    if (disciplinaryCloseTimeoutRef.current) {
      clearTimeout(disciplinaryCloseTimeoutRef.current);
      disciplinaryCloseTimeoutRef.current = null;
    }
    setModalDisciplinary(alert);
    setSelectedDisciplinary(alert);
    setIsDisciplinaryClosing(false);
  };

  const closeDisciplinaryModal = () => {
    if (!modalDisciplinary || isDisciplinaryClosing) return;
    setIsDisciplinaryClosing(true);
    disciplinaryCloseTimeoutRef.current = window.setTimeout(() => {
      setSelectedDisciplinary(null);
      setModalDisciplinary(null);
      setIsDisciplinaryClosing(false);
      disciplinaryCloseTimeoutRef.current = null;
    }, 180);
  };

  // Lightbox animation controllers
  const openLightbox = (url: string) => {
    if (lightboxCloseTimeoutRef.current) {
      clearTimeout(lightboxCloseTimeoutRef.current);
      lightboxCloseTimeoutRef.current = null;
    }
    setLightboxImg(url);
    setPreviewImage(url);
    setIsLightboxClosing(false);
  };

  const closeLightbox = () => {
    if (!lightboxImg || isLightboxClosing) return;
    setIsLightboxClosing(true);
    lightboxCloseTimeoutRef.current = window.setTimeout(() => {
      setPreviewImage(null);
      setLightboxImg(null);
      setIsLightboxClosing(false);
      lightboxCloseTimeoutRef.current = null;
    }, 160);
  };

  // Fetch notifications (summary counts only when bell menu is closed to minimize polling cost)
  const fetchNotifications = async (silent = false, summaryOnly?: boolean) => {
    if (!silent) setIsLoading(true);
    try {
      const useSummary = summaryOnly ?? !isOpenRef.current;
      const endpoint = useSummary
        ? "/api/notifications/incidents?summary=1"
        : "/api/notifications/incidents";
      const res = await fetch(endpoint, {
        headers: { Accept: "application/json" },
      });
      if (res.ok) {
        const data = await res.json();
        setUnreadCount(typeof data.unread_count === "number" ? data.unread_count : 0);
        setUnreadIncidentsCount(typeof data.unread_incidents_count === "number" ? data.unread_incidents_count : 0);
        setUnreadDisciplinaryCount(
          typeof data.unread_disciplinary_alerts_count === "number" ? data.unread_disciplinary_alerts_count : 0
        );
        if (!data.summary) {
          setIncidents(Array.isArray(data.incidents) ? data.incidents : []);
          setDisciplinaryAlerts(Array.isArray(data.disciplinary_alerts) ? data.disciplinary_alerts : []);
        }
      }
    } catch (err) {
      console.warn("Failed to fetch notifications:", err);
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void fetchNotifications(incidents.length > 0 || disciplinaryAlerts.length > 0, false);
    }
  }, [isOpen]);

  useEffect(() => {
    fetchNotifications(false, !isOpenRef.current);

    // Auto-poll every 25 seconds while tab is visible
    const interval = setInterval(() => {
      if (!document.hidden) fetchNotifications(true);
    }, 25000);

    const handleWindowFocus = createVisibilityRefreshGuard(() => {
      fetchNotifications(true);
    }, 5_000);
    const handleIncidentUpdated = () => {
      if (!document.hidden) fetchNotifications(true);
    };
    const handleSchoolYearChanged = () => {
      void fetchNotifications(false, !isOpenRef.current);
    };
    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("visibilitychange", handleWindowFocus);
    window.addEventListener("svms_incident_updated", handleIncidentUpdated);
    window.addEventListener("svms-school-year-change", handleSchoolYearChanged);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("visibilitychange", handleWindowFocus);
      window.removeEventListener("svms_incident_updated", handleIncidentUpdated);
      window.removeEventListener("svms-school-year-change", handleSchoolYearChanged);
    };
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.(".incident-modal-backdrop, .incident-lightbox-backdrop, [data-svms-dd-portal]")) {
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
  }, [isOpen, isClosing]);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (previewImage) {
          closeLightbox();
        } else if (selectedDisciplinary) {
          closeDisciplinaryModal();
        } else if (selectedIncident) {
          closeModal();
        } else if (isOpen) {
          closeNotification();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    previewImage,
    selectedIncident,
    selectedDisciplinary,
    isOpen,
    isClosing,
    isModalClosing,
    isDisciplinaryClosing,
    isLightboxClosing,
  ]);

  // Clear timers on component unmount
  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
      if (modalCloseTimeoutRef.current) clearTimeout(modalCloseTimeoutRef.current);
      if (disciplinaryCloseTimeoutRef.current) clearTimeout(disciplinaryCloseTimeoutRef.current);
      if (lightboxCloseTimeoutRef.current) clearTimeout(lightboxCloseTimeoutRef.current);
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

        if (modalIncident && modalIncident.complaint_id === complaintId) {
          const updated = {
            ...modalIncident,
            is_reviewed: nextVal,
            reviewed_at: nextVal ? new Date().toISOString() : null,
            reviewed_by: nextVal ? sessionStorage.getItem("username") || "Staff" : null,
          };
          setSelectedIncident(updated);
          setModalIncident(updated);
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

        if (modalDisciplinary && modalDisciplinary.student_identifier === studentIdentifier) {
          const updated = {
            ...modalDisciplinary,
            is_acknowledged: nextVal,
            acknowledged_at: nextVal ? new Date().toISOString() : null,
            acknowledged_by: nextVal ? sessionStorage.getItem("username") || "Staff" : null,
            acknowledged_infraction_count: nextVal ? modalDisciplinary.infraction_count : 0,
          };
          setSelectedDisciplinary(updated);
          setModalDisciplinary(updated);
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
    setIsMarkingAll(true);
    try {
      if (categoryTab === "infractions") {
        const res = await fetch("/api/notifications/disciplinary-alerts/mark-all-read", { method: "POST" });
        if (res.ok) {
          setDisciplinaryAlerts((prev) =>
            prev.map((item) => ({
              ...item,
              is_acknowledged: 1,
              acknowledged_infraction_count: item.infraction_count,
              acknowledged_at: new Date().toISOString(),
            }))
          );
          setUnreadDisciplinaryCount(0);
          setUnreadCount(unreadIncidentsCount);
        }
      } else if (categoryTab === "incidents") {
        const res = await fetch("/api/notifications/incidents/mark-all-read", { method: "POST" });
        if (res.ok) {
          setIncidents((prev) =>
            prev.map((item) => ({
              ...item,
              is_reviewed: 1,
              reviewed_at: new Date().toISOString(),
            }))
          );
          setUnreadIncidentsCount(0);
          setUnreadCount(unreadDisciplinaryCount);
        }
      } else {
        await Promise.all([
          fetch("/api/notifications/incidents/mark-all-read", { method: "POST" }),
          fetch("/api/notifications/disciplinary-alerts/mark-all-read", { method: "POST" }),
        ]);
        setIncidents((prev) =>
          prev.map((item) => ({ ...item, is_reviewed: 1, reviewed_at: new Date().toISOString() }))
        );
        setDisciplinaryAlerts((prev) =>
          prev.map((item) => ({
            ...item,
            is_acknowledged: 1,
            acknowledged_infraction_count: item.infraction_count,
            acknowledged_at: new Date().toISOString(),
          }))
        );
        setUnreadIncidentsCount(0);
        setUnreadDisciplinaryCount(0);
        setUnreadCount(0);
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
    if (!isSuperAdmin || selectedDeptFilter === "all") return incidents;
    return incidents.filter((item) => matchesDeptFilter(item.department, selectedDeptFilter));
  }, [incidents, selectedDeptFilter, isSuperAdmin]);

  const scopedDisciplinaryAlerts = useMemo(() => {
    if (!isSuperAdmin || selectedDeptFilter === "all") return disciplinaryAlerts;
    return disciplinaryAlerts.filter((item) => matchesDeptFilter(item.department, selectedDeptFilter));
  }, [disciplinaryAlerts, selectedDeptFilter, isSuperAdmin]);

  const scopedUnreadDisciplinary = useMemo(
    () => scopedDisciplinaryAlerts.filter((a) => !a.is_acknowledged).length,
    [scopedDisciplinaryAlerts]
  );

  const scopedUnreadIncidents = useMemo(
    () => scopedIncidents.filter((i) => !i.is_reviewed).length,
    [scopedIncidents]
  );

  const scopedUnreadTotal = scopedUnreadDisciplinary + scopedUnreadIncidents;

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
    const d = (dept || userDepartment).toLowerCase();
    if (d.includes("elementary")) return "/complain_elem";
    if (d.includes("junior high")) return "/jh_complain";
    if (d.includes("senior high")) return "/sh_complain";
    if (d.includes("college")) return "/c_complain";
    return "/complain";
  };

  const getViolationsRoute = (dept?: string) => {
    const d = (dept || userDepartment).toLowerCase();
    if (d.includes("elementary")) return "/svelem";
    if (d.includes("junior high")) return "/jh_sv";
    if (d.includes("senior high")) return "/sh_sv";
    if (d.includes("college")) return "/c_sv";
    return "/sv";
  };

  const navigateToComplaints = (dept?: string) => {
    closeNotification();
    closeModal();
    const targetRoute = getComplaintsRoute(dept);
    try {
      navigate(targetRoute);
    } catch {
      if (window.location.protocol === "file:") {
        window.location.hash = `#${targetRoute}`;
      } else {
        window.location.href = targetRoute;
      }
    }
  };

  const navigateToViolations = (dept?: string) => {
    closeNotification();
    closeDisciplinaryModal();
    const targetRoute = getViolationsRoute(dept);
    try {
      navigate(targetRoute);
    } catch {
      if (window.location.protocol === "file:") {
        window.location.hash = `#${targetRoute}`;
      } else {
        window.location.href = targetRoute;
      }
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
        aria-label={`Notifications & Alerts${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={isOpen}
        title={`Notifications & Alerts${unreadCount > 0
          ? ` (${unreadCount} unread: ${unreadDisciplinaryCount} disciplinary, ${unreadIncidentsCount} incidents)`
          : ""
          }`}
      >
        <Bell size={18} strokeWidth={2.15} className="incident-notify__bell-icon" />
        {unreadCount > 0 && (
          <span className="incident-notify__badge" aria-hidden="true">
            {unreadCount > 99 ? "99+" : unreadCount}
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
                <span className={`incident-notify__count-summary${unreadCount > 0 ? " is-unread" : ""}`}>
                  {unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}
                </span>
              </div>

              <div className="incident-notify__header-actions">
                {unreadCount > 0 && (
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
                className={`incident-notify__mark-btn${priorityOnly ? " is-active" : ""}`}
                aria-pressed={priorityOnly}
                onClick={() => setPriorityOnly((p) => !p)}
                title="Show only Grave Offense (GO) incidents and 3+ Infraction alerts"
                style={
                  priorityOnly
                    ? { background: "#fef2f2", borderColor: "#fecaca", color: "#b91c1c" }
                    : undefined
                }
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
                combinedItems.map((entry, idx) => {
                  const staggerStyle = { "--card-idx": idx } as React.CSSProperties;
                  if (entry.kind === "disciplinary") {
                    const alert = entry.data;
                    const deptColor = getDepartmentColor(alert.department);
                    const isUnacknowledged = !alert.is_acknowledged;
                    const isBusy = updatingStudentId === alert.student_identifier;

                    return (
                      <article
                        key={`alert-${alert.student_identifier}`}
                        className={`incident-notify__card is-disciplinary ${isUnacknowledged ? "is-unread" : "is-read"}`}
                        style={staggerStyle}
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
                  const deptColor = getDepartmentColor(incident.department);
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
                      style={staggerStyle}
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
      {(selectedDisciplinary || isDisciplinaryClosing) &&
        modalDisciplinary &&
        createPortal(
          <div
            className={`incident-modal-backdrop ${isDisciplinaryClosing ? "is-leaving" : "is-entering"}`}
            onClick={closeDisciplinaryModal}
            role="dialog"
            aria-modal="true"
          >
            <div className="incident-modal-card is-disciplinary-modal" onClick={(e) => e.stopPropagation()}>
              {/* Modal Header */}
              <div className="incident-modal-header is-disciplinary">
                <div className="incident-modal-header-left">
                  <div className="incident-modal-icon-badge is-warn">
                    <AlertTriangle size={20} />
                  </div>
                  <div>
                    <div className="incident-modal-title-row">
                      <h2 className="incident-modal-title">Disciplinary Infractions Review</h2>
                      <span className="incident-notify__severity-tag is-warn">
                        {modalDisciplinary.infraction_count} Infractions
                      </span>
                    </div>
                    <p className="incident-modal-subtitle">
                      Student Disciplinary Profile • Habitual Infraction Alert
                    </p>
                  </div>
                </div>
                <div className="incident-modal-header-right">
                  <span
                    className="incident-modal-dept-pill"
                    style={{
                      backgroundColor: getDepartmentColor(modalDisciplinary.department).bg,
                      color: getDepartmentColor(modalDisciplinary.department).text,
                      borderColor: getDepartmentColor(modalDisciplinary.department).border,
                    }}
                  >
                    {getDepartmentColor(modalDisciplinary.department).label}
                  </span>
                  <button
                    type="button"
                    className="incident-modal-close-btn"
                    onClick={closeDisciplinaryModal}
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="incident-modal-body">
                {/* Alert Status Banner */}
                <div
                  className={`incident-modal-status-banner ${modalDisciplinary.is_acknowledged ? "is-reviewed" : "is-pending is-disciplinary-alert"
                    }`}
                >
                  <div className="incident-modal-status-info">
                    {modalDisciplinary.is_acknowledged ? (
                      <>
                        <CheckCheck size={20} className="text-emerald-700" />
                        <div>
                          <strong>Notice Acknowledged</strong>
                          <p className="text-xs text-emerald-800">
                            Acknowledged by {modalDisciplinary.acknowledged_by || "Administrator"} on{" "}
                            {modalDisciplinary.acknowledged_at
                              ? new Date(modalDisciplinary.acknowledged_at).toLocaleString()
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
                            This student has accumulated {modalDisciplinary.infraction_count} recorded infractions.
                            Guidance intervention, formal counseling, or a parent/guardian conference is strongly advised.
                          </p>
                        </div>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    className={`incident-modal-status-action-btn ${modalDisciplinary.is_acknowledged ? "is-revert" : "is-confirm is-warn"
                      }`}
                    onClick={(e) =>
                      handleToggleAcknowledgeDisciplinary(
                        modalDisciplinary.student_identifier,
                        modalDisciplinary.is_acknowledged,
                        e
                      )
                    }
                    disabled={updatingStudentId === modalDisciplinary.student_identifier}
                  >
                    {modalDisciplinary.is_acknowledged ? "Mark as Pending" : "Acknowledge Alert"}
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
                        {modalDisciplinary.student_name}
                      </span>
                    </div>
                    <div className="incident-modal-field">
                      <span className="incident-modal-label">Student ID / Number</span>
                      <span className="incident-modal-value font-mono">
                        {modalDisciplinary.student_number || "Unspecified"}
                      </span>
                    </div>
                    <div className="incident-modal-field">
                      <span className="incident-modal-label">Department</span>
                      <span className="incident-modal-value">{modalDisciplinary.department}</span>
                    </div>
                    {modalDisciplinary.year_level && (
                      <div className="incident-modal-field">
                        <span className="incident-modal-label">Year Level & Section</span>
                        <span className="incident-modal-value">
                          {modalDisciplinary.year_level}{" "}
                          {modalDisciplinary.section ? `(${modalDisciplinary.section})` : ""}
                        </span>
                      </div>
                    )}
                    {modalDisciplinary.gender && (
                      <div className="incident-modal-field">
                        <span className="incident-modal-label">Gender</span>
                        <span className="incident-modal-value">{modalDisciplinary.gender}</span>
                      </div>
                    )}
                    {modalDisciplinary.contact_no && (
                      <div className="incident-modal-field">
                        <span className="incident-modal-label">Contact Number</span>
                        <span className="incident-modal-value font-mono">{modalDisciplinary.contact_no}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Recorded Violations Breakdown */}
                <div className="incident-modal-section">
                  <h3 className="incident-modal-section-title">
                    <History size={16} />
                    <span>Chronological Violation History ({modalDisciplinary.violations?.length || 0})</span>
                  </h3>

                  {modalDisciplinary.violations && modalDisciplinary.violations.length > 0 ? (
                    <div className="incident-disciplinary-timeline">
                      {modalDisciplinary.violations.map((v, i) => (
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

              {/* Modal Actions Footer */}
              <div className="incident-modal-footer">
                <button type="button" className="incident-modal-cancel-btn" onClick={closeDisciplinaryModal}>
                  Close
                </button>

                <button
                  type="button"
                  className="incident-modal-primary-btn is-warn"
                  onClick={() => navigateToViolations(modalDisciplinary.department)}
                >
                  <span>Go to Student Violations Module</span>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* DETAILED INCIDENT REVIEW MODAL */}
      {(selectedIncident || isModalClosing) &&
        modalIncident &&
        createPortal(
          <div
            className={`incident-modal-backdrop ${isModalClosing ? "is-leaving" : "is-entering"}`}
            onClick={closeModal}
            role="dialog"
            aria-modal="true"
          >
            <div className="incident-modal-card" onClick={(e) => e.stopPropagation()}>
              {/* Modal Header */}
              <div className="incident-modal-header">
                <div className="incident-modal-header-left">
                  <div className="incident-modal-icon-badge">
                    <FileText size={20} />
                  </div>
                  <div>
                    <div className="incident-modal-title-row">
                      <h2 className="incident-modal-title">Incident Report Review</h2>
                      {(() => {
                        const modalOffenseTheme = classifyCaseOffense(
                          modalIncident.violation_type,
                          modalIncident.complaint_details,
                          modalIncident.case_reference_no
                        );
                        const modalCaseRef = formatCaseReference(
                          modalIncident.complaint_id,
                          modalIncident.violation_type,
                          modalIncident.complaint_details,
                          modalIncident.case_reference_no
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
                    </div>
                    <p className="incident-modal-subtitle">
                      Filed on {new Date(modalIncident.date_filed).toLocaleString()}
                    </p>
                  </div>
                </div>
                <div className="incident-modal-header-right">
                  <span
                    className="incident-modal-dept-pill"
                    style={{
                      backgroundColor: getDepartmentColor(modalIncident.department).bg,
                      color: getDepartmentColor(modalIncident.department).text,
                      borderColor: getDepartmentColor(modalIncident.department).border,
                    }}
                  >
                    {getDepartmentColor(modalIncident.department).label}
                  </span>
                  <button
                    type="button"
                    className="incident-modal-close-btn"
                    onClick={closeModal}
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="incident-modal-body">
                {/* Review Status Banner */}
                <div
                  className={`incident-modal-status-banner ${modalIncident.is_reviewed ? "is-reviewed" : "is-pending"
                    }`}
                >
                  <div className="incident-modal-status-info">
                    {modalIncident.is_reviewed ? (
                      <>
                        <CheckCheck size={18} className="text-emerald-700" />
                        <div>
                          <strong>Report Reviewed</strong>
                          <p className="text-xs text-emerald-800">
                            Acknowledged by {modalIncident.reviewed_by || "Administrator"} on{" "}
                            {modalIncident.reviewed_at
                              ? new Date(modalIncident.reviewed_at).toLocaleString()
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
                    className={`incident-modal-status-action-btn ${modalIncident.is_reviewed ? "is-revert" : "is-confirm"
                      }`}
                    onClick={(e) => handleToggleReviewed(modalIncident.complaint_id, modalIncident.is_reviewed, e)}
                    disabled={updatingId === modalIncident.complaint_id}
                  >
                    {modalIncident.is_reviewed ? "Mark as Pending" : "Acknowledge / Mark as Reviewed"}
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
                        {modalIncident.complainant_name || "Anonymous Informant"}
                      </span>
                    </div>
                    <div className="incident-modal-field">
                      <span className="incident-modal-label">Role & Affiliation</span>
                      <span className="incident-modal-value">
                        {modalIncident.complainant_role || "Informant"} •{" "}
                        {modalIncident.relationship || "Direct Participant"}
                      </span>
                    </div>
                    {modalIncident.complainant_student_number && (
                      <div className="incident-modal-field">
                        <span className="incident-modal-label">Student ID / Number</span>
                        <span className="incident-modal-value font-mono">
                          {modalIncident.complainant_student_number}
                        </span>
                      </div>
                    )}
                    {modalIncident.complainant_department && (
                      <div className="incident-modal-field">
                        <span className="incident-modal-label">Department & Section</span>
                        <span className="incident-modal-value">
                          {modalIncident.complainant_department}{" "}
                          {modalIncident.complainant_section ? `(${modalIncident.complainant_section})` : ""}
                        </span>
                      </div>
                    )}
                    {modalIncident.complainant_contact && (
                      <div className="incident-modal-field">
                        <span className="incident-modal-label">Contact Number</span>
                        <span className="incident-modal-value font-mono">
                          {modalIncident.complainant_contact}
                        </span>
                      </div>
                    )}
                    {modalIncident.complainant_email && (
                      <div className="incident-modal-field">
                        <span className="incident-modal-label">Email Address</span>
                        <span className="incident-modal-value">{modalIncident.complainant_email}</span>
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
                        {modalIncident.violation_type || "Unspecified"}
                      </span>
                    </div>
                    <div className="incident-modal-field">
                      <span className="incident-modal-label">Date & Time of Incident</span>
                      <span className="incident-modal-value">
                        <Calendar size={13} className="inline mr-1 text-slate-500" />
                        {modalIncident.date_of_incident || "Not specified"}
                        {modalIncident.incident_time ? ` at ${modalIncident.incident_time}` : ""}
                      </span>
                    </div>
                    <div className="incident-modal-field">
                      <span className="incident-modal-label">Incident Location</span>
                      <span className="incident-modal-value">
                        <MapPin size={13} className="inline mr-1 text-slate-500" />
                        {modalIncident.incident_location || "Campus Premises"}
                      </span>
                    </div>
                  </div>

                  {/* Narrative Statement */}
                  <div className="incident-modal-field mt-3">
                    <span className="incident-modal-label">Informant Narrative / Statement of Incident</span>
                    <div className="incident-modal-narrative-box">
                      <p>{modalIncident.complaint_details}</p>
                    </div>
                  </div>

                  {modalIncident.additional_remarks && (
                    <div className="incident-modal-field mt-2">
                      <span className="incident-modal-label">Additional Remarks / Disclosures</span>
                      <p className="incident-modal-remarks">{modalIncident.additional_remarks}</p>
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
                      {modalIncident.respondents && modalIncident.respondents.length > 0 ? (
                        <ul className="incident-modal-participant-list">
                          {modalIncident.respondents.map((resp, i) => (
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
                      {modalIncident.witnesses && modalIncident.witnesses.length > 0 ? (
                        <ul className="incident-modal-participant-list">
                          {modalIncident.witnesses.map((w, i) => (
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
                    <span>Attached Digital Evidence ({modalIncident.evidence_files?.length || 0})</span>
                  </h3>

                  {modalIncident.evidence_files && modalIncident.evidence_files.length > 0 ? (
                    <div className="incident-modal-evidence-grid">
                      {modalIncident.evidence_files.map((file) => {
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

              {/* Modal Actions Footer */}
              <div className="incident-modal-footer">
                <button type="button" className="incident-modal-cancel-btn" onClick={closeModal}>
                  Close
                </button>

                <button
                  type="button"
                  className="incident-modal-primary-btn"
                  onClick={() => navigateToComplaints(modalIncident.department)}
                >
                  <span>Proceed to Investigation Workflow</span>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Full Image Preview Lightbox */}
      {(previewImage || isLightboxClosing) &&
        lightboxImg &&
        createPortal(
          <div
            className={`incident-lightbox-backdrop ${isLightboxClosing ? "is-leaving" : "is-entering"}`}
            onClick={closeLightbox}
            role="dialog"
            aria-label="Image preview"
          >
            <button type="button" className="incident-lightbox-close" onClick={closeLightbox}>
              <X size={22} />
            </button>
            <img
              src={lightboxImg}
              alt="Evidence full view"
              className="incident-lightbox-img"
              decoding="async"
              onClick={(e) => e.stopPropagation()}
            />
          </div>,
          document.body
        )}

      {/* Scoped Styles */}
      <style>{`
        /* Trigger button */
        .incident-notify {
          position: relative;
          display: inline-flex;
          align-items: center;
        }
        .incident-notify__btn {
          box-sizing: border-box;
          position: relative;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          margin: 0;
          padding: 0;
          width: 36px;
          height: 36px;
          font-family: inherit;
          line-height: 1;
          border-radius: 10px;
          border: 1px solid rgba(255, 255, 255, 0.2);
          background: rgba(255, 255, 255, 0.11);
          color: #ffffff;
          cursor: pointer;
          transition: background-color 150ms ease, border-color 150ms ease, transform 120ms cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 150ms ease;
        }
        .incident-notify__btn:hover {
          background: rgba(255, 255, 255, 0.2);
          border-color: rgba(255, 255, 255, 0.36);
        }
        .incident-notify__btn:active {
          transform: scale(0.94);
        }
        .incident-notify__btn.is-active {
          background: rgba(255, 255, 255, 0.24);
          border-color: rgba(255, 255, 255, 0.55);
          box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.22);
        }
        .incident-notify__btn.is-active .incident-notify__bell-icon {
          color: #ffffff;
        }
        .incident-notify__badge {
          box-sizing: border-box;
          position: absolute;
          top: -5px;
          right: -5px;
          min-width: 18px;
          height: 18px;
          margin: 0;
          padding: 0 5px;
          border-radius: 6px;
          background: #dc2626;
          color: #ffffff;
          font-family: inherit;
          font-size: 10.5px;
          font-weight: 700;
          line-height: 1;
          text-align: center;
          border: 2px solid #14532d;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .incident-notify__badge-ping {
          display: none;
        }
        .incident-notify__spin {
          animation: notifySpin 800ms linear infinite;
        }
        @keyframes notifySpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }

        /* Popover Panel Container */
        .incident-notify__popover {
          position: absolute;
          top: calc(100% + 10px);
          right: 0;
          width: min(468px, calc(100vw - 24px));
          max-height: min(650px, calc(100vh - 82px));
          background: #ffffff;
          color: #0f172a;
          border: 1px solid #cbd5e1;
          border-radius: 12px;
          box-shadow: 0 18px 40px -12px rgba(15, 23, 42, 0.2), 0 4px 10px -2px rgba(15, 23, 42, 0.06);
          z-index: 1050;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          transform-origin: top right;
        }
        .incident-notify__popover.is-entering {
          animation: popoverEnter 160ms cubic-bezier(0.22, 1, 0.36, 1);
        }
        .incident-notify__popover.is-leaving {
          animation: popoverLeave 130ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
          pointer-events: none;
        }
        @keyframes popoverEnter {
          0% {
            opacity: 0;
            transform: translateY(-4px);
          }
          100% {
            opacity: 1;
            transform: none;
          }
        }
        @keyframes popoverLeave {
          0% {
            opacity: 1;
            transform: none;
          }
          100% {
            opacity: 0;
            transform: translateY(-4px);
          }
        }

        /* Header */
        .incident-notify__header {
          padding: 14px 16px 10px;
          background: #ffffff;
          border-bottom: 1px solid #e2e8f0;
          display: flex;
          flex-direction: column;
          gap: 10px;
          flex-shrink: 0;
        }
        .incident-notify__header-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .incident-notify__brand-title-row {
          display: flex;
          align-items: baseline;
          gap: 8px;
          flex-wrap: wrap;
        }
        .incident-notify__header-title {
          font-size: 15px;
          font-weight: 700;
          color: #0f172a;
          letter-spacing: -0.015em;
        }
        .incident-notify__count-summary {
          font-size: 12px;
          font-weight: 600;
          color: #64748b;
        }
        .incident-notify__count-summary.is-unread {
          color: #b91c1c;
        }
        .incident-notify__header-actions {
          display: flex;
          align-items: center;
          gap: 5px;
          flex-shrink: 0;
        }
        .incident-notify__mark-btn {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          height: 28px;
          padding: 0 9px;
          border-radius: 8px;
          border: 1px solid #dcfce7;
          background: #f0fdf4;
          color: #15803d;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          transition: all 120ms ease;
          white-space: nowrap;
        }
        .incident-notify__mark-btn:hover:not(:disabled) {
          background: #dcfce7;
          border-color: #86efac;
          color: #14532d;
        }
        .incident-notify__mark-btn:disabled {
          opacity: 0.6;
          cursor: default;
        }
        .incident-notify__icon-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 28px;
          height: 28px;
          border-radius: 8px;
          border: 1px solid #e2e8f0;
          background: #ffffff;
          color: #64748b;
          cursor: pointer;
          transition: all 120ms ease;
        }
        .incident-notify__icon-btn:hover:not(:disabled) {
          background: #f8fafc;
          color: #0f172a;
          border-color: #cbd5e1;
        }

        /* Clean Underline Tab Navigation */
        .incident-notify__category-tabs {
          display: flex;
          align-items: center;
          gap: 4px;
          border-bottom: 1px solid #e2e8f0;
          margin: 0 -16px;
          padding: 0 16px;
        }
        .incident-notify__cat-btn {
          position: relative;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 7px 10px 9px;
          font-size: 12px;
          font-weight: 600;
          border: none;
          border-bottom: 2px solid transparent;
          margin-bottom: -1px;
          background: transparent;
          color: #64748b;
          cursor: pointer;
          transition: color 150ms ease, border-color 150ms ease;
          white-space: nowrap;
        }
        .incident-notify__cat-btn:hover {
          color: #0f172a;
        }
        .incident-notify__cat-btn.is-active {
          color: #12472d;
          border-bottom-color: #12472d;
        }
        .incident-notify__cat-btn.is-disciplinary.is-active {
          color: #b45309;
          border-bottom-color: #d97706;
        }
        .incident-notify__cat-count {
          padding: 0 5px;
          min-width: 20px;
          height: 16px;
          border-radius: 9999px;
          background: #e2e8f0;
          color: #334155;
          font-size: 10px;
          font-weight: 700;
          font-variant-numeric: tabular-nums;
          text-align: center;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          transition: background-color 180ms ease, color 180ms ease;
        }
        .incident-notify__cat-count.is-warn {
          background: #fef3c7;
          color: #b45309;
        }
        .incident-notify__cat-count.is-green {
          background: #dcfce7;
          color: #15803d;
        }

        /* Unified Utility Strip */
        .incident-notify__toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .incident-notify__status-pills {
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }
        .incident-notify__status-pill {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 4px 8px;
          border-radius: 6px;
          border: 1px solid transparent;
          background: transparent;
          color: #64748b;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
          transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
        }
        .incident-notify__status-pill:hover {
          background: #f8fafc;
          color: #0f172a;
        }
        .incident-notify__status-pill.is-active {
          background: #f2f7f4;
          border-color: #c7d9ce;
          color: #12472d;
        }
        .incident-notify__status-num {
          display: inline-block;
          min-width: 18px;
          text-align: center;
          font-size: 10px;
          font-weight: 700;
          font-variant-numeric: tabular-nums;
          opacity: 0.9;
        }

        /* Department Filter Select / Indicator */
        .incident-notify__dept-select-wrap {
          position: relative;
          display: inline-flex;
          align-items: center;
          flex-shrink: 0;
        }
        .incident-notify__dept-select {
          height: 28px;
          min-width: 132px;
          padding: 0 9px;
          border-radius: 8px;
          border: 1px solid #cbd5e1;
          background: #f8fafc;
          color: #334155;
          font-size: 11.5px;
          font-weight: 600;
          transform: none !important;
        }
        .incident-notify__dept-select:hover,
        .incident-notify__dept-select:focus-visible,
        .incident-notify__dept-select.is-open {
          background: #ffffff;
          border-color: #059669;
          color: #0f172a;
        }
        .incident-notify__dept-badge {
          padding: 3px 9px;
          border-radius: 9999px;
          background: #f0fdf4;
          border: 1px solid #bbf7d0;
          color: #15803d;
          font-size: 11px;
          font-weight: 600;
          white-space: nowrap;
        }

        /* Scrollable List Container */
        .incident-notify__list {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          overflow-x: hidden;
          background: #ffffff;
          padding: 0;
        }
        .incident-notify__feed-stage {
          display: flex;
          flex-direction: column;
          gap: 0;
        }
        .incident-notify__feed-stage.is-dir-next,
        .incident-notify__feed-stage.is-dir-prev,
        .incident-notify__feed-stage.is-dir-none {
          animation: feedFadeIn 150ms ease-out;
        }
        @keyframes feedFadeIn {
          from {
            opacity: 0;
            transform: translateY(3px);
          }
          to {
            opacity: 1;
            transform: none;
          }
        }
        .incident-notify__list::-webkit-scrollbar {
          width: 6px;
        }
        .incident-notify__list::-webkit-scrollbar-track {
          background: transparent;
        }
        .incident-notify__list::-webkit-scrollbar-thumb {
          background: #cbd5e1;
          border-radius: 9999px;
        }
        .incident-notify__list::-webkit-scrollbar-thumb:hover {
          background: #94a3b8;
        }

        /* Loading Skeletons */
        .incident-notify__skeleton-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .incident-notify__skeleton-card {
          display: flex;
          gap: 10px;
          padding: 12px;
          border-radius: 12px;
          background: #ffffff;
          border: 1px solid #e2e8f0;
        }
        .incident-notify__skeleton-avatar {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
          background-size: 200% 100%;
          animation: skeletonShimmer 1.4s infinite;
          flex-shrink: 0;
        }
        .incident-notify__skeleton-lines {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .incident-notify__skeleton-line {
          height: 10px;
          border-radius: 5px;
          background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
          background-size: 200% 100%;
          animation: skeletonShimmer 1.4s infinite;
        }
        .incident-notify__skeleton-line.is-lg { width: 68%; height: 12px; }
        .incident-notify__skeleton-line.is-md { width: 92%; }
        .incident-notify__skeleton-line.is-sm { width: 46%; }
        @keyframes skeletonShimmer {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }

        /* Empty State */
        .incident-notify__empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 36px 20px;
          text-align: center;
          background: #ffffff;
          border: 1px dashed #cbd5e1;
          border-radius: 12px;
        }
        .incident-notify__empty-icon-wrap {
          width: 48px;
          height: 48px;
          border-radius: 9999px;
          background: #f0fdf4;
          border: 1px solid #bbf7d0;
          color: #15803d;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 10px;
        }
        .incident-notify__empty-title {
          font-size: 13.5px;
          font-weight: 700;
          color: #0f172a;
          margin: 0 0 4px;
        }
        .incident-notify__empty-sub {
          font-size: 12px;
          color: #64748b;
          margin: 0;
          line-height: 1.45;
          max-width: 300px;
        }
        .incident-notify__empty-reset {
          margin-top: 12px;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 5px 11px;
          border-radius: 8px;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #334155;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 120ms ease;
        }
        .incident-notify__empty-reset:hover {
          background: #f1f5f9;
          color: #0f172a;
        }

        /* Notification Feed Flat Triage Rows */
        .incident-notify__card {
          position: relative;
          display: flex;
          align-items: flex-start;
          gap: 11px;
          padding: 13px 16px;
          border: none;
          border-bottom: 1px solid #f1f5f9;
          border-left: 3px solid transparent;
          border-radius: 0;
          background: #ffffff;
          cursor: pointer;
          transition: background-color 130ms ease;
        }
        .incident-notify__card:hover {
          background: #f8fafc;
        }
        .incident-notify__card.is-unread {
          border-left-color: #12472d;
          background: #fbfdfc;
        }
        .incident-notify__card.is-disciplinary.is-unread {
          border-left-color: #d97706;
          background: #fffdf9;
        }
        .incident-notify__card.is-read {
          background: #ffffff;
        }
        .incident-notify__card-icon {
          width: 30px;
          height: 30px;
          border-radius: 7px;
          border: 1px solid transparent;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          margin-top: 1px;
        }
        .incident-notify__inline-meta {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 5px;
          font-size: 11.5px;
          font-weight: 500;
          color: #64748b;
        }
        .incident-notify__card-icon.is-warn {
          background: #fef3c7;
          border-color: #fde68a;
          color: #b45309;
        }

        .incident-notify__card-body {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .incident-notify__card-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
        }
        .incident-notify__card-title-group {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
          min-width: 0;
        }
        .incident-notify__card-title {
          margin: 0;
          font-size: 13px;
          font-weight: 700;
          color: #0f172a;
          line-height: 1.3;
          letter-spacing: -0.01em;
        }
        .incident-notify__id-chip {
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 10.5px;
          font-weight: 600;
          color: #475569;
          background: #f1f5f9;
          border: 1px solid #e2e8f0;
          padding: 0 5px;
          border-radius: 5px;
        }
        .incident-notify__card-time-group {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
          padding-top: 1px;
        }
        .incident-notify__card-time {
          font-size: 10.5px;
          font-weight: 500;
          color: #94a3b8;
          white-space: nowrap;
        }
        .incident-notify__unread-dot {
          width: 7px;
          height: 7px;
          border-radius: 9999px;
          background: #16a34a;
          box-shadow: 0 0 0 2px #dcfce7;
        }
        .incident-notify__unread-dot.is-warn {
          background: #d97706;
          box-shadow: 0 0 0 2px #fef3c7;
        }

        .incident-notify__card-meta {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .incident-notify__severity-tag {
          display: inline-flex;
          align-items: center;
          padding: 1px 7px;
          border-radius: 9999px;
          font-size: 10.5px;
          font-weight: 700;
          border: 1px solid transparent;
        }
        .incident-notify__severity-tag.is-warn {
          background: #fef3c7;
          color: #92400e;
          border-color: #fde68a;
        }
        .incident-notify__case-chip {
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 10.5px;
          font-weight: 700;
          padding: 1px 6px;
          border-radius: 6px;
          border: 1px solid transparent;
          letter-spacing: 0.015em;
        }
        .incident-notify__dept-pill {
          padding: 1px 7px;
          border-radius: 9999px;
          font-size: 10px;
          font-weight: 700;
          border: 1px solid transparent;
        }
        .incident-notify__card-submeta {
          font-size: 11px;
          color: #64748b;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          max-width: 190px;
        }
        .incident-notify__card-submeta strong {
          font-weight: 600;
          color: #334155;
        }

        .incident-notify__card-desc {
          margin: 0;
          font-size: 11.75px;
          line-height: 1.42;
          color: #475569;
        }
        .incident-notify__card-desc.is-clamped {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }

        .incident-notify__mini-tags {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 5px;
          margin-top: 1px;
        }
        .incident-notify__mini-tag {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 2px 7px;
          border-radius: 6px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          color: #475569;
          font-size: 10.5px;
          font-weight: 500;
          max-width: 185px;
        }
        .incident-notify__mini-tag span {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .incident-notify__mini-tag.is-evidence {
          background: #eff6ff;
          border-color: #bfdbfe;
          color: #1d4ed8;
          font-weight: 600;
        }
        .incident-notify__mini-tag.is-more {
          background: #f1f5f9;
          font-weight: 700;
          color: #475569;
        }

        /* Card Action Bar */
        .incident-notify__card-actions {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-top: 3px;
          padding-top: 6px;
          border-top: 1px solid #f1f5f9;
        }
        .incident-notify__inspect-link {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          padding: 2px 0;
          border: none;
          background: transparent;
          color: #15803d;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
          transition: color 120ms ease, transform 120ms ease;
        }
        .incident-notify__inspect-link.is-warn {
          color: #b45309;
        }
        .incident-notify__card:hover .incident-notify__inspect-link svg,
        .incident-notify__inspect-link:hover svg {
          transform: translateX(2px);
        }
        .incident-notify__inspect-link svg {
          transition: transform 120ms ease;
        }

        .incident-notify__ack-btn {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 3px 9px;
          border-radius: 7px;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          transition: all 120ms ease;
          border: 1px solid #e2e8f0;
          background: #ffffff;
          color: #475569;
        }
        .incident-notify__ack-btn:disabled {
          opacity: 0.65;
          cursor: default;
        }
        .incident-notify__ack-btn.is-unread:hover:not(:disabled) {
          background: #f0fdf4;
          border-color: #86efac;
          color: #15803d;
        }
        .incident-notify__ack-btn.is-reviewed {
          background: #f0fdf4;
          border-color: #bbf7d0;
          color: #15803d;
        }
        .incident-notify__ack-btn.is-reviewed:hover:not(:disabled) {
          background: #dcfce7;
        }

        /* Popover Footer */
        .incident-notify__footer {
          padding: 10px 14px;
          background: #ffffff;
          border-top: 1px solid #e2e8f0;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-shrink: 0;
        }
        .incident-notify__footer-count {
          font-size: 11px;
          font-weight: 500;
          color: #64748b;
        }
        .incident-notify__open-module-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          padding: 6px 12px;
          border-radius: 6px;
          border: 1px solid var(--svms-btn-green-border, #0e3824);
          background: var(--svms-btn-green-bg, #12472d);
          color: #ffffff;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
          transition: background-color 140ms ease, border-color 140ms ease;
        }
        .incident-notify__open-module-btn:hover:not(:disabled) {
          background: var(--svms-btn-green-bg-hover, #0e3824);
          border-color: var(--svms-btn-green-border-hover, #0a2a1b);
        }
        .incident-notify__open-module-btn:active:not(:disabled) {
          background: var(--svms-btn-green-bg-active, #0a2a1b);
        }

        /* Review Modal Animations */
        .incident-modal-backdrop {
          position: fixed;
          inset: 0;
          width: 100%;
          height: 100%;
          z-index: 99999;
          background: var(--svms-popup-backdrop, rgba(15, 23, 42, 0.48));
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
          box-sizing: border-box;
        }
        .incident-modal-backdrop.is-entering {
          animation: modalBackdropEnter 150ms ease-out forwards;
        }
        .incident-modal-backdrop.is-leaving {
          animation: modalBackdropLeave 130ms ease-in forwards;
          pointer-events: none;
        }
        .incident-modal-card {
          width: min(100%, 760px);
          max-height: calc(100vh - 32px);
          background: #ffffff;
          border-radius: 12px;
          border: 1px solid #cbd5e1;
          box-shadow: 0 20px 44px -12px rgba(15, 23, 42, 0.24);
          display: flex;
          flex-direction: column;
          overflow: hidden;
          margin: auto;
        }
        .incident-modal-backdrop.is-entering .incident-modal-card {
          animation: modalCardEnter 160ms cubic-bezier(0.22, 1, 0.36, 1);
        }
        .incident-modal-backdrop.is-leaving .incident-modal-card {
          animation: modalCardLeave 130ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
        }
        @keyframes modalBackdropEnter {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes modalBackdropLeave {
          from { opacity: 1; }
          to { opacity: 0; }
        }
        @keyframes modalCardEnter {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: none; }
        }
        @keyframes modalCardLeave {
          from { opacity: 1; transform: none; }
          to { opacity: 0; transform: translateY(4px); }
        }

        .incident-modal-header {
          padding: 16px 20px;
          border-bottom: 1px solid #e2e8f0;
          background: #ffffff;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-shrink: 0;
        }
        .incident-modal-header.is-disciplinary {
          background: #fffbeb;
          border-bottom: 1px solid #fde68a;
        }
        .incident-modal-header-left {
          display: flex;
          align-items: center;
          gap: 12px;
          min-width: 0;
        }
        .incident-modal-icon-badge {
          width: 40px;
          height: 40px;
          border-radius: 10px;
          background: #dcfce7;
          border: 1px solid #bbf7d0;
          color: #15803d;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .incident-modal-icon-badge.is-warn {
          background: #fee2e2;
          border-color: #fecaca;
          color: #b91c1c;
        }
        .incident-modal-title-row {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .incident-modal-title {
          font-size: 16px;
          font-weight: 700;
          color: #0f172a;
          margin: 0;
        }
        .incident-modal-case-no {
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 12px;
          font-weight: 700;
          color: #15803d;
          background: #f0fdf4;
          border: 1px solid #bbf7d0;
          padding: 1px 6px;
          border-radius: 5px;
        }
        .incident-modal-subtitle {
          font-size: 12px;
          color: #64748b;
          margin: 2px 0 0;
        }
        .incident-modal-header-right {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-shrink: 0;
        }
        .incident-modal-dept-pill {
          padding: 3px 10px;
          border-radius: 9999px;
          font-size: 11px;
          font-weight: 700;
          border: 1px solid transparent;
        }
        .incident-modal-close-btn {
          width: 32px;
          height: 32px;
          border-radius: 8px;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #475569;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 120ms ease;
        }
        .incident-modal-close-btn:hover {
          background: #fee2e2;
          color: #b91c1c;
          border-color: #fca5a5;
        }

        /* Modal Body */
        .incident-modal-body {
          padding: 20px;
          overflow-y: auto;
          flex: 1;
          min-height: 0;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        /* Status banner */
        .incident-modal-status-banner {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 12px 16px;
          border-radius: 10px;
          border: 1px solid transparent;
        }
        .incident-modal-status-banner.is-reviewed {
          background: #f0fdf4;
          border-color: #bbf7d0;
        }
        .incident-modal-status-banner.is-pending {
          background: #fffbeb;
          border-color: #fde68a;
        }
        .incident-modal-status-banner.is-disciplinary-alert {
          background: #fff7ed;
          border-color: #fed7aa;
        }
        .incident-modal-status-info {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .incident-modal-status-action-btn {
          padding: 6px 12px;
          border-radius: 8px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: all 120ms ease;
          white-space: nowrap;
        }
        .incident-modal-status-action-btn.is-confirm:not(.is-warn) {
          background: var(--svms-btn-green-bg, #12472d);
          color: #ffffff;
          border: 1px solid var(--svms-btn-green-border, #0e3824);
          transition: background-color 140ms ease, border-color 140ms ease;
        }
        .incident-modal-status-action-btn.is-confirm:not(.is-warn):hover:not(:disabled) {
          background: var(--svms-btn-green-bg-hover, #0e3824);
          border-color: var(--svms-btn-green-border-hover, #0a2a1b);
        }
        .incident-modal-status-action-btn.is-confirm:not(.is-warn):active:not(:disabled) {
          background: var(--svms-btn-green-bg-active, #0a2a1b);
        }
        .incident-modal-status-action-btn.is-confirm.is-warn {
          background: #d97706;
          border-color: #b45309;
        }
        .incident-modal-status-action-btn.is-confirm.is-warn:hover {
          background: #b45309;
        }
        .incident-modal-status-action-btn.is-revert {
          background: #ffffff;
          color: #b45309;
          border: 1px solid #fcd34d;
        }
        .incident-modal-status-action-btn.is-revert:hover {
          background: #fffbeb;
        }

        /* Section */
        .incident-modal-section {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .incident-modal-section-title {
          font-size: 13px;
          font-weight: 700;
          color: #1e293b;
          margin: 0;
          display: flex;
          align-items: center;
          gap: 6px;
          border-bottom: 1px solid #e2e8f0;
          padding-bottom: 8px;
        }
        .incident-modal-grid-2 {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        .incident-modal-grid-3 {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }
        .incident-modal-field {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .incident-modal-label {
          font-size: 11px;
          font-weight: 600;
          color: #64748b;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .incident-modal-value {
          font-size: 13px;
          color: #0f172a;
          word-break: break-word;
        }
        .incident-modal-narrative-box {
          background: #ffffff;
          border: 1px solid #cbd5e1;
          border-left: 4px solid #15803d;
          border-radius: 6px;
          padding: 12px 14px;
          font-size: 13px;
          line-height: 1.5;
          color: #1e293b;
          white-space: pre-wrap;
        }
        .incident-modal-remarks {
          background: #ffffff;
          border: 1px dashed #cbd5e1;
          border-radius: 6px;
          padding: 8px 12px;
          font-size: 12px;
          color: #475569;
          margin: 0;
        }

        /* Disciplinary Timeline inside Modal */
        .incident-disciplinary-timeline {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .incident-disciplinary-timeline-item {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 12px 14px;
          transition: border-color 140ms ease;
        }
        .incident-disciplinary-timeline-item:hover {
          border-color: #cbd5e1;
        }
        .incident-disciplinary-timeline-marker {
          width: 24px;
          height: 24px;
          border-radius: 9999px;
          background: #fee2e2;
          color: #b91c1c;
          border: 1px solid #fecaca;
          font-size: 11px;
          font-weight: 700;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          margin-top: 1px;
        }
        .incident-disciplinary-timeline-content {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .incident-disciplinary-timeline-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .incident-disciplinary-timeline-type {
          font-size: 13px;
          font-weight: 700;
          color: #0f172a;
        }
        .incident-disciplinary-timeline-date {
          font-size: 11px;
          color: #64748b;
        }
        .incident-disciplinary-timeline-desc {
          font-size: 12px;
          color: #334155;
          margin: 0;
          line-height: 1.4;
        }
        .incident-disciplinary-timeline-meta {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-top: 2px;
        }
        .incident-disciplinary-sanction-pill {
          font-size: 11px;
          background: #f1f5f9;
          border: 1px solid #e2e8f0;
          padding: 1px 6px;
          border-radius: 4px;
          color: #475569;
        }
        .incident-disciplinary-status-pill {
          font-size: 10.5px;
          padding: 1px 6px;
          border-radius: 4px;
          font-weight: 600;
        }
        .incident-disciplinary-status-pill.is-pending {
          background: #fef3c7;
          color: #92400e;
        }
        .incident-disciplinary-status-pill.is-resolved {
          background: #dcfce7;
          color: #166534;
        }

        /* Involved parties */
        .incident-modal-involved-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
        }
        .incident-modal-subheading {
          font-size: 12px;
          font-weight: 700;
          color: #334155;
          margin: 0 0 6px;
        }
        .incident-modal-participant-list {
          list-style: none;
          padding: 0;
          margin: 0;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .incident-modal-participant-item {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 6px;
          padding: 6px 10px;
          display: flex;
          flex-direction: column;
        }
        .incident-modal-participant-name {
          font-size: 12px;
          font-weight: 700;
          color: #0f172a;
        }
        .incident-modal-participant-meta {
          font-size: 11px;
          color: #64748b;
        }

        /* Evidence */
        .incident-modal-evidence-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
          gap: 12px;
        }
        .incident-modal-evidence-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          transition: box-shadow 140ms ease;
        }
        .incident-modal-evidence-card:hover {
          box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
        }
        .incident-modal-evidence-thumb-wrap {
          position: relative;
          height: 100px;
          background: #f1f5f9;
          cursor: pointer;
          overflow: hidden;
        }
        .incident-modal-evidence-thumb {
          width: 100%;
          height: 100%;
          object-fit: cover;
          transition: transform 140ms ease;
        }
        .incident-modal-evidence-thumb-wrap:hover .incident-modal-evidence-thumb {
          transform: scale(1.05);
        }
        .incident-modal-evidence-thumb-overlay {
          position: absolute;
          inset: 0;
          background: rgba(15, 23, 42, 0.4);
          color: #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          font-size: 11px;
          font-weight: 600;
          opacity: 0;
          transition: opacity 140ms ease;
        }
        .incident-modal-evidence-thumb-wrap:hover .incident-modal-evidence-thumb-overlay {
          opacity: 1;
        }
        .incident-modal-evidence-doc-placeholder {
          height: 100px;
          background: #f8fafc;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
        }
        .incident-modal-evidence-info {
          padding: 8px 10px 4px;
          display: flex;
          flex-direction: column;
        }
        .incident-modal-evidence-name {
          font-size: 11px;
          font-weight: 600;
          color: #0f172a;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .incident-modal-evidence-size {
          font-size: 10px;
          color: #94a3b8;
        }
        .incident-modal-evidence-dl-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          padding: 6px;
          margin: 4px 8px 8px;
          border-radius: 6px;
          background: #f1f5f9;
          color: #334155;
          font-size: 11px;
          font-weight: 600;
          text-decoration: none;
          transition: all 120ms ease;
        }
        .incident-modal-evidence-dl-btn:hover {
          background: #15803d;
          color: #ffffff;
        }
        .incident-modal-no-evidence {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 24px 16px;
          background: #ffffff;
          border: 1px dashed #cbd5e1;
          border-radius: 8px;
        }

        /* Modal Footer */
        .incident-modal-footer {
          padding: 14px 20px;
          background: #f8fafc;
          border-top: 1px solid #e2e8f0;
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 10px;
          flex-shrink: 0;
        }
        .incident-modal-cancel-btn {
          padding: 8px 16px;
          border-radius: 8px;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #475569;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: all 120ms ease;
        }
        .incident-modal-cancel-btn:hover {
          background: #f1f5f9;
          color: #0f172a;
        }
        .incident-modal-primary-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 8px 16px;
          border-radius: 8px;
          border: 1px solid var(--svms-btn-green-border, #0e3824);
          background: var(--svms-btn-green-bg, #12472d);
          color: #ffffff;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: background-color 140ms ease, border-color 140ms ease;
        }
        .incident-modal-primary-btn:not(.is-warn):hover:not(:disabled) {
          background: var(--svms-btn-green-bg-hover, #0e3824);
          border-color: var(--svms-btn-green-border-hover, #0a2a1b);
        }
        .incident-modal-primary-btn:not(.is-warn):active:not(:disabled) {
          background: var(--svms-btn-green-bg-active, #0a2a1b);
        }
        .incident-modal-primary-btn.is-warn {
          background: #d97706;
          border-color: #b45309;
        }
        .incident-modal-primary-btn.is-warn:hover {
          background: #b45309;
        }

        /* Lightbox Animations */
        .incident-lightbox-backdrop {
          position: fixed;
          inset: 0;
          width: 100%;
          height: 100%;
          z-index: 100000;
          background: rgba(15, 23, 42, 0.88);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 24px;
          box-sizing: border-box;
        }
        .incident-lightbox-backdrop.is-entering {
          animation: modalBackdropEnter 150ms ease-out forwards;
        }
        .incident-lightbox-backdrop.is-leaving {
          animation: modalBackdropLeave 130ms ease-in forwards;
          pointer-events: none;
        }
        .incident-lightbox-close {
          position: absolute;
          top: 20px;
          right: 20px;
          width: 40px;
          height: 40px;
          border-radius: 9999px;
          border: 1px solid rgba(255, 255, 255, 0.2);
          background: rgba(255, 255, 255, 0.1);
          color: #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 120ms ease;
          z-index: 100001;
        }
        .incident-lightbox-close:hover {
          background: rgba(255, 255, 255, 0.25);
        }
        .incident-lightbox-img {
          max-width: 90vw;
          max-height: 85vh;
          object-fit: contain;
          border-radius: 8px;
          box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
          margin: auto;
        }
        .incident-lightbox-backdrop.is-entering .incident-lightbox-img {
          animation: modalCardEnter 180ms cubic-bezier(0.16, 1, 0.3, 1);
        }
        .incident-lightbox-backdrop.is-leaving .incident-lightbox-img {
          animation: modalCardLeave 150ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
        }

        @media (max-width: 640px) {
          .incident-notify__popover {
            position: fixed;
            top: 62px;
            left: 10px;
            right: 10px;
            width: auto;
            max-width: none;
            max-height: calc(100vh - 74px);
          }
          .incident-notify__toolbar {
            flex-wrap: wrap;
          }
          .incident-modal-status-banner {
            flex-direction: column;
            align-items: flex-start;
          }
          .incident-modal-grid-2,
          .incident-modal-grid-3,
          .incident-modal-involved-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
