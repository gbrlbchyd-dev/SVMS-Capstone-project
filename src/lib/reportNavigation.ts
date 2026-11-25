import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

export type ReportRole =
  | "super-admin"
  | "elementary"
  | "junior-high"
  | "senior-high"
  | "college";

export type ReportSectionKey = "sv" | "complain" | "investigation" | "resolved" | "good-moral";

export interface ReportRoleConfig {
  role: ReportRole;
  roleLabel: string;
  accent: string;
  fixedDepartment?: string;
  routes: {
    sv: string;
    complain: string;
    investigation: string;
    investigationReport: string;
    resolved: string;
    goodMoral: string;
  };
}

export const REPORT_ROLE_CONFIG: Record<ReportRole, ReportRoleConfig> = {
  "super-admin": {
    role: "super-admin",
    roleLabel: "Super Admin",
    accent: "#22c55e",
    routes: {
      sv: "/sv",
      complain: "/complain",
      investigation: "/investigation",
      investigationReport: "/investigation-report",
      resolved: "/resolved-cases",
      goodMoral: "/good-moral",
    },
  },
  elementary: {
    role: "elementary",
    roleLabel: "Elementary",
    accent: "#86efac",
    fixedDepartment: "Elementary",
    routes: {
      sv: "/svelem",
      complain: "/complain_elem",
      investigation: "/investigation_elem",
      investigationReport: "/reportinvestigation_elem",
      resolved: "/resolved_elem",
      goodMoral: "/good_moral_elem",
    },
  },
  "junior-high": {
    role: "junior-high",
    roleLabel: "Junior High School",
    accent: "#5eead4",
    fixedDepartment: "Junior High",
    routes: {
      sv: "/jh_sv",
      complain: "/jh_complain",
      investigation: "/jh_investigation",
      investigationReport: "/jh_investigation-report",
      resolved: "/jh_resolved",
      goodMoral: "/jh_good_moral",
    },
  },
  "senior-high": {
    role: "senior-high",
    roleLabel: "Senior High School",
    accent: "#bef264",
    fixedDepartment: "Senior High School",
    routes: {
      sv: "/sh_sv",
      complain: "/sh_complain",
      investigation: "/sh_investigation",
      investigationReport: "/sh_investigationReport",
      resolved: "/sh_resolved",
      goodMoral: "/sh_good_moral",
    },
  },
  college: {
    role: "college",
    roleLabel: "College",
    accent: "#6ee7b7",
    fixedDepartment: "College",
    routes: {
      sv: "/c_sv",
      complain: "/c_complain",
      investigation: "/c_investigation",
      investigationReport: "/c_investigationReport",
      resolved: "/c_resolved",
      goodMoral: "/c_good_moral",
    },
  },
};

export const REPORT_SUBMODULE_ORDER: ReportSectionKey[] = [
  "sv",
  "complain",
  "investigation",
  "resolved",
  "good-moral",
];

export interface ReportSubmoduleSwitchState {
  thumbStyle: CSSProperties;
  setItemRef: (index: number) => (el: HTMLElement | null) => void;
  switchDirClass: string;
}

export function useGlidingThumb(activeIndex: number, keyDep?: string | number) {
  const itemRefs = useRef<Array<HTMLElement | null>>([]);
  const [thumbStyle, setThumbStyle] = useState<CSSProperties>({ opacity: 0 });

  const measure = useCallback(() => {
    const activeEl = itemRefs.current[activeIndex];
    if (!activeEl) return;
    setThumbStyle({
      opacity: 1,
      width: `${activeEl.offsetWidth}px`,
      transform: `translateX(${activeEl.offsetLeft}px)`,
    });
  }, [activeIndex]);

  useLayoutEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure, keyDep]);

  const setItemRef = useCallback(
    (index: number) => (el: HTMLElement | null) => {
      itemRefs.current[index] = el;
    },
    [],
  );

  return { thumbStyle, setItemRef };
}

/**
 * Cross-route gliding thumb + directional stage animation for segmented submodule bars.
 */
export function usePersistentSubnavSwitch<K extends string>(
  storageScope: string,
  order: readonly K[],
  activeSection: K,
): ReportSubmoduleSwitchState {
  const activeTabIndex = order.indexOf(activeSection);
  const indexKey = `${storageScope}:prevIdx`;
  const rectKey = `${storageScope}:prevRect`;

  const itemRefs = useRef<Array<HTMLElement | null>>([]);
  const [thumbStyle, setThumbStyle] = useState<CSSProperties>({ opacity: 0 });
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

  useLayoutEffect(() => {
    if (activeTabIndex < 0) return;
    const activeEl = itemRefs.current[activeTabIndex];
    if (!activeEl) return;

    const nextLeft = activeEl.offsetLeft;
    const nextWidth = activeEl.offsetWidth;
    let prevRect: { left: number; width: number } | null = null;
    try {
      const storedRect = sessionStorage.getItem(rectKey);
      if (storedRect) prevRect = JSON.parse(storedRect) as { left: number; width: number };
    } catch {
      prevRect = null;
    }

    let raf1 = 0;
    let raf2 = 0;

    if (prevRect && (prevRect.left !== nextLeft || prevRect.width !== nextWidth)) {
      setThumbStyle({
        opacity: 1,
        width: `${prevRect.width}px`,
        transform: `translateX(${prevRect.left}px)`,
        transition: "none",
      });
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setThumbStyle({
            opacity: 1,
            width: `${nextWidth}px`,
            transform: `translateX(${nextLeft}px)`,
          });
          sessionStorage.setItem(indexKey, String(activeTabIndex));
          sessionStorage.setItem(rectKey, JSON.stringify({ left: nextLeft, width: nextWidth }));
        });
      });
    } else {
      setThumbStyle({
        opacity: 1,
        width: `${nextWidth}px`,
        transform: `translateX(${nextLeft}px)`,
      });
      raf1 = requestAnimationFrame(() => {
        sessionStorage.setItem(indexKey, String(activeTabIndex));
        sessionStorage.setItem(rectKey, JSON.stringify({ left: nextLeft, width: nextWidth }));
      });
    }

    return () => {
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [activeTabIndex, indexKey, rectKey]);

  useLayoutEffect(() => {
    const onResize = () => {
      const activeEl = itemRefs.current[activeTabIndex];
      if (!activeEl) return;
      setThumbStyle({
        opacity: 1,
        width: `${activeEl.offsetWidth}px`,
        transform: `translateX(${activeEl.offsetLeft}px)`,
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [activeTabIndex]);

  const setItemRef = useCallback(
    (index: number) => (el: HTMLElement | null) => {
      itemRefs.current[index] = el;
    },
    [],
  );

  return { thumbStyle, setItemRef, switchDirClass };
}

/**
 * Mirrors DepartmentRosterWorkspace's cross-route gliding thumb + directional
 * stage animation for switching across the 3 Report sub-modules.
 */
export function useReportSubmoduleSwitch(
  role: ReportRole,
  activeSection: ReportSectionKey,
): ReportSubmoduleSwitchState {
  return usePersistentSubnavSwitch(`svms:rpt:${role}`, REPORT_SUBMODULE_ORDER, activeSection);
}
