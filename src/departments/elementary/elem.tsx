import DepartmentRosterWorkspace from "../../workspaces/DepartmentRosterWorkspace";

export default function ElementaryDepartment() {
  return (
    <DepartmentRosterWorkspace
      department="Elementary"
      title="Elementary Department"
      moduleName="Elementary Department"
      returnTo="/elem"
      accent="#12472d"
      sidebarVariant="elementary"
      roleScope="sub-admin"
      scopeLabel="Elementary · Department Oversight"
      profilePathPrefix="/elementary_profile"
      sourceMode="students"
      relatedLinks={[
        { label: "Student Violations", to: "/svelem", icon: "violations" },
        { label: "Investigations", to: "/investigation_elem", icon: "investigations" },
        { label: "Student Handbook", to: "/handbook_elem", icon: "handbook" },
      ]}
    />
  );
}
