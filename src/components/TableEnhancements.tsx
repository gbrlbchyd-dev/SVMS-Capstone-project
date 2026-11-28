import { useCallback, useEffect, useState, type ReactNode, type RefObject } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Columns2, Maximize2, Minimize2, Rows3, X } from "lucide-react";

export interface FilterChipItem {
  key: string;
  label: string;
  onRemove: () => void;
}

export function useTableLayoutPrefs(storageScope: string) {
  const railKey = `svms:tbl:${storageScope}:rail`;
  const denseKey = `svms:tbl:${storageScope}:dense`;

  const [railCollapsed, setRailCollapsed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(railKey) === "1";
    } catch {
      return false;
    }
  });

  const [dense, setDense] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(denseKey) === "1";
    } catch {
      return false;
    }
  });

  const toggleRail = useCallback(() => {
    setRailCollapsed((prev) => {
      const next = !prev;
      try {
        sessionStorage.setItem(railKey, next ? "1" : "0");
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }, [railKey]);

  const toggleDense = useCallback(() => {
    setDense((prev) => {
      const next = !prev;
      try {
        sessionStorage.setItem(denseKey, next ? "1" : "0");
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }, [denseKey]);

  return { railCollapsed, toggleRail, dense, toggleDense };
}

interface TablePanelControlsProps {
  dense?: boolean;
  onToggleDense?: () => void;
  railCollapsed?: boolean;
  onToggleRail?: () => void;
}

export function TablePanelControls({
  dense = false,
  onToggleDense,
  railCollapsed,
  onToggleRail,
}: TablePanelControlsProps) {
  return (
    <div className="svms-tbl-controls">
      {typeof onToggleDense === "function" && (
        <button
          type="button"
          className={`svms-tbl-toolbtn ${dense ? "is-active" : ""}`}
          onClick={onToggleDense}
          aria-pressed={dense}
          title={dense ? "Switch to comfortable row height" : "Switch to compact row density"}
        >
          <Rows3 size={13} aria-hidden="true" />
          <span>{dense ? "Compact" : "Comfy"}</span>
        </button>
      )}
      {typeof railCollapsed === "boolean" && onToggleRail && (
        <button
          type="button"
          className={`svms-tbl-toolbtn ${railCollapsed ? "is-active" : ""}`}
          onClick={onToggleRail}
          aria-pressed={railCollapsed}
          title={railCollapsed ? "Show right summary rail" : "Expand table to full width"}
        >
          {railCollapsed ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
          <span>{railCollapsed ? "Show Rail" : "Expand"}</span>
        </button>
      )}
    </div>
  );
}

const DEPT_PILL_META: Record<string, { short: string; full: string; tone: string }> = {
  elementary: { short: "ELEM", full: "Elementary Department", tone: "elem" },
  "junior high": { short: "JHS", full: "Junior High School", tone: "jhs" },
  "senior high": { short: "SHS", full: "Senior High School", tone: "shs" },
  college: { short: "COLLEGE", full: "College Department", tone: "college" },
};

export function DepartmentPill({ department }: { department?: string | null }) {
  const raw = String(department || "").trim();
  const low = raw.toLowerCase();
  let meta: { short: string; full: string; tone: string };
  if (!raw || low === "general") {
    meta = { short: raw || "GEN", full: raw || "General", tone: "neutral" };
  } else if (low.includes("elementary") || low === "elem") {
    meta = DEPT_PILL_META.elementary;
  } else if (low.includes("junior")) {
    meta = DEPT_PILL_META["junior high"];
  } else if (low.includes("senior")) {
    meta = DEPT_PILL_META["senior high"];
  } else if (low.includes("college")) {
    meta = DEPT_PILL_META.college;
  } else {
    meta = { short: raw.slice(0, 8).toUpperCase(), full: raw, tone: "neutral" };
  }

  return (
    <span className={`svms-dept-pill is-${meta.tone}`} title={meta.full}>
      {meta.short}
    </span>
  );
}

function getInitials(name?: string | null): string {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function StudentAvatarBadge({
  name,
  photoUrl,
}: {
  name?: string | null;
  photoUrl?: string | null;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(photoUrl && failedUrl !== photoUrl);

  return (
    <span className="svms-row-avatar" aria-hidden="true">
      {showImage ? (
        <img
          src={photoUrl || ""}
          alt=""
          className="svms-row-avatar-img"
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(photoUrl || null)}
        />
      ) : (
        <span className="svms-row-avatar-initials">{getInitials(name)}</span>
      )}
    </span>
  );
}

export function ActiveFilterChips({
  chips,
  onClearAll,
}: {
  chips: FilterChipItem[];
  onClearAll?: () => void;
}) {
  if (chips.length === 0) return null;
  return (
    <div className="svms-filter-chips" role="region" aria-label="Active table filters">
      <span className="svms-filter-chips-label">
        <Columns2 size={12} aria-hidden="true" />
        Active Filters:
      </span>
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          className="svms-filter-chip"
          onClick={chip.onRemove}
          title={`Remove ${chip.label} filter`}
        >
          <span>{chip.label}</span>
          <X size={12} className="svms-filter-chip-x" aria-hidden="true" />
        </button>
      ))}
      {onClearAll && chips.length > 1 && (
        <button type="button" className="svms-filter-clear-all" onClick={onClearAll}>
          Clear all
        </button>
      )}
    </div>
  );
}

interface SortableThProps {
  label: ReactNode;
  active: boolean;
  direction?: "asc" | "desc";
  onClick: () => void;
  align?: "left" | "right";
  style?: React.CSSProperties;
}

export function SortableTh({
  label,
  active,
  direction = "asc",
  onClick,
  align = "left",
  style,
}: SortableThProps) {
  return (
    <th style={style}>
      <button
        type="button"
        className={`svms-th-sort ${active ? "is-active" : ""} ${align === "right" ? "is-right" : ""}`}
        onClick={onClick}
        title="Click to sort by this column"
      >
        <span>{label}</span>
        {active ? (
          direction === "asc" ? (
            <ArrowUp size={12} aria-hidden="true" />
          ) : (
            <ArrowDown size={12} aria-hidden="true" />
          )
        ) : (
          <ArrowUpDown size={11} style={{ opacity: 0.48 }} aria-hidden="true" />
        )}
      </button>
    </th>
  );
}

export function safeLower(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

export function matchesSearchFields(query: string, fields: unknown[]): boolean {
  const q = safeLower(query);
  if (!q) return true;
  return fields.some((field) => String(field ?? "").toLowerCase().includes(q));
}

export function safeLocaleCompare(a: unknown, b: unknown): number {
  return String(a ?? "").localeCompare(String(b ?? ""), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

export function useDebouncedValue<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

/**
 * Focuses the workspace search input when pressing '/' (outside form fields) or Ctrl+K / Cmd+K,
 * and clears or blurs on Escape when focused.
 */
export function useWorkspaceSearchShortcut(
  inputRef: RefObject<HTMLInputElement | null>,
  onClear?: () => void,
) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const input = inputRef.current;
      if (!input) return;

      const isKShortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (isKShortcut || (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditable)) {
        event.preventDefault();
        input.focus();
        input.select();
        return;
      }

      if (event.key === "Escape" && document.activeElement === input) {
        if (input.value && onClear) {
          onClear();
        } else {
          input.blur();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inputRef, onClear]);
}

export function TableLoadingRows({
  colSpan,
  rows = 5,
}: {
  colSpan: number;
  rows?: number;
}) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <tr key={`skel-row-${rowIdx}`} aria-hidden={rowIdx > 0}>
          <td colSpan={colSpan} style={{ padding: "10px 14px" }}>
            <div className="svms-skeleton-row">
              <span className="svms-skeleton svms-skeleton--cell-sm" />
              <span className="svms-skeleton svms-skeleton--cell-lg" />
              <span className="svms-skeleton svms-skeleton--cell-md" />
              <span className="svms-skeleton svms-skeleton--cell-sm" />
            </div>
          </td>
        </tr>
      ))}
    </>
  );
}
