import AppHeader from "../components/AppHeader";
import HandbookManager from "../workspaces/HandbookManager";

export default function Handbook() {
  return (
    <div className="app-container">
      <AppHeader moduleName="Student Handbook" accent="#12472d" />
      <div className="lower-layout">
        <main className="main-content hm-main-host">
          <HandbookManager />
        </main>
      </div>
    </div>
  );
}
