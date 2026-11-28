import DepartmentRosterWorkspace from "../../workspaces/DepartmentRosterWorkspace";

export default function SeniorHighDepartment() {
  return (
    <DepartmentRosterWorkspace
      department="Senior High School"
      title="Senior High School Department"
      moduleName="Senior High School Department"
      returnTo="/senior_high"
      accent="#12472d"
      sidebarVariant="senior-high"
      roleScope="sub-admin"
      scopeLabel="Senior High School · Department Oversight"
      profilePathPrefix="/profile"
      sourceMode="students"
      relatedLinks={[
        { label: "Student Violations", to: "/sh_sv", icon: "violations" },
        { label: "Investigations", to: "/sh_investigation", icon: "investigations" },
        { label: "Student Handbook", to: "/sh_handbook", icon: "handbook" },
      ]}
    />
  );
}
