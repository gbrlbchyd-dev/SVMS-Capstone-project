import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { FileSearch, FileText, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  REPORT_ROLE_CONFIG,
  type ReportRole,
  type ReportSectionKey,
  type ReportSubmoduleSwitchState,
} from "../lib/reportNavigation";
import { useStudentNotifications } from "../lib/studentNotifications";

interface ReportShellHeaderProps {
  role: ReportRole;
  activeSection: ReportSectionKey;
  switchState: ReportSubmoduleSwitchState;
  eyebrow?: string;
  title: string;
  titleBadge?: ReactNode;
  subtitle: string;
  actions?: ReactNode;
}

const SUBNAV_ITEMS: Array<{
  key: ReportSectionKey;
  label: string;
}> = [
    { key: "sv", label: "Student Violations" },
    { key: "complain", label: "Complaints" },
    { key: "investigation", label: "Investigations" },
  ];

export default function ReportShellHeader({
  role,
  activeSection,
  switchState,
  eyebrow = "Reports & Case Operations",
  title,
  titleBadge,
  subtitle,
  actions,
}: ReportShellHeaderProps) {
  const config = REPORT_ROLE_CONFIG[role];
  const { violations, investigations } = useStudentNotifications(config.fixedDepartment);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      window.dispatchEvent(new Event("resize"));
    });
    return () => cancelAnimationFrame(rafId);
  }, [violations.total, investigations.total]);

  return (
    <header className="rpt-header-bar">
      <div className="rpt-header-left">
        <span className="rpt-eyebrow">{eyebrow}</span>
        <div className="rpt-title-row">
          <h1 className="rpt-title">{title}</h1>
          {titleBadge}
          <span className="rpt-role-chip">
            <ShieldCheck size={13} strokeWidth={2} aria-hidden="true" />
            {config.roleLabel}
          </span>
        </div>
        <p className="rpt-subtitle">{subtitle}</p>
      </div>

      <div className="rpt-header-actions" style={{ marginLeft: "auto", flexShrink: 0 }}>
        {actions}
        <nav className="rpt-subnav" aria-label="Switch reports module">
          <span className="rpt-subnav-thumb" style={switchState.thumbStyle} aria-hidden="true" />
          {SUBNAV_ITEMS.map(({ key, label }, index) => {
            const count =
              key === "sv"
                ? violations.total
                : key === "investigation"
                  ? investigations.total
                  : 0;
            const badgeTone =
              key === "sv"
                ? "violations"
                : key === "investigation"
                  ? "investigations"
                  : null;
            const TabIcon =
              key === "sv"
                ? ShieldAlert
                : key === "investigation"
                  ? FileSearch
                  : FileText;

            return (
              <Link
                key={key}
                ref={switchState.setItemRef(index)}
                to={config.routes[key]}
                className={`rpt-subnav-btn ${activeSection === key ? "is-active" : ""}`}
              >
                <TabIcon size={13} strokeWidth={2} className="rpt-subnav-icon" aria-hidden="true" />
                <span>{label}</span>
                {badgeTone && count > 0 && (
                  <span
                    className={`rpt-subnav-badge rpt-subnav-badge--${badgeTone}`}
                    aria-label={`${count} listed records`}
                  >
                    {count > 99 ? "99+" : count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
