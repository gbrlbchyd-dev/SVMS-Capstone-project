import DepartmentRosterWorkspace from "../workspaces/DepartmentRosterWorkspace";

export default function Elementary() {
  return (
    <DepartmentRosterWorkspace
      department="Elementary"
      title="Elementary Department"
      moduleName="Super Admin - Elementary Department"
      returnTo="/elementary"
      accent="#12472d"
    />
  );
}
