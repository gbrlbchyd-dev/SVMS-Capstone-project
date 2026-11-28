import DepartmentDashboardShell from "../../components/DepartmentDashboardShell";
import CollegeSideMenu from "./CollegeSideMenu";

export default function CollegeDashboard() {
  return (
    <DepartmentDashboardShell
      deptTitle="College"
      apiDepartment="College"
      headerModuleName="College Department"
      headerAccent="#12472d"
      grades={["1st Year", "2nd Year", "3rd Year", "4th Year"]}
      periods={["1st Semester", "2nd Semester"]}
      badgeLabel="CO"
      badgeStyle={{ bg: "#f2f7f4", color: "#12472d" }}
      sidebarWidth={72}
      renderSidebar={(hovered, setHovered) => (
        <CollegeSideMenu hovered={hovered} onHoverChange={setHovered} />
      )}
    />
  );
}
