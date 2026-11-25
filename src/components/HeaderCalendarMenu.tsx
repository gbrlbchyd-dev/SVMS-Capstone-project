import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BellRing,
  Calendar as CalendarIcon,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { FloatingPopupToast } from "./PopupSystem";
import UnifiedSelect from "./UnifiedSelect";
import { REPORT_ROLE_CONFIG, type ReportRole } from "../lib/reportNavigation";
import { createVisibilityRefreshGuard } from "../lib/refreshGuard";

type CalendarCategory = "hearing" | "custom" | "incident" | "appeal" | "holiday" | "academic";
type FilterCategory = "all" | "hearing" | "custom" | "incident" | "holiday" | "academic";

export interface HeaderCalendarEvent {
  id: string;
  event_id?: number;
  category: CalendarCategory;
  event_type?: string;
  title: string;
  event_date: string;
  event_time?: string;
  venue?: string;
  department?: string;
  complaint_id?: number;
  case_ref?: string;
  status?: string;
  notes?: string;
  is_resolved?: boolean;
  can_delete?: boolean;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const EVENT_TYPES = [
  "Parent Conference",
  "Counseling Follow-Up",
  "Committee Meeting",
  "Appeal Deadline",
  "Holiday / No Classes",
  "Reminder",
];

const CATEGORY_COLORS: Record<CalendarCategory, { dot: string; bg: string; text: string; label: string }> = {
  hearing: { dot: "#059669", bg: "#ecfdf5", text: "#047857", label: "Hearing" },
  custom: { dot: "#4f46e5", bg: "#eef2ff", text: "#4338ca", label: "Schedule" },
  incident: { dot: "#d97706", bg: "#fffbeb", text: "#b45309", label: "Incident" },
  appeal: { dot: "#e11d48", bg: "#fff1f2", text: "#be123c", label: "Appeal" },
  holiday: { dot: "#dc2626", bg: "#fef2f2", text: "#b91c1c", label: "Holiday" },
  academic: { dot: "#0284c7", bg: "#f0f9ff", text: "#0369a1", label: "Academic" },
};

function toLocalYmd(date = new Date()): string {
  const yr = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${yr}-${mo}-${day}`;
}

function getRelativeDayBadge(eventDate: string, todayYmd: string): string {
  if (eventDate === todayYmd) return "TODAY";
  const t = new Date(`${todayYmd}T00:00:00`).getTime();
  const d = new Date(`${eventDate}T00:00:00`).getTime();
  const diffDays = Math.round((d - t) / 86400000);
  if (diffDays === 1) return "TOMORROW";
  if (diffDays > 1) return `IN ${diffDays} DAYS`;
  return eventDate;
}

function resolveUserReportRole(): ReportRole {
  const accountType = (sessionStorage.getItem("accountType") || localStorage.getItem("accountType") || "").toLowerCase();
  if (accountType !== "sub_admin") return "super-admin";
  const dept = (sessionStorage.getItem("department") || localStorage.getItem("department") || "").toLowerCase();
  if (dept.includes("elementary")) return "elementary";
  if (dept.includes("junior")) return "junior-high";
  if (dept.includes("senior")) return "senior-high";
  if (dept.includes("college")) return "college";
  return "super-admin";
}

export default function HeaderCalendarMenu() {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const isOpenRef = useRef(false);

  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [events, setEvents] = useState<HeaderCalendarEvent[]>([]);
  const [upcomingAlerts, setUpcomingAlerts] = useState<HeaderCalendarEvent[]>([]);
  const [activeSchoolYear, setActiveSchoolYear] = useState("2026-2027");
  const [upcomingCount, setUpcomingCount] = useState(0);
  const [calendarToast, setCalendarToast] = useState("");
  const [bottomView, setBottomView] = useState<"agenda" | "alerts" | "add">("agenda");

  const todayYmd = useMemo(() => toLocalYmd(new Date()), []);
  const [viewCursor, setViewCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState<string>(todayYmd);
  const [filterCategory, setFilterCategory] = useState<FilterCategory>("all");

  // Add event inline form
  const [draftTitle, setDraftTitle] = useState("");
  const [draftType, setDraftType] = useState("Parent Conference");
  const [draftDate, setDraftDate] = useState(todayYmd);
  const [draftTime, setDraftTime] = useState("");
  const [draftVenue, setDraftVenue] = useState("Guidance Office");
  const [draftNotes, setDraftNotes] = useState("");
  const [savingEvent, setSavingEvent] = useState(false);
  const [formError, setFormError] = useState("");

  isOpenRef.current = isOpen;

  const fetchCalendarEvents = useCallback(async (summaryOnly = false, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(
        summaryOnly ? "/api/calendar/events?summary=1" : "/api/calendar/events",
        { cache: "no-store" },
      );
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data.active_school_year === "string" && data.active_school_year) {
        setActiveSchoolYear(data.active_school_year);
      }
      const nextUpcomingCount = Number(data.upcoming_count || 0);
      setUpcomingCount(nextUpcomingCount);
      if (Array.isArray(data.upcoming_alerts)) {
        setUpcomingAlerts(data.upcoming_alerts);
      }
      if (!summaryOnly && Array.isArray(data.events)) {
        setEvents(data.events);
      }

      // Proactive session reminder toast if there is a hearing, schedule, appeal, or holiday today
      const todayAlertCount = Number(data.today_count || 0);
      if (todayAlertCount > 0 || nextUpcomingCount > 0) {
        const storageKey = `svms_cal_reminded_${toLocalYmd(new Date())}`;
        const prevRemindedCount = Number(sessionStorage.getItem(storageKey) || "0");
        if (nextUpcomingCount > prevRemindedCount) {
          sessionStorage.setItem(storageKey, String(nextUpcomingCount));
          const firstAlert = Array.isArray(data.upcoming_alerts) ? data.upcoming_alerts[0] : null;
          setCalendarToast(
            todayAlertCount > 0 && firstAlert
              ? `${todayAlertCount} calendar item(s) today — next: ${firstAlert.title}`
              : `${nextUpcomingCount} upcoming hearing/schedule alert(s) within the next 7 days.`,
          );
        }
      }
    } catch {
      // Ignore background poll error
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void fetchCalendarEvents(false, true);
    }
  }, [isOpen, fetchCalendarEvents]);

  useEffect(() => {
    void fetchCalendarEvents(false, true);
    const interval = window.setInterval(() => {
      if (!document.hidden) void fetchCalendarEvents(!isOpenRef.current, true);
    }, 30_000);
    const guardedRefresh = createVisibilityRefreshGuard(() => {
      void fetchCalendarEvents(!isOpenRef.current, true);
    }, 5_000);
    const onYearOrIncidentChange = () => {
      void fetchCalendarEvents(!isOpenRef.current, true);
    };
    window.addEventListener("focus", guardedRefresh);
    document.addEventListener("visibilitychange", guardedRefresh);
    window.addEventListener("svms_incident_updated", onYearOrIncidentChange);
    window.addEventListener("svms-school-year-change", onYearOrIncidentChange);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", guardedRefresh);
      document.removeEventListener("visibilitychange", guardedRefresh);
      window.removeEventListener("svms_incident_updated", onYearOrIncidentChange);
      window.removeEventListener("svms-school-year-change", onYearOrIncidentChange);
    };
  }, [fetchCalendarEvents]);

  const closePopover = useCallback(() => {
    if (!isOpenRef.current || closeTimerRef.current !== null) return;
    setIsClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setIsOpen(false);
      setIsClosing(false);
      closeTimerRef.current = null;
    }, 150);
  }, []);

  const togglePopover = () => {
    if (isOpen) {
      closePopover();
    } else {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setIsClosing(false);
      setIsOpen(true);
    }
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("[data-svms-dd-portal], .svms-modal-backdrop")) return;
      if (containerRef.current && !containerRef.current.contains(target)) {
        closePopover();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpenRef.current) closePopover();
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      window.addEventListener("keydown", handleEsc);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [isOpen, closePopover]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const filteredEvents = useMemo(() => {
    if (filterCategory === "all") return events;
    if (filterCategory === "incident") {
      return events.filter((e) => e.category === "incident" || e.category === "appeal");
    }
    return events.filter((e) => e.category === filterCategory);
  }, [events, filterCategory]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, HeaderCalendarEvent[]>();
    for (const ev of filteredEvents) {
      const arr = map.get(ev.event_date) || [];
      arr.push(ev);
      map.set(ev.event_date, arr);
    }
    return map;
  }, [filteredEvents]);

  const holidayDatesMap = useMemo(() => {
    const map = new Map<string, HeaderCalendarEvent>();
    for (const ev of events) {
      if (ev.category === "holiday") {
        map.set(ev.event_date, ev);
      }
    }
    return map;
  }, [events]);

  const calendarCells = useMemo(() => {
    const year = viewCursor.getFullYear();
    const month = viewCursor.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevDays = new Date(year, month, 0).getDate();
    const cells: Array<{ ymd: string; day: number; inMonth: boolean }> = [];

    for (let i = firstDay - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevDays - i);
      cells.push({ ymd: toLocalYmd(d), day: d.getDate(), inMonth: false });
    }
    for (let dNum = 1; dNum <= daysInMonth; dNum++) {
      const d = new Date(year, month, dNum);
      cells.push({ ymd: toLocalYmd(d), day: dNum, inMonth: true });
    }
    while (cells.length < 42) {
      const nextOffset = cells.length - (firstDay + daysInMonth) + 1;
      const d = new Date(year, month + 1, nextOffset);
      cells.push({ ymd: toLocalYmd(d), day: d.getDate(), inMonth: false });
    }
    return cells;
  }, [viewCursor]);

  const selectedDayEvents = useMemo(
    () => eventsByDate.get(selectedDate) || [],
    [eventsByDate, selectedDate],
  );

  const selectedDateHoliday = holidayDatesMap.get(draftDate || selectedDate);
  const sameDateOtherEventsCount = useMemo(() => {
    const target = draftDate || selectedDate;
    return events.filter((ev) => ev.event_date === target && ev.category !== "holiday").length;
  }, [events, draftDate, selectedDate]);

  const monthCategoryCounts = useMemo(() => {
    const prefix = `${viewCursor.getFullYear()}-${String(viewCursor.getMonth() + 1).padStart(2, "0")}-`;
    const counts: Record<FilterCategory, number> = {
      all: 0,
      hearing: 0,
      custom: 0,
      holiday: 0,
      incident: 0,
      academic: 0,
    };
    for (const ev of events) {
      if (!ev.event_date.startsWith(prefix)) continue;
      counts.all += 1;
      if (ev.category === "incident" || ev.category === "appeal") {
        counts.incident += 1;
      } else if (ev.category in counts) {
        counts[ev.category as FilterCategory] += 1;
      }
    }
    return counts;
  }, [events, viewCursor]);

  const nextUpcomingEvent = useMemo(() => {
    const sorted = [...filteredEvents].sort((a, b) => a.event_date.localeCompare(b.event_date));
    return sorted.find((ev) => ev.event_date > selectedDate) || sorted.find((ev) => ev.event_date >= todayYmd) || null;
  }, [filteredEvents, selectedDate, todayYmd]);

  const monthLabel = viewCursor.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const jumpToDate = (ymd: string, resetFilter = false) => {
    if (resetFilter) setFilterCategory("all");
    const parsed = new Date(`${ymd}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      setViewCursor(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
    }
    setSelectedDate(ymd);
    setDraftDate(ymd);
    setBottomView("agenda");
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim()) {
      setFormError("Please enter an event title.");
      return;
    }
    setSavingEvent(true);
    setFormError("");
    try {
      const res = await fetch("/api/calendar/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: draftTitle.trim(),
          event_type: draftType,
          event_date: draftDate || selectedDate,
          event_time: draftTime.trim(),
          venue: draftVenue.trim(),
          notes: draftNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to save calendar event.");
      }
      setDraftTitle("");
      setDraftTime("");
      setDraftNotes("");
      setBottomView("agenda");
      setSelectedDate(data.event_date || draftDate || selectedDate);
      await fetchCalendarEvents(false, true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save event.");
    } finally {
      setSavingEvent(false);
    }
  };

  const handleDeleteEvent = async (eventId: number) => {
    try {
      const res = await fetch(`/api/calendar/events/${eventId}`, { method: "DELETE" });
      if (res.ok) {
        await fetchCalendarEvents(false, true);
      }
    } catch {
      // ignore
    }
  };

  const handleOpenCase = (ev: HeaderCalendarEvent) => {
    if (!ev.complaint_id) return;
    const roleKey = resolveUserReportRole();
    const routes = REPORT_ROLE_CONFIG[roleKey].routes;
    closePopover();
    if (ev.is_resolved) {
      navigate(routes.resolved);
    } else {
      navigate(`${routes.investigationReport}/${ev.complaint_id}`, {
        state: { complaintId: ev.complaint_id },
      });
    }
  };

  return (
    <div className="header-calendar" ref={containerRef}>
      <button
        type="button"
        className={`header-calendar__btn ${isOpen ? "is-active" : ""}`}
        aria-label={`Guidance and hearing calendar${upcomingCount > 0 ? ` (${upcomingCount} upcoming reminders)` : ""}`}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title="Guidance & Hearing Calendar"
        onClick={togglePopover}
      >
        <CalendarIcon size={17} strokeWidth={1.9} className="header-calendar__icon" aria-hidden="true" />
        {upcomingCount > 0 && (
          <span className="header-calendar__badge">{upcomingCount > 99 ? "99+" : upcomingCount}</span>
        )}
      </button>

      {isOpen && (
        <div
          className={`header-calendar__popover ${isClosing ? "is-closing" : "is-open"}`}
          role="dialog"
          aria-label="Guidance and Hearing Calendar"
        >
          {/* Header */}
          <div className="hc-head">
            <div className="hc-head-top">
              <div className="hc-head-left">
                <div className="hc-head-icon">
                  <CalendarClock size={16} />
                </div>
                <div className="hc-head-title-row">
                  <strong className="hc-head-title">Guidance Calendar</strong>
                  <span className="hc-sy-pill">SY {activeSchoolYear}</span>
                </div>
              </div>
              <button
                type="button"
                className="hc-close-btn"
                aria-label="Close calendar"
                onClick={closePopover}
              >
                <X size={15} />
              </button>
            </div>
            <div className="hc-head-subrow">
              <span className="hc-head-sub">
                {upcomingCount > 0
                  ? `${upcomingCount} upcoming reminder(s) · PH Holidays active`
                  : "Hearings, holidays, cases & school terms"}
              </span>
              <div className="hc-head-actions">
                <button
                  type="button"
                  className="hc-chip-btn"
                  onClick={() => jumpToDate(todayYmd, true)}
                >
                  Today
                </button>
                <button
                  type="button"
                  className={`hc-chip-btn ${bottomView === "alerts" ? "is-alert-active" : ""}`}
                  title="View upcoming calendar reminders"
                  onClick={() => setBottomView((v) => (v === "alerts" ? "agenda" : "alerts"))}
                >
                  <BellRing size={12} />
                  <span>Reminders{upcomingAlerts.length > 0 ? ` (${upcomingAlerts.length})` : ""}</span>
                </button>
                <button
                  type="button"
                  className="hc-chip-btn is-primary"
                  onClick={() => {
                    setDraftDate(selectedDate);
                    setFormError("");
                    setBottomView((v) => (v === "add" ? "agenda" : "add"));
                  }}
                >
                  <Plus size={12} style={bottomView === "add" ? { transform: "rotate(45deg)" } : undefined} />
                  <span>{bottomView === "add" ? "Agenda" : "Add Event"}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Filter chips with integrated category color dots & monthly counts */}
          <div className="hc-filters">
            {(
              [
                { id: "all", label: "All", dot: null },
                { id: "hearing", label: "Hearings", dot: CATEGORY_COLORS.hearing.dot },
                { id: "custom", label: "Schedules", dot: CATEGORY_COLORS.custom.dot },
                { id: "holiday", label: "Holidays", dot: CATEGORY_COLORS.holiday.dot },
                { id: "incident", label: "Cases & Appeals", dot: CATEGORY_COLORS.incident.dot },
                { id: "academic", label: "School Terms", dot: CATEGORY_COLORS.academic.dot },
              ] as Array<{ id: FilterCategory; label: string; dot: string | null }>
            ).map((f) => {
              const count = monthCategoryCounts[f.id];
              return (
                <button
                  key={f.id}
                  type="button"
                  className={`hc-filter-pill ${filterCategory === f.id ? "is-active" : ""}`}
                  onClick={() => setFilterCategory(f.id)}
                >
                  {f.dot && (
                    <span
                      className="hc-dot"
                      style={{ backgroundColor: f.dot }}
                      aria-hidden="true"
                    />
                  )}
                  <span>{f.label}</span>
                  {count > 0 && <span className="hc-filter-count">{count}</span>}
                </button>
              );
            })}
          </div>

          {/* Month Navigation + 7-Column Grid */}
          <div className="hc-month-bar">
            <button
              type="button"
              className="hc-nav-btn"
              aria-label="Previous month"
              onClick={() => setViewCursor((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
            >
              <ChevronLeft size={15} />
            </button>
            <strong className="hc-month-label">{monthLabel}</strong>
            <button
              type="button"
              className="hc-nav-btn"
              aria-label="Next month"
              onClick={() => setViewCursor((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}
            >
              <ChevronRight size={15} />
            </button>
          </div>

          <div key={monthLabel} className="hc-grid hc-month-stage" role="grid" aria-label={monthLabel}>
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="hc-weekday">
                {wd}
              </div>
            ))}
            {calendarCells.map((cell) => {
              const dayEvents = eventsByDate.get(cell.ymd) || [];
              const holidayItem = holidayDatesMap.get(cell.ymd);
              const categories = Array.from(new Set(dayEvents.map((e) => e.category))).slice(0, 3);
              const isSelected = cell.ymd === selectedDate;
              const isToday = cell.ymd === todayYmd;
              return (
                <button
                  key={cell.ymd}
                  type="button"
                  title={holidayItem ? `${holidayItem.title} (${holidayItem.event_type || "Holiday"})` : undefined}
                  onClick={() => {
                    setSelectedDate(cell.ymd);
                    setDraftDate(cell.ymd);
                    if (bottomView === "alerts") setBottomView("agenda");
                  }}
                  className={`hc-day ${!cell.inMonth ? "is-outside" : ""} ${holidayItem ? "is-holiday" : ""} ${
                    isToday ? "is-today" : ""
                  } ${isSelected ? "is-selected" : ""}`}
                  aria-label={`${cell.ymd}${holidayItem ? `, Holiday: ${holidayItem.title}` : ""}${
                    dayEvents.length > 0 ? `, ${dayEvents.length} event(s)` : ""
                  }`}
                >
                  <span>{cell.day}</span>
                  <span className="hc-dots" aria-hidden="true">
                    {categories.map((cat) => (
                      <span
                        key={cat}
                        className="hc-dot"
                        style={{ backgroundColor: CATEGORY_COLORS[cat].dot }}
                      />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Bottom Section: Alerts / Add Form / Selected Day Agenda */}
          <div className="hc-agenda-wrap">
            <div
              key={`${bottomView}:${bottomView === "agenda" ? selectedDate : ""}`}
              className="hc-agenda-stage"
            >
            {bottomView === "add" ? (
              <form className="hc-add-form" onSubmit={handleSaveEvent}>
                <div className="hc-form-title">Schedule Counseling / Office Event</div>
                {selectedDateHoliday && draftType !== "Holiday / No Classes" && (
                  <div className="hc-holiday-warn">
                    Holiday notice: <strong>{selectedDateHoliday.title}</strong> ({selectedDateHoliday.event_type || "Holiday"}).
                  </div>
                )}
                {!selectedDateHoliday && sameDateOtherEventsCount > 0 && (
                  <div className="hc-conflict-hint">
                    Note: {sameDateOtherEventsCount} other item{sameDateOtherEventsCount === 1 ? "" : "s"} already scheduled on this date.
                  </div>
                )}
                {formError && <div className="hc-form-err">{formError}</div>}
                <input
                  type="text"
                  className="hc-input"
                  placeholder="Title (e.g., Parent Conference — Juan Dela Cruz)"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  required
                />
                <div className="hc-form-row">
                  <UnifiedSelect
                    compact
                    value={draftType}
                    onChange={(e) => setDraftType(e.target.value)}
                    options={EVENT_TYPES.map((t) => ({ value: t, label: t }))}
                  />
                  <input
                    type="date"
                    className="hc-input"
                    value={draftDate}
                    onChange={(e) => setDraftDate(e.target.value)}
                    required
                  />
                </div>
                <div className="hc-form-row">
                  <input
                    type="text"
                    className="hc-input"
                    placeholder="Time (e.g., 10:00 AM)"
                    value={draftTime}
                    onChange={(e) => setDraftTime(e.target.value)}
                  />
                  <input
                    type="text"
                    className="hc-input"
                    placeholder="Venue (e.g., Guidance Office)"
                    value={draftVenue}
                    onChange={(e) => setDraftVenue(e.target.value)}
                  />
                </div>
                <textarea
                  className="hc-textarea"
                  rows={2}
                  placeholder="Optional agenda / reminder notes..."
                  value={draftNotes}
                  onChange={(e) => setDraftNotes(e.target.value)}
                />
                <div className="hc-form-actions">
                  <button
                    type="button"
                    className="hc-chip-btn"
                    onClick={() => setBottomView("agenda")}
                    disabled={savingEvent}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="hc-chip-btn is-primary"
                    disabled={savingEvent}
                  >
                    {savingEvent ? "Saving..." : "Save Event"}
                  </button>
                </div>
              </form>
            ) : bottomView === "alerts" ? (
              <>
                <div className="hc-agenda-head">
                  <strong>Upcoming Schedule Reminders</strong>
                  <span>{upcomingAlerts.length} alert(s)</span>
                </div>
                {upcomingAlerts.length === 0 ? (
                  <div className="hc-empty">
                    No hearings, counseling schedules, pending appeals, or upcoming PH holidays within the next 7 days.
                  </div>
                ) : (
                  <div className="hc-agenda-list">
                    {upcomingAlerts.map((ev) => {
                      const theme = CATEGORY_COLORS[ev.category] || CATEGORY_COLORS.custom;
                      const relLabel = getRelativeDayBadge(ev.event_date, todayYmd);
                      return (
                        <div key={`alert-${ev.id}`} className="hc-agenda-item">
                          <span
                            className="hc-item-bar"
                            style={{ backgroundColor: theme.dot }}
                            aria-hidden="true"
                          />
                          <div className="hc-item-body">
                            <div className="hc-item-top">
                              <span
                                className="hc-item-pill"
                                style={{
                                  background: relLabel === "TODAY" ? "#fef2f2" : theme.bg,
                                  color: relLabel === "TODAY" ? "#b91c1c" : theme.text,
                                }}
                              >
                                {relLabel}
                              </span>
                              <span className="hc-item-dept">{ev.event_type || theme.label}</span>
                            </div>
                            <div className="hc-item-title">{ev.title}</div>
                            {(ev.event_time || ev.venue) && (
                              <div className="hc-item-meta">
                                {ev.event_time && (
                                  <span>
                                    <Clock size={11} /> {ev.event_time}
                                  </span>
                                )}
                                {ev.venue && (
                                  <span>
                                    <MapPin size={11} /> {ev.venue}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="hc-item-actions">
                            <button
                              type="button"
                              className="hc-open-case-btn"
                              onClick={() => (ev.complaint_id ? handleOpenCase(ev) : jumpToDate(ev.event_date))}
                            >
                              <span>{ev.complaint_id ? "Case" : "View"}</span>
                              <ArrowRight size={11} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="hc-agenda-head">
                  <strong>
                    {new Date(`${selectedDate}T00:00:00`).toLocaleDateString("en-US", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </strong>
                  <span>{selectedDayEvents.length} item(s)</span>
                </div>
                {loading && events.length === 0 ? (
                  <div className="hc-empty">Loading schedule...</div>
                ) : selectedDayEvents.length === 0 ? (
                  <div className="hc-empty">
                    <div>No hearings, holidays, cases, or office events scheduled on this date.</div>
                    {nextUpcomingEvent && (
                      <button
                        type="button"
                        className="hc-jump-next-btn"
                        onClick={() => jumpToDate(nextUpcomingEvent.event_date)}
                      >
                        <span>
                          Next: {new Date(`${nextUpcomingEvent.event_date}T00:00:00`).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                          })} — {nextUpcomingEvent.title}
                        </span>
                        <ArrowRight size={11} />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="hc-agenda-list">
                    {selectedDayEvents.map((ev) => {
                      const theme = CATEGORY_COLORS[ev.category] || CATEGORY_COLORS.custom;
                      return (
                        <div key={ev.id} className="hc-agenda-item">
                          <span
                            className="hc-item-bar"
                            style={{ backgroundColor: theme.dot }}
                            aria-hidden="true"
                          />
                          <div className="hc-item-body">
                            <div className="hc-item-top">
                              <span
                                className="hc-item-pill"
                                style={{ background: theme.bg, color: theme.text }}
                              >
                                {ev.event_type || theme.label}
                              </span>
                              {ev.department && (
                                <span className="hc-item-dept">{ev.department}</span>
                              )}
                            </div>
                            <div className="hc-item-title">{ev.title}</div>
                            {(ev.event_time || ev.venue) && (
                              <div className="hc-item-meta">
                                {ev.event_time && (
                                  <span>
                                    <Clock size={11} /> {ev.event_time}
                                  </span>
                                )}
                                {ev.venue && (
                                  <span>
                                    <MapPin size={11} /> {ev.venue}
                                  </span>
                                )}
                              </div>
                            )}
                            {ev.notes && <div className="hc-item-notes">{ev.notes}</div>}
                          </div>
                          <div className="hc-item-actions">
                            {ev.complaint_id && (
                              <button
                                type="button"
                                className="hc-open-case-btn"
                                title="Open related case"
                                onClick={() => handleOpenCase(ev)}
                              >
                                <span>Open</span>
                                <ArrowRight size={11} />
                              </button>
                            )}
                            {ev.can_delete && ev.event_id && (
                              <button
                                type="button"
                                className="hc-del-btn"
                                aria-label="Remove calendar event"
                                onClick={() => void handleDeleteEvent(ev.event_id!)}
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
            </div>
          </div>
        </div>
      )}

      {calendarToast && (
        <FloatingPopupToast
          kind="info"
          title="Calendar Reminder"
          message={calendarToast}
          durationMs={5500}
          onDismiss={() => setCalendarToast("")}
        />
      )}

      <style>{`
        .header-calendar { position: relative; display: inline-flex; align-items: center; flex-shrink: 0; }
        .header-calendar__btn {
          box-sizing: border-box; position: relative; display: inline-flex; align-items: center; justify-content: center;
          width: 36px; height: 36px; flex-shrink: 0; padding: 0; margin: 0; border-radius: 10px;
          border: 1px solid rgba(255, 255, 255, 0.2); background: rgba(255, 255, 255, 0.11);
          color: #ffffff; cursor: pointer;
          transition: background-color 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
        }
        .header-calendar__btn:hover { background: rgba(255, 255, 255, 0.2); border-color: rgba(255, 255, 255, 0.36); }
        .header-calendar__btn:focus-visible { outline: none; box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.36); }
        .header-calendar__btn:active .header-calendar__icon { transform: scale(0.92); }
        .header-calendar__btn.is-active { background: rgba(255, 255, 255, 0.24); border-color: rgba(255, 255, 255, 0.55); box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.22); }
        .header-calendar__icon { transition: color 140ms ease; }
        .header-calendar__btn.is-active .header-calendar__icon { color: #ffffff; }
        .header-calendar__badge {
          box-sizing: border-box; position: absolute; top: -5px; right: -5px; min-width: 18px; height: 18px;
          padding: 0 5px; border-radius: 6px; background: #059669;
          color: #ffffff; font-size: 10.5px; font-weight: 700; line-height: 1; border: 2px solid #14532d;
          font-variant-numeric: tabular-nums;
          display: inline-flex; align-items: center; justify-content: center;
        }
        .header-calendar__popover {
          position: absolute; top: calc(100% + 10px); right: 0;
          width: min(504px, calc(100vw - 24px)); max-height: min(745px, calc(100vh - 76px));
          background: #ffffff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px;
          box-shadow: 0 18px 40px -12px rgba(15, 23, 42, 0.2), 0 4px 10px -2px rgba(15, 23, 42, 0.06);
          z-index: 1060; display: flex; flex-direction: column; overflow: hidden;
          transform-origin: top right;
          animation: hcPopIn 160ms cubic-bezier(0.22, 1, 0.36, 1);
        }
        .header-calendar__popover.is-closing {
          animation: hcPopOut 130ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
          pointer-events: none;
        }
        @keyframes hcPopIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
        @keyframes hcPopOut { from { opacity: 1; transform: none; } to { opacity: 0; transform: translateY(-4px); } }
        .hc-head {
          padding: 12px 14px 10px; background: #ffffff;
          border-bottom: 1px solid #e2e8f0; display: flex; flex-direction: column; gap: 8px; flex-shrink: 0;
        }
        .hc-head-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
        .hc-head-subrow { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
        .hc-head-left { display: flex; align-items: center; gap: 9px; min-width: 0; flex: 1 1 auto; }
        .hc-head-icon {
          width: 28px; height: 28px; border-radius: 8px; background: #ecfdf5; color: #047857;
          border: 1px solid #bbf7d0; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
        }
        .hc-head-title-row { display: flex; align-items: center; gap: 7px; min-width: 0; }
        .hc-head-title { font-size: 13.5px; font-weight: 700; color: #072214; white-space: nowrap; }
        .hc-sy-pill {
          font-size: 10.5px; font-weight: 700; padding: 2px 7px; border-radius: 6px;
          background: #f0fdf4; color: #14532d; border: 1px solid #bbf7d0; white-space: nowrap; font-variant-numeric: tabular-nums; flex-shrink: 0;
        }
        .hc-head-sub { font-size: 11px; color: #64748b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; min-width: 0; flex: 1 1 auto; }
        .hc-head-actions { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
        .hc-chip-btn {
          display: inline-flex; align-items: center; gap: 4px; height: 27px; padding: 0 8px;
          border-radius: 6px; border: 1px solid #cbd5e1; background: #ffffff; color: #334155;
          font-size: 11px; font-weight: 600; cursor: pointer; white-space: nowrap; font-variant-numeric: tabular-nums;
          transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
        }
        .hc-chip-btn:hover { background: #f8fafc; border-color: #94a3b8; }
        .hc-chip-btn.is-alert-active { background: #fffbeb; border-color: #f59e0b; color: #b45309; }
        .hc-chip-btn.is-primary { background: #12472d; border-color: #12472d; color: #ffffff; }
        .hc-chip-btn.is-primary:hover { background: #0e3824; }
        .hc-close-btn {
          width: 27px; height: 27px; border-radius: 6px; border: 1px solid transparent; background: transparent;
          color: #64748b; display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
          transition: background-color 140ms ease, color 140ms ease;
        }
        .hc-close-btn:hover { background: #f1f5f9; color: #0f172a; }
        .hc-filters {
          display: flex; align-items: center; flex-wrap: wrap; gap: 5px; padding: 7px 14px; border-bottom: 1px solid #e2e8f0; flex-shrink: 0; background: #f8fafc;
        }
        .hc-filter-pill {
          display: inline-flex; align-items: center; gap: 5px;
          padding: 3px 8px; border-radius: 6px; border: 1px solid #cbd5e1; background: #ffffff;
          color: #475569; font-size: 10.8px; font-weight: 600; white-space: nowrap; cursor: pointer;
          transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
        }
        .hc-filter-pill:hover:not(.is-active) { background: #f1f5f9; border-color: #94a3b8; color: #0f172a; }
        .hc-filter-pill.is-active { background: #f0fdf4; border-color: #12472d; color: #12472d; }
        .hc-filter-count { font-size: 10px; font-weight: 700; opacity: 0.78; font-variant-numeric: tabular-nums; }
        .hc-month-bar { display: flex; align-items: center; justify-content: space-between; padding: 6px 14px 3px; flex-shrink: 0; }
        .hc-month-label { font-size: 13px; font-weight: 700; color: #0f172a; }
        .hc-nav-btn {
          width: 27px; height: 27px; border-radius: 7px; border: 1px solid #e2ebe6; background: #ffffff;
          color: #334155; display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
          transition: background-color 140ms ease, border-color 140ms ease;
        }
        .hc-nav-btn:hover { background: #f8faf9; border-color: #cbd5e1; }
        .hc-grid {
          display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px; padding: 3px 14px 6px; flex-shrink: 0;
        }
        .hc-month-stage { animation: hcAgendaReveal 130ms cubic-bezier(0.22, 1, 0.36, 1); }
        .hc-weekday { text-align: center; font-size: 10.5px; font-weight: 700; color: #64748b; padding: 2px 0; }
        .hc-day {
          box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
          height: 32px; padding: 0; border-radius: 8px; border: 1px solid transparent; background: transparent;
          font-size: 12px; line-height: 1; font-weight: 600; font-variant-numeric: tabular-nums; color: #1e293b; cursor: pointer;
          transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
        }
        .hc-day:hover { background: #f1f7f4; }
        .hc-day:focus-visible { outline: none; box-shadow: 0 0 0 2px rgba(4, 120, 87, 0.32); }
        .hc-day.is-outside { color: #94a3b8; font-weight: 500; }
        .hc-day.is-holiday { background: #fef2f2; border-color: #fecaca; color: #b91c1c; font-weight: 700; }
        .hc-day.is-today { border-color: #16a34a; background: #f0fdf4; color: #14532d; font-weight: 700; }
        .hc-day.is-selected { background: #12472d; color: #ffffff; border-color: #12472d; }
        .hc-day.is-selected .hc-dot { box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.85); }
        .hc-dots { display: flex; gap: 2px; height: 6px; align-items: center; flex-shrink: 0; }
        .hc-dot { width: 5px; height: 5px; border-radius: 999px; flex-shrink: 0; }
        .hc-agenda-wrap {
          border-top: 1px solid #e2e8f0; background: #f8fafc; padding: 10px 14px 12px;
          overflow-y: auto; scrollbar-gutter: stable; flex: 0 0 282px; height: 282px;
        }
        .hc-agenda-stage { animation: hcAgendaReveal 140ms cubic-bezier(0.22, 1, 0.36, 1); }
        @keyframes hcAgendaReveal {
          from { opacity: 0.72; transform: translateY(3px); }
          to { opacity: 1; transform: none; }
        }
        @media (prefers-reduced-motion: reduce) {
          .header-calendar__popover, .header-calendar__popover.is-closing, .header-calendar__btn.is-active .header-calendar__icon,
          .hc-month-stage, .hc-agenda-stage { animation: none !important; transition: none !important; }
        }
        .hc-agenda-head { display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: #334155; margin-bottom: 8px; }
        .hc-agenda-head span { color: #64748b; font-weight: 600; font-size: 11px; }
        .hc-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; font-size: 12px; color: #64748b; padding: 18px 8px; text-align: center; }
        .hc-jump-next-btn {
          display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; border-radius: 6px;
          border: 1px solid #cbd5e1; background: #ffffff; color: #12472d; font-size: 11.2px; font-weight: 600;
          cursor: pointer; max-width: 100%; transition: background-color 140ms ease, border-color 140ms ease;
        }
        .hc-jump-next-btn:hover { background: #f0fdf4; border-color: #86efac; }
        .hc-jump-next-btn span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .hc-agenda-list { display: flex; flex-direction: column; gap: 7px; }
        .hc-agenda-item {
          display: flex; align-items: flex-start; gap: 9px; padding: 8px 10px;
          background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px;
        }
        .hc-item-bar { width: 3px; align-self: stretch; border-radius: 2px; flex-shrink: 0; }
        .hc-item-body { flex: 1 1 auto; min-width: 0; }
        .hc-item-top { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 3px; }
        .hc-item-pill { font-size: 10px; font-weight: 700; padding: 1px 6px; border-radius: 5px; }
        .hc-item-dept { font-size: 10.5px; color: #64748b; font-weight: 600; }
        .hc-item-title { font-size: 12.2px; font-weight: 700; color: #0f172a; line-height: 1.35; }
        .hc-item-meta { display: flex; gap: 10px; font-size: 11px; color: #475569; margin-top: 3px; flex-wrap: wrap; }
        .hc-item-meta span { display: inline-flex; align-items: center; gap: 3px; }
        .hc-item-notes { font-size: 11.2px; color: #64748b; margin-top: 3px; line-height: 1.4; }
        .hc-item-actions { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
        .hc-open-case-btn {
          display: inline-flex; align-items: center; gap: 3px; padding: 3px 7px; border-radius: 6px;
          border: 1px solid #bbf7d0; background: #f0fdf4; color: #12472d; font-size: 11px; font-weight: 700; cursor: pointer;
        }
        .hc-open-case-btn:hover { background: #dcfce7; }
        .hc-del-btn {
          width: 24px; height: 24px; border-radius: 6px; border: 1px solid transparent; background: transparent;
          color: #94a3b8; display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
        }
        .hc-del-btn:hover { background: #fff1f2; color: #be123c; }
        .hc-add-form { display: flex; flex-direction: column; gap: 6px; }
        .hc-form-title { font-size: 12px; font-weight: 700; color: #0f172a; }
        .hc-holiday-warn {
          padding: 6px 9px; border-radius: 6px; background: #fef2f2; border: 1px solid #fecaca;
          color: #b91c1c; font-size: 11.2px; line-height: 1.4;
        }
        .hc-conflict-hint {
          padding: 6px 9px; border-radius: 6px; background: #fffbeb; border: 1px solid #fde68a;
          color: #92400e; font-size: 11.2px; line-height: 1.4;
        }
        .hc-form-err { font-size: 11.5px; font-weight: 600; color: #dc2626; }
        .hc-form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
        .hc-input, .hc-textarea {
          width: 100%; box-sizing: border-box; padding: 6px 9px; border-radius: 8px;
          border: 1px solid #cbd5e1; background: #ffffff; font-size: 12px; color: #0f172a; font-family: inherit;
        }
        .hc-form-actions { display: flex; justify-content: flex-end; gap: 6px; }
      `}</style>
    </div>
  );
}
