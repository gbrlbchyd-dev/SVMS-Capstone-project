export const DEFAULT_RECOVERY_KEY_LENGTH = 20;

export interface RecoveryKeyLengthOption {
  length: number;
  label: string;
  hint: string;
}

export const RECOVERY_KEY_LENGTH_OPTIONS: RecoveryKeyLengthOption[] = [
  { length: 12, label: "12 characters (3 blocks)", hint: "Compact 3 × 4 alphanumeric code" },
  { length: 16, label: "16 characters (4 blocks)", hint: "Short 4 × 4 alphanumeric code" },
  { length: 20, label: "20 characters (5 blocks · Default)", hint: "Standard 5 × 4 alphanumeric code" },
  { length: 24, label: "24 characters (6 blocks)", hint: "Extended 6 × 4 alphanumeric code" },
  { length: 32, label: "32 characters (8 blocks)", hint: "Maximum 8 × 4 alphanumeric code" },
];

export function formatRecoveryKeyPreview(length: number): string {
  const safeLen = Math.max(8, Math.min(32, Math.round(Number(length) || DEFAULT_RECOVERY_KEY_LENGTH)));
  return ("X".repeat(safeLen).match(/.{1,4}/g) || ["XXXX"]).join("-");
}
