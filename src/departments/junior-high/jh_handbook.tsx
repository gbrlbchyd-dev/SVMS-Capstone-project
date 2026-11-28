import AppHeader from "../../components/AppHeader";
import HandbookManager from "../../workspaces/HandbookManager";

export default function MFMCHandbook() {
  return (
    <div className="app-container">
      <AppHeader moduleName="Junior High School - Student Handbook" accent="#12472d" />
      <div className="lower-layout">
        <main className="main-content hm-main-host" style={{ marginLeft: 72 }}>
          <HandbookManager
            readOnly
            departmentLabel="Junior High School Department"
          />
        </main>
      </div>
    </div>
  );
}
