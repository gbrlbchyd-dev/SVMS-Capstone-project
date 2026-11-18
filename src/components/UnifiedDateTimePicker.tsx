import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
} from "lucide-react";
import type { UnifiedSelectChangeEvent } from "./UnifiedSelect";

const CLOSE_DURATION_MS = 155;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

interface FloatingCoords {
  top?: number;
  bottom?: number;
  left: number;
  placement: "bottom" | "top";
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function parseIsoDate(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(year, month - 1, day);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function formatDisplayDate(value: string): string {
  const parsed = parseIsoDate(value);
  if (!parsed) return "";
  return `${MONTH_SHORT[parsed.month - 1]} ${pad2(parsed.day)}, ${parsed.year}`;
}

function parseTime24(value: string): { hour12: number; minute: number; period: "AM" | "PM" } | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!match) return null;
  const hour24 = Number(match[1]);
  const minute = Number(match[2]);
  if (hour24 < 0 || hour24 > 23 || minute < 0 || minute > 59) return null;
  const period: "AM" | "PM" = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return { hour12, minute, period };
}

function toTime24(hour12: number, minute: number, period: "AM" | "PM"): string {
  let hour24 = hour12 % 12;
  if (period === "PM") hour24 += 12;
  return `${pad2(hour24)}:${pad2(minute)}`;
}

function formatDisplayTime(value: string): string {
  const parsed = parseTime24(value);
  if (!parsed) return "";
  return `${pad2(parsed.hour12)}:${pad2(parsed.minute)} ${parsed.period}`;
}

function computeFloatingCoords(
  trigger: HTMLElement,
  panelWidth: number,
  panelHeight: number,
  align: "left" | "right",
): FloatingCoords {
  const rect = trigger.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 8;
  const gap = 6;

  const spaceBelow = vh - rect.bottom - margin - gap;
  const spaceAbove = rect.top - margin - gap;
  const flipTop = spaceBelow < panelHeight && spaceAbove > spaceBelow;

  const effectiveWidth = Math.min(panelWidth, vw - margin * 2);
  let left = align === "right" ? rect.right - effectiveWidth : rect.left;
  left = Math.max(margin, Math.min(left, vw - effectiveWidth - margin));

  if (flipTop) {
    return {
      bottom: Math.max(margin, vh - rect.top + gap),
      left,
      placement: "top",
    };
  }

  return {
    top: Math.max(margin, Math.min(rect.bottom + gap, vh - Math.min(panelHeight, vh - margin * 2) - margin)),
    left,
    placement: "bottom",
  };
}

interface BasePickerProps {
  value?: string;
  onChange?: (event: UnifiedSelectChangeEvent) => void;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  id?: string;
  name?: string;
  className?: string;
  style?: CSSProperties;
  disabled?: boolean;
  required?: boolean;
  align?: "left" | "right";
  "aria-label"?: string;
}

export interface UnifiedDatePickerProps extends BasePickerProps {
  min?: string;
  max?: string;
}

export function UnifiedDatePicker({
  value = "",
  onChange,
  onValueChange,
  placeholder = "Select date...",
  id,
  name,
  className = "",
  style,
  disabled = false,
  required = false,
  align = "left",
  min,
  max,
  "aria-label": ariaLabel,
}: UnifiedDatePickerProps) {
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const parsedValue = useMemo(() => parseIsoDate(value), [value]);

  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [showMonthYearGrid, setShowMonthYearGrid] = useState(false);
  const [viewYear, setViewYear] = useState(() => parsedValue?.year ?? today.getFullYear());
  const [viewMonth, setViewMonth] = useState(() =>
    parsedValue ? parsedValue.month - 1 : today.getMonth(),
  );
  const [coords, setCoords] = useState<FloatingCoords>({ top: 0, left: 0, placement: "bottom" });

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearCloseTimer();
  }, []);

  const closePopover = useCallback((restoreFocus = false) => {
    if (!isOpen || isClosing) return;
    setIsClosing(true);
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setIsOpen(false);
      setIsClosing(false);
      setShowMonthYearGrid(false);
      closeTimerRef.current = null;
    }, CLOSE_DURATION_MS);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, [isOpen, isClosing]);

  const openPopover = () => {
    if (disabled) return;
    clearCloseTimer();
    const target = parsedValue
      ? { year: parsedValue.year, monthIndex: parsedValue.month - 1 }
      : { year: today.getFullYear(), monthIndex: today.getMonth() };
    setViewYear(target.year);
    setViewMonth(target.monthIndex);
    setShowMonthYearGrid(false);
    setIsClosing(false);
    setIsOpen(true);
  };

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    setCoords(computeFloatingCoords(triggerRef.current, 292, 344, align));
  }, [align]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      closePopover(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closePopover(true);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isOpen, closePopover]);

  const emitDate = (nextIso: string) => {
    const syntheticEvent: UnifiedSelectChangeEvent = {
      target: { value: nextIso, name, id },
      currentTarget: { value: nextIso, name, id },
    };
    onChange?.(syntheticEvent);
    onValueChange?.(nextIso);
  };

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInCurrent = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrev = new Date(viewYear, viewMonth, 0).getDate();

    const cells: { iso: string; day: number; outside: boolean }[] = [];

    for (let i = firstWeekday - 1; i >= 0; i--) {
      const day = daysInPrev - i;
      const d = new Date(viewYear, viewMonth - 1, day);
      cells.push({
        iso: toIsoDate(d.getFullYear(), d.getMonth(), d.getDate()),
        day,
        outside: true,
      });
    }

    for (let day = 1; day <= daysInCurrent; day++) {
      cells.push({
        iso: toIsoDate(viewYear, viewMonth, day),
        day,
        outside: false,
      });
    }

    const remaining = 42 - cells.length;
    for (let day = 1; day <= remaining; day++) {
      const d = new Date(viewYear, viewMonth + 1, day);
      cells.push({
        iso: toIsoDate(d.getFullYear(), d.getMonth(), d.getDate()),
        day,
        outside: true,
      });
    }

    return cells;
  }, [viewYear, viewMonth]);

  const stepMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const isDisabledIso = (iso: string): boolean => {
    if (min && iso < min) return true;
    if (max && iso > max) return true;
    return false;
  };

  const todayIso = toIsoDate(today.getFullYear(), today.getMonth(), today.getDate());
  const displayLabel = formatDisplayDate(value);

  return (
    <div className="svms-dt-wrap" style={style}>
      {required && (
        <input
          className="svms-dt-native-proxy"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
        />
      )}
      <button
        ref={triggerRef}
        id={id}
        name={name}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={isOpen && !isClosing}
        aria-controls={isOpen ? panelId : undefined}
        aria-label={ariaLabel}
        className={`svms-dd-trigger svms-dt-trigger ${
          isOpen && !isClosing ? "is-open" : ""
        } ${!displayLabel ? "is-placeholder" : ""} ${className}`.trim()}
        onClick={() => {
          if (isOpen && !isClosing) closePopover(false);
          else openPopover();
        }}
      >
        <span className="svms-dt-leading">
          <Calendar size={15} className="svms-dt-icon" aria-hidden="true" />
          <span className="svms-dd-value">{displayLabel || placeholder}</span>
        </span>
        <ChevronDown size={15} className="svms-dd-chevron" aria-hidden="true" />
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label="Date picker"
            data-svms-dd-portal="true"
            className={`svms-dd-menu svms-dt-popover svms-cal-menu ${
              coords.placement === "top" ? "is-top" : "is-bottom"
            } ${isClosing ? "is-closing" : "is-opening"}`}
            style={{
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
            }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="svms-cal-header">
              <button
                type="button"
                className="svms-cal-nav-btn"
                aria-label="Previous month"
                onClick={() => (showMonthYearGrid ? setViewYear((y) => y - 1) : stepMonth(-1))}
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                className="svms-cal-title-btn"
                onClick={() => setShowMonthYearGrid((prev) => !prev)}
                title="Switch month or year"
              >
                <span>
                  {showMonthYearGrid ? viewYear : `${MONTH_NAMES[viewMonth]} ${viewYear}`}
                </span>
                <ChevronDown
                  size={13}
                  style={{
                    transform: showMonthYearGrid ? "rotate(180deg)" : undefined,
                    transition: "transform 160ms ease",
                  }}
                />
              </button>
              <button
                type="button"
                className="svms-cal-nav-btn"
                aria-label="Next month"
                onClick={() => (showMonthYearGrid ? setViewYear((y) => y + 1) : stepMonth(1))}
              >
                <ChevronRight size={15} />
              </button>
            </div>

            {showMonthYearGrid ? (
              <div className="svms-cal-month-grid">
                {MONTH_SHORT.map((label, idx) => (
                  <button
                    key={label}
                    type="button"
                    className={`svms-cal-ym-pill ${viewMonth === idx ? "is-active" : ""}`}
                    onClick={() => {
                      setViewMonth(idx);
                      setShowMonthYearGrid(false);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <div className="svms-cal-weekdays">
                  {WEEKDAYS.map((day) => (
                    <span key={day} className="svms-cal-weekday">
                      {day}
                    </span>
                  ))}
                </div>
                <div className="svms-cal-grid">
                  {calendarCells.map((cell) => {
                    const isSelected = cell.iso === value;
                    const isToday = cell.iso === todayIso;
                    const isCellDisabled = isDisabledIso(cell.iso);
                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        disabled={isCellDisabled}
                        className={`svms-cal-day ${cell.outside ? "is-outside" : ""} ${
                          isToday ? "is-today" : ""
                        } ${isSelected ? "is-selected" : ""}`.trim()}
                        onClick={() => {
                          emitDate(cell.iso);
                          closePopover(true);
                        }}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div className="svms-dt-footer">
              <button
                type="button"
                className="svms-dt-footer-btn"
                disabled={isDisabledIso(todayIso)}
                onClick={() => {
                  emitDate(todayIso);
                  closePopover(true);
                }}
              >
                Today
              </button>
              {!required ? (
                <button
                  type="button"
                  className="svms-dt-footer-btn"
                  onClick={() => {
                    emitDate("");
                    closePopover(true);
                  }}
                >
                  Clear
                </button>
              ) : (
                <button
                  type="button"
                  className="svms-dt-footer-btn is-primary"
                  onClick={() => closePopover(true)}
                >
                  Done
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

const HOURS_12 = Array.from({ length: 12 }, (_, idx) => idx + 1);
const MINUTES_60 = Array.from({ length: 60 }, (_, idx) => idx);

export interface UnifiedTimePickerProps extends BasePickerProps {}

export function UnifiedTimePicker({
  value = "",
  onChange,
  onValueChange,
  placeholder = "Select time...",
  id,
  name,
  className = "",
  style,
  disabled = false,
  required = false,
  align = "left",
  "aria-label": ariaLabel,
}: UnifiedTimePickerProps) {
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const hourListRef = useRef<HTMLDivElement | null>(null);
  const minListRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const parsedValue = useMemo(() => parseTime24(value), [value]);

  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [coords, setCoords] = useState<FloatingCoords>({ top: 0, left: 0, placement: "bottom" });

  const activeParts = useMemo(() => {
    if (parsedValue) return parsedValue;
    return { hour12: 8, minute: 0, period: "AM" as const };
  }, [parsedValue]);

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearCloseTimer();
  }, []);

  const closePopover = useCallback((restoreFocus = false) => {
    if (!isOpen || isClosing) return;
    setIsClosing(true);
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setIsOpen(false);
      setIsClosing(false);
      closeTimerRef.current = null;
    }, CLOSE_DURATION_MS);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, [isOpen, isClosing]);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    setCoords(computeFloatingCoords(triggerRef.current, 254, 294, align));
  }, [align]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const activeHourEl = hourListRef.current?.querySelector<HTMLElement>(".is-selected");
    const activeMinEl = minListRef.current?.querySelector<HTMLElement>(".is-selected");
    activeHourEl?.scrollIntoView({ block: "center" });
    activeMinEl?.scrollIntoView({ block: "center" });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      closePopover(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closePopover(true);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isOpen, closePopover]);

  const emitTime = (nextTime24: string) => {
    const syntheticEvent: UnifiedSelectChangeEvent = {
      target: { value: nextTime24, name, id },
      currentTarget: { value: nextTime24, name, id },
    };
    onChange?.(syntheticEvent);
    onValueChange?.(nextTime24);
  };

  const displayLabel = formatDisplayTime(value);

  return (
    <div className="svms-dt-wrap" style={style}>
      {required && (
        <input
          className="svms-dt-native-proxy"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
        />
      )}
      <button
        ref={triggerRef}
        id={id}
        name={name}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={isOpen && !isClosing}
        aria-controls={isOpen ? panelId : undefined}
        aria-label={ariaLabel}
        className={`svms-dd-trigger svms-dt-trigger ${
          isOpen && !isClosing ? "is-open" : ""
        } ${!displayLabel ? "is-placeholder" : ""} ${className}`.trim()}
        onClick={() => {
          if (disabled) return;
          if (isOpen && !isClosing) {
            closePopover(false);
          } else {
            clearCloseTimer();
            setIsClosing(false);
            setIsOpen(true);
          }
        }}
      >
        <span className="svms-dt-leading">
          <Clock size={15} className="svms-dt-icon" aria-hidden="true" />
          <span className="svms-dd-value">{displayLabel || placeholder}</span>
        </span>
        <ChevronDown size={15} className="svms-dd-chevron" aria-hidden="true" />
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label="Time picker"
            data-svms-dd-portal="true"
            className={`svms-dd-menu svms-dt-popover svms-time-menu ${
              coords.placement === "top" ? "is-top" : "is-bottom"
            } ${isClosing ? "is-closing" : "is-opening"}`}
            style={{
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
            }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="svms-time-preview">
              <span className="svms-time-preview-value">
                {displayLabel || `${pad2(activeParts.hour12)}:${pad2(activeParts.minute)} ${activeParts.period}`}
              </span>
              <button
                type="button"
                className="svms-dt-footer-btn"
                onClick={() => {
                  const now = new Date();
                  emitTime(`${pad2(now.getHours())}:${pad2(now.getMinutes())}`);
                }}
              >
                Now
              </button>
            </div>

            <div className="svms-time-cols">
              <div>
                <div className="svms-time-col-head">Hour</div>
                <div ref={hourListRef} className="svms-time-list">
                  {HOURS_12.map((h) => {
                    const isSelected = Boolean(parsedValue) && activeParts.hour12 === h;
                    return (
                      <button
                        key={h}
                        type="button"
                        className={`svms-time-item ${isSelected ? "is-selected" : ""}`}
                        onClick={() => emitTime(toTime24(h, activeParts.minute, activeParts.period))}
                      >
                        {pad2(h)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="svms-time-col-head">Min</div>
                <div ref={minListRef} className="svms-time-list">
                  {MINUTES_60.map((m) => {
                    const isSelected = Boolean(parsedValue) && activeParts.minute === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        className={`svms-time-item ${isSelected ? "is-selected" : ""}`}
                        onClick={() => emitTime(toTime24(activeParts.hour12, m, activeParts.period))}
                      >
                        {pad2(m)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="svms-time-col-head">Period</div>
                <div className="svms-time-period-list">
                  {(["AM", "PM"] as const).map((period) => {
                    const isSelected = Boolean(parsedValue) && activeParts.period === period;
                    return (
                      <button
                        key={period}
                        type="button"
                        className={`svms-time-period-btn ${isSelected ? "is-selected" : ""}`}
                        onClick={() => emitTime(toTime24(activeParts.hour12, activeParts.minute, period))}
                      >
                        {period}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="svms-dt-footer">
              {!required ? (
                <button
                  type="button"
                  className="svms-dt-footer-btn"
                  onClick={() => {
                    emitTime("");
                    closePopover(true);
                  }}
                >
                  Clear
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                className="svms-dt-footer-btn is-primary"
                onClick={() => closePopover(true)}
              >
                Done
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
