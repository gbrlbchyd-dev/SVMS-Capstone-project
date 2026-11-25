import DepartmentDashboardShell from "../../components/DepartmentDashboardShell";
import ShSideMenu, { SIDEBAR_COLLAPSED_WIDTH } from "./shsidemenu";

export default function ShDashboard() {
  return (
    <DepartmentDashboardShell
      deptTitle="Senior High School"
      apiDepartment="Senior High School"
      headerModuleName="Senior High School Department"
      headerAccent="#bef264"
      grades={["Grade 11", "Grade 12"]}
      periods={["1st Term", "2nd Term", "3rd Term"]}
      badgeLabel="SH"
      badgeStyle={{ bg: "hsl(38, 90%, 92%)", color: "hsl(38, 70%, 35%)" }}
      sidebarWidth={SIDEBAR_COLLAPSED_WIDTH}
      renderSidebar={(hovered, setHovered) => (
        <ShSideMenu hovered={hovered} onHoverChange={setHovered} />
      )}
    />
  );
}
