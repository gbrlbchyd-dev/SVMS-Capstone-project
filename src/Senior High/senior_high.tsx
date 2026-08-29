import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";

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

const styles = `
  @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap');

  * { margin: 0; padding: 0; box-sizing: border-box; }

  html, body, #root { height: 100%; }

  body {
    background: #f2f5f2;
    font-family: 'IBM Plex Sans', sans-serif;
    color: #111827;
    overflow: hidden;
  }

  a { text-decoration: none; }

  :root {
    --green-dark: #1a4d1a;
    --green-mid: #2e7d2e;
    --green-light: #e8f5e8;
    --green-btn: #2d6a2d;
    --green-btn-h: #1f4f1f;
    --border: #c8d8c8;
    --sidebar-bg: #fff;
    --sidebar-width: 64px;
    --sidebar-expand: 220px;
    --sidebar-icon: #6b7280;
    --sidebar-hover: #045d08;
    --radius-sm: 4px;
    --radius-md: 8px;
    --radius-lg: 12px;
    --topbar-height: 50px;
  }

  .sve-app { display: flex; flex-direction: column; height: 100vh; overflow: hidden; }

  .sve-topbar {
    height: var(--topbar-height);
    background: #045d08;
    flex-shrink: 0;
    position: fixed;
    top: 0; left: 0; right: 0;
    z-index: 100;
  }

  .sve-lower {
    display: flex;
    flex: 1;
    margin-top: var(--topbar-height);
    height: calc(100vh - var(--topbar-height));
    overflow: hidden;
  }

  .sve-sidebar {
    width: var(--sidebar-width); background: var(--sidebar-bg);
    border-right: 1px solid #ddd; overflow: hidden;
    transition: width 0.2s ease; display: flex; flex-direction: column;
    flex-shrink: 0;
    position: fixed;
    top: var(--topbar-height); left: 0; bottom: 0;
    z-index: 99;
  }
  .sve-sidebar:hover { width: var(--sidebar-expand); }
  .sve-sidebar:not(:hover) .sve-s-item { justify-content: center; padding: 12px 0; }
  .sve-sidebar:hover .sve-s-item { justify-content: flex-start; padding: 12px 20px; }
  .sve-sidebar:not(:hover) .sve-s-label,
  .sve-sidebar:not(:hover) .sve-s-arrow { opacity: 0; max-width: 0; overflow: hidden; }
  .sve-sidebar:hover .sve-s-label,
  .sve-sidebar:hover .sve-s-arrow { opacity: 1; max-width: 400px; }

  .sve-sidebar-nav { display: flex; flex-direction: column; padding: 16px 0; flex: 1; overflow-y: auto; overflow-x: hidden; }
  .sve-s-group { width: 100%; display: flex; flex-direction: column; }
  .sve-s-item {
    display: flex; align-items: center; gap: 14px; width: 100%;
    padding: 12px 20px; background: none; border: none; color: #333;
    text-decoration: none; cursor: pointer; transition: 0.15s ease; font-size: 14px; text-align: left;
  }
  .sve-s-item:hover { background: rgba(4, 93, 8, 0.08); color: var(--sidebar-hover); }
  .sve-s-item.active { background: rgba(4, 93, 8, 0.12); color: var(--sidebar-hover); border-left: 3px solid var(--sidebar-hover); font-weight: 600; }
  .sve-s-icon { width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: var(--sidebar-icon); font-size: 18px; }
  .sve-s-item:hover .sve-s-icon,
  .sve-s-item.active .sve-s-icon { color: var(--sidebar-hover); }
  .sve-s-label { white-space: nowrap; display: flex; align-items: center; gap: 8px; transition: opacity 0.2s ease, max-width 0.2s ease; width: 100%; }
  .sve-s-arrow { margin-left: auto; font-size: 10px; transition: opacity 0.2s ease, max-width 0.2s ease; }
  .sve-s-submenu { background: rgba(4, 93, 8, 0.05); display: flex; flex-direction: column; width: 100%; }
  .sve-s-sub { padding: 10px 55px; font-size: 13px; color: #4b5563; cursor: pointer; transition: background 0.12s, color 0.12s; }
  .sve-s-sub:hover { background: rgba(4, 93, 8, 0.08); color: var(--sidebar-hover); }
  .sve-sidebar-bottom { margin-top: auto; padding-bottom: 10px; flex-shrink: 0; }

  .main-content {
    flex: 1;
    padding: 20px;
    overflow-y: auto;
    height: 100%;
    margin-left: var(--sidebar-width);
  }

  .workspace-card {
    width: 95%; margin: 10px auto; border: 1px solid var(--border);
    border-radius: var(--radius-lg); padding: 40px; background: #fff;
    min-height: 85vh; box-shadow: 0 4px 12px rgba(0,0,0,0.03);
  }
  .workspace-header-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
  .workspace-title { font-size: 32px; font-family: 'IBM Plex Mono', monospace; font-weight: 600; color: var(--green-dark); }
  .action-btn { display: flex; align-items: center; gap: 8px; padding: 10px 18px; border: 1px solid var(--border); background: white; cursor: pointer; box-shadow: 0 2px 5px rgba(0,0,0,0.05); border-radius: var(--radius-md); font-family: inherit; font-weight: 500; transition: 0.15s ease; }
  .action-btn:hover { background: #f9fafb; border-color: #adbfa2; }

  .metrics-grid { display: flex; justify-content: center; gap: 15px; margin-top: 10px; flex-wrap: wrap; }
  .metric-card { width: 190px; background: #fff; border: 1px solid var(--border); padding: 20px 15px; display: flex; flex-direction: column; border-radius: var(--radius-md); box-shadow: 0 2px 4px rgba(0,0,0,0.03); }
  .metric-label { font-size: 13px; text-align: center; color: #6b7280; }
  .metric-value { margin-top: 15px; font-size: 32px; font-weight: 600; text-align: center; width: 100%; color: var(--green-dark); }

  .search-input { width: 85%; height: 45px; background: #f9fafb; border: 1px solid var(--border); border-radius: 30px; margin: 35px auto; display: block; padding: 0 20px; font-size: 15px; outline: none; transition: 0.15s ease; }
  .search-input:focus { background: #fff; border-color: var(--green-mid); box-shadow: 0 0 0 3px rgba(46, 125, 46, 0.15); }

  .vf-text-filters {
    display: flex; justify-content: center; align-items: center;
    flex-wrap: wrap; gap: 28px; margin: 10px 0 24px 0;
  }
  .vf-text-btn {
    background: none; border: none; padding: 0; cursor: pointer;
    font-family: 'IBM Plex Sans', sans-serif; font-size: 14px; color: #374151;
    position: relative; padding-bottom: 3px; transition: color 0.15s ease;
  }
  .vf-text-btn::after {
    content: ''; position: absolute; bottom: 0; left: 0;
    width: 0; height: 2px; background: var(--green-dark); transition: width 0.2s ease;
  }
  .vf-text-btn:hover { color: var(--green-dark); }
  .vf-text-btn:hover::after { width: 100%; }
  .vf-text-btn.active-filter { color: var(--green-dark); font-weight: 600; }
  .vf-text-btn.active-filter::after { width: 100%; }

  table { width: 100%; border-collapse: collapse; margin-top: 20px; }
  th { background: var(--green-dark); color: #fff; padding: 14px; text-align: left; font-size: 14px; font-weight: 500; }
  td { padding: 14px; border-bottom: 1px solid #e5e7eb; font-size: 14px; }
  .clickable-row { cursor: pointer; transition: background 0.12s; }
  .clickable-row:hover { background: var(--green-light); }

  @media(max-width:768px){
    .main-content { margin-left: 0; }
    .sve-sidebar { position: relative; top: auto; left: auto; bottom: auto; width: 100% !important; height: auto; }
    .sve-lower { flex-direction: column; overflow: auto; }
    .workspace-card { width: 100%; padding: 20px; }
    table { display: block; overflow-x: auto; }
  }
`;

function App() {
  const navigate = useNavigate();
  const [activeNav, setActiveNav] = useState("Department");
  const [isSidebarHovered, setIsSidebarHovered] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(false);
  const [departmentOpen, setDepartmentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const role = localStorage.getItem("role")?.toLowerCase();
  const department = localStorage.getItem("department")?.toLowerCase();
  const homeRoute = role === "sub_admin" && department === "senior high school" ? "/shdash" : "/dash";
  const [selectedViolation, setSelectedViolation] = useState<number | null>(null);
  const [students, setStudents] = useState<StudentRecord[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const fetchStudents = async () => {
      try {
        const response = await fetch("/api/students?department=Senior High School", { signal: controller.signal });
        const data = await response.json();
        setStudents(data);
      } catch (error) {
        if ((error as any).name !== "AbortError") console.error("Failed to load Senior High students:", error);
      }
    };
    fetchStudents();
    return () => controller.abort();
  }, []);

  const filteredStudents = students.filter((student) => {
    const matchesSearch = student.full_name.toLowerCase().includes(search.toLowerCase());
    const matchesViolation = selectedViolation === null || student.violations_count === selectedViolation;
    return matchesSearch && matchesViolation;
  });

  const downloadStudentList = () => {
    const headers = ["Student Number", "Full Name", "Gender", "Year Level", "Section", "Violations Count"];
    const rows = students.map((student) => [student.student_number, student.full_name, student.gender, student.year_level, student.section, String(student.violations_count)]);
    const csv = [headers, ...rows].map((row) => row.map((field) => `"${String(field).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "sv-student-list.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="sve-app">
      <style>{styles}</style>
      <header className="sve-topbar" />
      <div className="sve-lower">
        <aside
          className="sve-sidebar"
          onMouseEnter={() => setIsSidebarHovered(true)}
          onMouseLeave={() => { setIsSidebarHovered(false); setReportsOpen(false); setDepartmentOpen(false); setSettingsOpen(false); }}
        >
          <nav className="sve-sidebar-nav">
            <Link to={homeRoute} className={`sve-s-item ${activeNav === "Home" ? "active" : ""}`} onClick={() => setActiveNav("Home")}>
              <span className="sve-s-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                  <polyline points="9 22 9 12 15 12 15 22" />
                </svg>
              </span>
              <span className="sve-s-label">Home</span>
            </Link>

            <div className="sve-s-group">
              <button type="button" className={`sve-s-item ${activeNav === "Reports" ? "active" : ""}`}
                onClick={() => { setReportsOpen(!reportsOpen); setDepartmentOpen(false); setSettingsOpen(false); setActiveNav("Reports"); }}>
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="16" y1="13" x2="8" y2="13" />
                    <line x1="16" y1="17" x2="8" y2="17" />
                    <polyline points="10 9 9 9 8 9" />
                  </svg>
                </span>
                <span className="sve-s-label">Reports<span className="sve-s-arrow">{reportsOpen ? "▲" : "▼"}</span></span>
              </button>
              {reportsOpen && isSidebarHovered && (
                <div className="sve-s-submenu">
                  {[{ name: "Student Violation", path: "/sv" }, { name: "Investigation", path: "/investigation" }, { name: "Complainant", path: "/complain" }].map((r) => (
                    <div key={r.name} className="sve-s-sub" onClick={() => navigate(r.path)}>{r.name}</div>
                  ))}
                </div>
              )}
            </div>

            <div className="sve-s-group">
              <button type="button" className={`sve-s-item ${activeNav === "Department" ? "active" : ""}`}
                onClick={() => { setDepartmentOpen(!departmentOpen); setReportsOpen(false); setSettingsOpen(false); setActiveNav("Department"); }}>
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                    <rect x="9" y="14" width="6" height="7" />
                  </svg>
                </span>
                <span className="sve-s-label">Department<span className="sve-s-arrow">{departmentOpen ? "▲" : "▼"}</span></span>
              </button>
              {departmentOpen && isSidebarHovered && (
                <div className="sve-s-submenu">
                  {[{ name: "Elementary", path: "/elementary" }, { name: "Junior High", path: "/jh" }, { name: "Senior High", path: "/sh" }, { name: "College", path: "/college" }].map((d) => (
                    <div key={d.name} className="sve-s-sub" onClick={() => navigate(d.path)}>{d.name}</div>
                  ))}
                </div>
              )}
            </div>

            <Link to="/handbook" className={`sve-s-item ${activeNav === "Student Handbook" ? "active" : ""}`} onClick={() => setActiveNav("Student Handbook")}>
              <span className="sve-s-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                </svg>
              </span>
              <span className="sve-s-label">Student Handbook</span>
            </Link>

            <div className="sve-s-group">
              <button type="button" className={`sve-s-item ${activeNav === "Settings" ? "active" : ""}`}
                onClick={() => { setSettingsOpen(!settingsOpen); setReportsOpen(false); setDepartmentOpen(false); setActiveNav("Settings"); }}>
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                  </svg>
                </span>
                <span className="sve-s-label">Settings<span className="sve-s-arrow">{settingsOpen ? "▲" : "▼"}</span></span>
              </button>
              {settingsOpen && isSidebarHovered && (
                <div className="sve-s-submenu">
                  {[{ name: "Profile", path: "/settings_profile" }, { name: "Activity Log", path: "/user_log" }, { name: "Academic Period Settings", path: "/academic-settings" }, { name: "User Management", path: "/user-management" }].map((item) => (
                    <div key={item.name} className="sve-s-sub" onClick={() => navigate(item.path)}>{item.name}</div>
                  ))}
                </div>
              )}
            </div>
          </nav>
          <div className="sve-sidebar-bottom">
            <button type="button" className="sve-s-item" onClick={() => navigate("/dashboard")}>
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

        <main className="main-content">
          <div className="workspace-card">
            <div className="workspace-header-row">
              <h1 className="workspace-title">Senior High Department</h1>
              <button type="button" className="action-btn" onClick={downloadStudentList}>Download Report ⬇</button>
            </div>

            <div className="metrics-grid">
              {[
                { label: <><span style={{ color: "#f33d4b" }}>⊙</span> Active Cases</>, value: 20 },
                { label: <><span style={{ color: "#43a047" }}>✔</span> Resolved Cases</>, value: 20 },
                { label: <>Violation Types</>, value: 6 },
                { label: <>Students Monitored</>, value: students.length },
              ].map((card, i) => (
                <div key={i} className="metric-card">
                  <p className="metric-label">{card.label}</p>
                  <h2 className="metric-value">{card.value}</h2>
                </div>
              ))}
            </div>

            <input type="text" className="search-input" placeholder="Search student..." value={search} onChange={(e) => setSearch(e.target.value)} />

            <div className="vf-text-filters">
              {[1, 2, 3, 4].map((n) => (
                <button key={n} type="button" className={`vf-text-btn ${selectedViolation === n ? "active-filter" : ""}`}
                  onClick={() => setSelectedViolation(selectedViolation === n ? null : n)}>
                  {["1st", "2nd", "3rd", "4th"][n - 1]} Violation
                </button>
              ))}
              <button type="button" className={`vf-text-btn ${selectedViolation === null ? "active-filter" : ""}`}
                onClick={() => setSelectedViolation(null)}>All</button>
            </div>

            <table>
              <thead>
                <tr>
                  <th>Student Number</th><th>Name</th><th>Year / Section</th>
                  <th>Date Created</th><th>Gender</th><th>Violations</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((s, i) => (
                  <tr key={s.student_id || i} className="clickable-row" onClick={() => navigate(`/profile/${s.student_id}`, { state: s })}>
                    <td>{s.student_number}</td>
                    <td><strong>{s.full_name}</strong></td>
                    <td>{`${s.year_level} · ${s.section}`}</td>
                    <td>{new Date(s.created_at).toLocaleDateString()}</td>
                    <td>{s.gender}</td>
                    <td>{s.violations_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;