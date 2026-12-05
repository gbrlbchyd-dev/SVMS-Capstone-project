import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { handleFormalNameInput } from "../lib/nameFormat";
import { formatYearSectionWithStrand } from "../lib/shsStrands";

export interface StudentNameOption {
  student_id: number;
  student_number?: string;
  full_name: string;
  gender?: string;
  department?: string;
  year_level?: string;
  strand?: string;
  section?: string;
  contactNo?: string;
  contact_no?: string;
  email?: string;
  guardian_name?: string;
  address?: string;
}

interface StudentNameInputOption {
  student_id: number;
  student_number?: string | null;
  full_name?: string | null;
  gender?: string | null;
  department?: string | null;
  year_level?: string | null;
  strand?: string | null;
  section?: string | null;
  contactNo?: string | null;
  contact_no?: string | null;
  email?: string | null;
  guardian_name?: string | null;
  address?: string | null;
}

interface StudentNameInputProps<T extends StudentNameInputOption> {
  value: string;
  placeholder?: string;
  inputClassName?: string;
  students: T[];
  serverSearch?: boolean;
  serverSearchDepartment?: string;
  maskStudentNumbers?: boolean;
  maxLength?: number;
  isValidValue?: (value: string) => boolean;
  onChange: (value: string) => void;
  onSelect: (student: T) => void;
}

export default function StudentNameInput<T extends StudentNameInputOption>({
  value,
  placeholder = "Click or type student name / ID to auto-fill...",
  inputClassName = "rpt-input",
  students,
  serverSearch = false,
  serverSearchDepartment,
  maskStudentNumbers = false,
  maxLength,
  isValidValue,
  onChange,
  onSelect,
}: StudentNameInputProps<T>) {
  const listId = useId();
  const [search, setSearch] = useState(value);
  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [remoteStudents, setRemoteStudents] = useState<T[]>([]);
  const [remoteFailed, setRemoteFailed] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const useRemoteSearch = (serverSearch || students.length >= 1000) && !remoteFailed;

  const openList = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setIsClosing(false);
    setIsOpen(true);
  };

  const closeList = () => {
    if (!isOpen || isClosing) return;
    setIsOpen(false);
    setIsClosing(true);
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      setIsClosing(false);
      closeTimerRef.current = null;
    }, 155);
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!useRemoteSearch || !isOpen) return;
    const q = search.trim();
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ limit: "25" });
      if (q) params.set("q", q);
      if (serverSearchDepartment) params.set("department", serverSearchDepartment);
      fetch(`/api/students/search?${params.toString()}`, { cache: "no-store", signal: controller.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((rows) => {
          if (Array.isArray(rows)) setRemoteStudents(rows as T[]);
        })
        .catch(() => {
          if (!controller.signal.aborted && students.length > 0) {
            setRemoteFailed(true);
          }
        });
    }, q ? 140 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [useRemoteSearch, serverSearchDepartment, isOpen, search, students.length]);

  const matchingStudents = useMemo(() => {
    if (useRemoteSearch) return remoteStudents.slice(0, 25);
    const q = (isOpen ? search : value).trim().toLowerCase();
    if (!q) return students.slice(0, 25);
    return students
      .filter((student) => {
        const name = (student.full_name || "").toLowerCase();
        const num = (student.student_number || "").toLowerCase();
        const sec = (student.section || "").toLowerCase();
        const yr = (student.year_level || "").toLowerCase();
        const dept = (student.department || "").toLowerCase();
        return (
          name.includes(q) ||
          num.includes(q) ||
          sec.includes(q) ||
          yr.includes(q) ||
          dept.includes(q)
        );
      })
      .slice(0, 25);
  }, [useRemoteSearch, remoteStudents, students, search, value, isOpen]);

  const matchedRecord = useMemo(() => {
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) return null;
    const pool = useRemoteSearch && remoteStudents.length > 0 ? remoteStudents : students;
    return (
      pool.find(
        (s) => (s.full_name || "").trim().toLowerCase() === trimmed,
      ) || null
    );
  }, [useRemoteSearch, remoteStudents, students, value]);

  const selectStudent = (student: T) => {
    const fullName = student.full_name || "";
    setSearch(fullName);
    closeList();
    onChange(fullName);
    onSelect(student);
  };

  return (
    <div style={{ position: "relative", width: "100%" }}>
      <input
        className={inputClassName}
        role="combobox"
        aria-autocomplete="list"
        aria-controls={listId}
        aria-expanded={isOpen}
        aria-activedescendant={
          isOpen && matchingStudents[activeIndex] ? `${listId}-${activeIndex}` : undefined
        }
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder={placeholder}
        maxLength={maxLength}
        value={isOpen ? search : value}
        onFocus={() => {
          setSearch(value);
          setActiveIndex(0);
          openList();
        }}
        onClick={() => {
          if (!isOpen) {
            setSearch(value);
            setActiveIndex(0);
            openList();
          }
        }}
        onBlur={() => {
          closeList();
        }}
        onChange={(event) => {
          handleFormalNameInput(event.target, (nextValue) => {
            if (isValidValue && !isValidValue(nextValue)) return;
            setSearch(nextValue);
            setActiveIndex(0);
            openList();
            const selected = students.find(
              (student) =>
                (student.full_name || "").trim().toLowerCase() === nextValue.trim().toLowerCase(),
            );
            if (selected) {
              selectStudent(selected);
            } else {
              onChange(nextValue);
            }
          });
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            if (!isOpen) openList();
            setActiveIndex((index) => Math.min(index + 1, Math.max(matchingStudents.length - 1, 0)));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((index) => Math.max(index - 1, 0));
          } else if (event.key === "Enter" && isOpen && matchingStudents[activeIndex]) {
            event.preventDefault();
            selectStudent(matchingStudents[activeIndex]);
          } else if (event.key === "Escape") {
            setSearch(value);
            closeList();
          }
        }}
      />

      {matchedRecord && !isOpen && !isClosing && (
        <div
          style={{
            marginTop: 4,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "2px 8px",
            borderRadius: 999,
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            color: "#047857",
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={13} strokeWidth={2.25} aria-hidden="true" />
          <span>
            Identified in Student Database — existing details auto-filled
            {matchedRecord.student_number && !maskStudentNumbers
              ? ` (ID: ${matchedRecord.student_number})`
              : ""}
          </span>
        </div>
      )}

      {(isOpen || isClosing) && (
        <div
          id={listId}
          role="listbox"
          className={`svms-dd-inline-panel ${isClosing ? "is-closing" : "is-opening"}`}
          style={{
            maxHeight: 260,
            padding: 6,
            gap: 2,
          }}
        >
          <div
            style={{
              padding: "6px 10px 7px",
              borderBottom: "1px solid #e2e8f0",
              marginBottom: 4,
              fontSize: 11,
              fontWeight: 700,
              color: "#64748b",
              display: "flex",
              justifyContent: "space-between",
            }}
          >
            <span>Click a student to auto-fill all existing fields</span>
            <span style={{ color: "#047857" }}>{matchingStudents.length} match(es)</span>
          </div>
          {matchingStudents.length ? (
            matchingStudents.map((student, index) => {
              const yearSectionLabel = formatYearSectionWithStrand(
                student.year_level,
                student.strand,
                student.section,
                student.department,
              );
              const metaParts = [
                student.student_number
                  ? maskStudentNumbers
                    ? "ID: ************"
                    : `ID: ${student.student_number}`
                  : "No ID",
                yearSectionLabel !== "—" ? yearSectionLabel : "",
                student.gender || "",
                student.contactNo || student.contact_no || "",
              ].filter(Boolean);

              const isHighlighted = index === activeIndex;
              return (
                <button
                  id={`${listId}-${index}`}
                  key={`${student.student_id}-${student.student_number || index}`}
                  type="button"
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => selectStudent(student)}
                  className={`svms-dd-option ${isHighlighted ? "is-highlighted" : ""}`}
                  style={{
                    flexDirection: "column",
                    alignItems: "stretch",
                    gap: 2,
                    padding: "8px 10px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 13 }}>
                      {student.full_name || ""}
                    </span>
                    {student.department && (
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: isHighlighted ? "#d1fae5" : "#f1f5f9",
                          color: isHighlighted ? "#065f46" : "#334155",
                          flexShrink: 0,
                        }}
                      >
                        {student.department}
                      </span>
                    )}
                  </div>
                  <span
                    style={{
                      display: "block",
                      color: isHighlighted ? "#047857" : "#64748b",
                      fontSize: 11.5,
                      fontWeight: 500,
                    }}
                  >
                    {metaParts.join(" • ")}
                  </span>
                </button>
              );
            })
          ) : (
            <div style={{ padding: "12px", color: "#64748b", fontSize: 12.5 }}>
              No matching student in database — continue typing to enter a new student record.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
