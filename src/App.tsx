import "./App.css";
import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";

function App() {
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [activeNav, setActiveNav] = useState("Home");
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [departmentOpen, setDepartmentOpen] = useState(false);

  const [selectedViolation, setSelectedViolation] = useState<number | null>(null);

  const students = [
    {
      id: "22-08639",
      name: "Baab Esteban",
      section: "ICT/2nd/E",
      date: "11/21/26",
      status: "Ongoing",
      attempts: ["green", "yellow", "orange", "red"],
    },
    {
      id: "22-08640",
      name: "Elgine",
      section: "ICT/2nd/E",
      date: "11/21/26",
      status: "Ongoing",
      attempts: ["green", "yellow", "orange"],
    },
    {
      id: "23-10272",
      name: "Ginetot",
      section: "ICT/2nd/E",
      date: "11/21/26",
      status: "Ongoing",
      attempts: ["green", "yellow"],
    },
  ];

  const filteredStudents = students.filter((student) => {
    const matchesSearch = student.name
      .toLowerCase()
      .includes(search.toLowerCase());

    const matchesViolation =
      selectedViolation === null ||
      student.attempts.length === selectedViolation;

    return matchesSearch && matchesViolation;
  });

  const closeAll = () => {
    setMenuOpen(false);
    setSettingsOpen(false);
    setDepartmentOpen(false);
  };

  return (
    <div className="app">

      {/* ── SIDEBAR OVERLAY ── */}
      {menuOpen && (
        <div className="sidebar-overlay" onClick={closeAll} />
      )}

      {/* ── SIDEBAR ── */}
      <div className={`sidebar ${menuOpen ? "open" : ""}`}>

        <div className="sidebar-stripe" />

        <div className="sidebar-header">
          <span className="sidebar-title">SVMS</span>
          <button
            className="sidebar-close"
            onClick={closeAll}
            aria-label="Close menu"
          >
            ✕
          </button>
        </div>

        <nav className="sidebar-nav">

          {/* HOME */}
          <Link
            to="/dashboard"
            className={`nav-item ${activeNav === "Home" ? "active" : ""}`}
            onClick={() => { setActiveNav("Home"); closeAll(); }}
          >
            <span className="nav-icon">🏠</span>
            Home
          </Link>

          {/* STUDENT VIOLATION */}
          <Link
            to="/sv"
            className={`nav-item ${activeNav === "Student Violation" ? "active" : ""}`}
            onClick={() => { setActiveNav("Student Violation"); closeAll(); }}
          >
            <span className="nav-icon">⚠</span>
            Student Violation
          </Link>

          {/* DEPARTMENT (dropdown) */}
          <div className="nav-item-wrapper">
            <button
              className={`nav-item ${activeNav === "Department" ? "active" : ""}`}
              onClick={() => {
                setDepartmentOpen(!departmentOpen);
                setSettingsOpen(false);
              }}
            >
              <span className="nav-icon">🏫</span>
              Department
              <span style={{ marginLeft: "auto", fontSize: "12px" }}>
                {departmentOpen ? "▲" : "▼"}
              </span>
            </button>

            {departmentOpen && (
              <div className="dropdown">
                <div className="dropdown-item" onClick={() => { navigate("/integrated/elementary"); setActiveNav("Department"); closeAll(); }}>
                  Elementary
                </div>
                <div className="dropdown-item" onClick={() => { navigate("/integrated/junior-high"); setActiveNav("Department"); closeAll(); }}>
                  Junior High
                </div>
                <div className="dropdown-item" onClick={() => { navigate("/integrated/senior-high"); setActiveNav("Department"); closeAll(); }}>
                  Senior High
                </div>
                <div className="dropdown-item" onClick={() => { navigate("/integrated/college"); setActiveNav("Department"); closeAll(); }}>
                  College
                </div>
              </div>
            )}
          </div>

          {/* STUDENT HANDBOOK */}
          <Link
            to="/handbook"
            className={`nav-item ${activeNav === "Student Handbook" ? "active" : ""}`}
            onClick={() => { setActiveNav("Student Handbook"); closeAll(); }}
          >
            <span className="nav-icon">📖</span>
            Student Handbook
          </Link>

          {/* SETTINGS (dropdown) */}
          <div className="nav-item-wrapper">
            <button
              className={`nav-item ${activeNav === "Settings" ? "active" : ""}`}
              onClick={() => {
                setSettingsOpen(!settingsOpen);
                setDepartmentOpen(false);
              }}
            >
              <span className="nav-icon">⚙</span>
              Settings
              <span style={{ marginLeft: "auto", fontSize: "12px" }}>
                {settingsOpen ? "▲" : "▼"}
              </span>
            </button>

            {settingsOpen && (
              <div className="dropdown">
                <div className="dropdown-item" onClick={() => { navigate("/settings_profile"); closeAll(); }}>
                  Profile
                </div>
                <div className="dropdown-item" onClick={() => { navigate("/user_log"); closeAll(); }}>
                  Activity Log
                </div>
                <div className="dropdown-item" onClick={() => { navigate("/academic-settings"); closeAll(); }}>
                  Academic Period Settings
                </div>
                <div className="dropdown-item" onClick={() => { navigate("/user-management"); closeAll(); }}>
                  User Management
                </div>
              </div>
            )}
          </div>

          {/* LOG OUT */}
          <button
            className="nav-item nav-logout"
            onClick={() => { navigate("/"); closeAll(); }}
          >
            <span className="nav-icon">🚪</span>
            Log Out
          </button>

        </nav>
      </div>

      {/* ── TOPBAR ── */}
      <div className="topbar">
        <button className="hamburger" onClick={() => setMenuOpen(!menuOpen)}>
          ☰
        </button>
      </div>

      {/* ── MAIN CONTENT ── */}
      <div className="container">

        <div className="header-row">
          <h1>Student Violators</h1>
          <button className="download-btn">Download Report ⬇</button>
        </div>

        {/* CARDS */}
        <div className="cards">
          <div className="card">
            <p>Active Cases</p>
            <div className="card-bottom">
              <h2>20</h2>
              <span className="card-icon" style={{ color: "#e53935" }}>⊙</span>
            </div>
          </div>

          <div className="card">
            <p>Resolve Cases</p>
            <div className="card-bottom">
              <h2>20</h2>
              <span className="card-icon" style={{ color: "#43a047" }}>✔</span>
            </div>
          </div>

          <div className="card">
            <p>Violation Type Accounts</p>
            <div className="card-bottom">
              <h2>6 Types</h2>
              <span className="card-icon" style={{ color: "#888" }}>≡</span>
            </div>
          </div>

          <div className="card">
            <p>Student Monitored</p>
            <div className="card-bottom">
              <h2>{students.length}</h2>
              <span className="card-icon" style={{ color: "#555" }}>👥</span>
            </div>
          </div>
        </div>

        {/* SEARCH */}
        <input
          type="text"
          placeholder="Search student..."
          className="search-bar"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        {/* VIOLATION FILTERS */}
        <div className="violation-filters">
          <button
            className={`filter-btn ${selectedViolation === 1 ? "active-filter" : ""}`}
            onClick={() => setSelectedViolation(1)}
          >
            1st Violation
          </button>
          <button
            className={`filter-btn ${selectedViolation === 2 ? "active-filter" : ""}`}
            onClick={() => setSelectedViolation(2)}
          >
            2nd Violation
          </button>
          <button
            className={`filter-btn ${selectedViolation === 3 ? "active-filter" : ""}`}
            onClick={() => setSelectedViolation(3)}
          >
            3rd Violation
          </button>
          <button
            className={`filter-btn ${selectedViolation === 4 ? "active-filter" : ""}`}
            onClick={() => setSelectedViolation(4)}
          >
            4th Violation
          </button>
          <button
            className={`filter-btn ${selectedViolation === null ? "active-filter" : ""}`}
            onClick={() => setSelectedViolation(null)}
          >
            All
          </button>
        </div>

        {/* TABLE */}
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Name</th>
              <th>Program/YR/Section</th>
              <th>Date</th>
              <th>Status</th>
              <th>Violation Attempts ⓘ</th>
            </tr>
          </thead>
          <tbody>
            {filteredStudents.map((s, i) => (
              <tr
                key={i}
                className="clickable-row"
                onClick={() => navigate("/profile", { state: s })}
              >
                <td>{s.id}</td>
                <td><strong>{s.name}</strong></td>
                <td>{s.section}</td>
                <td>{s.date}</td>
                <td>{s.status}</td>
                <td>
                  <div className="attempts">
                    {s.attempts.map((c, j) => (
                      <span key={j} className={`circle ${c}`}></span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

      </div>
    </div>
  );
}

export default App;