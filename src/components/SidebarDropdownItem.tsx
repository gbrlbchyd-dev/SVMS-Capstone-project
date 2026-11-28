import { createElement, type ReactNode } from "react";
import { getSidebarIcon } from "../lib/sidebarIcons";

interface SidebarDropdownItemProps {
  children: ReactNode;
}

export default function SidebarDropdownItem({ children }: SidebarDropdownItemProps) {
  const label = typeof children === "string" ? children : "";

  return (
    <span className="sidebar-dropdown-item__content">
      {createElement(getSidebarIcon(label), {
        className: "sidebar-dropdown-item__logo",
        size: 16,
        strokeWidth: 2,
        "aria-hidden": true,
      })}
      <span>{children}</span>
    </span>
  );
}
