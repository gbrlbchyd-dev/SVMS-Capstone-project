import DepartmentRosterWorkspace from "../../workspaces/DepartmentRosterWorkspace";

export default function JhDepartment() {
  return (
    <DepartmentRosterWorkspace
      department="Junior High School"
      title="Junior High School Department"
      moduleName="Junior High School Department"
      returnTo="/junior_high"
      accent="#5eead4"
      sidebarVariant="junior-high"
      roleScope="sub-admin"
      scopeLabel="Junior High School · Department Oversight"
      profilePathPrefix="/profile"
      sourceMode="students"
      relatedLinks={[
        { label: "Student Violations", to: "/jh_sv", icon: "violations" },
        { label: "Investigations", to: "/jh_investigation", icon: "investigations" },
        { label: "Student Handbook", to: "/jh_handbook", icon: "handbook" },
      ]}
    />
  );
}
