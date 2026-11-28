import DepartmentDashboardShell from "../../components/DepartmentDashboardShell";

export default function JhDashboard() {
  return (
    <DepartmentDashboardShell
      deptTitle="Junior High School"
      apiDepartment="Junior High School"
      headerModuleName="Junior High School Department"
      headerAccent="#12472d"
      grades={["Grade 7", "Grade 8", "Grade 9", "Grade 10"]}
      periods={["1st Term", "2nd Term", "3rd Term"]}
      badgeLabel="JH"
      badgeStyle={{ bg: "#f2f7f4", color: "#12472d" }}
      sidebarWidth={72}
    />
  );
}
