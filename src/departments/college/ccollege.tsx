import DepartmentRosterWorkspace from "../../workspaces/DepartmentRosterWorkspace";

export default function College() {
  return (
    <DepartmentRosterWorkspace
      department="College"
      title="College Department"
      moduleName="College Department"
      returnTo="/ccollege"
      accent="#6ee7b7"
      sidebarVariant="college"
      roleScope="sub-admin"
      scopeLabel="College · Department Oversight"
      profilePathPrefix="/profile"
      sourceMode="students"
      relatedLinks={[
        { label: "Student Violations", to: "/c_sv", icon: "violations" },
        { label: "Investigations", to: "/c_investigation", icon: "investigations" },
        { label: "Student Handbook", to: "/c_handbook", icon: "handbook" },
      ]}
    />
  );
}
