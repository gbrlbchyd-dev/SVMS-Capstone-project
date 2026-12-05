import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Compass, Keyboard, Search, UserRound, X } from "lucide-react";
import { UnifiedModal } from "./PopupSystem";
import { REPORT_ROLE_CONFIG, type ReportRole } from "../lib/reportNavigation";

interface QuickStudent {
  student_id: number;
  student_number?: string;
  full_name: string;
  department?: string;
  year_level?: string;
  section?: string;
  violations_count?: number;
}

interface QuickPageItem {
  label: string;
  hint: string;
  path: string;
  keywords: string;
}

function detectCurrentRole(): ReportRole {
  const role = (sessionStorage.getItem("role") || localStorage.getItem("role") || "")
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, "_");
  const acct = (sessionStorage.getItem("accountType") || localStorage.getItem("accountType") || "")
    .trim()
    .toLowerCase();
  const isSub = acct === "sub_admin" || ["sub_admin", "subadmin"].includes(role);
  if (!isSub) return "super-admin";
  const dept = (sessionStorage.getItem("department") || localStorage.getItem("department") || "")
    .trim()
    .toLowerCase();
  if (dept.includes("elementary")) return "elementary";
  if (dept.includes("junior")) return "junior-high";
  if (dept.includes("senior")) return "senior-high";
  return "college";
}

const DASHBOARD_ROUTES: Record<ReportRole, string> = {
  "super-admin": "/dash",
  elementary: "/elemdash",
  "junior-high": "/jhdash",
  "senior-high": "/shdash",
  college: "/collegedash",
};

function getScopedPages(roleKey: ReportRole): QuickPageItem[] {
  const cfg = REPORT_ROLE_CONFIG[roleKey];
  const common: QuickPageItem[] = [
    { label: "Dashboard Overview", hint: "Overview", path: DASHBOARD_ROUTES[roleKey], keywords: "home metrics summary" },
    { label: "Student Violations", hint: "Reports", path: cfg.routes.sv, keywords: "offenses rules violations" },
    { label: "Complaints", hint: "Reports", path: cfg.routes.complain, keywords: "intake reports filed" },
    { label: "Investigations", hint: "Reports", path: cfg.routes.investigation, keywords: "hearings review queue" },
    { label: "Resolved Cases", hint: "Reports", path: cfg.routes.resolved, keywords: "archive completed pdf" },
    { label: "Good Moral Certificates", hint: "Certificates", path: cfg.routes.goodMoral, keywords: "clearance certificate pdf" },
  ];

  if (roleKey === "super-admin") {
    return [
      ...common,
      { label: "Elementary Roster", hint: "Departments", path: "/elementary", keywords: "students roster" },
      { label: "Junior High Roster", hint: "Departments", path: "/jh", keywords: "students roster" },
      { label: "Senior High Roster", hint: "Departments", path: "/sh", keywords: "students roster" },
      { label: "College Roster", hint: "Departments", path: "/college", keywords: "students roster" },
      { label: "Student Handbook", hint: "Rules", path: "/handbook", keywords: "offenses penalties docx" },
      { label: "Profile & Account Security", hint: "Settings", path: "/settings_profile", keywords: "password 2fa backup" },
      { label: "Activity History", hint: "Settings", path: "/user_log", keywords: "audit history logs" },
      { label: "Academic Period Settings", hint: "Settings", path: "/acad_period", keywords: "school year calendar" },
      { label: "User Accounts", hint: "Settings", path: "/user-management", keywords: "counselors sub admin associate" },
    ];
  }

  const deptMap: Record<Exclude<ReportRole, "super-admin">, QuickPageItem[]> = {
    elementary: [
      { label: "Elementary Roster", hint: "Students", path: "/elem", keywords: "students directory" },
      { label: "Student Handbook", hint: "Rules", path: "/handbook_elem", keywords: "offenses penalties" },
      { label: "Profile & Security", hint: "Settings", path: "/profile_elem", keywords: "password 2fa" },
      { label: "Activity History", hint: "Settings", path: "/elem_log", keywords: "history logs" },
      { label: "Academic Settings", hint: "Settings", path: "/elem_acad", keywords: "trimester period" },
    ],
    "junior-high": [
      { label: "Junior High Roster", hint: "Students", path: "/junior_high", keywords: "students directory" },
      { label: "Student Handbook", hint: "Rules", path: "/jh_handbook", keywords: "offenses penalties" },
      { label: "Profile & Security", hint: "Settings", path: "/jh_profile", keywords: "password 2fa" },
      { label: "Activity History", hint: "Settings", path: "/jh_log", keywords: "history logs" },
      { label: "Academic Settings", hint: "Settings", path: "/jh_acadsettings", keywords: "trimester period" },
    ],
    "senior-high": [
      { label: "Senior High Roster", hint: "Students", path: "/senior_high", keywords: "students directory" },
      { label: "Student Handbook", hint: "Rules", path: "/sh_handbook", keywords: "offenses penalties" },
      { label: "Profile & Security", hint: "Settings", path: "/sh_profile", keywords: "password 2fa" },
      { label: "Activity History", hint: "Settings", path: "/sh_log", keywords: "history logs" },
      { label: "Academic Settings", hint: "Settings", path: "/sh_acadsettings", keywords: "trimester period" },
    ],
    college: [
      { label: "College Roster", hint: "Students", path: "/ccollege", keywords: "students directory" },
      { label: "Student Handbook", hint: "Rules", path: "/c_handbook", keywords: "offenses penalties" },
      { label: "Profile & Security", hint: "Settings", path: "/c_profile", keywords: "password 2fa" },
      { label: "Activity History", hint: "Settings", path: "/c_log", keywords: "history logs" },
      { label: "Academic Settings", hint: "Settings", path: "/c_acadsettings", keywords: "semester period" },
    ],
  };

  return [...common, ...deptMap[roleKey]];
}

export default function QuickCommandModal() {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [students, setStudents] = useState<QuickStudent[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const roleKey = detectCurrentRole();
  const pages = useMemo(() => getScopedPages(roleKey), [roleKey]);

  const closePalette = () => {
    setOpen(false);
    setQuery("");
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => {
          if (prev) {
            setQuery("");
            return false;
          }
          return true;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    window.setTimeout(() => inputRef.current?.focus(), 40);
  }, [open]);

  const trimmed = query.trim().toLowerCase();

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoadingStudents(true);
      const params = new URLSearchParams({ limit: "8" });
      if (trimmed) params.set("q", trimmed);
      fetch(`/api/students/search?${params.toString()}`, { cache: "no-store", signal: controller.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then((data) => {
          if (Array.isArray(data)) setStudents(data);
        })
        .catch(() => {
          // Ignore aborted / offline quick jump search
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoadingStudents(false);
        });
    }, trimmed ? 150 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, trimmed]);

  const matchingPages = useMemo(() => {
    if (!trimmed) return pages.slice(0, 6);
    return pages
      .filter((p) => `${p.label ?? ""} ${p.hint ?? ""} ${p.keywords ?? ""}`.toLowerCase().includes(trimmed))
      .slice(0, 6);
  }, [pages, trimmed]);

  const matchingStudents = useMemo(() => students.slice(0, trimmed ? 8 : 5), [students, trimmed]);

  const jumpTo = (path: string, state?: Record<string, unknown>) => {
    closePalette();
    navigate(path, state ? { state } : undefined);
  };

  return (
    <>
      <button
        type="button"
        className="app-header__search-trigger"
        onClick={() => {
          setQuery("");
          setOpen(true);
        }}
        aria-label="Quick search students or pages (Ctrl+K)"
        title="Quick Search (Ctrl+K)"
      >
        <Search size={14} strokeWidth={2} aria-hidden="true" />
        <span className="app-header__search-label">Quick Jump...</span>
        <kbd className="app-header__search-kbd">Ctrl+K</kbd>
      </button>

      <UnifiedModal
        open={open}
        onClose={closePalette}
        size="md"
        eyebrow="Quick Navigation"
        title="Quick Search"
        subtitle="Jump directly to a student profile, report screen, or setting."
        icon={<Search size={18} />}
        footerAlign="between"
        footer={
          <>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "#64748b" }}>
              <Keyboard size={14} />
              <span>
                <strong>Ctrl+K</strong> Search · <strong>Ctrl+B</strong> Sidebar · <strong>/</strong> Filter table · <strong>Esc</strong> Close
              </span>
            </span>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              onClick={closePalette}
            >
              Close
            </button>
          </>
        }
      >
        <div className="svms-quick-search-box">
          <Search size={16} color="#64748b" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="svms-quick-search-input"
            placeholder="Search student name, LRN / ID, or page (e.g., Resolved Cases)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (matchingStudents.length > 0 && trimmed.length > 0) {
                  jumpTo(`/profile/${matchingStudents[0].student_id}`, {
                    returnTo: location.pathname,
                  });
                } else if (matchingPages.length > 0) {
                  jumpTo(matchingPages[0].path);
                }
              }
            }}
          />
          {query && (
            <button
              type="button"
              className="svms-quick-clear-btn"
              aria-label="Clear search"
              onClick={() => setQuery("")}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="svms-quick-results">
          {matchingStudents.length > 0 && (
            <div className="svms-quick-group">
              <div className="svms-quick-group-title">
                Students {loadingStudents ? "(Loading...)" : `(${matchingStudents.length})`}
              </div>
              {matchingStudents.map((s) => (
                <button
                  key={s.student_id}
                  type="button"
                  className="svms-quick-row"
                  onClick={() =>
                    jumpTo(`/profile/${s.student_id}`, {
                      returnTo: location.pathname,
                    })
                  }
                >
                  <span className="svms-quick-row-left">
                    <UserRound size={15} color="#12472d" aria-hidden="true" />
                    <span>
                      <strong>{s.full_name}</strong>
                      <span className="svms-quick-row-sub">
                        {s.student_number || "No ID"} · {s.department || "Student"}
                        {s.year_level ? ` (${s.year_level})` : ""}
                      </span>
                    </span>
                  </span>
                  <ArrowRight size={14} color="#64748b" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}

          {matchingPages.length > 0 && (
            <div className="svms-quick-group">
              <div className="svms-quick-group-title">Pages &amp; Modules</div>
              {matchingPages.map((p) => (
                <button
                  key={p.path}
                  type="button"
                  className="svms-quick-row"
                  onClick={() => jumpTo(p.path)}
                >
                  <span className="svms-quick-row-left">
                    <Compass size={15} color="#475569" aria-hidden="true" />
                    <span>
                      <strong>{p.label}</strong>
                      <span className="svms-quick-row-sub">{p.hint}</span>
                    </span>
                  </span>
                  <ArrowRight size={14} color="#64748b" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}

          {matchingStudents.length === 0 && matchingPages.length === 0 && (
            <div style={{ textAlign: "center", padding: "24px 12px", fontSize: 13, color: "#64748b" }}>
              No matching students or pages found for &ldquo;{query}&rdquo;.
            </div>
          )}
        </div>
      </UnifiedModal>
    </>
  );
}
