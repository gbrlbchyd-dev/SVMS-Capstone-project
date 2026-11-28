import DepartmentDashboardShell from "../../components/DepartmentDashboardShell";
import ElementarySideMenu, { SIDEBAR_COLLAPSED_WIDTH } from "./ElementarySideMenu";

export default function ElemDashboard() {
  return (
    <DepartmentDashboardShell
      deptTitle="Elementary"
      apiDepartment="Elementary"
      headerModuleName="Elementary Department"
      headerAccent="#12472d"
      grades={["Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"]}
      periods={["1st Term", "2nd Term", "3rd Term"]}
      badgeLabel="EL"
      badgeStyle={{ bg: "#f2f7f4", color: "#12472d" }}
      sidebarWidth={SIDEBAR_COLLAPSED_WIDTH}
      renderSidebar={(hovered, setHovered) => (
        <ElementarySideMenu hovered={hovered} onHoverChange={setHovered} />
      )}
    />
  );
}
