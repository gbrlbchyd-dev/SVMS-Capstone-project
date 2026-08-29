import { useEffect, useState } from "react";
import ShSideMenu, { SIDEBAR_COLLAPSED_WIDTH } from "./shsidemenu";

/* ───────────────── TYPES ───────────────── */
interface ViolationRecord {
  studentNumber: string;
  student_number?: string;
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
const FIXED_DEPARTMENT = "Senior High School";
const SH_YEAR_OPTIONS = ["Grade 11", "Grade 12"];

const violationTypeOptions = [
  "Misconduct",
  "Tardiness / Absences",
  "Dress Code Violation",
  "Academic Dishonesty",
  "Disrespect to Authority",
  "Vandalism",
  "Substance Use",
  "Other",
];

const formatViolationLabel = (item: any) => {
  const violationType = item.violation_type?.toString().trim();
  const specificViolation = (
    item.specific_violation || item.specific_violation_type
  )?.toString().trim();

  if (violationType || specificViolation) {
    return [violationType, specificViolation]
      .filter((part, index, parts) => Boolean(part) && parts.indexOf(part) === index)
      .join(" - ");
  }

  const parts = item.violation
    ?.toString()
    .split(" - ")
    .map((part: string) => part.trim())
    .filter(Boolean);

  return parts
    ? parts.filter((part: string, index: number) => parts.indexOf(part) === index).join(" - ")
    : "";
};

const mapViolationToRecord = (item: any): ViolationRecord => ({
  studentNumber: item.studentNumber || item.student_number || "",
  name: item.studentName || item.full_name || "",
  sex: item.gender || "",
  yearLevel: item.yearLevel || item.year_level || "",
  section: item.section || "",
  department: FIXED_DEPARTMENT,
  contactNo: item.contactNo || "",
  violation: formatViolationLabel(item),
  date: item.dateOfIncident || item.date_incident || item.created_at || "",
  status: item.status || "Pending",
});

const mockRecords: ViolationRecord[] = [];

/* ───────────────── CSS (page-only; sidebar styles live in shsidemenu.tsx) ───────────────── */
const css = `
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap');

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

  --topbar-height:50px;
  --sidebar-width:${SIDEBAR_COLLAPSED_WIDTH}px;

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

/* ── MAIN CONTENT: fixed gutter, NEVER moves ──
   The sidebar (shsidemenu.tsx) is position:fixed and overlays this area
   when it expands on hover. Margin here is constant — no transition. */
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

.sve-submit-btn:disabled{
  opacity:0.6;
  cursor:not-allowed;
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
  const [records, setRecords] = useState<ViolationRecord[]>(mockRecords);
  const [selectedYear, setSelectedYear] = useState("");
  const [availableStudents, setAvailableStudents] = useState<any[]>([]);
  const [availableViolationTypes, setAvailableViolationTypes] = useState<string[]>([]);
  const [studentSearchFilter, setStudentSearchFilter] = useState("");
  const [showStudentDropdown, setShowStudentDropdown] = useState(false);
  const [form, setForm] = useState({
    student_number: "",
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
        const [studentsResponse, violationsResponse] = await Promise.all([
          fetch("/api/students?department=Senior High School"),
          fetch("/api/violations?department=Senior High School"),
        ]);

        const studentsData = await studentsResponse.json();
        if (Array.isArray(studentsData)) {
          setAvailableStudents(studentsData);
        }

        const violationsData = await violationsResponse.json();
        if (Array.isArray(violationsData)) {
          setRecords(violationsData.map(mapViolationToRecord));
        }

        const typesResponse = await fetch("/api/violation-types");
        const typesData = await typesResponse.json();
        if (Array.isArray(typesData)) {
          setAvailableViolationTypes(typesData);
        }
      } catch (error) {
        console.error("Failed to load data:", error);
        setAvailableViolationTypes(violationTypeOptions);
      }
    };

    loadData();
  }, []);

  const handleStudentSelect = (student: any) => {
    setForm((prev) => ({
      ...prev,
      student_number: student.student_number || "",
      name: student.full_name || "",
      sex: student.gender || "",
      section: student.section || "",
    }));
    setSelectedYear(SH_YEAR_OPTIONS.includes(student.year_level) ? student.year_level : "");
    setStudentSearchFilter(student.full_name || "");
    setShowStudentDropdown(false);
  };

  const filteredStudents = availableStudents.filter((student) =>
    student.full_name?.toLowerCase().includes(studentSearchFilter.toLowerCase()) ||
    student.student_number?.toLowerCase().includes(studentSearchFilter.toLowerCase())
  );

  const handleSubmit = async () => {
    if (
      !form.student_number ||
      !form.name ||
      !form.sex ||
      !selectedYear ||
      !form.section ||
      !form.date ||
      !form.violationType ||
      !form.specificViolation
    ) {
      alert("Please complete all required fields before submitting.");
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_number: form.student_number,
          full_name: form.name,
          gender: form.sex,
          department: FIXED_DEPARTMENT,
          year_level: selectedYear,
          section: form.section,
          created_at: form.date,
          violation_type: form.violationType,
          specific_violation: form.specificViolation,
          contactNo: form.contactNo,
          status: "Pending",
          evidence: "",
        }),
      });

      const result: any = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || "Failed to save violation record.");
      }

      const savedViolation = result.violation || result;
      const newRecord: ViolationRecord = mapViolationToRecord(savedViolation);
      setRecords((prev) => [newRecord, ...prev]);
      setForm({
        student_number: "",
        name: "",
        sex: "",
        section: "",
        contactNo: "",
        violationType: "",
        specificViolation: "",
        date: "",
      });
      setSelectedYear("");
      setStudentSearchFilter("");
      setShowStudentDropdown(false);
      alert("Violation record submitted successfully.");
    } catch (error) {
      console.error(error);
      alert(
        error instanceof Error
          ? error.message
          : "Something went wrong while submitting violation record."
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
          {/* ── SHARED SIDEBAR (shsidemenu.tsx) — hover state is fully internal,
              it overlays the fixed content; the page never moves ── */}
          <ShSideMenu />

          {/* ── MAIN CONTENT: constant 64px gutter, fixed position ── */}
          <div className="sve-wrapper">
            <main className="sve-main">
              <div className="sve-card">
                <h2 className="sve-title">Student Violation Entry</h2>

                <div className="sve-grid three-col">
                  <div className="sve-field sve-student-search">
                    <label>Student Name</label>
                    <input
                      placeholder="Delacruz T. Juan"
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
                      value={form.student_number}
                      onChange={(e) => setForm({ ...form, student_number: e.target.value })}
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
                    <label>Year</label>
                    <select
                      value={selectedYear}
                      onChange={(e) => setSelectedYear(e.target.value)}
                    >
                      <option value="">Select year</option>
                      {SH_YEAR_OPTIONS.map((year) => (
                        <option key={year} value={year}>{year}</option>
                      ))}
                    </select>
                  </div>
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
                      {(availableViolationTypes.length > 0
                        ? availableViolationTypes
                        : violationTypeOptions
                      ).map((v) => (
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
                        <th>Student Number</th>
                        <th>Name</th>
                        <th>Sex</th>
                        <th>Year</th>
                        <th>Contact</th>
                        <th>Section</th>
                        <th>Violation</th>
                        <th>Date</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {records.map((r, index) => (
                        <tr key={`${r.studentNumber || r.student_number}-${index}`}>
                          <td>{r.studentNumber || r.student_number}</td>
                          <td>{r.name}</td>
                          <td>{r.sex}</td>
                          <td>{r.yearLevel}</td>
                          <td>{r.contactNo}</td>
                          <td>{r.section}</td>
                          <td>{r.violation}</td>
                          <td>{r.date}</td>
                          <td><span className="sve-badge">{r.status}</span></td>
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
