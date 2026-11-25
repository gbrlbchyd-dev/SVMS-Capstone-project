export const CONTACT_NUMBER_MAX_DIGITS = 11;

/**
 * Strips non-digit characters and enforces the 11-digit contact number cap.
 */
export function sanitizeContactNumber(value: string): string {
  return String(value || "")
    .replace(/\D/g, "")
    .slice(0, CONTACT_NUMBER_MAX_DIGITS);
}
