import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import ElementarySideMenu from "./ElementarySideMenu";

interface StudentRecord {
  student_id: number;
  student_number: string;
  full_name: string;
  gender: string;
  department: string;
  year_level: string;
  section: string;
  created_at: string;
  violations_count: number;
  complaints_count: number;
  investigations_count: number;
}

const GRADES = ["Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"];

const styles = `
  @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Inter:wght@400;500;600;700&display=swap');

  *{ margin:0; padding:0; box-sizing:border-box; }
  html, body, #root{ height:100%; }
  body{
    background:#fafafa;
    font-family:'Inter',sans-serif;
    color:#1f2937;
    overflow:hidden;
  }
  a{ text-decoration:none; color:inherit; }

  :root{
    --accent:#166534;
    --accent-soft:#f0fdf4;
    --border:#e5e7eb;
    --text-muted:#6b7280;
    --radius:10px;

    --green-dark:#1a4d1a;
    --sidebar-bg:#fff;
    --sidebar-width:64px;
    --sidebar-expand:220px;
    --sidebar-icon:#6b7280;
    --sidebar-hover:#045d08;
    --topbar-height:50px;
  }

  .sve-app{ display:flex; flex-direction:column; height:100vh; overflow:hidden; }

  /* FIXED TOP BAR */
  .sve-topbar{
    height:var(--topbar-height);
    background:#045d08;
    flex-shrink:0;
    position:fixed;
    top:0; left:0; right:0;
    z-index:100;
    display:flex;
    align-items:center;
    padding:0 20px;
  }
  .sve-topbar-title{
    font-weight:600;
    font-size:15px;
    color:#fff;
    letter-spacing:0.2px;
  }

  .sve-lower{
    display:flex;
    flex:1;
    margin-top:var(--topbar-height);
    height:calc(100vh - var(--topbar-height));
    overflow:hidden;
  }

  /* FIXED SIDEBAR (hover to expand) */
  .sve-sidebar{
    width:var(--sidebar-width);
    background:var(--sidebar-bg);
    border-right:1px solid #ddd;
    overflow:hidden;
    transition:width 0.2s ease;
    display:flex;
    flex-direction:column;
    flex-shrink:0;
    position:fixed;
    top:var(--topbar-height);
    left:0;
    bottom:0;
    z-index:99;
  }
  .sve-sidebar:hover{ width:var(--sidebar-expand); }
  .sve-sidebar:not(:hover) .sve-s-item{ justify-content:center; padding:12px 0; }
  .sve-sidebar:hover .sve-s-item{ justify-content:flex-start; padding:12px 20px; }
  .sve-sidebar:not(:hover) .sve-s-label,
  .sve-sidebar:not(:hover) .sve-s-arrow{ opacity:0; max-width:0; overflow:hidden; }
  .sve-sidebar:hover .sve-s-label,
  .sve-sidebar:hover .sve-s-arrow{ opacity:1; max-width:400px; }

  .sve-sidebar-nav{ display:flex; flex-direction:column; padding:16px 0; flex:1; overflow-y:auto; overflow-x:hidden; }
  .sve-s-group{ width:100%; display:flex; flex-direction:column; }
  .sve-s-item{
    display:flex; align-items:center; gap:14px; width:100%;
    padding:12px 20px; background:none; border:none; color:#333;
    text-decoration:none; cursor:pointer; transition:0.15s ease;
    font-size:14px; text-align:left;
  }
  .sve-s-item:hover{ background:rgba(4,93,8,0.08); color:var(--sidebar-hover); }
  .sve-s-item.active{
    background:rgba(4,93,8,0.12); color:var(--sidebar-hover);
    border-left:3px solid var(--sidebar-hover); font-weight:600;
  }
  .sve-s-icon{
    width:24px; height:24px; display:flex; align-items:center;
    justify-content:center; flex-shrink:0; color:var(--sidebar-icon); font-size:18px;
  }
  .sve-s-item:hover .sve-s-icon,
  .sve-s-item.active .sve-s-icon{ color:var(--sidebar-hover); }
  .sve-s-label{
    white-space:nowrap; display:flex; align-items:center; gap:8px;
    transition:opacity 0.2s ease, max-width 0.2s ease; width:100%;
  }
  .sve-s-arrow{ margin-left:auto; font-size:10px; transition:opacity 0.2s ease, max-width 0.2s ease; }
  .sve-s-submenu{ background:rgba(4,93,8,0.05); display:flex; flex-direction:column; width:100%; }
  .sve-s-sub{ padding:10px 55px; font-size:13px; color:#4b5563; cursor:pointer; transition:background 0.12s, color 0.12s; }
  .sve-s-sub:hover{ background:rgba(4,93,8,0.08); color:var(--sidebar-hover); }
  .sve-sidebar-bottom{ margin-top:auto; padding-bottom:10px; flex-shrink:0; }

  /* SCROLLABLE MAIN */
  .main-content{
    flex:1;
    padding:32px;
    overflow-y:auto;
    height:100%;
    margin-left:var(--sidebar-width);
    max-width:1100px;
  }

  .page-header{
    display:flex; justify-content:space-between; align-items:center;
    margin-bottom:24px;
  }
  .page-title{ font-size:22px; font-weight:700; color:#111827; }

  .btn{
    display:inline-flex; align-items:center; gap:6px;
    padding:9px 16px; border-radius:8px; border:1px solid var(--border);
    background:#fff; font-size:13px; font-weight:500; cursor:pointer;
    color:#374151;
  }
  .btn:hover{ border-color:var(--accent); color:var(--accent); }

  .stat-row{ display:flex; gap:12px; margin-bottom:28px; flex-wrap:wrap; }
  .stat-card{
    flex:1; min-width:150px;
    background:#fff; border:1px solid var(--border); border-radius:var(--radius);
    padding:16px 18px;
  }
  .stat-label{ font-size:12px; color:var(--text-muted); margin-bottom:6px; }
  .stat-value{ font-size:24px; font-weight:700; color:#111827; }

  .controls-row{
    display:flex; align-items:center; gap:16px;
    margin-bottom:20px; flex-wrap:wrap;
  }

  .search-input{
    flex:1; min-width:200px; height:42px; border:1px solid var(--border); border-radius:8px;
    padding:0 16px; font-size:14px; outline:none;
    background:#fff;
  }
  .search-input:focus{ border-color:var(--accent); }

  .filter-row{
    display:flex; gap:8px; flex-wrap:wrap;
    justify-content:flex-end;
    margin-left:auto;
  }
  .filter-chip{
    padding:6px 14px; border-radius:999px; border:1px solid var(--border);
    background:#fff; font-size:13px; cursor:pointer; color:#374151;
    white-space:nowrap;
  }
  .filter-chip:hover{ border-color:var(--accent); }
  .filter-chip.active{ background:var(--accent); border-color:var(--accent); color:#fff; }

  .table-card{
    background:#fff; border:1px solid var(--border); border-radius:var(--radius);
    overflow:hidden;
  }
  table{ width:100%; border-collapse:collapse; }
  th{
    text-align:left; font-size:12px; font-weight:600; color:var(--text-muted);
    text-transform:uppercase; letter-spacing:0.4px;
    padding:12px 16px; border-bottom:1px solid var(--border); background:#fafafa;
  }
  td{ padding:12px 16px; font-size:14px; border-bottom:1px solid var(--border); }
  tr:last-child td{ border-bottom:none; }
  .clickable-row{ cursor:pointer; }
  .clickable-row:hover{ background:var(--accent-soft); }

  mark.highlight{
    background:#fde68a;
    color:inherit;
    border-radius:2px;
    padding:0 1px;
  }

  .empty-state{ padding:48px 0; text-align:center; color:var(--text-muted); font-size:14px; }

  @media(max-width:768px){
    .main-content{ margin-left:0; padding:20px; }
    .sve-sidebar{ position:relative; top:auto; left:auto; bottom:auto; width:100% !important; height:auto; }
    .sve-lower{ flex-direction:column; overflow:auto; }
    .controls-row{ flex-direction:column; align-items:stretch; }
    .filter-row{ justify-content:flex-start; margin-left:0; }
    table{ display:block; overflow-x:auto; }
  }
`;

// Wraps the parts of `text` that match `query` in a <mark> highlight.
function highlightMatch(text: string, query: string) {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escaped})`, "gi");
  const parts = text.split(regex);
  return parts.map((part, i) =>
    part.toLowerCase() === trimmed.toLowerCase() ? (
      <mark key={i} className="highlight">{part}</mark>
    ) : (
      part
    )
  );
}

function App() {
  const navigate = useNavigate();

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [gradeCounts, setGradeCounts] = useState<Record<string, number>>(
    GRADES.reduce((acc, grade) => ({ ...acc, [grade]: 0 }), {} as Record<string, number>)
  );
  const [search, setSearch] = useState("");
  const [isSidebarHovered, setIsSidebarHovered] = useState(false);
  const [selectedViolation, setSelectedViolation] = useState<number | null>(null);
  const departmentName = "Elementary";

  useEffect(() => {
    const controller = new AbortController();
    const loadStudents = async () => {
      try {
        setLoading(true);
        const response = await fetch(
          `/api/students?department=${encodeURIComponent(departmentName)}`,
          { signal: controller.signal }
        );
        if (!response.ok) throw new Error("Failed to load students");
        const data = await response.json();
        setStudents(data);

        const counts = GRADES.reduce((acc, grade) => ({ ...acc, [grade]: 0 }), {} as Record<string, number>);
        data.forEach((student: StudentRecord) => {
          const level = typeof student.year_level === "string" ? student.year_level.trim() : "";
          if (GRADES.includes(level)) {
            counts[level] += 1;
          }
        });
        setGradeCounts(counts);
      } catch (error) {
        if ((error as any).name !== "AbortError") console.error(error);
      } finally {
        setLoading(false);
      }
    };
    loadStudents();
    return () => controller.abort();
  }, []);

  const downloadStudentList = () => {
    const headers = ["Student ID", "Name", "Program / Year / Section", "Status", "Date Added", "Violation Count"];
    const rows = students.map((student) => [
      student.student_number,
      student.full_name,
      `${student.year_level} · ${student.section}`,
      student.violations_count > 0 ? "Has Cases" : "No Records",
      student.created_at ? student.created_at.slice(0, 10) : "-",
      String(student.violations_count),
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((field) => `"${String(field).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${departmentName.toLowerCase().replace(/\s/g, "-")}-student-list.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const filteredStudents = students.filter((s) => {
    const matchesSearch = s.full_name.toLowerCase().includes(search.toLowerCase());
    const matchesViolation = selectedViolation === null || s.violations_count === selectedViolation;
    return matchesSearch && matchesViolation;
  });

  return (
    <div className="sve-app">
      <style>{styles}</style>

      {/* FIXED TOP BAR */}
      <header className="sve-topbar">
        <span className="sve-topbar-title"></span>
      </header>

      <div className="sve-lower">
        <ElementarySideMenu
          hovered={isSidebarHovered}
          onHoverChange={setIsSidebarHovered}
        />

        {/* SCROLLABLE MAIN CONTENT */}
        <main className="main-content">
          <div className="page-header">
            <h1 className="page-title">Elementary Department</h1>
            <button className="btn" onClick={downloadStudentList}>
              ⬇ Download Report
            </button>
          </div>

          <div className="stat-row">
            <div className="stat-card">
              <div className="stat-label">Active Cases</div>
              <div className="stat-value">20</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Resolved Cases</div>
              <div className="stat-value">20</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Violation Types</div>
              <div className="stat-value">6</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Students Monitored</div>
              <div className="stat-value">{students.length}</div>
            </div>
          </div>

          <div className="controls-row">
            <input
              type="text"
              placeholder="Search student..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="search-input"
            />

            <div className="filter-row">
              {["1st", "2nd", "3rd", "4th"].map((label, i) => (
                <button
                  key={label}
                  type="button"
                  className={`filter-chip ${selectedViolation === i + 1 ? "active" : ""}`}
                  onClick={() => setSelectedViolation(selectedViolation === i + 1 ? null : i + 1)}
                >
                  {label} Violation
                </button>
              ))}
              <button
                type="button"
                className={`filter-chip ${selectedViolation === null ? "active" : ""}`}
                onClick={() => setSelectedViolation(null)}
              >
                All
              </button>
            </div>
          </div>

          <div className="table-card">
            <table>
              <thead>
                <tr>
                  <th>Student Number</th>
                  <th>Name</th>
                  <th>Year / Section</th>
                  <th>Date Created</th>
                  <th>Gender</th>
                  <th>Violations</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: 24, color: "var(--text-muted)" }}>
                      Loading students...
                    </td>
                  </tr>
                ) : filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className="empty-state">No students found for this department.</div>
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((s, i) => (
                    <tr
                      key={s.student_id || i}
                      className="clickable-row"
                      onClick={() => navigate(`/profile/${s.student_id}`, { state: s })}
                    >
                      <td>{highlightMatch(s.student_number, search)}</td>
                      <td><strong>{highlightMatch(s.full_name, search)}</strong></td>
                      <td>{`${s.year_level} · ${s.section}`}</td>
                      <td>{s.created_at ? s.created_at.slice(0, 10) : "-"}</td>
                      <td>{s.gender}</td>
                      <td>{s.violations_count}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;