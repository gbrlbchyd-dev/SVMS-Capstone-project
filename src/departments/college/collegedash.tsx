import DepartmentDashboardShell from "../../components/DepartmentDashboardShell";
import CollegeSideMenu from "./CollegeSideMenu";

export default function CollegeDashboard() {
  return (
    <DepartmentDashboardShell
      deptTitle="College"
      apiDepartment="College"
      headerModuleName="College Department"
      headerAccent="#6ee7b7"
      grades={["1st Year", "2nd Year", "3rd Year", "4th Year"]}
      periods={["1st Semester", "2nd Semester"]}
      badgeLabel="CO"
      badgeStyle={{ bg: "hsl(16, 85%, 93%)", color: "hsl(16, 70%, 42%)" }}
      sidebarWidth={72}
      renderSidebar={(hovered, setHovered) => (
        <CollegeSideMenu hovered={hovered} onHoverChange={setHovered} />
      )}
    />
  );
}
