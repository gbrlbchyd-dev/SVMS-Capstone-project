import { SearchX, UsersRound } from "lucide-react";

interface StudentRecordsEmptyStateProps {
  colSpan: number;
  hasRecords: boolean;
}

export default function StudentRecordsEmptyState({
  colSpan,
  hasRecords,
}: StudentRecordsEmptyStateProps) {
  const Icon = hasRecords ? SearchX : UsersRound;
  const title = hasRecords ? "No matching student records" : "No student records found";
  const description = hasRecords
    ? "Try adjusting your search to find a record."
    : "Student violation records will appear here when they are available.";

  return (
    <tr>
      <td colSpan={colSpan} style={{ padding: 0 }}>
        <div role="status" className="svms-empty-state">
          <div aria-hidden="true" className="svms-empty-state__icon">
            <Icon size={19} />
          </div>
          <strong className="svms-empty-state__title">{title}</strong>
          <span className="svms-empty-state__desc">{description}</span>
        </div>
      </td>
    </tr>
  );
}
