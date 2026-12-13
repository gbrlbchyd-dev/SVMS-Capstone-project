import DepartmentDashboardShell from "../../components/DepartmentDashboardShell";

export default function ShDashboard() {
  return (
    <DepartmentDashboardShell
      deptTitle="Senior High School"
      apiDepartment="Senior High School"
      headerModuleName="Senior High School Department"
      headerAccent="#12472d"
      grades={["Grade 11", "Grade 12"]}
      periods={["1st Term", "2nd Term", "3rd Term"]}
      badgeLabel="SH"
      badgeStyle={{ bg: "#f2f7f4", color: "#12472d" }}
      sidebarWidth={72}
    />
  );
}
