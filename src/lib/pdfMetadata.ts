import type { jsPDF } from "jspdf";

export const PDF_FONT_FAMILY = "Arial";
export const OFFICIAL_PDF_FORMAT: [number, number] = [215.9, 330.2];
export const OFFICIAL_PDF_MARGIN = 16;

export const OFFICIAL_PDF_COLORS = {
  forest: [15, 61, 43] as [number, number, number],
  forestDeep: [11, 46, 32] as [number, number, number],
  emerald: [20, 83, 45] as [number, number, number],
  ink: [15, 23, 42] as [number, number, number],
  slate: [51, 65, 85] as [number, number, number],
  muted: [100, 116, 139] as [number, number, number],
  tintSurface: [248, 250, 252] as [number, number, number],
  altRow: [250, 251, 253] as [number, number, number],
  sectionFill: [241, 245, 249] as [number, number, number],
  border: [203, 213, 225] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

export interface SignatoryDetails {
  signatoryName: string;
  designation?: string;
  roleCaption?: string;
  department?: string | null;
  accountType?: "admin" | "sub_admin";
  prcLicenseNo?: string;
  signatureDataUrl?: string | null;
  date?: string;
  venue?: string;
}

export interface SignatoryContext {
  superAdminSignatory: SignatoryDetails;
  secondarySignatory: SignatoryDetails | null;
}

export interface PdfMetaField {
  label: string;
  value: string;
}

export interface PdfKpiItem {
  label: string;
  value: string;
}

export function downloadPdf(pdf: jsPDF, filename: string): void {
  const blob = pdf.output("blob");
  if (!blob.size) {
    throw new Error("The PDF was empty and could not be downloaded.");
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Returns the display name of the active user for PDF metadata and signatory fallbacks. */
export function getExportActorDisplayName(fallback = "Administrator"): string {
  return (
    sessionStorage.getItem("fullName") ||
    localStorage.getItem("fullName") ||
    sessionStorage.getItem("username") ||
    localStorage.getItem("username") ||
    fallback
  );
}

const normalizeSignatoryPayload = (raw: unknown, fallbackName = ""): SignatoryDetails | null => {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const name = String(obj.signatoryName || fallbackName).trim();
  if (!name) return null;
  const department = obj.department ? String(obj.department).trim() : null;
  const prcLicenseNo = obj.prcLicenseNo ? String(obj.prcLicenseNo).trim() : undefined;
  const venue = obj.venue ? String(obj.venue).trim() : undefined;
  const accountType =
    obj.accountType === "sub_admin" || obj.accountType === "admin" ? obj.accountType : undefined;
  return {
    signatoryName: name,
    designation: String(obj.designation || (accountType === "sub_admin" ? "Registered Guidance Counselor (RGC)" : "Super Administrator")).trim(),
    department,
    accountType,
    prcLicenseNo,
    signatureDataUrl:
      typeof obj.signatureDataUrl === "string" && obj.signatureDataUrl.trim()
        ? obj.signatureDataUrl
        : null,
    venue,
  };
};

export async function fetchSignatoryContext(department?: string): Promise<SignatoryContext> {
  const activeRole = (sessionStorage.getItem("role") || localStorage.getItem("role") || "")
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, "_");
  const isSubAdminSession = activeRole === "sub_admin";
  const fallbackActorName = getExportActorDisplayName(isSubAdminSession ? "Department Sub-Admin" : "Super Admin");
  const deptParam = String(department || "").trim();
  const isAllDepts = /^(all|all departments)$/i.test(deptParam);
  const query = deptParam && !isAllDepts ? `?department=${encodeURIComponent(deptParam)}` : "";

  try {
    const response = await fetch(`/api/super-admin/signatory${query}`, { cache: "no-store" });
    if (response.ok) {
      const data = await response.json();
      const superAdminSignatory: SignatoryDetails = {
        signatoryName: String(data?.signatoryName || "Super Admin").trim() || "Super Admin",
        designation: String(data?.designation || "Super Administrator").trim(),
        accountType: "admin",
        signatureDataUrl:
          typeof data?.signatureDataUrl === "string" && data.signatureDataUrl.trim()
            ? data.signatureDataUrl
            : null,
      };
      const actorSignatory =
        data?.actorAccountType === "sub_admin"
          ? normalizeSignatoryPayload(data?.actorSignatory, fallbackActorName)
          : null;
      const departmentSignatory = normalizeSignatoryPayload(data?.departmentSignatory);
      return {
        superAdminSignatory,
        secondarySignatory: actorSignatory ?? departmentSignatory ?? null,
      };
    }
  } catch {
    // Fallback cleanly if offline or unauthenticated
  }

  return {
    superAdminSignatory: {
      signatoryName: isSubAdminSession ? "Super Admin" : fallbackActorName,
      designation: "Super Administrator",
      accountType: "admin",
      signatureDataUrl: null,
    },
    secondarySignatory: isSubAdminSession
      ? {
        signatoryName: fallbackActorName,
        designation: "Registered Guidance Counselor (RGC)",
        department: deptParam || sessionStorage.getItem("department") || null,
        accountType: "sub_admin",
        signatureDataUrl: null,
      }
      : null,
  };
}

export async function fetchSuperAdminSignatory(department?: string): Promise<SignatoryDetails> {
  const ctx = await fetchSignatoryContext(department);
  return ctx.superAdminSignatory;
}
