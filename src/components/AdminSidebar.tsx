import { startTransition, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { preloadRouteModule } from "../lib/routePreload";
import { getSidebarIcon, type SidebarIcon } from "../lib/sidebarIcons";
import {
  clearStudentNotificationCache,
  DEPT_NOTIFICATION_THEME,
  normalizeNotificationDept,
  useStudentNotifications,
  type DeptCountSummary,
} from "../lib/studentNotifications";

export const SIDEBAR_COLLAPSED_WIDTH = 72;
export const SIDEBAR_EXPANDED_WIDTH = 250;
const LogoutIcon = getSidebarIcon("Log Out");

interface SidebarLink {
  label: string;
  path: string;
  icon?: SidebarIcon;
  aliases?: string[];
  tooltip?: string;
}

interface SidebarGroup {
  label: string;
  icon: SidebarIcon;
  items: SidebarLink[];
  tooltip?: string;
}

type SidebarEntry = SidebarLink | SidebarGroup;

interface SidebarSection {
  id: string;
  title: string;
  superAdminOnly?: boolean;
  entries: SidebarEntry[];
}

export type SidebarVariant = "super-admin" | "elementary" | "junior-high" | "senior-high" | "college";

interface FloatingTooltipState {
  label: string;
  detail?: string;
  badge?: string;
  icon?: SidebarIcon;
  tone?: "violations" | "investigations" | "department" | "neutral";
  breakdown?: DeptCountSummary[];
  top: number;
  left: number;
}

const ROLE_SCOPE_LABELS: Record<SidebarVariant, string> = {
  "super-admin": "SUPER ADMIN",
  elementary: "SUB-ADMIN · ELEM",
  "junior-high": "SUB-ADMIN · JHS",
  "senior-high": "SUB-ADMIN · SHS",
  college: "SUB-ADMIN · COLLEGE",
};

const ROLE_DEPT_QUERY: Record<SidebarVariant, string | undefined> = {
  "super-admin": undefined,
  elementary: "Elementary",
  "junior-high": "Junior High School",
  "senior-high": "Senior High School",
  college: "College",
};

const getInitials = (name: string) => {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "AD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const readSessionIdentity = () => {
  if (typeof window === "undefined") {
    return { displayName: "Administrator", username: "" };
  }
  const fullName = (sessionStorage.getItem("fullName") || "").trim();
  const username = (sessionStorage.getItem("username") || sessionStorage.getItem("email") || "").trim();
  return {
    displayName: fullName || username || "Administrator",
    username: username || "Active session",
  };
};

export function GlobalSidebar() {
  const location = useLocation();
  const path = location.pathname.toLowerCase();
  const role = (sessionStorage.getItem("role") || "").trim().toLowerCase().replace(/[-\s]+/g, "_");
  const isSubAdmin = ["sub_admin", "subadmin", "sub_administrator", "subadministrator"].includes(role);
  const department = (sessionStorage.getItem("department") || "").trim().toLowerCase();

  if (!sessionStorage.getItem("token") || path === "/" || path === "/logout") return null;

  let variant: SidebarVariant = "super-admin";
  if (isSubAdmin) {
    if (department.includes("elementary") || path.startsWith("/elem") || path === "/resolved_elem" || path === "/good_moral_elem") variant = "elementary";
    else if (department.includes("junior high") || path.startsWith("/jh") || path.startsWith("/junior_high")) variant = "junior-high";
    else if (department.includes("senior high") || path.startsWith("/sh") || path.startsWith("/senior_high")) variant = "senior-high";
    else if (department.includes("college") || path.startsWith("/c_") || path.startsWith("/ccollege")) variant = "college";
    else return null;
  }

  return <AdminSidebar variant={variant} className="central-sidebar" />;
}

const reportItems = (
  paths: [string, string, string, string, string],
  aliases?: [string[] | undefined, string[] | undefined, string[] | undefined, string[] | undefined, string[] | undefined]
): SidebarLink[] => [
    {
      label: "Student Violations",
      path: paths[0],
      icon: getSidebarIcon("Student Violations"),
      aliases: aliases?.[0],
      tooltip: "Log or review recorded student violations",
    },
    {
      label: "Complaints",
      path: paths[1],
      icon: getSidebarIcon("Complaints"),
      aliases: aliases?.[1],
      tooltip: "Review filed complaints & pending intake",
    },
    {
      label: "Investigations",
      path: paths[2],
      icon: getSidebarIcon("Investigations"),
      aliases: aliases?.[2],
      tooltip: "Manage active case hearings & findings",
    },
    {
      label: "Resolved Cases",
      path: paths[3],
      icon: getSidebarIcon("Resolved Cases"),
      aliases: aliases?.[3],
      tooltip: "Browse resolved cases & official PDF soft copies",
    },
    {
      label: "Good Moral",
      path: paths[4],
      icon: getSidebarIcon("Good Moral"),
      aliases: aliases?.[4],
      tooltip: "Verify student clearance & issue Good Moral PDF certificates",
    },
  ];

const settingsItems = (
  profilePath: string,
  activityPath: string,
  academicPath: string,
  includeUsers = false,
  profileAliases?: string[],
  activityAliases?: string[],
  academicAliases?: string[]
): SidebarLink[] => [
    {
      label: "Profile & Security",
      path: profilePath,
      icon: getSidebarIcon("Profile & Security"),
      aliases: profileAliases,
      tooltip: "Update account profile, password & 2FA",
    },
    {
      label: "Activity Log",
      path: activityPath,
      icon: getSidebarIcon("Activity Log"),
      aliases: activityAliases,
      tooltip: "Inspect chronological user activity records",
    },
    {
      label: "Academic Settings",
      path: academicPath,
      icon: getSidebarIcon("Academic Settings"),
      aliases: academicAliases ?? (academicPath === "/acad_period" ? ["/academic-settings"] : undefined),
      tooltip: "Configure active school year & months",
    },
    ...(includeUsers
      ? [
        {
          label: "User Accounts",
          path: "/user-management",
          icon: getSidebarIcon("User & Authority"),
          tooltip: "Manage Super Admin & Department Counselor accounts",
        },
      ]
      : []),
  ];

const CONFIG: Record<SidebarVariant, { sections: SidebarSection[] }> = {
  "super-admin": {
    sections: [
      {
        id: "daily-guidance",
        title: "Daily Guidance",
        entries: [
          {
            label: "Dashboard",
            path: "/dash",
            icon: getSidebarIcon("Dashboard"),
            tooltip: "Institutional metrics & daily overview",
          },
          {
            label: "Reports",
            icon: getSidebarIcon("Reports"),
            tooltip: "Violations, complaints & active investigations",
            items: reportItems(
              ["/sv", "/complain", "/investigation", "/resolved-cases", "/good-moral"],
              [
                ["/student-violations", "/student-violation"],
                ["/complaints", "/complaint"],
                ["/investigation-report", "/investigations"],
                ["/resolved"],
                ["/good-moral-certificates"],
              ]
            ),
          },
        ],
      },
      {
        id: "school-records",
        title: "School Records",
        entries: [
          {
            label: "Departments",
            icon: getSidebarIcon("Departments"),
            tooltip: "Browse student rosters by school level",
            items: [
              { label: "Elementary", path: "/elementary", icon: getSidebarIcon("Elementary") },
              { label: "Junior High School", path: "/jh", icon: getSidebarIcon("Junior High School") },
              { label: "Senior High School", path: "/sh", icon: getSidebarIcon("Senior High School") },
              { label: "College", path: "/college", icon: getSidebarIcon("College") },
            ],
          },
          {
            label: "Student Handbook",
            path: "/handbook",
            icon: getSidebarIcon("Student Handbook"),
            tooltip: "Edit offense tiers, sanctions & Word handbook",
          },
        ],
      },
      {
        id: "administration",
        title: "Administration",
        superAdminOnly: true,
        entries: [
          {
            label: "Settings & Security",
            icon: getSidebarIcon("Settings & Security"),
            tooltip: "Profile, audit logs, academic calendar & users",
            items: settingsItems(
              "/settings_profile",
              "/user_log",
              "/acad_period",
              true,
              undefined,
              ["/activitylog"],
              ["/academic-settings"]
            ),
          },
        ],
      },
    ],
  },
  elementary: {
    sections: [
      {
        id: "daily-guidance",
        title: "Daily Guidance",
        entries: [
          { label: "Dashboard", path: "/elemdash", icon: getSidebarIcon("Dashboard"), tooltip: "Elementary overview & case counts" },
          {
            label: "Reports",
            icon: getSidebarIcon("Reports"),
            tooltip: "Violations, complaints & active investigations",
            items: reportItems(
              ["/svelem", "/complain_elem", "/investigation_elem", "/resolved_elem", "/good_moral_elem"],
              [
                ["/student_violation_elem"],
                ["/reportcomplaints_elem"],
                ["/reportinvestigation_elem"],
                undefined,
                undefined,
              ]
            ),
          },
        ],
      },
      {
        id: "school-records",
        title: "School Records",
        entries: [
          { label: "Elementary", path: "/elem", icon: getSidebarIcon("Elementary"), tooltip: "Elementary student directory" },
          { label: "Student Handbook", path: "/handbook_elem", icon: getSidebarIcon("Student Handbook"), tooltip: "Review school rules & sanctions" },
        ],
      },
      {
        id: "workspace-settings",
        title: "Account & Term",
        entries: [
          {
            label: "Settings & Security",
            icon: getSidebarIcon("Settings & Security"),
            tooltip: "Profile, activity logs & academic term",
            items: settingsItems("/profile_elem", "/elem_log", "/elem_acad"),
          },
        ],
      },
    ],
  },
  "junior-high": {
    sections: [
      {
        id: "daily-guidance",
        title: "Daily Guidance",
        entries: [
          { label: "Dashboard", path: "/jhdash", icon: getSidebarIcon("Dashboard"), tooltip: "Junior High overview & case counts" },
          {
            label: "Reports",
            icon: getSidebarIcon("Reports"),
            tooltip: "Violations, complaints & active investigations",
            items: reportItems(
              ["/jh_sv", "/jh_complain", "/jh_investigation", "/jh_resolved", "/jh_good_moral"],
              [
                ["/jh_student_violations"],
                ["/jh_complaints"],
                ["/jh_investigation-report", "/jh_investigation_report"],
                undefined,
                undefined,
              ]
            ),
          },
        ],
      },
      {
        id: "school-records",
        title: "School Records",
        entries: [
          { label: "Junior High School", path: "/junior_high", icon: getSidebarIcon("Junior High School"), tooltip: "Junior High student directory" },
          { label: "Student Handbook", path: "/jh_handbook", icon: getSidebarIcon("Student Handbook"), tooltip: "Review school rules & sanctions" },
        ],
      },
      {
        id: "workspace-settings",
        title: "Account & Term",
        entries: [
          {
            label: "Settings & Security",
            icon: getSidebarIcon("Settings & Security"),
            tooltip: "Profile, activity logs & academic term",
            items: settingsItems("/jh_profile", "/jh_log", "/jh_acadsettings"),
          },
        ],
      },
    ],
  },
  "senior-high": {
    sections: [
      {
        id: "daily-guidance",
        title: "Daily Guidance",
        entries: [
          { label: "Dashboard", path: "/shdash", icon: getSidebarIcon("Dashboard"), tooltip: "Senior High overview & case counts" },
          {
            label: "Reports",
            icon: getSidebarIcon("Reports"),
            tooltip: "Violations, complaints & active investigations",
            items: reportItems(
              ["/sh_sv", "/sh_complain", "/sh_investigation", "/sh_resolved", "/sh_good_moral"],
              [
                ["/sh_student_violations"],
                ["/sh_complaints"],
                ["/sh_investigationReport", "/sh_investigation-report"],
                undefined,
                undefined,
              ]
            ),
          },
        ],
      },
      {
        id: "school-records",
        title: "School Records",
        entries: [
          { label: "Senior High School", path: "/senior_high", icon: getSidebarIcon("Senior High School"), tooltip: "Senior High student directory" },
          { label: "Student Handbook", path: "/sh_handbook", icon: getSidebarIcon("Student Handbook"), tooltip: "Review school rules & sanctions" },
        ],
      },
      {
        id: "workspace-settings",
        title: "Account & Term",
        entries: [
          {
            label: "Settings & Security",
            icon: getSidebarIcon("Settings & Security"),
            tooltip: "Profile, activity logs & academic term",
            items: settingsItems("/sh_profile", "/sh_log", "/sh_acadsettings"),
          },
        ],
      },
    ],
  },
  college: {
    sections: [
      {
        id: "daily-guidance",
        title: "Daily Guidance",
        entries: [
          { label: "Dashboard", path: "/collegedash", icon: getSidebarIcon("Dashboard"), tooltip: "College overview & case counts" },
          {
            label: "Reports",
            icon: getSidebarIcon("Reports"),
            tooltip: "Violations, complaints & active investigations",
            items: reportItems(
              ["/c_sv", "/c_complain", "/c_investigation", "/c_resolved", "/c_good_moral"],
              [
                ["/c_student_violations"],
                ["/c_complaints"],
                ["/c_investigationReport", "/c_investigation-report"],
                undefined,
                undefined,
              ]
            ),
          },
        ],
      },
      {
        id: "school-records",
        title: "School Records",
        entries: [
          { label: "College", path: "/ccollege", icon: getSidebarIcon("College"), tooltip: "College student directory" },
          { label: "Student Handbook", path: "/c_handbook", icon: getSidebarIcon("Student Handbook"), tooltip: "Review school rules & sanctions" },
        ],
      },
      {
        id: "workspace-settings",
        title: "Account & Term",
        entries: [
          {
            label: "Settings & Security",
            icon: getSidebarIcon("Settings & Security"),
            tooltip: "Profile, activity logs & academic term",
            items: settingsItems("/c_profile", "/c_log", "/c_acadsettings"),
          },
        ],
      },
    ],
  },
};

export interface AdminSidebarProps {
  variant: SidebarVariant;
  hovered?: boolean;
  onHoverChange?: (hovered: boolean) => void;
  expanded?: boolean;
  onToggleExpand?: (expanded: boolean) => void;
  activePath?: string;
  activeNav?: string;
  setActiveNav?: (nav: string) => void;
  onHomeClick?: () => void;
  className?: string;
}

const matchesPath = (path: string, candidate: string) => {
  const normPath = path.toLowerCase().replace(/\/+$/, "");
  const normCandidate = candidate.toLowerCase().replace(/\/+$/, "");
  return normCandidate === normPath || normCandidate.startsWith(`${normPath}/`);
};

const isSidebarGroup = (entry: SidebarEntry): entry is SidebarGroup => "items" in entry;

const isEntryActive = (entry: SidebarEntry, currentPath: string) => {
  const links = isSidebarGroup(entry) ? entry.items : [entry];
  return links.some(
    (link) =>
      matchesPath(link.path, currentPath) ||
      link.aliases?.some((alias) => matchesPath(alias, currentPath))
  );
};

const getActiveGroupLabel = (
  sections: SidebarSection[],
  currentPath: string
): string | null => {
  for (const section of sections) {
    for (const entry of section.entries) {
      if (isSidebarGroup(entry) && isEntryActive(entry, currentPath)) {
        return entry.label;
      }
    }
  }
  return null;
};

const getGroupOrderIndex = (
  sections: SidebarSection[],
  label: string | null
): number => {
  if (!label) return -1;
  let idx = 0;
  for (const section of sections) {
    for (const entry of section.entries) {
      if (isSidebarGroup(entry)) {
        if (entry.label === label) return idx;
        idx += 1;
      }
    }
  }
  return -1;
};

export default function AdminSidebar({
  variant,
  hovered: controlledHovered,
  onHoverChange,
  expanded: controlledExpanded,
  onToggleExpand,
  activePath,
  activeNav,
  setActiveNav,
  onHomeClick,
  className = "",
}: AdminSidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const resolvedVariant: SidebarVariant = variant in CONFIG ? variant : "super-admin";
  const isSubAdminVariant = resolvedVariant !== "super-admin";

  const visibleSections = useMemo(
    () =>
      CONFIG[resolvedVariant].sections.filter(
        (section) => !(isSubAdminVariant && section.superAdminOnly)
      ),
    [resolvedVariant, isSubAdminVariant]
  );

  const stateReturnTo =
    typeof location.state === "object" && location.state !== null && "returnTo" in location.state
      ? String((location.state as { returnTo?: unknown }).returnTo || "").trim()
      : "";
  const isStudentProfileRoute = /^\/(profile|elementary_profile)(\/\d+)?$/i.test(location.pathname);
  const currentPath = activePath ?? (isStudentProfileRoute ? stateReturnTo : location.pathname);

  const [internalExpanded, setInternalExpanded] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    localStorage.removeItem("svms_sidebar_expanded");
    return sessionStorage.getItem("svms_sidebar_expanded") === "true";
  });

  const isExpanded = controlledExpanded ?? controlledHovered ?? internalExpanded;
  const activeRouteGroup = useMemo(
    () => getActiveGroupLabel(visibleSections, currentPath),
    [visibleSections, currentPath]
  );

  // Accordion mode: at most one dropdown group is open at a time, kept in sync without timer flicker.
  const [openGroup, setOpenGroup] = useState<string | null>(() =>
    isExpanded ? activeRouteGroup : null
  );
  const [instantCloseGroup, setInstantCloseGroup] = useState<string | null>(null);
  const routeSyncKey = `${resolvedVariant}:${currentPath}`;
  const [prevRouteSyncKey, setPrevRouteSyncKey] = useState<string>(routeSyncKey);
  if (prevRouteSyncKey !== routeSyncKey) {
    setPrevRouteSyncKey(routeSyncKey);
    if (isExpanded && activeRouteGroup) {
      setInstantCloseGroup(null);
      setOpenGroup(activeRouteGroup);
    }
  }

  const {
    violations: violationStats,
    investigations: investigationStats,
    combinedByDept,
  } = useStudentNotifications(ROLE_DEPT_QUERY[resolvedVariant]);
  const [identity, setIdentity] = useState(readSessionIdentity);
  const [confirmLogout, setConfirmLogout] = useState<boolean>(false);
  const [floatingTooltip, setFloatingTooltip] = useState<FloatingTooltipState | null>(null);

  useEffect(() => {
    const syncIdentity = () => setIdentity(readSessionIdentity());
    window.addEventListener("svms:identity-updated", syncIdentity);
    window.addEventListener("storage", syncIdentity);
    return () => {
      window.removeEventListener("svms:identity-updated", syncIdentity);
      window.removeEventListener("storage", syncIdentity);
    };
  }, []);

  // Idle-prefetch visible sidebar workspace routes so module switching stays instantaneous
  useEffect(() => {
    const routePaths: string[] = [];
    visibleSections.forEach((section) => {
      section.entries.forEach((entry) => {
        if (isSidebarGroup(entry)) {
          entry.items.forEach((sub) => routePaths.push(sub.path));
        } else {
          routePaths.push(entry.path);
        }
      });
    });
    const timer = window.setTimeout(() => {
      routePaths.forEach((routePath) => {
        void preloadRouteModule(routePath);
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [visibleSections]);

  const setExpanded = useCallback(
    (next: boolean, nextOpenGroup?: string | null) => {
      setInternalExpanded(next);
      setFloatingTooltip(null);
      setInstantCloseGroup(null);
      if (!next) {
        setOpenGroup(null);
        setConfirmLogout(false);
      } else {
        setOpenGroup(nextOpenGroup !== undefined ? nextOpenGroup : activeRouteGroup);
      }
      if (typeof window !== "undefined") {
        sessionStorage.setItem("svms_sidebar_expanded", String(next));
        window.dispatchEvent(
          new CustomEvent("svms_sidebar_toggle", { detail: { expanded: next, source: "sidebar" } })
        );
      }
      onToggleExpand?.(next);
      onHoverChange?.(next);
    },
    [activeRouteGroup, onHoverChange, onToggleExpand]
  );

  const toggleExpanded = () => {
    setExpanded(!isExpanded);
  };

  useEffect(() => {
    const handleExternalToggle = (e: Event) => {
      const custom = e as CustomEvent<{ expanded?: boolean; source?: string }>;
      if (custom.detail?.source === "sidebar") return;
      if (custom.detail && typeof custom.detail.expanded === "boolean") {
        const next = custom.detail.expanded;
        setInternalExpanded(next);
        setInstantCloseGroup(null);
        sessionStorage.setItem("svms_sidebar_expanded", String(next));
        if (!next) {
          setOpenGroup(null);
          setConfirmLogout(false);
        } else {
          setOpenGroup(activeRouteGroup);
        }
      } else {
        const next = !isExpanded;
        setInternalExpanded(next);
        setInstantCloseGroup(null);
        sessionStorage.setItem("svms_sidebar_expanded", String(next));
        if (!next) {
          setOpenGroup(null);
          setConfirmLogout(false);
        } else {
          setOpenGroup(activeRouteGroup);
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setExpanded(!isExpanded);
      }
    };

    window.addEventListener("svms_sidebar_toggle", handleExternalToggle as EventListener);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("svms_sidebar_toggle", handleExternalToggle as EventListener);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeRouteGroup, isExpanded, setExpanded]);

  const showFloatingTooltip = (
    el: HTMLElement,
    label: string,
    detail?: string,
    badge?: string,
    options?: {
      forceWhenExpanded?: boolean;
      icon?: SidebarIcon;
      tone?: "violations" | "investigations" | "department" | "neutral";
      breakdown?: DeptCountSummary[];
    }
  ) => {
    if (isExpanded && !options?.forceWhenExpanded) return;
    const rect = el.getBoundingClientRect();
    setFloatingTooltip({
      label,
      detail,
      badge,
      icon: options?.icon,
      tone: options?.tone ?? "neutral",
      breakdown: options?.breakdown,
      top: rect.top + rect.height / 2,
      left: rect.right + 12,
    });
  };

  const hideCollapsedTooltip = () => {
    setFloatingTooltip(null);
  };

  const handleLogout = async () => {
    const role = sessionStorage.getItem("role") || "";
    const username = sessionStorage.getItem("username") || "";
    try {
      await fetch("/api/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, username }),
      });
    } catch (error) {
      console.error("Logout API call failed; continuing with client-side logout.", error);
    } finally {
      clearStudentNotificationCache();
      sessionStorage.clear();
      navigate("/logout");
    }
  };

  const HOME_PATHS = new Set(["/dash", "/elemdash", "/jhdash", "/shdash", "/collegedash"]);
  const scopeLabel = ROLE_SCOPE_LABELS[resolvedVariant];
  const initials = getInitials(identity.displayName);

  const renderLink = (item: SidebarLink, parentGroup?: string) => {
    const Icon = item.icon ?? getSidebarIcon(item.label);
    const active = isEntryActive(item, currentPath);
    const isViolationsLink = item.label === "Student Violations" || item.label === "Student Violation";
    const isInvestigationsLink = item.label === "Investigations" || item.label === "Investigation";
    const deptKey = normalizeNotificationDept(item.label);
    const isDepartmentLink = Boolean(
      deptKey &&
      !isViolationsLink &&
      !isInvestigationsLink &&
      item.label !== "Complaints" &&
      item.label !== "Dashboard"
    );
    const deptSummary = isDepartmentLink
      ? combinedByDept.find((d) => d.department === deptKey)
      : undefined;

    const itemStats = isViolationsLink
      ? violationStats
      : isInvestigationsLink
        ? investigationStats
        : null;

    const itemCount = itemStats
      ? itemStats.total
      : deptSummary
        ? deptSummary.totalCount
        : 0;
    const showCountBadge = Boolean((itemStats || deptSummary) && itemCount > 0);
    const badgeTone: "violations" | "investigations" | "department" | "neutral" = isViolationsLink
      ? "violations"
      : isInvestigationsLink
        ? "investigations"
        : isDepartmentLink
          ? "department"
          : "neutral";
    const badgeText = itemCount > 99 ? "99+" : String(itemCount);

    const breakdownData: DeptCountSummary[] | undefined = showCountBadge
      ? isDepartmentLink && deptSummary
        ? [
          ...(deptSummary.violationsCount > 0
            ? [{ department: "Student Violations", short: "SV", count: deptSummary.violationsCount }]
            : []),
          ...(deptSummary.investigationsCount > 0
            ? [{ department: "Investigations", short: "INV", count: deptSummary.investigationsCount }]
            : []),
        ]
        : itemStats?.byDept
      : undefined;

    const tooltipDetail = showCountBadge
      ? isDepartmentLink && deptSummary
        ? `${deptSummary.violationsCount} in Student Violations · ${deptSummary.investigationsCount} in Investigations`
        : `${itemCount} listed record${itemCount === 1 ? "" : "s"}`
      : item.tooltip;

    return (
      <Link
        key={item.path}
        to={item.path}
        viewTransition
        draggable={false}
        className={`${parentGroup ? "sve-s-sub" : "sve-s-item"} ${active ? "active" : ""}`.trim()}
        aria-current={active ? "page" : undefined}
        onMouseEnter={(e) => {
          void preloadRouteModule(item.path);
          showFloatingTooltip(
            e.currentTarget,
            item.label,
            tooltipDetail,
            showCountBadge ? `${badgeText} listed` : undefined,
            {
              forceWhenExpanded: Boolean(showCountBadge && breakdownData && breakdownData.length > 0),
              icon: Icon,
              tone: badgeTone,
              breakdown: breakdownData,
            }
          );
        }}
        onMouseLeave={hideCollapsedTooltip}
        onFocus={(e) => {
          void preloadRouteModule(item.path);
          showFloatingTooltip(
            e.currentTarget,
            item.label,
            tooltipDetail,
            showCountBadge ? `${badgeText} listed` : undefined,
            {
              forceWhenExpanded: Boolean(showCountBadge && breakdownData && breakdownData.length > 0),
              icon: Icon,
              tone: badgeTone,
              breakdown: breakdownData,
            }
          );
        }}
        onBlur={hideCollapsedTooltip}
        onClick={(e) => {
          e.preventDefault();
          hideCollapsedTooltip();
          setActiveNav?.(parentGroup ?? item.label);
          if (item.label === "Home" || item.label === "Dashboard" || HOME_PATHS.has(item.path)) {
            onHomeClick?.();
          }
          startTransition(() => {
            navigate(item.path, { viewTransition: true });
          });
        }}
      >
        <span className="sve-s-icon">
          <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
          {showCountBadge && (
            <span
              className={`sve-s-icon-dot sve-s-icon-dot--${badgeTone} ${isExpanded ? "is-hidden" : ""}`.trim()}
              aria-hidden="true"
            />
          )}
        </span>
        <span className="sve-s-label">
          <span className="sve-s-label-text">{item.label}</span>
          {showCountBadge && (
            <span
              className={`sve-s-badge sve-s-badge--${badgeTone}`}
              aria-label={`${itemCount} listed records`}
            >
              {badgeText}
              <span className="sve-s-badge-ping" aria-hidden="true" />
            </span>
          )}
        </span>
      </Link>
    );
  };

  const totalReportsAttention = violationStats.total + investigationStats.total;
  const combinedReportsBreakdown: DeptCountSummary[] = combinedByDept
    .map(({ department, short, totalCount }) => ({ department, short, count: totalCount }))
    .filter((d) => d.count > 0);

  return (
    <aside
      className={`admin-sidebar variant-${resolvedVariant} ${isExpanded ? "expanded" : "collapsed"} ${className}`.trim()}
      data-variant={resolvedVariant}
      aria-label="Main sidebar"
    >
      <div className="admin-sidebar-header">
        <div className="admin-sidebar-header__meta" aria-hidden={!isExpanded}>
          <span className="admin-sidebar-header__nav-label">Navigation</span>
        </div>
        <button
          type="button"
          className="sidebar-toggle-btn"
          onClick={toggleExpanded}
          aria-label={isExpanded ? "Collapse sidebar (Ctrl+B)" : "Expand sidebar (Ctrl+B)"}
          onMouseEnter={(e) =>
            showFloatingTooltip(
              e.currentTarget,
              isExpanded ? "Collapse Navigation" : "Expand Navigation",
              "Ctrl+B",
              undefined,
              { forceWhenExpanded: true },
            )
          }
          onMouseLeave={hideCollapsedTooltip}
        >
          {isExpanded ? (
            <PanelLeftClose size={16} strokeWidth={1.85} aria-hidden="true" />
          ) : (
            <PanelLeftOpen size={16} strokeWidth={1.85} aria-hidden="true" />
          )}
        </button>
      </div>

      <nav className="sve-sidebar-nav" aria-label="Main navigation">
        {visibleSections.map((section, sectionIdx) => (
          <div
            className={`sve-sidebar-section ${sectionIdx > 0 ? "has-divider" : ""}`}
            key={section.id}
            role="group"
            aria-label={section.title}
          >
            <div className="sve-sidebar-section__heading" aria-hidden={!isExpanded}>
              <span>{section.title}</span>
            </div>

            {section.entries.map((entry) => {
              if (!isSidebarGroup(entry)) return renderLink(entry);
              const Icon = entry.icon;
              const groupActive = isEntryActive(entry, currentPath);
              const isOpen = openGroup === entry.label;
              const isReportGroup = entry.label === "Reports" || entry.label === "Report";
              const isSettingsGroup = entry.label === "Settings" || entry.label === "Settings & Security";
              const isDepartmentGroup = entry.label === "Departments" || entry.label === "Department";
              const isGroupHeaderActive =
                groupActive ||
                activeNav === entry.label ||
                (isReportGroup && (activeNav === "Reports" || activeNav === "Report")) ||
                (isSettingsGroup && (activeNav === "Settings" || activeNav === "Settings & Security")) ||
                (isDepartmentGroup && (activeNav === "Departments" || activeNav === "Department"));

              const hasGroupPendingBadge = (isReportGroup || isDepartmentGroup) && totalReportsAttention > 0;
              const badgeText = totalReportsAttention > 99 ? "99+" : String(totalReportsAttention);
              const groupTone: "violations" | "department" = isDepartmentGroup ? "department" : "violations";
              const groupTooltipDetail = hasGroupPendingBadge
                ? `${violationStats.total} in Student Violations · ${investigationStats.total} in Investigations`
                : entry.tooltip;

              return (
                <div className="sve-s-group" key={entry.label}>
                  <button
                    type="button"
                    className={`sve-s-item sve-s-group-btn ${isGroupHeaderActive ? "active" : ""} ${isOpen ? "open" : ""}`}
                    aria-expanded={isOpen && isExpanded}
                    onMouseEnter={(e) =>
                      showFloatingTooltip(
                        e.currentTarget,
                        entry.label,
                        groupTooltipDetail,
                        hasGroupPendingBadge ? `${badgeText} listed` : undefined,
                        {
                          icon: isReportGroup ? Bell : Icon,
                          tone: groupTone,
                          breakdown: hasGroupPendingBadge ? combinedReportsBreakdown : undefined,
                        }
                      )
                    }
                    onMouseLeave={hideCollapsedTooltip}
                    onFocus={(e) =>
                      showFloatingTooltip(
                        e.currentTarget,
                        entry.label,
                        groupTooltipDetail,
                        hasGroupPendingBadge ? `${badgeText} listed` : undefined,
                        {
                          icon: isReportGroup ? Bell : Icon,
                          tone: groupTone,
                          breakdown: hasGroupPendingBadge ? combinedReportsBreakdown : undefined,
                        }
                      )
                    }
                    onBlur={hideCollapsedTooltip}
                    onClick={() => {
                      hideCollapsedTooltip();
                      if (!isExpanded) {
                        setExpanded(true, entry.label);
                      } else if (openGroup === entry.label) {
                        setInstantCloseGroup(null);
                        setOpenGroup(null);
                      } else {
                        const prevIdx = getGroupOrderIndex(visibleSections, openGroup);
                        const nextIdx = getGroupOrderIndex(visibleSections, entry.label);
                        setInstantCloseGroup(
                          openGroup && prevIdx >= 0 && prevIdx < nextIdx ? openGroup : null
                        );
                        setOpenGroup(entry.label);
                      }
                      setActiveNav?.(isReportGroup ? "Reports" : entry.label);
                    }}
                  >
                    <span className="sve-s-icon">
                      <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                      {hasGroupPendingBadge && (
                        <span
                          className={`sve-s-icon-dot sve-s-icon-dot--${groupTone} ${isExpanded ? "is-hidden" : ""}`.trim()}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <span className="sve-s-label">
                      <span className="sve-s-label-text">{entry.label}</span>
                      {hasGroupPendingBadge && (
                        <span
                          className={`sve-s-badge sve-s-badge--${groupTone}`}
                          aria-label={`${totalReportsAttention} listed records across violations and investigations`}
                        >
                          {badgeText}
                          {isReportGroup && <span className="sve-s-badge-ping" aria-hidden="true" />}
                        </span>
                      )}
                      <ChevronDown
                        size={15}
                        strokeWidth={2}
                        className={`sve-s-arrow ${isOpen ? "open" : ""}`}
                        aria-hidden="true"
                      />
                    </span>
                  </button>
                  <div
                    className={`sve-s-submenu ${isOpen && isExpanded ? "open" : "closed"} ${
                      !isOpen && instantCloseGroup === entry.label ? "instant-close" : ""
                    }`.trim()}
                  >
                    <div className="sve-s-submenu__inner">
                      <div className="sve-s-submenu__list">
                        {entry.items.map((item) => renderLink(item, entry.label))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sve-sidebar-bottom">
        <div
          className="svms-role-identity"
          onMouseEnter={(e) => showFloatingTooltip(e.currentTarget, identity.displayName, scopeLabel)}
          onMouseLeave={hideCollapsedTooltip}
        >
          <span className="svms-role-identity__icon" aria-hidden="true">
            <span className="svms-role-identity__initials">{initials}</span>
            <span className="svms-role-identity__status" />
          </span>
          <div className="svms-role-identity__details">
            <strong>{identity.displayName}</strong>
            <span className="svms-role-identity__scope">{scopeLabel}</span>
          </div>
        </div>

        {isExpanded && confirmLogout ? (
          <div className="sve-logout-confirm" role="group" aria-label="Confirm log out">
            <span className="sve-logout-confirm__text">Sign out of this session?</span>
            <div className="sve-logout-confirm__actions">
              <button
                type="button"
                className="sve-logout-confirm__btn sve-logout-confirm__btn--danger"
                onClick={handleLogout}
              >
                Log Out
              </button>
              <button
                type="button"
                className="sve-logout-confirm__btn sve-logout-confirm__btn--cancel"
                onClick={() => setConfirmLogout(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="sve-s-item sve-s-logout-btn"
            onMouseEnter={(e) => showFloatingTooltip(e.currentTarget, "Log Out", "End active session")}
            onMouseLeave={hideCollapsedTooltip}
            onFocus={(e) => showFloatingTooltip(e.currentTarget, "Log Out", "End active session")}
            onBlur={hideCollapsedTooltip}
            onClick={() => {
              if (!isExpanded) {
                handleLogout();
              } else {
                setConfirmLogout(true);
              }
            }}
          >
            <span className="sve-s-icon">
              <LogoutIcon size={17} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span className="sve-s-label">Log Out</span>
          </button>
        )}
      </div>

      {floatingTooltip && typeof document !== "undefined" && (() => {
        const TooltipIcon = floatingTooltip.icon ?? Bell;
        const tone = floatingTooltip.tone ?? "neutral";
        return createPortal(
          <div
            className={`svms-sidebar-tooltip svms-sidebar-tooltip--${tone}`}
            role="tooltip"
            style={{ top: floatingTooltip.top, left: floatingTooltip.left }}
          >
            <div className="svms-sidebar-tooltip__head">
              <div className="svms-sidebar-tooltip__brand">
                <span className={`svms-sidebar-tooltip__icon-well svms-sidebar-tooltip__icon-well--${tone}`} aria-hidden="true">
                  <TooltipIcon size={14} strokeWidth={2.1} />
                </span>
                <span className="svms-sidebar-tooltip__title">{floatingTooltip.label}</span>
              </div>
              {floatingTooltip.badge && (
                <span className={`svms-sidebar-tooltip__badge svms-sidebar-tooltip__badge--${tone}`}>
                  {floatingTooltip.badge}
                </span>
              )}
            </div>
            {floatingTooltip.detail && (
              <span className="svms-sidebar-tooltip__detail">{floatingTooltip.detail}</span>
            )}
            {floatingTooltip.breakdown && floatingTooltip.breakdown.length > 0 && (
              <div className="svms-sidebar-tooltip__breakdown">
                {floatingTooltip.breakdown.map((deptItem) => {
                  const deptTheme = DEPT_NOTIFICATION_THEME[deptItem.department];
                  return (
                    <div className="svms-sidebar-tooltip__dept-row" key={deptItem.department}>
                      <span
                        className="svms-sidebar-tooltip__dept-chip"
                        style={
                          deptTheme
                            ? {
                              backgroundColor: deptTheme.bg,
                              color: deptTheme.text,
                              borderColor: deptTheme.border,
                            }
                            : undefined
                        }
                      >
                        <span
                          className="svms-sidebar-tooltip__dept-dot"
                          style={deptTheme ? { backgroundColor: deptTheme.dot } : undefined}
                        />
                        {deptTheme ? deptTheme.label : deptItem.department}
                      </span>
                      <span className="svms-sidebar-tooltip__dept-count">
                        {deptItem.count} {deptItem.count === 1 ? "record" : "records"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>,
          document.body
        );
      })()}
    </aside>
  );
}
