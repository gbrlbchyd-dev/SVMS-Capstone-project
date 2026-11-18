import DepartmentDashboardShell from "../../components/DepartmentDashboardShell";
import ElementarySideMenu, { SIDEBAR_COLLAPSED_WIDTH } from "./ElementarySideMenu";

export default function ElemDashboard() {
  return (
    <DepartmentDashboardShell
      deptTitle="Elementary"
      apiDepartment="Elementary"
      headerModuleName="Elementary Department"
      headerAccent="#86efac"
      grades={["Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"]}
      periods={["1st Quarter", "2nd Quarter", "3rd Quarter", "4th Quarter"]}
      badgeLabel="EL"
      badgeStyle={{ bg: "hsl(142, 60%, 92%)", color: "hsl(142, 55%, 28%)" }}
      sidebarWidth={SIDEBAR_COLLAPSED_WIDTH}
      renderSidebar={(hovered, setHovered) => (
        <ElementarySideMenu hovered={hovered} onHoverChange={setHovered} />
      )}
    />
  );
}
