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
        <div
          role="status"
          style={{
            display: "flex",
            minHeight: 176,
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            padding: "28px 16px",
            color: "#64748b",
            textAlign: "center",
          }}
        >
          <div
            aria-hidden="true"
            style={{
              display: "grid",
              width: 40,
              height: 40,
              placeItems: "center",
              marginBottom: 2,
              border: "1px solid #e2e8f0",
              borderRadius: 12,
              color: "#64748b",
              background: "#f8fafc",
            }}
          >
            <Icon size={19} />
          </div>
          <strong style={{ color: "#334155", fontSize: 14, fontWeight: 600 }}>{title}</strong>
          <span style={{ maxWidth: 360, fontSize: 12, lineHeight: 1.5 }}>{description}</span>
        </div>
      </td>
    </tr>
  );
}
