import DepartmentDashboardShell from "../../components/DepartmentDashboardShell";

export default function JhDashboard() {
  return (
    <DepartmentDashboardShell
      deptTitle="Junior High School"
      apiDepartment="Junior High School"
      headerModuleName="Junior High School Department"
      headerAccent="#5eead4"
      grades={["Grade 7", "Grade 8", "Grade 9", "Grade 10"]}
      periods={["1st Term", "2nd Term", "3rd Term"]}
      badgeLabel="JH"
      badgeStyle={{ bg: "hsl(214, 70%, 93%)", color: "hsl(214, 70%, 40%)" }}
      sidebarWidth={72}
    />
  );
}
