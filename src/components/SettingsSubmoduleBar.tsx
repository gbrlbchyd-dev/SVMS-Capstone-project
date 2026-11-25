import { Link } from "react-router-dom";
import type { SidebarVariant } from "./AdminSidebar";

const DASHBOARD_ROUTE_BY_VARIANT: Record<SidebarVariant, { label: string; path: string }> = {
  "super-admin": { label: "Super Admin Dashboard", path: "/dash" },
  elementary: { label: "Elementary Dashboard", path: "/elemdash" },
  "junior-high": { label: "Junior High Dashboard", path: "/jhdash" },
  "senior-high": { label: "Senior High Dashboard", path: "/shdash" },
  college: { label: "College Dashboard", path: "/collegedash" },
};

export function SettingsBreadcrumb({
  variant,
  currentLabel,
}: {
  variant: SidebarVariant;
  currentLabel: string;
}) {
  const dash = DASHBOARD_ROUTE_BY_VARIANT[variant] || DASHBOARD_ROUTE_BY_VARIANT["super-admin"];
  return (
    <nav className="svms-ux-breadcrumb" aria-label="Settings breadcrumb">
      <Link to={dash.path} className="svms-ux-crumb">
        {dash.label}
      </Link>
      <span className="svms-ux-crumb-sep" aria-hidden="true">
        /
      </span>
      <span className="svms-ux-crumb">Settings &amp; Security</span>
      <span className="svms-ux-crumb-sep" aria-hidden="true">
        /
      </span>
      <span className="svms-ux-crumb is-current">{currentLabel}</span>
    </nav>
  );
}
