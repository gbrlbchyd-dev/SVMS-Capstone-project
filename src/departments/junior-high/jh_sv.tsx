import StudentViolationsWorkspace from "../../workspaces/StudentViolationsWorkspace";

export default function StudentViolationEntry() {
  return (
    <StudentViolationsWorkspace
      role="junior-high"
      submitMode="violations"
      requireExistingStudent
    />
  );
}
