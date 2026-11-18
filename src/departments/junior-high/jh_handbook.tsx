import AppHeader from "../../components/AppHeader";
import HandbookWorkspace from "../../workspaces/HandbookWorkspace";

export default function MFMCHandbook() {
  return (
    <div className="app-container">
      <AppHeader moduleName="Junior High School - Student Handbook" accent="#5eead4" />
      <div className="lower-layout">
        <main className="main-content hb-main-host" style={{ marginLeft: 72 }}>
          <HandbookWorkspace
            departmentLabel="Junior High School Department"
            defaultScope="junior-high"
          />
        </main>
      </div>
    </div>
  );
}
