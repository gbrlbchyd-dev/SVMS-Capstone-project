import AppHeader from "../../components/AppHeader";
import HandbookManager from "../../workspaces/HandbookManager";

export default function ElementaryHandbook() {
  return (
    <div className="app-container">
      <AppHeader moduleName="Elementary - Student Handbook" accent="#12472d" />
      <div className="lower-layout">
        <main className="main-content hm-main-host" style={{ marginLeft: 72 }}>
          <HandbookManager
            readOnly
            departmentLabel="Elementary Department"
          />
        </main>
      </div>
    </div>
  );
}
