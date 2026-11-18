import { type CSSProperties } from "react";
import logo from "../assets/marcellino.svg";
import IncidentNotificationMenu from "./IncidentNotificationMenu";
import RoleIdentity from "./RoleIdentity";

interface AppHeaderProps {
  moduleName: string;
  accent?: string;
}

export default function AppHeader({ moduleName, accent = "#22c55e" }: AppHeaderProps) {
  return (
    <header className="sve-topbar app-header" style={{ "--module-accent": accent } as CSSProperties}>
      <div className="app-header__brand">
        <img className="app-header__logo" src={logo} alt="Student Violation Monitoring System" />
        <span className="app-header__school">SVMS</span>
        <span className="app-header__module">{moduleName}</span>
      </div>
      <div className="app-header__actions">
        <IncidentNotificationMenu />
        <RoleIdentity />
      </div>
    </header>
  );
}
