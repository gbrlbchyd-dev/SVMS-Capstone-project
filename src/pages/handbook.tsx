import AdminSidebar from "../components/AdminSidebar";
import AppHeader from "../components/AppHeader";
import HandbookManager from "../workspaces/HandbookManager";

export default function Handbook() {
  return (
    <div className="app-container">
      <AppHeader moduleName="Student Handbook" accent="#86efac" />
      <div className="lower-layout">
        <AdminSidebar variant="super-admin" activePath="/handbook" />
        <main className="main-content hm-main-host">
          <HandbookManager />
        </main>
      </div>
    </div>
  );
}
