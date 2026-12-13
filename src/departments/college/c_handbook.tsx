import AppHeader from "../../components/AppHeader";
import HandbookManager from "../../workspaces/HandbookManager";

export default function CollegeHandbook() {
  return (
    <div className="app-container">
      <AppHeader moduleName="College - Student Handbook" accent="#12472d" />
      <div className="lower-layout">
        <main className="main-content hm-main-host" style={{ marginLeft: 72 }}>
          <HandbookManager
            readOnly
            departmentLabel="College / Higher Education Department"
          />
        </main>
      </div>
    </div>
  );
}
