import ActivityLogWorkspace from "../workspaces/ActivityLogWorkspace";

export default function UserLog() {
  return (
    <ActivityLogWorkspace
      moduleName="Super Admin - Activity Log"
      accent="#12472d"
      sidebarVariant="super-admin"
      departmentLabel="System-Wide"
    />
  );
}
