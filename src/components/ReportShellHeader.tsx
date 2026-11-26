import { type ReactNode } from "react";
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

export default function ReportShellHeader({
  role,
  title,
  titleBadge,
  subtitle,
  actions,
}: ReportShellHeaderProps) {
  const config = REPORT_ROLE_CONFIG[role];

  return (
    <header className="rpt-header-bar">
      <div className="rpt-header-left">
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
