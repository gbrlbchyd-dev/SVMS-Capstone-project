/**
 * logActivity — shared utility for recording user activity to the backend.
 *
 * Sends a fire-and-forget POST to /api/activity-logs.
 * Errors are silently swallowed so a logging failure never breaks the main action.
 */

export type ActivityAction = "add" | "edit" | "delete" | "download" | "login" | "logout";

export interface ActivityPayload {
  action: ActivityAction;
  performed_by: string;   // fallback username for legacy callers
  affected: string;       // e.g. "Student: Juan Dela Cruz (2021-00001)"
  detail: string;         // e.g. "Added new student violation record — Elementary"
}

export async function logActivity(payload: ActivityPayload): Promise<void> {
  const performed_by =
    sessionStorage.getItem("username") ||
    localStorage.getItem("username") ||
    localStorage.getItem("user") ||
    payload.performed_by ||
    "Unknown";
  const role = sessionStorage.getItem("role") || localStorage.getItem("role") || "";

  if (!performed_by || performed_by === "Unknown") return;

  try {
    const response = await fetch("/api/activity-logs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role,
        username: performed_by,
        action: payload.action,
        affectedRecord: payload.affected,
        details: payload.detail,
      }),
    });
    if (!response.ok && response.status !== 404) {
      const error = await response.text();
      // DEBUG: log errors to console so we can see what's failing
      console.warn("[logActivity] Failed:", response.status, error, { role, username: performed_by, action: payload.action });
    }
  } catch (err) {
    // DEBUG: show network errors
    console.warn("[logActivity] Network error:", err);
  }
}
