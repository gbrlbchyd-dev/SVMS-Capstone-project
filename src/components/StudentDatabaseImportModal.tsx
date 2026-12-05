import { useMemo, useRef, useState } from "react";
import type * as XLSXTypes from "xlsx";
import UnifiedSelect from "./UnifiedSelect";
import { PopupAlertBanner, UnifiedModal } from "./PopupSystem";
import {
  isCollegeDepartment,
  isDepEdDepartment,
  isValidDepEdLrn,
  sanitizeStudentNumber,
} from "../lib/studentNumber";
import { inferStrandFromSection, isSeniorHighDepartment } from "../lib/shsStrands";
import { sanitizeContactNumber } from "../lib/contactNumber";
import { useModalClosing } from "../lib/useModalClosing";
import {
  CheckCircle2,
  ClipboardPaste,
  Database,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Upload,
} from "lucide-react";

export interface NormalizedImportStudent {
  student_number: string;
  full_name: string;
  gender: string;
  department: string;
  year_level: string;
  strand?: string;
  section: string;
  contactNo: string;
  email: string;
  guardian_name?: string;
  address?: string;
}

export interface StudentDatabaseImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultDepartment?: string;
  onImportSuccess?: (summary: {
    insertedCount: number;
    updatedCount: number;
    skippedCount: number;
    totalProcessed: number;
  }) => void;
}

type FieldKey =
  | "student_number"
  | "full_name"
  | "first_name"
  | "middle_name"
  | "last_name"
  | "gender"
  | "department"
  | "year_level"
  | "strand"
  | "section"
  | "contactNo"
  | "email"
  | "guardian_name"
  | "address";

const FIELD_PATTERNS: Record<FieldKey, RegExp[]> = {
  student_number: [
    /^(student[_\s-]*id|student[_\s-]*no|student[_\s-]*num|student[_\s-]*number|stud[_\s-]*no|stud[_\s-]*id|lrn|learner[_\s-]*ref|id[_\s-]*no|id[_\s-]*number|id[_\s-]*num|school[_\s-]*id|matric|roll[_\s-]*no)$/i,
    /(student.*no|student.*number|student.*id|\blrn\b|id\s*number)/i,
  ],
  full_name: [
    /^(full[_\s-]*name|student[_\s-]*name|learner[_\s-]*name|complete[_\s-]*name|name|student)$/i,
    /(full.*name|student.*name|learner.*name)/i,
  ],
  first_name: [/^(first[_\s-]*name|fname|given[_\s-]*name|forename)$/i],
  middle_name: [/^(middle[_\s-]*name|mname|middle[_\s-]*initial|m\.?i\.?)$/i],
  last_name: [/^(last[_\s-]*name|lname|surname|family[_\s-]*name)$/i],
  gender: [/^(gender|sex|kasarian|m\/f)$/i, /(gender|\bsex\b)/i],
  department: [
    /^(department|dept|academic[_\s-]*level|school[_\s-]*level|division|college\/dept|program[_\s-]*level)$/i,
    /(department|\bdept\b|school.*level|academic.*level)/i,
  ],
  year_level: [
    /^(year[_\s-]*level|grade[_\s-]*level|year|grade|yr[_\s-]*level|grade\/year|level|yr)$/i,
    /(year.*level|grade.*level|\bgrade\b|yr.*level)/i,
  ],
  strand: [
    /^(strand|track|shs[_\s-]*strand|academic[_\s-]*track)$/i,
    /(\bstrand\b|\btrack\b)/i,
  ],
  section: [
    /^(section|sec|block|class[_\s-]*section|course[_\s-]*section|course|advisory)$/i,
    /(\bsection\b|\bblock\b)/i,
  ],
  contactNo: [
    /^(contact[_\s-]*no|contact[_\s-]*number|contact|phone|mobile|cellphone|cp[_\s-]*no|guardian[_\s-]*contact|parent[_\s-]*contact|tel|telephone)$/i,
    /(contact|phone|mobile|cell)/i,
  ],
  email: [/^(email|email[_\s-]*address|gmail|student[_\s-]*email|e-mail)$/i, /(email|gmail)/i],
  guardian_name: [/^(guardian|guardian[_\s-]*name|parent|parent[_\s-]*name|emergency[_\s-]*contact)$/i],
  address: [/^(address|home[_\s-]*address|residence|barangay|city)$/i],
};

export function normalizeImportDepartment(rawDept?: string | null, rawYearLevel?: string | null): string {
  const d = String(rawDept || "").trim().toLowerCase();
  if (d) {
    if (d.includes("elem") || d.includes("primary") || /^g(rade)?\s*[1-6]\b/.test(d)) {
      return "Elementary";
    }
    if (d.includes("junior") || d === "jhs" || d.includes("jh") || /^g(rade)?\s*(7|8|9|10)\b/.test(d)) {
      return "Junior High School";
    }
    if (d.includes("senior") || d === "shs" || d.includes("sh") || /^g(rade)?\s*(11|12)\b/.test(d)) {
      return "Senior High School";
    }
    if (
      d.includes("college") ||
      d.includes("tertiary") ||
      d.includes("higher") ||
      /\b(bs|ba|ab|bachelor|1st|2nd|3rd|4th)\b/.test(d)
    ) {
      return "College";
    }
  }

  const y = String(rawYearLevel || "").trim().toLowerCase();
  if (y) {
    if (/^(grade\s*)?[1-6]$|^g[1-6]$|grade\s*[1-6]\b/.test(y)) return "Elementary";
    if (/^(grade\s*)?(7|8|9|10)$|^g(7|8|9|10)$|grade\s*(7|8|9|10)\b/.test(y)) return "Junior High School";
    if (/^(grade\s*)?(11|12)$|^g(11|12)$|grade\s*(11|12)\b/.test(y)) return "Senior High School";
    if (/(1st|2nd|3rd|4th|first|second|third|fourth|year\s*[1-4]|college)/i.test(y)) return "College";
  }

  return "";
}

export function normalizeImportYearLevel(rawYear?: string | null, department?: string | null): string {
  const raw = String(rawYear || "").trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();
  const dept = normalizeImportDepartment(department, raw);

  // Numeric grade 1-12
  const gradeMatch = lower.match(/^(?:grade|gr\.?|g)?\s*(1[0-2]|[1-9])\b/);
  if (gradeMatch) {
    const num = Number(gradeMatch[1]);
    if (num >= 1 && num <= 12) {
      if (dept === "College" && num >= 1 && num <= 4) {
        const suffixes = ["1st Year", "2nd Year", "3rd Year", "4th Year"];
        return suffixes[num - 1];
      }
      return `Grade ${num}`;
    }
  }

  if (/^(1st|first|year\s*1|yr\s*1|1st\s*yr|1st\s*year)/i.test(lower)) return "1st Year";
  if (/^(2nd|second|year\s*2|yr\s*2|2nd\s*yr|2nd\s*year)/i.test(lower)) return "2nd Year";
  if (/^(3rd|third|year\s*3|yr\s*3|3rd\s*yr|3rd\s*year)/i.test(lower)) return "3rd Year";
  if (/^(4th|fourth|year\s*4|yr\s*4|4th\s*yr|4th\s*year)/i.test(lower)) return "4th Year";

  return raw;
}

export function normalizeImportGender(rawGender?: string | null): string {
  const g = String(rawGender || "").trim().toLowerCase();
  if (!g) return "";
  if (g === "m" || g === "male" || g === "boy" || g === "lalaki" || g === "man") return "Male";
  if (g === "f" || g === "female" || g === "girl" || g === "babae" || g === "woman") return "Female";
  return String(rawGender || "").trim();
}

function autoDetectColumnMap(headers: string[]): Partial<Record<FieldKey, string>> {
  const mapping: Partial<Record<FieldKey, string>> = {};
  const usedHeaders = new Set<string>();

  const fieldOrder: FieldKey[] = [
    "student_number",
    "full_name",
    "first_name",
    "middle_name",
    "last_name",
    "gender",
    "department",
    "year_level",
    "section",
    "contactNo",
    "email",
    "guardian_name",
    "address",
  ];

  // Pass 1: exact regex match
  for (const field of fieldOrder) {
    const patterns = FIELD_PATTERNS[field];
    const exact = headers.find((h) => !usedHeaders.has(h) && patterns[0].test(h.trim()));
    if (exact) {
      mapping[field] = exact;
      usedHeaders.add(exact);
    }
  }

  // Pass 2: broader regex match
  for (const field of fieldOrder) {
    if (mapping[field]) continue;
    const patterns = FIELD_PATTERNS[field];
    if (patterns.length < 2) continue;
    const loose = headers.find((h) => !usedHeaders.has(h) && patterns[1].test(h.trim()));
    if (loose) {
      mapping[field] = loose;
      usedHeaders.add(loose);
    }
  }

  return mapping;
}

function parseSqlInsertDump(sqlText: string): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  const insertRegex =
    /INSERT\s+(?:OR\s+\w+\s+)?INTO\s+[`"[\]\w.]+\s*(\(([^)]+)\))?\s*VALUES\s*([\s\S]+?);/gi;

  let match: RegExpExecArray | null;
  while ((match = insertRegex.exec(sqlText)) !== null) {
    const rawCols = match[2]
      ? match[2].split(",").map((c) => c.trim().replace(/^[`"[\]]|[`"[\]]$/g, ""))
      : [
        "student_number",
        "full_name",
        "gender",
        "department",
        "year_level",
        "section",
        "contactNo",
      ];

    const valuesPart = match[3];
    const tupleRegex = /\(([^()]+)\)/g;
    let tupleMatch: RegExpExecArray | null;
    while ((tupleMatch = tupleRegex.exec(valuesPart)) !== null) {
      const tupleStr = tupleMatch[1];
      const values: string[] = [];
      let current = "";
      let inQuotes = false;
      let quoteChar = "";
      for (let i = 0; i < tupleStr.length; i++) {
        const ch = tupleStr[i];
        if (inQuotes) {
          if (ch === quoteChar && tupleStr[i + 1] === quoteChar) {
            current += ch;
            i++;
          } else if (ch === quoteChar) {
            inQuotes = false;
          } else {
            current += ch;
          }
        } else if (ch === "'" || ch === '"') {
          inQuotes = true;
          quoteChar = ch;
        } else if (ch === ",") {
          values.push(current.trim());
          current = "";
        } else {
          current += ch;
        }
      }
      values.push(current.trim());

      const obj: Record<string, unknown> = {};
      rawCols.forEach((col, idx) => {
        const val = values[idx];
        obj[col] = !val || /^null$/i.test(val) ? "" : val;
      });
      rows.push(obj);
    }
  }
  return rows;
}

function parseXmlStudents(xmlText: string): Record<string, unknown>[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, "application/xml");
  const rows: Record<string, unknown>[] = [];

  const allElements = Array.from(doc.querySelectorAll("*"));
  const candidateNodes = allElements.filter(
    (el) => el.children.length >= 2 && Array.from(el.children).every((c) => c.children.length === 0),
  );

  for (const node of candidateNodes) {
    const obj: Record<string, unknown> = {};
    for (const attr of Array.from(node.attributes)) {
      obj[attr.name] = attr.value;
    }
    for (const child of Array.from(node.children)) {
      obj[child.tagName] = (child.textContent || "").trim();
    }
    if (Object.keys(obj).length > 0) {
      rows.push(obj);
    }
  }
  return rows;
}

function parseHtmlTableStudents(htmlText: string): Record<string, unknown>[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlText, "text/html");
  const table = doc.querySelector("table");
  if (!table) return [];

  const trList = Array.from(table.querySelectorAll("tr"));
  if (trList.length < 2) return [];

  const headers = Array.from(trList[0].querySelectorAll("th, td")).map(
    (cell, idx) => (cell.textContent || "").trim() || `Column_${idx + 1}`,
  );

  const rows: Record<string, unknown>[] = [];
  for (let i = 1; i < trList.length; i++) {
    const cells = Array.from(trList[i].querySelectorAll("td, th"));
    if (cells.length === 0) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      obj[h] = (cells[idx]?.textContent || "").trim();
    });
    rows.push(obj);
  }
  return rows;
}

async function parseFlexibleTextRows(rawText: string): Promise<Record<string, unknown>[]> {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // 1. Check if JSON or JSONL
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === "object") {
        for (const key of ["students", "records", "data", "rows", "items"]) {
          if (Array.isArray((parsed as Record<string, unknown>)[key])) {
            return (parsed as Record<string, unknown>)[key] as Record<string, unknown>[];
          }
        }
        return [parsed];
      }
    } catch {
      // Try JSON Lines
      const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().startsWith("{"));
      if (lines.length > 0) {
        try {
          return lines.map((l) => JSON.parse(l));
        } catch {
          // Ignore malformed JSONL lines and fall through to tabular parsers
        }
      }
    }
  }

  // 2. Check if SQL dump
  if (/INSERT\s+INTO/i.test(trimmed)) {
    const sqlRows = parseSqlInsertDump(trimmed);
    if (sqlRows.length > 0) return sqlRows;
  }

  // 3. Check if HTML table
  if (/<table[\s>]/i.test(trimmed)) {
    const htmlRows = parseHtmlTableStudents(trimmed);
    if (htmlRows.length > 0) return htmlRows;
  }

  // 4. Check if XML
  if (trimmed.startsWith("<") && /<\/\w+>/.test(trimmed)) {
    const xmlRows = parseXmlStudents(trimmed);
    if (xmlRows.length > 0) return xmlRows;
  }

  // 5. Delimited text (CSV, TSV, semicolon, pipe) via SheetJS or custom splitter
  const XLSX = await import("xlsx");
  const wb = XLSX.read(trimmed, { type: "string" });
  const firstSheet = wb.SheetNames[0];
  if (firstSheet) {
    const sheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
      defval: "",
    });
    if (sheetRows.length > 0) return sheetRows;
  }

  return [];
}

export default function StudentDatabaseImportModal({
  isOpen,
  onClose,
  defaultDepartment = "",
  onImportSuccess,
}: StudentDatabaseImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<"file" | "paste">("file");
  const [tabSwitchAnim, setTabSwitchAnim] = useState<string>("rpt-anim-fade");
  const [sourceLabel, setSourceLabel] = useState<string>("");
  const [detectedFormat, setDetectedFormat] = useState<string>("");
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>("__ALL__");
  const [workbookRef, setWorkbookRef] = useState<XLSXTypes.WorkBook | null>(null);

  const [columnOverrides, setColumnOverrides] = useState<{
    key: string;
    map: Partial<Record<FieldKey, string>>;
  }>({ key: "", map: {} });
  const [customFallbackDept, setCustomFallbackDept] = useState<string | null>(null);
  const fallbackDepartment = customFallbackDept ?? defaultDepartment;
  const [importMode, setImportMode] = useState<"upsert" | "insert_only">("upsert");
  const [rolloverAction, setRolloverAction] = useState<
    "none" | "mark_graduated_seniors" | "mark_missing_inactive"
  >("none");
  const [pasteText, setPasteText] = useState<string>("");

  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number } | null>(null);
  const { isClosing, requestClose } = useModalClosing(isOpen, onClose, !importing);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [resultSummary, setResultSummary] = useState<{
    insertedCount: number;
    updatedCount: number;
    skippedCount: number;
    archivedCount?: number;
    totalProcessed: number;
  } | null>(null);

  const availableHeaders = useMemo(() => {
    const set = new Set<string>();
    rawRows.slice(0, 50).forEach((row) => {
      Object.keys(row || {}).forEach((k) => {
        if (k && k !== "__sheetDepartment") set.add(k);
      });
    });
    return Array.from(set);
  }, [rawRows]);

  const headersSignature = availableHeaders.join("|");
  const autoDetectedColumns = useMemo(
    () => (availableHeaders.length > 0 ? autoDetectColumnMap(availableHeaders) : {}),
    [availableHeaders],
  );
  const columnMap =
    columnOverrides.key === headersSignature ? columnOverrides.map : autoDetectedColumns;

  const extractRowsFromWorkbook = async (wb: XLSXTypes.WorkBook, targetSheet: string) => {
    const XLSX = await import("xlsx");
    const parseSingleSheet = (sheet: XLSXTypes.WorkSheet | undefined, sheetName: string) => {
      if (!sheet) return [];
      const inferredSheetDept = normalizeImportDepartment(sheetName, "");
      const aoa = XLSX.utils.sheet_to_json<Array<unknown>>(sheet, { header: 1, defval: "" });
      // Detect if the sheet has an official MFMC letterhead above the actual column header row
      let headerRowIdx = -1;
      for (let r = 0; r < Math.min(aoa.length, 30); r += 1) {
        const rowCells = (aoa[r] || []).map((c) => String(c ?? "").trim().toLowerCase()).filter(Boolean);
        if (rowCells.length < 2) continue;
        const headerMatches = rowCells.filter((cell) =>
          /^(#|student\s*(no|number|id)|lrn|full\s*name|student\s*name|name|gender|sex|year\s*level|grade|section|department|contact|email)$/i.test(
            cell.replace(/\s*\/\s*lrn$/i, ""),
          ) || /(student.*(no|number|id)|lrn|full\s*name|student\s*name|year\s*level)/i.test(cell),
        );
        if (headerMatches.length >= 2) {
          headerRowIdx = r;
          break;
        }
      }

      if (headerRowIdx > 0) {
        const headers = (aoa[headerRowIdx] || []).map((c, idx) => String(c ?? "").trim() || `Col_${idx}`);
        const records: Record<string, unknown>[] = [];
        for (let r = headerRowIdx + 1; r < aoa.length; r += 1) {
          const cells = (aoa[r] || []).map((c) => String(c ?? "").trim());
          const firstNonEmpty = cells.find(Boolean) || "";
          if (
            !firstNonEmpty ||
            /^(OFFICIAL CERTIFICATION|PREPARED \/ REVIEWED BY|APPROVED \/ NOTED BY|No records matched)/i.test(
              firstNonEmpty,
            )
          ) {
            if (/^(OFFICIAL CERTIFICATION|PREPARED \/ REVIEWED BY|APPROVED \/ NOTED BY)/i.test(firstNonEmpty)) {
              break;
            }
            continue;
          }
          const rec: Record<string, unknown> = { __sheetDepartment: inferredSheetDept };
          headers.forEach((h, cIdx) => {
            rec[h] = cells[cIdx] ?? "";
          });
          records.push(rec);
        }
        return records;
      }

      return XLSX.utils
        .sheet_to_json<Record<string, unknown>>(sheet, { defval: "" })
        .map((r) => ({ ...r, __sheetDepartment: inferredSheetDept }));
    };

    if (targetSheet === "__ALL__") {
      const combined: Record<string, unknown>[] = [];
      for (const sName of wb.SheetNames) {
        combined.push(...parseSingleSheet(wb.Sheets[sName], sName));
      }
      return combined;
    }

    return parseSingleSheet(wb.Sheets[targetSheet], targetSheet);
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setParsing(true);
    setErrorMsg("");
    setResultSummary(null);
    setSourceLabel(`${file.name} (${(file.size / 1024).toFixed(1)} KB)`);

    const ext = file.name.split(".").pop()?.toLowerCase() || "";

    try {
      // 1. Binary SQLite database file (.sqlite, .db, .sqlite3)
      if (ext === "sqlite" || ext === "db" || ext === "sqlite3") {
        setDetectedFormat("SQLite Database (.sqlite / .db)");
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/students/parse-sqlite", {
          method: "POST",
          body: formData,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Failed to read SQLite database file.");
        }
        setWorkbookRef(null);
        setSheetNames([]);
        setRawRows(Array.isArray(data.rows) ? data.rows : []);
        return;
      }

      // 2. Text-based structured formats (.json, .jsonl, .sql, .xml, .html, .htm, .csv, .tsv, .txt)
      if (["json", "jsonl", "ndjson", "sql", "xml", "html", "htm", "tsv", "txt"].includes(ext)) {
        const text = await file.text();
        const rows = await parseFlexibleTextRows(text);
        setDetectedFormat(ext.toUpperCase() + " Data File");
        setWorkbookRef(null);
        setSheetNames([]);
        if (rows.length === 0) {
          throw new Error(`Could not detect student rows inside ${file.name}.`);
        }
        setRawRows(rows);
        return;
      }

      // 3. Spreadsheet & Workbook formats (.xlsx, .xls, .ods, .csv, .xlsm, .xlsb, .dbf)
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array" });
      setWorkbookRef(wb);
      setSheetNames(wb.SheetNames || []);
      const defaultSheet = (wb.SheetNames || []).length > 1 ? "__ALL__" : wb.SheetNames[0] || "";
      setSelectedSheet(defaultSheet);
      setDetectedFormat(
        wb.SheetNames.length > 1
          ? `Spreadsheet Workbook (${wb.SheetNames.length} sheets)`
          : `Spreadsheet (${ext.toUpperCase() || "Auto"})`,
      );
      const extracted = await extractRowsFromWorkbook(wb, defaultSheet);
      if (extracted.length === 0) {
        // Fallback: try parsing as raw text
        const text = new TextDecoder().decode(buffer);
        const fallbackRows = await parseFlexibleTextRows(text);
        if (fallbackRows.length === 0) {
          throw new Error("No student records found in the uploaded file.");
        }
        setRawRows(fallbackRows);
      } else {
        setRawRows(extracted);
      }
    } catch (err) {
      setRawRows([]);
      setErrorMsg(err instanceof Error ? err.message : "Failed to parse uploaded student file.");
    } finally {
      setParsing(false);
    }
  };

  const handleSheetSelectionChange = async (nextSheet: string) => {
    setSelectedSheet(nextSheet);
    if (workbookRef) {
      setRawRows(await extractRowsFromWorkbook(workbookRef, nextSheet));
    }
  };

  const handleParsePaste = async () => {
    setErrorMsg("");
    setResultSummary(null);
    const rows = await parseFlexibleTextRows(pasteText);
    if (rows.length === 0) {
      setErrorMsg(
        "Could not parse student rows from pasted text. Paste rows from Excel/Google Sheets, CSV, JSON, SQL, or HTML table.",
      );
      return;
    }
    setSourceLabel("Pasted Clipboard Data");
    setDetectedFormat("Clipboard / Text Table");
    setRawRows(rows);
  };

  const normalizedPreview = useMemo<NormalizedImportStudent[]>(() => {
    const out: NormalizedImportStudent[] = [];
    for (const row of rawRows) {
      const getVal = (field: FieldKey) => {
        const col = columnMap[field];
        if (!col) return "";
        const v = row[col];
        return v === null || v === undefined ? "" : String(v).trim();
      };

      let fullName = getVal("full_name");
      if (!fullName) {
        const first = getVal("first_name");
        const middle = getVal("middle_name");
        const last = getVal("last_name");
        if (first || last) {
          fullName = [first, middle, last].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
        }
      }

      // If still empty, check if first text-looking column has a name
      if (!fullName && availableHeaders.length >= 2) {
        const candidate = String(row[availableHeaders[1]] || "").trim();
        if (candidate && /[a-zA-Z]{2,}/.test(candidate)) {
          fullName = candidate;
        }
      }

      if (!fullName) continue;

      const rawStudentNumber = getVal("student_number").replace(/\s+/g, "");
      const rawYear = getVal("year_level");
      const rawDept =
        getVal("department") ||
        String(row.__sheetDepartment || "") ||
        fallbackDepartment;
      const department = normalizeImportDepartment(rawDept, rawYear) || fallbackDepartment || "College";
      const studentNumber = rawStudentNumber
        ? isDepEdDepartment(department)
          ? rawStudentNumber.replace(/\D/g, "")
          : isCollegeDepartment(department)
            ? sanitizeStudentNumber(rawStudentNumber, department)
            : rawStudentNumber
        : "";
      const yearLevel = normalizeImportYearLevel(rawYear, department);
      const gender = normalizeImportGender(getVal("gender"));
      const section = getVal("section");
      const strand = isSeniorHighDepartment(department)
        ? inferStrandFromSection(section, getVal("strand"))
        : "";
      const contactNo = sanitizeContactNumber(getVal("contactNo"));
      const email = getVal("email");
      const guardianName = getVal("guardian_name");
      const address = getVal("address");

      out.push({
        student_number: studentNumber,
        full_name: fullName,
        gender,
        department,
        year_level: yearLevel,
        strand,
        section,
        contactNo,
        email,
        guardian_name: guardianName,
        address,
      });
    }
    return out;
  }, [rawRows, columnMap, fallbackDepartment, availableHeaders]);

  const invalidDepEdLrnCount = useMemo(
    () =>
      normalizedPreview.filter(
        (s) => isDepEdDepartment(s.department) && Boolean(s.student_number) && !isValidDepEdLrn(s.student_number),
      ).length,
    [normalizedPreview],
  );

  const deptCounts = useMemo(() => {
    const counts: Record<string, number> = {
      Elementary: 0,
      "Junior High School": 0,
      "Senior High School": 0,
      College: 0,
    };
    normalizedPreview.forEach((s) => {
      if (s.department in counts) counts[s.department] += 1;
    });
    return counts;
  }, [normalizedPreview]);

  const handleDownloadSampleTemplate = async () => {
    const sampleRows = [
      {
        "Student Number / LRN": "2026-00101",
        "Full Name": "Juan M. Dela Cruz",
        Gender: "Male",
        Department: "College",
        "Year Level": "3rd Year",
        Strand: "",
        Section: "BSIT-3A",
        "Contact Number": "09171234567",
        Email: "juandelacruz@gmail.com",
      },
      {
        "Student Number / LRN": "402625000102",
        "Full Name": "Maria Clara Santos",
        Gender: "Female",
        Department: "Senior High School",
        "Year Level": "Grade 12",
        Strand: "STEM",
        Section: "STEM-A",
        "Contact Number": "09187654321",
        Email: "mariaclara@gmail.com",
      },
      {
        "Student Number / LRN": "402620000103",
        "Full Name": "Jose P. Rizal",
        Gender: "Male",
        Department: "Junior High School",
        "Year Level": "Grade 10",
        Section: "Bonifacio",
        "Contact Number": "09191112222",
        Email: "",
      },
      {
        "Student Number / LRN": "402615000104",
        "Full Name": "Gabriela Silang",
        Gender: "Female",
        Department: "Elementary",
        "Year Level": "Grade 6",
        Section: "Mabini",
        "Contact Number": "09203334444",
        Email: "",
      },
    ];
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Students");
    XLSX.writeFile(wb, "SVMS_Student_Database_Template.xlsx");
  };

  const handleExecuteImport = async () => {
    if (normalizedPreview.length === 0 || importing) return;
    setImporting(true);
    setImportProgress(null);
    setErrorMsg("");
    try {
      const CHUNK_SIZE = 2500;
      const totalRows = normalizedPreview.length;
      if (totalRows <= CHUNK_SIZE) {
        const response = await fetch("/api/students/bulk-import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            students: normalizedPreview,
            mode: importMode,
            rolloverAction,
            defaultDepartment: fallbackDepartment,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.error || "Failed to import student database.");
        }
        const summary = {
          insertedCount: Number(data.insertedCount || 0),
          updatedCount: Number(data.updatedCount || 0),
          skippedCount: Number(data.skippedCount || 0),
          archivedCount: Number(data.archivedCount || 0),
          totalProcessed: Number(data.totalProcessed || totalRows),
        };
        setResultSummary(summary);
        window.dispatchEvent(new CustomEvent("svms:students-imported", { detail: summary }));
        onImportSuccess?.(summary);
        return;
      }

      const chunks: typeof normalizedPreview[] = [];
      for (let i = 0; i < totalRows; i += CHUNK_SIZE) {
        chunks.push(normalizedPreview.slice(i, i + CHUNK_SIZE));
      }
      let insertedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      let totalProcessed = 0;
      const touchedIdsSet = new Set<number>();
      const importedDeptSet = new Set<string>();

      for (let idx = 0; idx < chunks.length; idx += 1) {
        setImportProgress({ current: idx + 1, total: chunks.length });
        const response = await fetch("/api/students/bulk-import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            students: chunks[idx],
            mode: importMode,
            rolloverAction: "none",
            deferRollover: true,
            skipActivityLog: true,
            returnTouchedIds: true,
            defaultDepartment: fallbackDepartment,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.error || `Failed to import student batch ${idx + 1} of ${chunks.length}.`);
        }
        insertedCount += Number(data.insertedCount || 0);
        updatedCount += Number(data.updatedCount || 0);
        skippedCount += Number(data.skippedCount || 0);
        totalProcessed += Number(data.totalProcessed || chunks[idx].length);
        if (Array.isArray(data.touchedIds)) {
          for (const id of data.touchedIds) {
            const n = Number(id);
            if (Number.isInteger(n) && n > 0) touchedIdsSet.add(n);
          }
        }
        if (Array.isArray(data.importedDepartments)) {
          for (const d of data.importedDepartments) {
            if (d) importedDeptSet.add(String(d));
          }
        }
      }

      const finRes = await fetch("/api/students/bulk-import/finalize-rollover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rolloverAction,
          defaultDepartment: fallbackDepartment,
          importedDepartments: [...importedDeptSet],
          touchedIds: [...touchedIdsSet],
          summaryStats: { insertedCount, updatedCount, skippedCount, totalProcessed },
        }),
      });
      const finData = await finRes.json().catch(() => ({}));
      if (!finRes.ok) {
        throw new Error(finData.error || "Failed to finalize chunked import.");
      }

      const summary = {
        insertedCount,
        updatedCount,
        skippedCount,
        archivedCount: Number(finData.archivedCount || 0),
        totalProcessed,
      };
      setResultSummary(summary);
      window.dispatchEvent(new CustomEvent("svms:students-imported", { detail: summary }));
      onImportSuccess?.(summary);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to import student database.");
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  return (
    <UnifiedModal
      open={isOpen}
      isClosing={isClosing}
      onClose={requestClose}
      busy={importing}
      size="full"
      tone="emerald"
      headerVariant="emerald-command"
      eyebrow="Institutional Masterlist Sync"
      title="Upload & Sync Student Database Masterlist"
      subtitle="Supports Excel (.xlsx, .xls, .ods), CSV, TSV, TXT, JSON, XML, HTML tables, SQL dumps, SQLite (.db/.sqlite), or direct copy-paste."
      icon={<Database size={19} />}
      zIndex={1200}
      closeLabel="Close student import modal"
      footerAlign="between"
      headerRight={
        <button
          type="button"
          onClick={handleDownloadSampleTemplate}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "7px 12px",
            borderRadius: 9,
            border: "1px solid rgba(255,255,255,0.24)",
            background: "rgba(255,255,255,0.12)",
            color: "#ffffff",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          <Download size={14} aria-hidden="true" />
          <span>Sample Template (.xlsx)</span>
        </button>
      }
      footer={
        <>
          <span style={{ fontSize: 12, color: "#64748b" }}>
            Once imported, clicking a student&apos;s name or ID in any form auto-fills all their existing information.
          </span>

          <div className="svms-popup-actions">
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              onClick={requestClose}
              disabled={importing}
            >
              Close
            </button>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--primary"
              disabled={normalizedPreview.length === 0 || importing}
              onClick={() => void handleExecuteImport()}
            >
              {importing ? (
                <>
                  <RefreshCw size={14} className="dm-spin" aria-hidden="true" />
                  <span>
                    {importProgress
                      ? `Importing Batch ${importProgress.current} of ${importProgress.total}...`
                      : `Importing ${normalizedPreview.length.toLocaleString()} Students...`}
                  </span>
                </>
              ) : (
                <>
                  <Database size={14} aria-hidden="true" />
                  <span>Import {normalizedPreview.length.toLocaleString()} Student(s) to Database</span>
                </>
              )}
            </button>
          </div>
        </>
      }
    >
      {/* Mode Tabs & Global Defaults */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div
          role="tablist"
          aria-label="Import source mode"
          style={{ display: "inline-flex", gap: 6, background: "#f1f5f9", padding: 4, borderRadius: 10 }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "file"}
            onClick={() => {
              if (activeTab === "file") return;
              setTabSwitchAnim("rpt-anim-left");
              setActiveTab("file");
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "7px 14px",
              borderRadius: 7,
              border: "none",
              background: activeTab === "file" ? "#ffffff" : "transparent",
              color: activeTab === "file" ? "#0f172a" : "#64748b",
              boxShadow: activeTab === "file" ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: "pointer",
              transition: "background-color 150ms ease, color 150ms ease, box-shadow 150ms ease",
            }}
          >
            <FileSpreadsheet size={15} aria-hidden="true" />
            <span>Upload Any File Format</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "paste"}
            onClick={() => {
              if (activeTab === "paste") return;
              setTabSwitchAnim("rpt-anim-right");
              setActiveTab("paste");
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "7px 14px",
              borderRadius: 7,
              border: "none",
              background: activeTab === "paste" ? "#ffffff" : "transparent",
              color: activeTab === "paste" ? "#0f172a" : "#64748b",
              boxShadow: activeTab === "paste" ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: "pointer",
              transition: "background-color 150ms ease, color 150ms ease, box-shadow 150ms ease",
            }}
          >
            <ClipboardPaste size={15} aria-hidden="true" />
            <span>Paste from Excel / Sheets / Text</span>
          </button>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#475569" }}>
            <span>Default Dept (if blank):</span>
            <UnifiedSelect
              compact
              className="rpt-select"
              style={{ height: 32, padding: "0 10px", fontSize: 12, width: "auto" }}
              value={fallbackDepartment}
              onChange={(e) => setCustomFallbackDept(e.target.value)}
            >
              <option value="">Auto-Infer from Grade/Year</option>
              <option value="Elementary">Elementary</option>
              <option value="Junior High School">Junior High School</option>
              <option value="Senior High School">Senior High School</option>
              <option value="College">College</option>
            </UnifiedSelect>
          </label>

          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#475569" }}>
            <span>Sync Mode:</span>
            <UnifiedSelect
              compact
              className="rpt-select"
              style={{ height: 32, padding: "0 10px", fontSize: 12, width: "auto" }}
              value={importMode}
              onChange={(e) => setImportMode(e.target.value as "upsert" | "insert_only")}
            >
              <option value="upsert">Upsert (Add new + Update existing info)</option>
              <option value="insert_only">Insert New Students Only</option>
            </UnifiedSelect>
          </label>

          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#475569" }}>
            <span>Year-End Rollover:</span>
            <UnifiedSelect
              compact
              className="rpt-select"
              style={{ height: 32, padding: "0 10px", fontSize: 12, width: "auto" }}
              value={rolloverAction}
              onChange={(e) =>
                setRolloverAction(
                  e.target.value as "none" | "mark_graduated_seniors" | "mark_missing_inactive",
                )
              }
            >
              <option value="none">Keep unlisted students Active</option>
              <option value="mark_graduated_seniors">Mark unlisted G6/G10/G12/4th Yr as Graduated</option>
              <option value="mark_missing_inactive">Mark all unlisted in dept as Inactive</option>
            </UnifiedSelect>
          </label>
        </div>
      </div>

      {/* Upload Dropzone OR Paste Box */}
      <div key={activeTab} className={tabSwitchAnim}>
        {activeTab === "file" ? (
          <div
            role="button"
            tabIndex={0}
            aria-label="Choose a student database file or drag and drop here"
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const dropped = e.dataTransfer.files?.[0] || null;
              void handleFileChange(dropped);
            }}
            onClick={() => fileInputRef.current?.click()}
            style={{
              border: "2px dashed #10b981",
              borderRadius: 12,
              background: "linear-gradient(180deg, #f0fdf4 0%, #ffffff 100%)",
              padding: "22px 20px",
              textAlign: "center",
              cursor: "pointer",
              transition: "background 0.15s",
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.ods,.csv,.tsv,.txt,.json,.jsonl,.ndjson,.xml,.html,.htm,.sql,.sqlite,.db,.sqlite3,.xlsm,.xlsb,.dbf"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                void handleFileChange(f);
                e.target.value = "";
              }}
            />
            <div style={{ display: "inline-flex", padding: 10, borderRadius: 8, background: "#eef5f1", color: "#12472d", marginBottom: 8 }}>
              <Upload size={22} aria-hidden="true" />
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>
              {parsing
                ? "Reading and normalizing student records..."
                : sourceLabel
                  ? `Loaded: ${sourceLabel}`
                  : "Click to choose a Student Database file or drag & drop here"}
            </div>
            <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
              Accepted formats: <b>.xlsx, .xls, .ods, .csv, .tsv, .txt, .json, .xml, .html, .sql, .sqlite, .db</b>
            </div>
            {detectedFormat && (
              <div style={{ marginTop: 8, display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 10px", borderRadius: 6, background: "#eef5f1", border: "1px solid #cde0d5", color: "#12472d", fontSize: 11.5, fontWeight: 700 }}>
                <CheckCircle2 size={13} aria-hidden="true" />
                <span>Detected Format: {detectedFormat}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="svms-popup-field">
            <textarea
              className="svms-popup-textarea"
              rows={5}
              style={{ fontFamily: "var(--font-mono, monospace)", fontSize: 12, minHeight: 116 }}
              placeholder={`Paste student rows directly from Excel, Google Sheets, CSV, JSON, or SQL...\nExample:\nStudent Number\tFull Name\tGender\tDepartment\tYear Level\tSection\tContact Number\n2026001001\tJuan Dela Cruz\tMale\tCollege\t3rd Year\tBSIT-3A\t09171234567`}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              aria-label="Paste student rows"
            />
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--primary svms-popup-btn--sm"
                onClick={handleParsePaste}
              >
                Parse Pasted Student Data
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Multi-Sheet Selector if Workbook has multiple sheets */}
      {sheetNames.length > 1 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 14px",
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: 10,
            fontSize: 12.5,
          }}
        >
          <strong style={{ color: "#0f172a" }}>Workbook Sheets Detected:</strong>
          <UnifiedSelect
            compact
            className="rpt-select"
            style={{ height: 32, width: "auto", fontSize: 12.5 }}
            value={selectedSheet}
            onChange={(e) => handleSheetSelectionChange(e.target.value)}
          >
            <option value="__ALL__">All Sheets Combined ({sheetNames.length} sheets)</option>
            {sheetNames.map((s) => (
              <option key={s} value={s}>
                Sheet: {s}
              </option>
            ))}
          </UnifiedSelect>
        </div>
      )}

      {/* Error Alert */}
      {errorMsg && (
        <PopupAlertBanner
          kind="error"
          compact
          message={errorMsg}
          onDismiss={() => setErrorMsg("")}
        />
      )}

      {/* Success Banner */}
      {resultSummary && (
        <PopupAlertBanner
          kind="success"
          compact
          title="Student Database Synced!"
          message={
            <>
              <b>{resultSummary.insertedCount}</b> new student(s) added,{" "}
              <b>{resultSummary.updatedCount}</b> existing updated
              {Number(resultSummary.archivedCount || 0) > 0 ? (
                <>
                  , <b>{resultSummary.archivedCount}</b> unlisted alumni/student(s) transitioned out of active roster
                </>
              ) : null}{" "}
              ({resultSummary.totalProcessed} total rows processed).
              Auto-fill is now active across all violation and complaint forms!
            </>
          }
        />
      )}

      {/* Column Mapping & Preview Section */}
      {rawRows.length > 0 && (
        <>
          <section className="svms-popup-section">
            <div className="svms-popup-section-head">
              <h3 className="svms-popup-section-title">
                Smart Column Mapping (Auto-Matched from Your File Headers)
              </h3>
              <span className="svms-popup-hint">
                Adjust any dropdown below if your file uses custom column titles
              </span>
            </div>

            <div className="svms-popup-section-body">
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
                  gap: 10,
                }}
              >
                {(
                  [
                    { key: "student_number", label: "Student No. / LRN" },
                    { key: "full_name", label: "Full Name" },
                    { key: "first_name", label: "First Name (if split)" },
                    { key: "last_name", label: "Last Name (if split)" },
                    { key: "gender", label: "Gender / Sex" },
                    { key: "department", label: "Department" },
                    { key: "year_level", label: "Year / Grade Level" },
                    { key: "section", label: "Section / Strand" },
                    { key: "contactNo", label: "Contact Number" },
                    { key: "email", label: "Email (Optional)" },
                  ] as { key: FieldKey; label: string }[]
                ).map(({ key, label }) => (
                  <div key={key} className="svms-popup-field">
                    <label className="svms-popup-label" style={{ fontSize: 11 }}>{label}</label>
                    <UnifiedSelect
                      compact
                      className="rpt-select"
                      style={{ height: 30, fontSize: 12, padding: "0 8px" }}
                      value={columnMap[key] || ""}
                      onChange={(e) =>
                        setColumnOverrides((prev) => ({
                          key: headersSignature,
                          map: {
                            ...(prev.key === headersSignature ? prev.map : autoDetectedColumns),
                            [key]: e.target.value || undefined,
                          },
                        }))
                      }
                    >
                      <option value="">— Not Mapped / Auto —</option>
                      {availableHeaders.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </UnifiedSelect>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Preview Table */}
          <section className="svms-popup-section">
            <div className="svms-popup-section-head" style={{ flexWrap: "wrap" }}>
              <h3 className="svms-popup-section-title">
                Ready to Import: {normalizedPreview.length.toLocaleString()} Valid Student Record(s)
              </h3>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: 11.5, fontWeight: 600, color: "#475569" }}>
                <span>Elem: <b>{deptCounts.Elementary}</b></span>
                <span>• JHS: <b>{deptCounts["Junior High School"]}</b></span>
                <span>• SHS: <b>{deptCounts["Senior High School"]}</b></span>
                <span>• College: <b>{deptCounts.College}</b></span>
              </div>
            </div>

            {invalidDepEdLrnCount > 0 && (
              <div style={{ padding: "10px 14px", borderBottom: "1px solid #fde68a", background: "#fffbeb" }}>
                <PopupAlertBanner
                  kind="warning"
                  compact
                  message={`${invalidDepEdLrnCount} DepEd (Elem–SHS) row(s) do not have a 12-digit LRN and will be skipped during import.`}
                />
              </div>
            )}

            <div style={{ maxHeight: 240, overflowY: "auto" }}>
              <table className="rpt-table" style={{ fontSize: 12 }}>
                <thead>
                  <tr>
                    <th>Student No. / LRN</th>
                    <th>Full Name</th>
                    <th>Gender</th>
                    <th>Department</th>
                    <th>Year / Grade</th>
                    <th>Section</th>
                    <th>Contact No.</th>
                  </tr>
                </thead>
                <tbody>
                  {normalizedPreview.slice(0, 50).map((s, idx) => (
                    <tr key={`${s.student_number}-${s.full_name}-${idx}`}>
                      <td className="rpt-cell-mono">{s.student_number || "—"}</td>
                      <td style={{ fontWeight: 600, color: "#0f172a" }}>{s.full_name}</td>
                      <td>{s.gender || "—"}</td>
                      <td>{s.department || "—"}</td>
                      <td>{s.year_level || "—"}</td>
                      <td>{s.section || "—"}</td>
                      <td className="rpt-cell-mono">{s.contactNo || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {normalizedPreview.length > 50 && (
              <div style={{ padding: "6px 12px", background: "#f8fafc", fontSize: 11.5, color: "#64748b", textAlign: "center", borderTop: "1px solid #e2e8f0" }}>
                Showing first 50 of {normalizedPreview.length.toLocaleString()} records. All {normalizedPreview.length.toLocaleString()} records will be imported.
              </div>
            )}
          </section>
        </>
      )}
    </UnifiedModal>
  );
}
