import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

/* ───────────────── TYPES ───────────────── */
interface ViolationRecord {
  studentNumber: string;
  name: string;
  sex: string;
  yearLevel: string;
  section: string;
  department: string;
  contactNo: string;
  violation: string;
  date: string;
  status: string;
}

const isValidTextInput = (value: string) =>
  value.length <= 50 &&
  (value === "" || (!/^\s+$/.test(value) && !/\s{2,}/.test(value)));

/* ───────────────── STATIC DATA ───────────────── */
const departmentOptions = [
  "Elementary",
  "Junior High School",
  "Senior High School",
  "College",
];

const yearOptionsByDepartment: Record<string, string[]> = {
  Elementary: ["Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"],
  "Junior High School": ["Grade 7", "Grade 8", "Grade 9", "Grade 10"],
  "Senior High School": ["Grade 11", "Grade 12"],
  College: ["1st Year", "2nd Year", "3rd Year", "4th Year"],
};

const normalizeDepartment = (value: string) => {
  if (value === "Junior High School") return "Junior High";
  if (value === "Senior High School") return "Senior High";
  return value;
};

const violationTypes = [
  "Misconduct",
  "Tardiness / Absences",
  "Dress Code Violation",
  "Academic Dishonesty",
  "Disrespect to Authority",
  "Vandalism",
  "Substance Use",
  "Other",
];

const mockRecords: ViolationRecord[] = [
  {
    studentNumber: "2021-00001",
    name: "Juan Dela Cruz",
    sex: "Male",
    yearLevel: "3rd Year",
    section: "3A",
    department: "BSIT",
    contactNo: "09171234567",
    violation: "Tardiness",
    date: "2025-01-15",
    status: "Pending",
  },
];

/* ───────────────── CSS ───────────────── */
const css = `
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght=400;500;600&family=IBM+Plex+Sans:wght=300;400;500;600&display=swap');

*{
  margin:0;
  padding:0;
  box-sizing:border-box;
}

:root{
  --green-dark:#1a4d1a;
  --green-mid:#2e7d2e;
  --green-light:#e8f5e8;

  --green-btn:#2d6a2d;
  --green-btn-h:#1f4f1f;

  --border:#c8d8c8;

  --sidebar-bg:#fff;
  --topbar-height:50px;
  --sidebar-width:64px;
  --sidebar-expand:220px;

  --sidebar-icon:#6b7280;
  --sidebar-hover:#045d08;

  --radius-sm:4px;
  --radius-md:8px;
  --radius-lg:12px;
}

body{
  background:#f2f5f2;
  font-family:'IBM Plex Sans',sans-serif;
}

/* APP */
.sve-app{
  display:flex;
  flex-direction:column;
  min-height:100vh;
}

/* ── FIXED TOPBAR ── */
.sve-topbar{
  position:fixed;
  top:0; left:0; right:0;
  height:var(--topbar-height);
  background:#045d08;
  z-index:100;
}

.sve-lower{
  display:flex;
  flex:1;
  padding-top:var(--topbar-height);
}

/* ── FIXED SIDEBAR ── */
.sve-sidebar{
  position:fixed;
  top:var(--topbar-height);
  left:0;
  bottom:0;
  width:var(--sidebar-width);
  background:var(--sidebar-bg);
  border-right:1px solid #ddd;
  overflow:hidden;
  transition:width 0.2s ease;
  display:flex;
  flex-direction:column;
  z-index:90;
}

.sve-sidebar:hover{
  width:var(--sidebar-expand);
}

.sve-sidebar:not(:hover) .sve-s-item{
  justify-content:center;
  padding:12px 0;
}

.sve-sidebar:hover .sve-s-item{
  justify-content:flex-start;
  padding:12px 20px;
}

.sve-sidebar:not(:hover) .sve-s-label,
.sve-sidebar:not(:hover) .sve-s-arrow{
  opacity:0;
  max-width:0;
  overflow:hidden;
}

.sve-sidebar:hover .sve-s-label,
.sve-sidebar:hover .sve-s-arrow{
  opacity:1;
  max-width:400px;
}

.sve-sidebar-nav{
  display:flex;
  flex-direction:column;
  padding:16px 0;
  flex:1;
  overflow-y:auto;
}

.sve-s-group {
  width: 100%;
  display: flex;
  flex-direction: column;
}

.sve-s-item{
  display:flex;
  align-items:center;
  gap:14px;

  width:100%;
  padding:12px 20px;

  background:none;
  border:none;

  color:#333;
  text-decoration:none;

  cursor:pointer;
  transition:0.15s ease;

  font-size:14px;
  text-align:left;
}

.sve-s-item:hover{
  background:rgba(4,93,8,0.08);
  color:var(--sidebar-hover);
}

.sve-s-item.active{
  background:rgba(4,93,8,0.12);
  color:var(--sidebar-hover);

  border-left:3px solid var(--sidebar-hover);
  font-weight:600;
}

.sve-s-icon{
  width:24px;
  height:24px;

  display:flex;
  align-items:center;
  justify-content:center;

  flex-shrink:0;

  color:var(--sidebar-icon);
  font-size:18px;
}

.sve-s-item:hover .sve-s-icon{
  color:var(--sidebar-hover);
}

.sve-s-item.active .sve-s-icon{
  color:var(--sidebar-hover);
}

.sve-s-label{
  white-space:nowrap;
  display:flex;
  align-items:center;
  gap:8px;
  transition:opacity 0.2s ease, max-width 0.2s ease;
  width: 100%;
}

.sve-s-arrow{
  margin-left:auto;
  font-size:10px;
  transition:opacity 0.2s ease, max-width 0.2s ease;
}

.sve-s-submenu{
  background:rgba(4,93,8,0.05);
  display: flex;
  flex-direction: column;
  width: 100%;
}

.sve-s-sub{
  padding:10px 55px;
  font-size:13px;
  color:#4b5563;
  cursor:pointer;
  transition: background 0.12s, color 0.12s;
}

.sve-s-sub:hover{
  background:rgba(4,93,8,0.08);
  color:var(--sidebar-hover);
}

.sve-sidebar-bottom{
  padding-bottom:10px;
  flex-shrink:0;
}

/* ── SCROLLABLE MAIN CONTENT ── */
.sve-wrapper{
  flex:1;
  margin-left:var(--sidebar-width);
  min-width:0;
}

.sve-main{
  padding:25px;
}

.sve-card{
  background:#fff;
  border:1px solid var(--border);
  border-radius:var(--radius-lg);
  padding:28px;
  box-shadow:0 2px 12px rgba(0,0,0,0.06);
}

.sve-title{
  font-family:'IBM Plex Mono',monospace;
  color:var(--green-dark);
  margin-bottom:24px;
  padding-bottom:12px;
  border-bottom:2px solid var(--green-light);
}

/* GRID */
.sve-grid{
  display:grid;
  gap:16px;
  margin-bottom:16px;
}

.three-col{
  grid-template-columns:repeat(3,1fr);
}

.one-col{
  grid-template-columns:1fr;
}

/* FIELD */
.sve-field{
  display:flex;
  flex-direction:column;
  gap:5px;
}

.sve-field label{
  font-size:12px;
  font-weight:600;
  text-transform:uppercase;
}

.sve-field input,
.sve-field select{
  width:100%;
  padding:9px 10px;
  border:1px solid var(--border);
  border-radius:var(--radius-sm);
  outline:none;
}

.sve-field input:focus,
.sve-field select:focus{
  border-color:var(--green-mid);
}

.contact-field{
  max-width:320px;
}

.sve-section-label{
  margin:10px 0 16px;
  padding:8px 12px;
  background:var(--green-light);
  border-left:3px solid var(--green-mid);
  font-size:12px;
  font-weight:600;
  text-transform:uppercase;
}

.sve-submit-row{
  display:flex;
  justify-content:flex-end;
  margin-top:20px;
}

.sve-submit-btn{
  background:var(--green-btn);
  color:#fff;
  border:none;
  padding:10px 26px;
  border-radius:var(--radius-sm);
  cursor:pointer;
  font-weight:600;
}

.sve-submit-btn:hover{
  background:var(--green-btn-h);
}

/* TABLE */
.sve-table-wrap{
  margin-top:30px;
  overflow-x:auto;
  border:1px solid var(--border);
  border-radius:var(--radius-md);
}

.sve-table{
  width:100%;
  border-collapse:collapse;
}

.sve-table thead{
  background:var(--green-light);
}

.sve-table th{
  color:#111;
  font-size:12px;
  text-transform:uppercase;
  padding:12px;
  text-align:left;
}

.sve-table td{
  padding:12px;
  border-top:1px solid #eef3ee;
}

.sve-badge{
  background:#fff3cd;
  color:#856404;
  padding:4px 10px;
  border-radius:20px;
  font-size:11px;
  font-weight:600;
}

.sve-student-search {
  position: relative;
}

.sve-student-dropdown {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  background: #fff;
  border: 1px solid var(--border);
  border-top: none;
  border-radius: 0 0 var(--radius-sm) var(--radius-sm);
  max-height: 200px;
  overflow-y: auto;
  z-index: 10;
  box-shadow: 0 4px 6px rgba(0,0,0,0.1);
}

.sve-student-item {
  padding: 10px;
  cursor: pointer;
  border-bottom: 1px solid #f0f0f0;
  font-size: 13px;
  transition: background 0.1s;
}

.sve-student-item:hover {
  background: var(--green-light);
}

.sve-student-item-name {
  font-weight: 500;
  color: #333;
}

.sve-student-item-number {
  font-size: 11px;
  color: #999;
  margin-top: 2px;
}

@media(max-width:768px){
  .three-col{
    grid-template-columns:1fr;
  }
}
`;

export default function StudentViolationEntry() {
  const navigate = useNavigate();

  const [reportsOpen, setReportsOpen] = useState(false);
  const [departmentOpen, setDepartmentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeNav, setActiveNav] = useState("Student Violation");
  const [isSidebarHovered, setIsSidebarHovered] = useState(false);
  const [records, setRecords] = useState<ViolationRecord[]>(mockRecords);
  const [selectedDepartment, setSelectedDepartment] = useState("");
  const [selectedYear, setSelectedYear] = useState("");
  const [availableStudents, setAvailableStudents] = useState<any[]>([]);
  const [violationTypes, setViolationTypes] = useState<string[]>([]);
  const [studentSearchFilter, setStudentSearchFilter] = useState("");
  const [showStudentDropdown, setShowStudentDropdown] = useState(false);
  const [form, setForm] = useState({
    studentNumber: "",
    name: "",
    sex: "",
    section: "",
    contactNo: "",
    violationType: "",
    specificViolation: "",
    date: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const loadData = async () => {
      try {
        // Load all students for lookup
        const studentsResponse = await fetch("/api/students");
        const studentsData = await studentsResponse.json();
        if (Array.isArray(studentsData)) {
          setAvailableStudents(studentsData);
        }

        // Load records for table
        const recordsData: ViolationRecord[] = studentsData.map((item) => ({
          studentNumber: item.student_number || "",
          name: item.full_name || "",
          sex: item.gender || "",
          yearLevel: item.year_level || "",
          section: item.section || "",
          department: item.department || "",
          contactNo: "",
          violation: item.violation || "",
          date: item.created_at || "",
          status: "Pending",
        }));
        setRecords(recordsData);

        // Load violation types from database
        const typesResponse = await fetch("/api/violation-types");
        const typesData = await typesResponse.json();
        if (Array.isArray(typesData)) {
          setViolationTypes(typesData);
        }
      } catch (error) {
        console.error("Failed to load data:", error);
        // Fallback to hardcoded violation types if API fails
        setViolationTypes([
          "Misconduct",
          "Tardiness / Absences",
          "Dress Code Violation",
          "Academic Dishonesty",
          "Disrespect to Authority",
          "Vandalism",
          "Substance Use",
          "Other",
        ]);
      }
    };

    loadData();
  }, []);

  const yearOptions = selectedDepartment
    ? yearOptionsByDepartment[selectedDepartment] || []
    : [];

  const handleDepartmentChange = (value: string) => {
    setSelectedDepartment(value);
    setSelectedYear("");
  };

  const handleStudentSelect = (student: any) => {
    setForm((prev) => ({
      ...prev,
      studentNumber: student.student_number || "",
      name: student.full_name || "",
      sex: student.gender || "",
      section: student.section || "",
    }));
    setSelectedDepartment(student.department || "");
    setSelectedYear(student.year_level || "");
    setStudentSearchFilter(student.full_name || "");
    setShowStudentDropdown(false);
  };

  // Filter students based on search input
  const filteredStudents = availableStudents.filter((student) =>
    student.full_name?.toLowerCase().includes(studentSearchFilter.toLowerCase()) ||
    student.student_number?.toLowerCase().includes(studentSearchFilter.toLowerCase())
  );

  const handleSubmit = async () => {
    if (
      !form.studentNumber ||
      !form.name ||
      !form.sex ||
      !selectedDepartment ||
      !selectedYear ||
      !form.section ||
      !form.date ||
      !form.violationType ||
      !form.specificViolation
    ) {
      alert("Please complete all required fields before submitting.");
      return;
    }

    const normalizedDepartment = normalizeDepartment(selectedDepartment);
    const violationLabel = `${form.violationType} - ${form.specificViolation}`;

    setIsSubmitting(true);

    try {
      const response = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_number: form.studentNumber,
          full_name: form.name,
          gender: form.sex,
          department: normalizedDepartment,
          year_level: selectedYear,
          section: form.section,
          created_at: form.date,
          violation_type: form.violationType,
          specific_violation: form.specificViolation,
        }),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || "Failed to save student record.");
      }

      const newRecord: ViolationRecord = {
        studentNumber: result.student_number || form.studentNumber,
        name: result.full_name || form.name,
        sex: result.gender || form.sex,
        yearLevel: result.year_level || selectedYear,
        section: result.section || form.section,
        department: result.department || normalizedDepartment,
        contactNo: form.contactNo,
        violation: violationLabel,
        date: result.created_at || form.date,
        status: "Pending",
      };

      setRecords((prev) => [newRecord, ...prev]);
      setForm({
        studentNumber: "",
        name: "",
        sex: "",
        section: "",
        contactNo: "",
        violationType: "",
        specificViolation: "",
        date: "",
      });
      setSelectedDepartment("");
      setSelectedYear("");
      alert("Student record submitted successfully.");
    } catch (error) {
      console.error(error);
      alert(
        error instanceof Error
          ? error.message
          : "Something went wrong while submitting student record."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <style>{css}</style>

      <div className="sve-app">

        {/* ── FIXED TOPBAR ── */}
        <header className="sve-topbar" />

        <div className="sve-lower">

          {/* ── FIXED SIDEBAR ── */}
          <aside
            className="sve-sidebar"
            onMouseEnter={() => setIsSidebarHovered(true)}
            onMouseLeave={() => {
              setIsSidebarHovered(false);
              setReportsOpen(false);
              setDepartmentOpen(false);
              setSettingsOpen(false);
            }}
          >
            <nav className="sve-sidebar-nav">
              {/* HOME */}
              <Link
                to="/dash"
                className={`sve-s-item ${activeNav === "Home" ? "active" : ""}`}
                onClick={() => setActiveNav("Home")}
              >
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                    <polyline points="9 22 9 12 15 12 15 22" />
                  </svg>
                </span>
                <span className="sve-s-label">Home</span>
              </Link>

              {/* REPORTS */}
              <div className="sve-s-group">
                <button
                  type="button"
                  className={`sve-s-item ${activeNav === "Reports" ? "active" : ""}`}
                  onClick={() => {
                    setReportsOpen(!reportsOpen);
                    setDepartmentOpen(false);
                    setSettingsOpen(false);
                    setActiveNav("Reports");
                  }}
                >
                  <span className="sve-s-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                      <polyline points="14 2 14 8 20 8"></polyline>
                      <line x1="16" y1="13" x2="8" y2="13"></line>
                      <line x1="16" y1="17" x2="8" y2="17"></line>
                      <polyline points="10 9 9 9 8 9"></polyline>
                    </svg>
                  </span>
                  <span className="sve-s-label">
                    Reports
                    <span className="sve-s-arrow">{reportsOpen ? "▲" : "▼"}</span>
                  </span>
                </button>
                {reportsOpen && isSidebarHovered && (
                  <div className="sve-s-submenu">
                    {[
                      { name: "Student Violation", path: "/sv" },
                      { name: "Investigation", path: "/investigation" },
                      { name: "Complainant", path: "/complain" },
                    ].map((item) => (
                      <div key={item.name} className="sve-s-sub" onClick={() => navigate(item.path)}>
                        {item.name}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* DEPARTMENT */}
              <div className="sve-s-group">
                <button
                  type="button"
                  className={`sve-s-item ${activeNav === "Department" ? "active" : ""}`}
                  onClick={() => {
                    setDepartmentOpen(!departmentOpen);
                    setSettingsOpen(false);
                    setReportsOpen(false);
                    setActiveNav("Department");
                  }}
                >
                  <span className="sve-s-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                      <rect x="9" y="14" width="6" height="7" />
                    </svg>
                  </span>
                  <span className="sve-s-label">
                    Department
                    <span className="sve-s-arrow">{departmentOpen ? "▲" : "▼"}</span>
                  </span>
                </button>
                {departmentOpen && isSidebarHovered && (
                  <div className="sve-s-submenu">
                    {[
                      { name: "Elementary", path: "/elementary" },
                      { name: "Junior High", path: "/jh" },
                      { name: "Senior High", path: "/sh" },
                      { name: "College", path: "/college" },
                    ].map((d) => (
                      <div key={d.name} className="sve-s-sub" onClick={() => navigate(d.path)}>
                        {d.name}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* HANDBOOK */}
              <Link
                to="/handbook"
                className={`sve-s-item ${activeNav === "Student Handbook" ? "active" : ""}`}
                onClick={() => setActiveNav("Student Handbook")}
              >
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                    <path d="M6.5 20V4A2 2 0 0 1 8.5 2h10A2 2 0 0 1 20.5 4v16a2 2 0 0 1-2 2h-10A2 2 0 0 1 6.5 20z" />
                  </svg>
                </span>
                <span className="sve-s-label">Student Handbook</span>
              </Link>

              {/* SETTINGS */}
              <div className="sve-s-group">
                <button
                  type="button"
                  className={`sve-s-item ${activeNav === "Settings" ? "active" : ""}`}
                  onClick={() => {
                    setSettingsOpen(!settingsOpen);
                    setDepartmentOpen(false);
                    setReportsOpen(false);
                    setActiveNav("Settings");
                  }}
                >
                  <span className="sve-s-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="3" />
                      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                    </svg>
                  </span>
                  <span className="sve-s-label">
                    Settings
                    <span className="sve-s-arrow">{settingsOpen ? "▲" : "▼"}</span>
                  </span>
                </button>
                {settingsOpen && isSidebarHovered && (
                  <div className="sve-s-submenu">
                    {[
                      { name: "Profile", path: "/settings_profile" },
                      { name: "Activity Log", path: "/user_log" },
                      { name: "Academic Settings", path: "/academic-settings" },
                      { name: "User Management", path: "/user-management" },
                    ].map((item) => (
                      <div key={item.name} className="sve-s-sub" onClick={() => navigate(item.path)}>
                        {item.name}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </nav>

            {/* LOGOUT */}
            <div className="sve-sidebar-bottom">
              <button type="button" className="sve-s-item" onClick={() => navigate("/login")}>
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                </span>
                <span className="sve-s-label">Log Out</span>
              </button>
            </div>
          </aside>

          {/* ── SCROLLABLE MAIN CONTENT ── */}
          <div className="sve-wrapper">
            <main className="sve-main">
              <div className="sve-card">
                <h2 className="sve-title">Student Violation Entry</h2>

                <div className="sve-grid three-col">
                  <div className="sve-field sve-student-search">
                    <label>Student Name</label>
                    <input
                      placeholder="Search by name or student number"
                      maxLength={50}
                      value={studentSearchFilter}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (!isValidTextInput(value)) return;
                        setStudentSearchFilter(value);
                        setForm({ ...form, name: value });
                        setShowStudentDropdown(value.length > 0);
                      }}
                      onFocus={() => setShowStudentDropdown(true)}
                    />
                    {showStudentDropdown && filteredStudents.length > 0 && (
                      <div className="sve-student-dropdown">
                        {filteredStudents.map((student) => (
                          <div
                            key={student.student_id}
                            className="sve-student-item"
                            onClick={() => handleStudentSelect(student)}
                          >
                            <div className="sve-student-item-name">{student.full_name}</div>
                            <div className="sve-student-item-number">
                              {student.student_number} • {student.year_level}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="sve-field">
                    <label>Student Number</label>
                    <input
                      placeholder="2021-00001"
                      value={form.studentNumber}
                      onChange={(e) => setForm({ ...form, studentNumber: e.target.value })}
                    />
                  </div>
                  <div className="sve-field">
                    <label>Sex</label>
                    <select
                      value={form.sex}
                      onChange={(e) => setForm({ ...form, sex: e.target.value })}
                    >
                      <option value="">Select sex</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                    </select>
                  </div>
                </div>

                <div className="sve-grid three-col">
                  <div className="sve-field">
                    <label>Department</label>
                    <select
                      value={selectedDepartment}
                      onChange={(e) => handleDepartmentChange(e.target.value)}
                    >
                      <option value="">Select department</option>
                      {departmentOptions.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sve-field">
                    <label>Year</label>
                    <select
                      value={selectedYear}
                      onChange={(e) => setSelectedYear(e.target.value)}
                      disabled={!selectedDepartment}
                    >
                      <option value="">
                        {selectedDepartment ? "Select year" : "Select department first"}
                      </option>
                      {yearOptions.map((year) => (
                        <option key={year} value={year}>{year}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sve-field">
                    <label>Section</label>
                    <input
                      placeholder="3A"
                      maxLength={50}
                      value={form.section}
                      onChange={(e) => {
                        if (isValidTextInput(e.target.value)) {
                          setForm({ ...form, section: e.target.value });
                        }
                      }}
                    />
                  </div>
                </div>

                <div className="sve-grid one-col">
                  <div className="contact-field">
                    <div className="sve-field">
                      <label>Contact</label>
                      <input
                        type="tel"
                        placeholder="09XXXXXXXXX"
                        maxLength={11}
                        value={form.contactNo}
                        onChange={(e) => {
                          const value = e.target.value.replace(/[^0-9]/g, '').slice(0, 11);
                          setForm({ ...form, contactNo: value });
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="sve-section-label">Violation Details</div>

                <div className="sve-grid three-col">
                  <div className="sve-field">
                    <label>Date</label>
                    <input
                      type="date"
                      value={form.date}
                      onChange={(e) => setForm({ ...form, date: e.target.value })}
                    />
                  </div>
                  <div className="sve-field">
                    <label>Violation Type</label>
                    <select
                      value={form.violationType}
                      onChange={(e) => setForm({ ...form, violationType: e.target.value })}
                    >
                      <option value="">Select violation type</option>
                      {violationTypes.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sve-field">
                    <label>Specific Violation</label>
                    <input
                      placeholder="Describe briefly"
                      maxLength={50}
                      value={form.specificViolation}
                      onChange={(e) => {
                        if (isValidTextInput(e.target.value)) {
                          setForm({ ...form, specificViolation: e.target.value });
                        }
                      }}
                    />
                  </div>
                </div>

                <div className="sve-submit-row">
                  <button
                    className="sve-submit-btn"
                    onClick={handleSubmit}
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? "Submitting..." : "Submit"}
                  </button>
                </div>

                {/* TABLE */}
                <div className="sve-table-wrap">
                  <table className="sve-table">
                    <thead>
                      <tr>
                        <th>Student ID</th>
                        <th>Name</th>
                        <th>Sex</th>
                        <th>Year</th>
                        <th>Section</th>
                        <th>Department</th>
                        <th>Contact</th>
                        <th>Violation</th>
                        <th>Date</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {records.map((r) => (
                        <tr key={r.studentNumber}>
                          <td>{r.studentNumber}</td>
                          <td>{r.name}</td>
                          <td>{r.sex}</td>
                          <td>{r.yearLevel}</td>
                          <td>{r.section}</td>
                          <td>{r.department}</td>
                          <td>{r.contactNo}</td>
                          <td>{r.violation}</td>
                          <td>{r.date}</td>
                          <td><span className="sve-badge">Pending</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </main>
          </div>

        </div>
      </div>
    </>
  );
}