import DepartmentRosterWorkspace from "../workspaces/DepartmentRosterWorkspace";

export default function College() {
  return (
    <DepartmentRosterWorkspace
      department="College"
      title="College Department"
      moduleName="Super Admin - College Department"
      returnTo="/college"
      accent="#6ee7b7"
    />
  );
}
