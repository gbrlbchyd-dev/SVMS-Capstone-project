import { type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import {
  REPORT_ROLE_CONFIG,
  type ReportRole,
  type ReportSectionKey,
  type ReportSubmoduleSwitchState,
} from "../lib/reportNavigation";

interface ReportShellHeaderProps {
  role: ReportRole;
  activeSection: ReportSectionKey;
  switchState?: ReportSubmoduleSwitchState;
  eyebrow?: string;
  title: string;
  titleBadge?: ReactNode;
  subtitle: string;
  actions?: ReactNode;
}

const ROLE_DASHBOARD_ROUTE: Record<ReportRole, { label: string; path: string }> = {
  "super-admin": { label: "Super Admin Dashboard", path: "/dash" },
  elementary: { label: "Elementary Dashboard", path: "/elemdash" },
  "junior-high": { label: "Junior High Dashboard", path: "/jhdash" },
  "senior-high": { label: "Senior High Dashboard", path: "/shdash" },
  college: { label: "College Dashboard", path: "/collegedash" },
};

export default function ReportShellHeader({
  role,
  eyebrow = "Reports & Case Operations",
  title,
  titleBadge,
  subtitle,
  actions,
}: ReportShellHeaderProps) {
  const config = REPORT_ROLE_CONFIG[role];
  const dashMeta = ROLE_DASHBOARD_ROUTE[role] || ROLE_DASHBOARD_ROUTE["super-admin"];

  return (
    <header className="rpt-header-bar">
      <div className="rpt-header-left">
        {/* Jakob's Law: Familiar Interactive Breadcrumb Navigation */}
        <nav className="svms-ux-breadcrumb" aria-label="Reports module breadcrumb">
          <Link to={dashMeta.path} className="svms-ux-crumb">
            {dashMeta.label}
          </Link>
          <span className="svms-ux-crumb-sep" aria-hidden="true">
            /
          </span>
          <span className="svms-ux-crumb">{eyebrow}</span>
          <span className="svms-ux-crumb-sep" aria-hidden="true">
            /
          </span>
          <span className="svms-ux-crumb is-current">{title}</span>
        </nav>
        <div className="rpt-title-row">
          <h1 className="rpt-title">{title}</h1>
          {titleBadge}
          <span className="rpt-role-chip">
            <ShieldCheck size={13} strokeWidth={1.75} aria-hidden="true" />
            {config.roleLabel}
          </span>
        </div>
        <p className="rpt-subtitle">{subtitle}</p>
      </div>

      {actions && (
        <div
          className="rpt-header-actions svms-common-region"
          style={{ marginLeft: "auto", flexShrink: 0 }}
          role="group"
          aria-label={`${title} primary actions`}
        >
          {actions}
        </div>
      )}
    </header>
  );
}
