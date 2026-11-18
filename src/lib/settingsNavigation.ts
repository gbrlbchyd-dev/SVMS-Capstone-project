import { useEffect, useState } from "react";
import type { SidebarVariant } from "../components/AdminSidebar";

export type SettingsSectionKey = "profile" | "activity" | "academic" | "users";

export interface SettingsSwitchState {
  switchDirClass: string;
}

export function useSettingsSubmoduleSwitch(
  role: SidebarVariant,
  activeSection: SettingsSectionKey,
): SettingsSwitchState {
  const order: SettingsSectionKey[] =
    role === "super-admin"
      ? ["profile", "activity", "academic", "users"]
      : ["profile", "activity", "academic"];
  const activeTabIndex = order.indexOf(activeSection);
  const indexKey = `svms:set:${role}:prevIdx`;

  const [switchDirClass] = useState<string>(() => {
    if (activeTabIndex < 0) return "is-switch-fade";
    try {
      const prevIndexRaw = sessionStorage.getItem(indexKey);
      const prevIndex = prevIndexRaw !== null ? Number(prevIndexRaw) : Number.NaN;
      if (!Number.isNaN(prevIndex) && prevIndex !== activeTabIndex) {
        return activeTabIndex > prevIndex ? "is-switch-next" : "is-switch-prev";
      }
    } catch {
      return "is-switch-fade";
    }
    return "is-switch-fade";
  });

  useEffect(() => {
    if (activeTabIndex < 0) return;
    try {
      sessionStorage.setItem(indexKey, String(activeTabIndex));
    } catch {
      // Ignore storage errors
    }
  }, [activeTabIndex, indexKey]);

  return { switchDirClass };
}
