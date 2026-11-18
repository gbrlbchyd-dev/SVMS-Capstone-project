import ActivityLogWorkspace from "../workspaces/ActivityLogWorkspace";

export default function UserLog() {
  return (
    <ActivityLogWorkspace
      moduleName="Super Admin - Activity Log"
      accent="#22c55e"
      sidebarVariant="super-admin"
      departmentLabel="System-Wide"
    />
  );
}
