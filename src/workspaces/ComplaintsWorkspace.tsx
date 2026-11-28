import { useEffect, useMemo, useState, type DragEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Plus,
  QrCode,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  UserCheck,
  Users,
  Wifi,
} from "lucide-react";
import AppHeader from "../components/AppHeader";
import EvidencePhoneUploadModal, { type TransferredEvidenceFile } from "../components/EvidencePhoneUploadModal";
import { PopupAlertBanner, UnifiedModal } from "../components/PopupSystem";
import ReportShellHeader from "../components/ReportShellHeader";
import StagePipelineRail from "../components/StagePipelineRail";
import { SHS_STRAND_OPTIONS, isSeniorHighDepartment } from "../lib/shsStrands";
import { useUnsavedChangesWarning } from "../lib/useUnsavedChangesWarning";
import { TablePanelControls, useTableLayoutPrefs } from "../components/TableEnhancements";
import UnifiedSelect from "../components/UnifiedSelect";
import { UnifiedDatePicker, UnifiedTimePicker } from "../components/UnifiedDateTimePicker";
import { useHandbookOffenseOptions } from "../lib/handbookOffensesClient";
import NatureOfComplaintSelector from "../components/NatureOfComplaintSelector";
import StudentDatabaseImportModal, {
  normalizeImportDepartment,
  normalizeImportGender,
  normalizeImportYearLevel,
} from "../components/StudentDatabaseImportModal";
import StudentNameInput, { type StudentNameOption } from "../components/StudentNameInput";
import {
  REPORT_ROLE_CONFIG,
  type ReportRole,
  useReportSubmoduleSwitch,
} from "../lib/reportNavigation";

type ComplaintStage = 1 | 2 | 3 | 4;
import {
  getStudentIdFieldLabel,
  getStudentIdMaxLength,
  getStudentIdPlaceholder,
  isDepEdDepartment,
  sanitizeStudentNumber,
  validateStudentNumberForDepartment,
} from "../lib/studentNumber";
import { isDepartmentMatch } from "../lib/violationStudentLookup";

export interface ComplaintsWorkspaceProps {
  role: ReportRole;
}

interface Witness {
  id: string;
  student_id?: number;
  name: string;
  student_number: string;
  witness_role: string;
  department: string;
  contact: string;
}

interface StudentOption {
  student_id: number;
  student_number: string;
  full_name: string;
  gender: string;
  department: string;
  strand?: string;
  year_level: string;
  section: string;
  contactNo?: string;
  contact_no?: string;
  email?: string;
}

interface Victim {
  id: string;
  student_id?: number;
  name: string;
  studentNumber: string;
  gender: string;
  year_level: string;
  strand: string;
  section: string;
  department: string;
  contactNumber: string;
}

interface Respondent {
  id: string;
  student_id?: number;
  student_number: string;
  name: string;
  gender: string;
  year_level: string;
  strand: string;
  section: string;
  department: string;
  investigationStatus: string;
  hearingDates: string[];
}

interface Step1Data {
  filingPerspective?: "self" | "behalf" | "anonymous";
  complainantRole?: string;
  isAffected: boolean;
  fullName: string;
  studentNumber: string;
  gender: string;
  relationship: string;
  relationshipOther: string;
  contactNumber: string;
  email: string;
  year_level: string;
  strand: string;
  section: string;
  department: string;
  victims: Victim[];
  respondents: Respondent[];
  witnesses: Witness[];
}

interface Step2Data {
  dateOfIncident: string;
  timeOfIncident: string;
  location: string;
  natureComplaint: string[];
  natureOther: string;
  narration: string;
  additionalRemarks: string;
  certified: boolean;
  evidenceFiles: (File | TransferredEvidenceFile)[];
}

type StatusMessage = {
  type: "success" | "error" | "warning";
  title: string;
  message: string;
};

const COMPLAINT_DEPT_BY_ROLE: Partial<Record<ReportRole, string>> = {
  elementary: "Elementary",
  "junior-high": "Junior High School",
  "senior-high": "Senior High School",
  college: "College",
};

const DEPARTMENT_OPTIONS = ["Elementary", "Junior High School", "Senior High School", "College"];
const YEAR_LEVEL_MAP: Record<string, string[]> = {
  Elementary: ["Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"],
  "Junior High School": ["Grade 7", "Grade 8", "Grade 9", "Grade 10"],
  "Junior High": ["Grade 7", "Grade 8", "Grade 9", "Grade 10"],
  "Senior High School": ["Grade 11", "Grade 12"],
  College: ["1st Year", "2nd Year", "3rd Year", "4th Year"],
};

const RELATIONSHIP_OPTIONS = ["Classmate", "Friend", "Parent/Guardian", "Other"];
const WITNESS_ROLES = ["Students", "Teacher", "Guard", "Other"];
const NATURE_OPTIONS = [
  "Bullying / Harassment",
  "Academic Dishonesty",
  "Property Damage",
  "Misconduct",
  "Physical Assault",
  "Verbal Abuse",
  "Cyberbullying",
  "Other",
];

const MAX_FILE_MB = 10;
const MAX_EVIDENCE_FILES = 10;
const ACCEPTED_TYPES = ".jpg,.jpeg,.png,.mp4,.pdf";
const WITNESS_CONTACT_MAX = 15;

const uid = () => Math.random().toString(36).slice(2, 10);
const sanitizePhone = (value: string) => value.replace(/\D/g, "").slice(0, 11);
const sanitizeEmail = (value: string) => value.replace(/\s/g, "");
const isValidPhone = (value: string) => /^09\d{9}$/.test(value);
const isValidGmail = (value: string) => /^[^\s@]+@gmail\.com$/.test(value);
const isPhoneMode = (value: string) => value === "0" || value.startsWith("09") || /^\d+$/.test(value);
const sanitizeWitnessContact = (value: string) =>
  isPhoneMode(value) ? value.replace(/\D/g, "").slice(0, 11) : value.slice(0, WITNESS_CONTACT_MAX);
const isValidWitnessContact = (value: string) =>
  !value || (isPhoneMode(value) ? /^09\d{9}$/.test(value) : value.length <= WITNESS_CONTACT_MAX);

const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const findStudentByNumber = (list: StudentOption[], typedNumber: string) => {
  const normalized = sanitizeStudentNumber(typedNumber);
  if (!normalized) return undefined;
  return list.find((s) => sanitizeStudentNumber(s.student_number) === normalized);
};

interface ComplaintDraftPayload {
  step: ComplaintStage;
  step1: Step1Data;
  step2: Omit<Step2Data, "evidenceFiles">;
  savedAt: string;
}

function readStoredComplaintDraft(storageKey: string): ComplaintDraftPayload | null {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ComplaintDraftPayload>;
    if (!parsed || !parsed.step1 || !parsed.step2) return null;
    return {
      step: parsed.step === 2 || parsed.step === 3 || parsed.step === 4 ? parsed.step : 1,
      step1: {
        ...parsed.step1,
        filingPerspective: parsed.step1.filingPerspective || (parsed.step1.isAffected ? "self" : "behalf"),
        complainantRole: parsed.step1.complainantRole || "Student",
      },
      step2: parsed.step2,
      savedAt: String(parsed.savedAt || ""),
    };
  } catch {
    return null;
  }
}

function hasComplaintDraftContent(step1: Step1Data, step2: Step2Data, fixedDepartment: string): boolean {
  if (
    step1.filingPerspective === "anonymous" ||
    step1.fullName.trim() ||
    step1.studentNumber.trim() ||
    step1.contactNumber.trim() ||
    step1.email.trim() ||
    step1.section.trim() ||
    (!fixedDepartment && step1.department.trim())
  ) {
    return true;
  }
  if (step1.victims.some((v) => v.name.trim() || v.studentNumber.trim())) return true;
  if (step1.respondents.some((r) => r.name.trim() || r.student_number.trim() || r.section.trim())) return true;
  if (step1.witnesses.some((w) => w.name.trim() || w.contact.trim())) return true;
  return Boolean(
    step2.dateOfIncident ||
    step2.timeOfIncident ||
    step2.location.trim() ||
    step2.natureComplaint.length > 0 ||
    step2.natureOther.trim() ||
    step2.narration.trim() ||
    step2.additionalRemarks.trim() ||
    step2.certified ||
    step2.evidenceFiles.length > 0,
  );
}

export default function ComplaintsWorkspace({ role }: ComplaintsWorkspaceProps) {
  const config = REPORT_ROLE_CONFIG[role];
  const fixedDepartment = COMPLAINT_DEPT_BY_ROLE[role] || "";
  const isSuperAdmin = !fixedDepartment;

  const emptyStep1 = (): Step1Data => ({
    filingPerspective: "self",
    complainantRole: "Student",
    isAffected: true,
    fullName: "",
    studentNumber: "",
    gender: "",
    relationship: "Self",
    relationshipOther: "",
    contactNumber: "",
    email: "",
    year_level: "",
    strand: "",
    section: "",
    department: fixedDepartment,
    victims: [],
    respondents: [
      {
        id: uid(),
        student_id: undefined,
        student_number: "",
        name: "",
        gender: "",
        year_level: "",
        strand: "",
        section: "",
        department: fixedDepartment,
        investigationStatus: "Under Investigation",
        hearingDates: [],
      },
    ],
    witnesses: [],
  });

  const emptyStep2 = (): Step2Data => ({
    dateOfIncident: "",
    timeOfIncident: "",
    location: "",
    natureComplaint: [],
    natureOther: "",
    narration: "",
    additionalRemarks: "",
    certified: false,
    evidenceFiles: [],
  });

  const [step, setStep] = useState<ComplaintStage>(1);
  const [switchDir, setSwitchDir] = useState<"" | "right" | "left">("");
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [step1, setStep1] = useState<Step1Data>(emptyStep1);
  const [step2, setStep2] = useState<Step2Data>(emptyStep2);
  const [dragOver, setDragOver] = useState(false);
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [studentRefreshTick, setStudentRefreshTick] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { railCollapsed, toggleRail } = useTableLayoutPrefs("complaints");
  const [statusMessage, setStatusMessage] = useState<StatusMessage | null>(null);
  const {
    commonTitles: commonNatureOptions,
    otherRules: otherNatureRules,
    resolveOffenseTheme,
  } = useHandbookOffenseOptions(NATURE_OPTIONS);

  const subSwitch = useReportSubmoduleSwitch(role, "complain");
  const draftStorageKey = `svms:complaint-draft:${role}`;
  const [pendingDraft, setPendingDraft] = useState<ComplaintDraftPayload | null>(() =>
    readStoredComplaintDraft(draftStorageKey),
  );
  const isFormDirty = useMemo(
    () => hasComplaintDraftContent(step1, step2, fixedDepartment),
    [step1, step2, fixedDepartment],
  );

  useUnsavedChangesWarning(isFormDirty);

  useEffect(() => {
    if (pendingDraft) return;
    const timer = window.setTimeout(() => {
      try {
        if (!isFormDirty) {
          sessionStorage.removeItem(draftStorageKey);
          return;
        }
        const { evidenceFiles: _omit, ...serializableStep2 } = step2;
        void _omit;
        const payload: ComplaintDraftPayload = {
          step,
          step1,
          step2: serializableStep2,
          savedAt: new Date().toISOString(),
        };
        sessionStorage.setItem(draftStorageKey, JSON.stringify(payload));
      } catch {
        // Ignore sessionStorage quota or restriction errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draftStorageKey, isFormDirty, pendingDraft, step, step1, step2]);

  useEffect(() => {
    const onImported = () => setStudentRefreshTick((t) => t + 1);
    window.addEventListener("svms:students-imported", onImported);
    return () => window.removeEventListener("svms:students-imported", onImported);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const url = fixedDepartment
      ? `/api/students?department=${encodeURIComponent(config.fixedDepartment || fixedDepartment)}`
      : "/api/students";

    fetch(url)
      .then((res) => (res.ok ? res.json() : []))
      .then((rows: StudentOption[]) => {
        if (cancelled || !Array.isArray(rows)) return;
        setStudents(
          fixedDepartment
            ? rows.filter((s) => isDepartmentMatch(s.department, fixedDepartment))
            : rows,
        );
      })
      .catch(() => {
        if (!cancelled) setStudents([]);
      });

    return () => {
      cancelled = true;
    };
  }, [fixedDepartment, config.fixedDepartment, studentRefreshTick]);

  const goToStep = (target: ComplaintStage) => {
    if (target === step) return;
    setSwitchDir(target > step ? "right" : "left");
    setStep(target);
  };

  // Readiness & visible 4-stage filing process tracking
  const { checklist, stages } = useMemo(() => {
    const isAnonymousMode = step1.filingPerspective === "anonymous";
    const isStudentAffiliation = !isAnonymousMode && (step1.complainantRole || "Student") === "Student";
    const complainantOk = isAnonymousMode || Boolean(step1.fullName.trim() && (isStudentAffiliation ? step1.department : true));
    const affectedOk = step1.isAffected || isAnonymousMode || step1.victims.some((v) => v.name.trim());
    const respondentsOk =
      step1.respondents.length > 0 && step1.respondents.every((r) => Boolean(r.name.trim()));
    const incidentOk = Boolean(
      step2.dateOfIncident &&
      step2.timeOfIncident &&
      step2.location.trim() &&
      step2.natureComplaint.length > 0 &&
      step2.narration.trim(),
    );
    const certifiedOk = step2.certified;

    return {
      stages: [
        {
          num: 1 as ComplaintStage,
          label: "Complainant & Victims",
          subtitle: "Filer & affected parties",
          done: complainantOk && affectedOk,
        },
        {
          num: 2 as ComplaintStage,
          label: "Respondents & Witnesses",
          subtitle: "Named parties & accounts",
          done: respondentsOk,
        },
        {
          num: 3 as ComplaintStage,
          label: "Incident & Narrative",
          subtitle: "Date, location & details",
          done: incidentOk,
        },
        {
          num: 4 as ComplaintStage,
          label: "Evidence & Certification",
          subtitle: "Files & accuracy sign-off",
          done: certifiedOk,
        },
      ],
      checklist: [
        {
          label: step1.filingPerspective === "anonymous" ? "Anonymous informant (no account)" : "Complainant identity & dept.",
          done: complainantOk,
          stage: 1 as ComplaintStage,
        },
        {
          label:
            step1.filingPerspective === "anonymous"
              ? "Optional victim details"
              : step1.isAffected
                ? "Self-affected party"
                : "Victim details",
          done: affectedOk,
          stage: 1 as ComplaintStage,
        },
        { label: "Respondent(s) named", done: respondentsOk, stage: 2 as ComplaintStage },
        { label: "Incident date, category & narrative", done: incidentOk, stage: 3 as ComplaintStage },
        { label: "Accuracy certification", done: certifiedOk, stage: 4 as ComplaintStage },
      ],
    };
  }, [step1, step2]);

  const resolveComplaintDept = (rawDept?: string | null, rawYear?: string | null) =>
    fixedDepartment || normalizeImportDepartment(rawDept, rawYear) || String(rawDept || "").trim();

  const resolveComplaintYear = (rawYear?: string | null, dept?: string | null) =>
    normalizeImportYearLevel(rawYear, dept) || String(rawYear || "").trim();

  const fillComplainant = (student: StudentNameOption) => {
    const dept = resolveComplaintDept(student.department, student.year_level);
    const yr = resolveComplaintYear(student.year_level, dept);
    const rawPhone = student.contactNo || student.contact_no || "";
    setStep1((prev) => ({
      ...prev,
      studentNumber: sanitizeStudentNumber(student.student_number, dept || prev.department) || prev.studentNumber,
      fullName: student.full_name || prev.fullName,
      gender: normalizeImportGender(student.gender) || prev.gender,
      department: dept || prev.department,
      year_level: yr || prev.year_level,
      strand: student.strand || prev.strand,
      section: student.section || prev.section,
      contactNumber: rawPhone ? sanitizePhone(rawPhone) : prev.contactNumber,
      email: student.email ? sanitizeEmail(student.email) : prev.email,
    }));
  };

  const selectComplainantByNumber = (raw: string) => {
    const normalized = sanitizeStudentNumber(raw, fixedDepartment || step1.department);
    const selected = findStudentByNumber(students, normalized);
    if (selected) {
      fillComplainant({ ...selected, student_number: normalized });
      return;
    }
    setStep1((prev) => ({
      ...prev,
      studentNumber: normalized,
    }));
  };

  const addVictim = () =>
    setStep1((prev) => ({
      ...prev,
      victims: [
        ...prev.victims,
        {
          id: uid(),
          name: "",
          studentNumber: "",
          gender: "",
          year_level: "",
          strand: "",
          section: "",
          department: fixedDepartment,
          contactNumber: "",
        },
      ],
    }));

  const updateVictim = (id: string, field: keyof Victim, value: string) =>
    setStep1((prev) => ({
      ...prev,
      victims: prev.victims.map((v) =>
        v.id === id
          ? {
            ...v,
            ...(field === "department" ? { year_level: "", strand: isSeniorHighDepartment(value) ? v.strand : "" } : {}),
            [field]: value,
          }
          : v,
      ),
    }));

  const fillVictim = (id: string, student: StudentNameOption) => {
    const dept = resolveComplaintDept(student.department, student.year_level);
    const yr = resolveComplaintYear(student.year_level, dept);
    const rawPhone = student.contactNo || student.contact_no || "";
    setStep1((prev) => ({
      ...prev,
      victims: prev.victims.map((v) =>
        v.id === id
          ? {
            ...v,
            student_id: student.student_id,
            studentNumber: sanitizeStudentNumber(student.student_number, dept || v.department) || v.studentNumber,
            name: student.full_name || v.name,
            gender: normalizeImportGender(student.gender) || v.gender,
            department: dept || v.department,
            year_level: yr || v.year_level,
            strand: student.strand || v.strand,
            section: student.section || v.section,
            contactNumber: rawPhone ? sanitizePhone(rawPhone) : v.contactNumber,
          }
          : v,
      ),
    }));
  };

  const selectVictimByNumber = (id: string, raw: string) => {
    const target = step1.victims.find((v) => v.id === id);
    const normalized = sanitizeStudentNumber(raw, fixedDepartment || target?.department);
    const selected = findStudentByNumber(students, normalized);
    if (selected) {
      fillVictim(id, { ...selected, student_number: normalized });
    } else {
      updateVictim(id, "studentNumber", normalized);
    }
  };

  const removeVictim = (id: string) =>
    setStep1((prev) => ({ ...prev, victims: prev.victims.filter((v) => v.id !== id) }));

  const addRespondent = () =>
    setStep1((prev) => ({
      ...prev,
      respondents: [
        ...prev.respondents,
        {
          id: uid(),
          student_id: undefined,
          student_number: "",
          name: "",
          gender: "",
          year_level: "",
          strand: "",
          section: "",
          department: fixedDepartment,
          investigationStatus: "Under Investigation",
          hearingDates: [],
        },
      ],
    }));

  const updateRespondent = (id: string, field: keyof Omit<Respondent, "hearingDates">, value: string) =>
    setStep1((prev) => ({
      ...prev,
      respondents: prev.respondents.map((r) =>
        r.id === id
          ? {
            ...r,
            student_id: field === "name" ? undefined : r.student_id,
            ...(field === "department" ? { year_level: "", strand: isSeniorHighDepartment(value) ? r.strand : "" } : {}),
            [field]: value,
          }
          : r,
      ),
    }));

  const fillRespondent = (id: string, student: StudentNameOption) => {
    const dept = resolveComplaintDept(student.department, student.year_level);
    const yr = resolveComplaintYear(student.year_level, dept);
    setStep1((prev) => ({
      ...prev,
      respondents: prev.respondents.map((r) =>
        r.id === id
          ? {
            ...r,
            student_id: student.student_id,
            student_number: sanitizeStudentNumber(student.student_number, dept || r.department) || r.student_number,
            name: student.full_name || r.name,
            gender: normalizeImportGender(student.gender) || r.gender,
            department: dept || r.department,
            year_level: yr || r.year_level,
            strand: student.strand || r.strand,
            section: student.section || r.section,
          }
          : r,
      ),
    }));
  };

  const selectRespondentByNumber = (id: string, raw: string) => {
    const target = step1.respondents.find((r) => r.id === id);
    const normalized = sanitizeStudentNumber(raw, fixedDepartment || target?.department);
    const selected = findStudentByNumber(students, normalized);
    if (selected) {
      fillRespondent(id, { ...selected, student_number: normalized });
    } else {
      updateRespondent(id, "student_number", normalized);
    }
  };

  const removeRespondent = (id: string) =>
    setStep1((prev) => ({ ...prev, respondents: prev.respondents.filter((r) => r.id !== id) }));

  const addWitness = () =>
    setStep1((prev) => ({
      ...prev,
      witnesses: [
        ...prev.witnesses,
        {
          id: uid(),
          name: "",
          student_number: "",
          witness_role: "",
          department: fixedDepartment,
          contact: "",
        },
      ],
    }));

  const updateWitness = (id: string, field: keyof Witness, value: string) =>
    setStep1((prev) => ({
      ...prev,
      witnesses: prev.witnesses.map((w) => (w.id === id ? { ...w, [field]: value } : w)),
    }));

  const fillWitness = (id: string, student: StudentNameOption) => {
    const dept = resolveComplaintDept(student.department, student.year_level);
    const rawPhone = student.contactNo || student.contact_no || student.section || "";
    setStep1((prev) => ({
      ...prev,
      witnesses: prev.witnesses.map((w) =>
        w.id === id
          ? {
            ...w,
            student_id: student.student_id,
            student_number: sanitizeStudentNumber(student.student_number),
            name: student.full_name,
            witness_role: w.witness_role || "Student",
            department: dept || w.department,
            contact: rawPhone || w.contact,
          }
          : w,
      ),
    }));
  };

  const removeWitness = (id: string) =>
    setStep1((prev) => ({ ...prev, witnesses: prev.witnesses.filter((w) => w.id !== id) }));

  const toggleNature = (option: string) => {
    setStep2((prev) => {
      const exists = prev.natureComplaint.includes(option);
      return {
        ...prev,
        natureComplaint: exists
          ? prev.natureComplaint.filter((n) => n !== option)
          : [...prev.natureComplaint, option],
      };
    });
  };

  const appendFiles = (incoming: FileList | File[]) => {
    const valid: File[] = [];
    for (const f of Array.from(incoming)) {
      if (f.size > MAX_FILE_MB * 1024 * 1024) {
        setStatusMessage({
          type: "error",
          title: "File exceeds limit",
          message: `"${f.name}" is larger than ${MAX_FILE_MB} MB.`,
        });
        continue;
      }
      valid.push(f);
    }
    if (valid.length === 0) return;
    setStep2((prev) => ({
      ...prev,
      evidenceFiles: [...prev.evidenceFiles, ...valid].slice(0, MAX_EVIDENCE_FILES),
    }));
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) {
      appendFiles(e.dataTransfer.files);
    }
  };

  const handlePhoneEvidencesAttached = (files: TransferredEvidenceFile[]) => {
    if (!files || files.length === 0) return;
    setStep2((prev) => ({
      ...prev,
      evidenceFiles: [...prev.evidenceFiles, ...files].slice(0, MAX_EVIDENCE_FILES),
    }));
  };

  const handleSubmitComplaint = async () => {
    const respondents = Array.isArray(step1.respondents) ? step1.respondents : [];
    const isAnonymousMode = step1.filingPerspective === "anonymous";
    const complainantRoleValue = isAnonymousMode ? "Anonymous Informant" : (step1.complainantRole || "Student");
    const isStudentAffiliation = !isAnonymousMode && complainantRoleValue === "Student";

    if (!isAnonymousMode && (!step1.fullName.trim() || (isStudentAffiliation && !step1.department))) {
      setStatusMessage({
        type: "error",
        title: "Missing complainant details",
        message: isStudentAffiliation
          ? "Complete the complainant name and department before submitting."
          : "Enter the complainant name before submitting.",
      });
      return;
    }
    if (!isAnonymousMode && step1.studentNumber.trim()) {
      const complainantLrnError = validateStudentNumberForDepartment(
        step1.studentNumber,
        fixedDepartment || step1.department,
      );
      if (complainantLrnError) {
        setStatusMessage({
          type: "error",
          title: "Invalid ID format",
          message: complainantLrnError,
        });
        return;
      }
    }
    if (!isAnonymousMode && step1.contactNumber && !isValidPhone(step1.contactNumber)) {
      setStatusMessage({
        type: "error",
        title: "Invalid contact number",
        message: "Use an 11-digit mobile number starting with 09 (e.g. 09171234567).",
      });
      return;
    }
    if (!isAnonymousMode && step1.email && !isValidGmail(step1.email)) {
      setStatusMessage({
        type: "error",
        title: "Invalid email address",
        message: "Enter a valid @gmail.com address or leave the field blank.",
      });
      return;
    }
    if (!isAnonymousMode && !step1.isAffected) {
      if (step1.victims.length === 0) {
        setStatusMessage({
          type: "error",
          title: "Victim required",
          message: "Add at least one affected person before submitting.",
        });
        return;
      }
    }
    if (!step1.isAffected && step1.victims.length > 0) {
      const incompleteVictim = step1.victims.some(
        (v) => !v.name || !v.studentNumber || !v.department || !v.year_level || !v.section,
      );
      if (incompleteVictim) {
        setStatusMessage({
          type: "error",
          title: "Complete victim details",
          message: "Each victim requires a name, student ID / LRN, department, year level, and section.",
        });
        return;
      }
      for (const v of step1.victims) {
        const victimLrnErr = validateStudentNumberForDepartment(v.studentNumber, v.department || fixedDepartment);
        if (victimLrnErr) {
          setStatusMessage({
            type: "error",
            title: "Invalid victim ID format",
            message: victimLrnErr,
          });
          return;
        }
      }
      if (step1.victims.some((v) => v.contactNumber && !isValidPhone(v.contactNumber))) {
        setStatusMessage({
          type: "error",
          title: "Invalid victim contact",
          message: "Victim contact numbers must be 11 digits starting with 09.",
        });
        return;
      }
    }
    if (respondents.length === 0 || respondents.some((r) => !r.name.trim())) {
      setStatusMessage({
        type: "error",
        title: "Respondent required",
        message: "Add and name at least one respondent before submitting.",
      });
      return;
    }
    for (const r of respondents) {
      if (r.student_number && r.student_number.trim()) {
        const respLrnErr = validateStudentNumberForDepartment(r.student_number, r.department || fixedDepartment);
        if (respLrnErr) {
          setStatusMessage({
            type: "error",
            title: "Invalid respondent ID format",
            message: respLrnErr,
          });
          return;
        }
      }
    }
    if (step1.witnesses.some((w) => w.contact && !isValidWitnessContact(w.contact))) {
      setStatusMessage({
        type: "error",
        title: "Check witness contact",
        message: "Use an 11-digit number beginning with 09 or a section up to 15 characters.",
      });
      return;
    }
    if (
      !step2.dateOfIncident ||
      !step2.timeOfIncident ||
      !step2.location.trim() ||
      step2.natureComplaint.length === 0 ||
      !step2.narration.trim()
    ) {
      setStatusMessage({
        type: "error",
        title: "Incomplete incident details",
        message: "Provide the date, time, location, complaint nature, and narrative.",
      });
      return;
    }
    if (!step2.certified) {
      setStatusMessage({
        type: "error",
        title: "Certification required",
        message: "Please check the declaration confirming your statements are accurate.",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const complainantDept = isAnonymousMode ? "" : (fixedDepartment || step1.department);
      const payload = {
        encoded_by: `${sessionStorage.getItem("username") || localStorage.getItem("username") || "Unknown"} (${sessionStorage.getItem("role") || localStorage.getItem("role") || "Unknown"}${sessionStorage.getItem("department") || localStorage.getItem("department") ? `, ${sessionStorage.getItem("department") || localStorage.getItem("department")}` : ""})`,
        is_anonymous: isAnonymousMode,
        is_affected_person: isAnonymousMode ? step1.victims.length : step1.isAffected ? 1 : step1.victims.length,
        complainant_name: isAnonymousMode ? "Anonymous Informant" : step1.fullName,
        complainant_role: complainantRoleValue,
        complainant_student_number: isAnonymousMode ? "" : step1.studentNumber,
        complainant_gender: isAnonymousMode ? "" : step1.gender,
        complainant_relationship: isAnonymousMode
          ? "Anonymous Informant"
          : step1.relationship === "Other"
            ? step1.relationshipOther
            : step1.relationship,
        complainant_contact: isAnonymousMode ? "" : step1.contactNumber,
        complainant_email: isAnonymousMode ? "" : step1.email,
        complainant_year_level: isAnonymousMode ? "" : step1.year_level,
        complainant_strand: !isAnonymousMode && isSeniorHighDepartment(complainantDept) ? step1.strand : "",
        complainant_section: isAnonymousMode ? "" : step1.section,
        complainant_department: complainantDept,
        victims: !isAnonymousMode && step1.isAffected
          ? [
            {
              student_id: undefined,
              name: step1.fullName,
              student_number: step1.studentNumber,
              gender: step1.gender,
              department: complainantDept,
              year_level: step1.year_level,
              strand: isSeniorHighDepartment(complainantDept) ? step1.strand : "",
              section: step1.section,
              contact_number: step1.contactNumber,
            },
          ]
          : step1.victims.map((v) => ({
            student_id: v.student_id,
            name: v.name,
            student_number: v.studentNumber,
            gender: v.gender,
            department: fixedDepartment || v.department,
            year_level: v.year_level,
            strand: isSeniorHighDepartment(fixedDepartment || v.department) ? v.strand : "",
            section: v.section,
            contact_number: v.contactNumber,
          })),
        victim_names: !isAnonymousMode && step1.isAffected
          ? step1.fullName
          : step1.victims.map((v) => v.name).filter(Boolean).join(", "),
        respondents: respondents.map((r) => ({
          student_id: r.student_id ?? null,
          student_number: r.student_number || "",
          name: r.name,
          gender: r.gender,
          year_level: r.year_level,
          strand: isSeniorHighDepartment(fixedDepartment || r.department) ? r.strand : "",
          section: r.section,
          department: fixedDepartment || r.department,
          investigation_status: r.investigationStatus,
          hearing_dates: r.hearingDates.filter(Boolean),
        })),
        respondent_names: respondents.map((r) => r.name).filter(Boolean).join(", "),
        witnesses: step1.witnesses.map((w) => ({
          student_id: w.student_id ?? null,
          name: w.name,
          student_number: w.student_number,
          witness_role: w.witness_role,
          department: w.department || complainantDept,
          contact: w.contact,
        })),
        witness_names: step1.witnesses.map((w) => w.name).filter(Boolean).join(", "),
        witness_details: step1.witnesses.map((w) => w.contact).filter(Boolean).join(", "),
        incident_date: step2.dateOfIncident,
        incident_time: step2.timeOfIncident,
        incident_location: step2.location,
        complaint_category: step2.natureComplaint.includes("Other")
          ? [...step2.natureComplaint.filter((n) => n !== "Other"), step2.natureOther]
            .filter(Boolean)
            .join(", ")
          : step2.natureComplaint.join(", "),
        complaint_details: step2.narration,
        incident_narrative: step2.narration,
        complainant_remarks: step2.additionalRemarks,
        status: "Pending Review",
        date_filed: new Date().toISOString().slice(0, 10),
        evidence_files: step2.evidenceFiles.map((file) => ({
          name: file.name,
          type: file.type,
          size: file.size,
        })),
      };

      let response: Response;
      if (step2.evidenceFiles.length > 0) {
        const formData = new FormData();
        formData.append("data", JSON.stringify(payload));
        step2.evidenceFiles.forEach((file) => formData.append("evidence", file));
        response = await fetch("/api/complaints", { method: "POST", body: formData });
      } else {
        response = await fetch("/api/complaints", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }

      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Failed to submit complaint.");

      window.dispatchEvent(new CustomEvent("svms_incident_updated"));
      try {
        sessionStorage.removeItem(draftStorageKey);
      } catch {
        // Ignore storage cleanup failures
      }
      setPendingDraft(null);
      setStep1(emptyStep1());
      setStep2(emptyStep2());
      goToStep(1);
      setStatusMessage({
        type: "success",
        title: "Complaint Recorded",
        message: "The complaint and attached documentation have been forwarded for investigation.",
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        title: "Submission Failed",
        message: err instanceof Error ? err.message : "Could not record the complaint.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalEvidenceBytes = step2.evidenceFiles.reduce((acc, f) => acc + (f.size || 0), 0);

  return (
    <div className="rpt-shell-root">
      <AppHeader moduleName={`${config.roleLabel} - Complaint Filing`} accent={config.accent} />

      <div className="rpt-lower">
        <main className="rpt-main">
          <div className="rpt-container">
            <ReportShellHeader
              role={role}
              activeSection="complain"
              switchState={subSwitch}
              title="Formal Complaint Intake"
              subtitle={
                isSuperAdmin
                  ? "Document student incident complaints, involved parties, and digital evidence across departments."
                  : `Document formal incident complaints and digital evidence within ${config.roleLabel}.`
              }
            />

            {pendingDraft && (
              <PopupAlertBanner
                kind="info"
                title="Unsaved Complaint Draft Recovered"
                message={`An in-progress complaint draft${pendingDraft.savedAt ? ` (saved at ${new Date(pendingDraft.savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})` : ""} was found for this session. Local file attachments must be re-selected.`}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="rpt-btn rpt-btn-primary rpt-btn-sm"
                    onClick={() => {
                      setStep1({ ...emptyStep1(), ...pendingDraft.step1 });
                      setStep2({
                        ...emptyStep2(),
                        ...pendingDraft.step2,
                        evidenceFiles: [],
                      });
                      setStep(pendingDraft.step);
                      setPendingDraft(null);
                    }}
                  >
                    Restore Draft
                  </button>
                  <button
                    type="button"
                    className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                    onClick={() => {
                      try {
                        sessionStorage.removeItem(draftStorageKey);
                      } catch {
                        // Ignore storage errors
                      }
                      setPendingDraft(null);
                    }}
                  >
                    Discard Draft
                  </button>
                </div>
              </PopupAlertBanner>
            )}

            <div key={`${role}-complain`} className={`rpt-grid rpt-switch-stage ${subSwitch.switchDirClass}${railCollapsed ? " is-rail-collapsed" : ""}`}>
              {/* Primary 70% Two-Step Intake Form */}
              <section className="rpt-panel" aria-label="Complaint filing form">
                <div className="rpt-panel-head">
                  <div className="rpt-panel-title-group">
                    <ClipboardCheck size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                    <h2 className="rpt-panel-title">New Complaint Form</h2>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span className="rpt-panel-meta">
                      Stage {step} of {stages.length} • {students.length} students in DB
                    </span>
                    <TablePanelControls railCollapsed={railCollapsed} onToggleRail={toggleRail} />
                  </div>
                </div>

                <StagePipelineRail
                  ariaLabel="Complaint filing stages"
                  activeStep={step}
                  onSelectStep={(s) => goToStep(s as ComplaintStage)}
                  stages={stages.map((st) => ({
                    id: st.num,
                    stepNumber: st.num,
                    label: st.label,
                    subtitle: st.subtitle,
                    done: st.done,
                  }))}
                />

                <div
                  key={`complaint-step-${step}`}
                  className={`rpt-panel-body rpt-form-stack ${switchDir === "right"
                    ? "rpt-anim-right"
                    : switchDir === "left"
                      ? "rpt-anim-left"
                      : ""
                    }`}
                >
                  {step === 1 && (
                    <>
                      {/* Affected Person Toggle */}
                      <div className="rpt-form-section">
                        <div className="rpt-form-section-head">
                          <h3 className="rpt-form-section-title">
                            <UserCheck size={15} color="#047857" aria-hidden="true" />
                            Filing Perspective
                          </h3>
                        </div>
                        <div className="rpt-form-section-body">
                          <div className="rpt-check-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                            <label className={`rpt-check-card ${(step1.filingPerspective ?? (step1.isAffected ? "self" : "behalf")) === "self" ? "is-checked" : ""}`}>
                              <input
                                type="radio"
                                name="filingPerspective"
                                checked={(step1.filingPerspective ?? (step1.isAffected ? "self" : "behalf")) === "self"}
                                onChange={() =>
                                  setStep1((prev) => ({
                                    ...prev,
                                    filingPerspective: "self",
                                    isAffected: true,
                                    complainantRole: "Student",
                                    relationship: "Self",
                                  }))
                                }
                              />
                              <span>Yes, I am the affected person</span>
                            </label>
                            <label className={`rpt-check-card ${(step1.filingPerspective ?? (step1.isAffected ? "self" : "behalf")) === "behalf" ? "is-checked" : ""}`}>
                              <input
                                type="radio"
                                name="filingPerspective"
                                checked={(step1.filingPerspective ?? (step1.isAffected ? "self" : "behalf")) === "behalf"}
                                onChange={() =>
                                  setStep1((prev) => ({
                                    ...prev,
                                    filingPerspective: "behalf",
                                    isAffected: false,
                                    relationship: prev.relationship === "Self" || prev.relationship === "Anonymous Informant" ? "" : prev.relationship,
                                  }))
                                }
                              />
                              <span>No, I am filing on someone else&apos;s behalf</span>
                            </label>
                            <label className={`rpt-check-card ${step1.filingPerspective === "anonymous" ? "is-checked" : ""}`}>
                              <input
                                type="radio"
                                name="filingPerspective"
                                checked={step1.filingPerspective === "anonymous"}
                                onChange={() =>
                                  setStep1((prev) => ({
                                    ...prev,
                                    filingPerspective: "anonymous",
                                    isAffected: false,
                                    complainantRole: "Anonymous Informant",
                                    fullName: "",
                                    studentNumber: "",
                                    gender: "",
                                    contactNumber: "",
                                    email: "",
                                    year_level: "",
                                    strand: "",
                                    section: "",
                                    relationship: "Anonymous Informant",
                                    relationshipOther: "",
                                  }))
                                }
                              />
                              <span>Anonymous Informant (No Account)</span>
                            </label>
                          </div>
                        </div>
                      </div>

                      {/* Complainant Details */}
                      <div className="rpt-form-section">
                        <div className="rpt-form-section-head">
                          <h3 className="rpt-form-section-title">
                            <Users size={15} color="#047857" aria-hidden="true" />
                            Complainant Information
                          </h3>
                        </div>
                        <div className="rpt-form-section-body">
                          {step1.filingPerspective === "anonymous" ? (
                            <div
                              style={{
                                display: "flex",
                                alignItems: "flex-start",
                                gap: 10,
                                padding: "12px 14px",
                                borderRadius: 8,
                                border: "1px solid var(--svms-border-active, #cbd5e1)",
                                background: "var(--svms-surface-muted, #f8fafc)",
                                color: "#334155",
                                fontSize: 13,
                                lineHeight: 1.5,
                              }}
                            >
                              <ShieldCheck size={17} color="#12472d" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                              <div>
                                <strong style={{ color: "#0f172a", display: "block", marginBottom: 2 }}>
                                  Anonymous Informant Mode — No Student Account or Record Created
                                </strong>
                                <span>
                                  The reporter&apos;s identity, ID number, contact details, and department remain withheld. This complaint is stored without a student record link and routed solely by the Respondent&apos;s (or optional Victim&apos;s) department.
                                </span>
                              </div>
                            </div>
                          ) : (
                            <>
                              {step1.filingPerspective === "behalf" && (
                                <div className="rpt-field" style={{ marginBottom: 14 }}>
                                  <label className="rpt-label">Complainant Affiliation</label>
                                  <UnifiedSelect
                                    className="rpt-select"
                                    value={step1.complainantRole || "Student"}
                                    onChange={(e) =>
                                      setStep1((prev) => ({ ...prev, complainantRole: e.target.value }))
                                    }
                                  >
                                    <option value="Student">Student (Enrolled)</option>
                                    <option value="Faculty / Staff">Faculty / Staff (No Student Account)</option>
                                    <option value="Parent / Guardian">Parent / Guardian (No Student Account)</option>
                                    <option value="External / Witness">External Informant / Witness (No Account)</option>
                                  </UnifiedSelect>
                                </div>
                              )}
                              <div className="rpt-form-grid">
                                <div className="rpt-field">
                                  <label className="rpt-label">
                                    Full Name <span className="rpt-req">*</span>
                                  </label>
                                  <StudentNameInput
                                    value={step1.fullName}
                                    students={(step1.complainantRole || "Student") === "Student" ? students : []}
                                    onChange={(val) => setStep1((prev) => ({ ...prev, fullName: val }))}
                                    onSelect={fillComplainant}
                                  />
                                </div>

                                <div className="rpt-field">
                                  <label className="rpt-label">
                                    {getStudentIdFieldLabel(fixedDepartment || step1.department)}{" "}
                                    {(step1.complainantRole || "Student") === "Student" ? <span className="rpt-req">*</span> : "(Optional)"}
                                  </label>
                                  <input
                                    className="rpt-input"
                                    inputMode={isDepEdDepartment(fixedDepartment || step1.department) ? "numeric" : "text"}
                                    maxLength={getStudentIdMaxLength(fixedDepartment || step1.department)}
                                    placeholder={getStudentIdPlaceholder(fixedDepartment || step1.department)}
                                    value={step1.studentNumber}
                                    onChange={(e) => selectComplainantByNumber(e.target.value)}
                                  />
                                </div>

                                <div className="rpt-field">
                                  <label className="rpt-label">
                                    Gender {(step1.complainantRole || "Student") === "Student" && <span className="rpt-req">*</span>}
                                  </label>
                                  <UnifiedSelect
                                    className="rpt-select"
                                    value={step1.gender}
                                    onChange={(e) => setStep1((prev) => ({ ...prev, gender: e.target.value }))}
                                  >
                                    <option value="">Select gender</option>
                                    <option value="Male">Male</option>
                                    <option value="Female">Female</option>
                                  </UnifiedSelect>
                                </div>

                                <div className="rpt-field">
                                  <label className="rpt-label">
                                    Contact Number {isSuperAdmin && <span className="rpt-req">*</span>}
                                  </label>
                                  <input
                                    className="rpt-input"
                                    inputMode="numeric"
                                    maxLength={11}
                                    placeholder="09XXXXXXXXX"
                                    value={step1.contactNumber}
                                    onChange={(e) =>
                                      setStep1((prev) => ({
                                        ...prev,
                                        contactNumber: sanitizePhone(e.target.value),
                                      }))
                                    }
                                  />
                                </div>

                                <div className="rpt-field">
                                  <label className="rpt-label">
                                    Department {(step1.complainantRole || "Student") === "Student" && <span className="rpt-req">*</span>}
                                  </label>
                                  <UnifiedSelect
                                    className="rpt-select"
                                    value={step1.department}
                                    disabled={!isSuperAdmin}
                                    onChange={(e) =>
                                      setStep1((prev) => ({
                                        ...prev,
                                        department: e.target.value,
                                        year_level: "",
                                        strand: isSeniorHighDepartment(e.target.value) ? prev.strand : "",
                                      }))
                                    }
                                  >
                                    {isSuperAdmin && <option value="">Select department</option>}
                                    {DEPARTMENT_OPTIONS.map((d) => (
                                      <option key={d} value={d}>
                                        {d}
                                      </option>
                                    ))}
                                  </UnifiedSelect>
                                </div>

                                {isSeniorHighDepartment(fixedDepartment || step1.department) && (
                                  <div className="rpt-field">
                                    <label className="rpt-label">SHS Strand</label>
                                    <UnifiedSelect
                                      className="rpt-select"
                                      value={step1.strand}
                                      onChange={(e) => setStep1((prev) => ({ ...prev, strand: e.target.value }))}
                                    >
                                      <option value="">Select strand</option>
                                      {SHS_STRAND_OPTIONS.map((opt) => (
                                        <option key={opt.code} value={opt.code}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </UnifiedSelect>
                                  </div>
                                )}

                                <div className="rpt-field">
                                  <label className="rpt-label">
                                    Year / Grade Level {(step1.complainantRole || "Student") === "Student" && <span className="rpt-req">*</span>}
                                  </label>
                                  <UnifiedSelect
                                    className="rpt-select"
                                    value={step1.year_level}
                                    disabled={!step1.department}
                                    onChange={(e) => setStep1((prev) => ({ ...prev, year_level: e.target.value }))}
                                  >
                                    <option value="">
                                      {step1.department ? "Select level" : "Select department first"}
                                    </option>
                                    {(YEAR_LEVEL_MAP[step1.department] || []).map((yr) => (
                                      <option key={yr} value={yr}>
                                        {yr}
                                      </option>
                                    ))}
                                  </UnifiedSelect>
                                </div>

                                <div className="rpt-field">
                                  <label className="rpt-label">
                                    Section {(step1.complainantRole || "Student") === "Student" && <span className="rpt-req">*</span>}
                                  </label>
                                  <input
                                    className="rpt-input"
                                    placeholder="e.g. STEM A"
                                    value={step1.section}
                                    onChange={(e) => setStep1((prev) => ({ ...prev, section: e.target.value }))}
                                  />
                                </div>

                                <div className="rpt-field">
                                  <label className="rpt-label">Gmail Address (Optional)</label>
                                  <input
                                    className="rpt-input"
                                    type="email"
                                    placeholder="example@gmail.com"
                                    value={step1.email}
                                    onChange={(e) =>
                                      setStep1((prev) => ({ ...prev, email: sanitizeEmail(e.target.value) }))
                                    }
                                  />
                                </div>
                              </div>

                              {!step1.isAffected && (
                                <div className="rpt-field">
                                  <label className="rpt-label">
                                    Relationship to Affected Party <span className="rpt-req">*</span>
                                  </label>
                                  <div className="rpt-check-grid">
                                    {RELATIONSHIP_OPTIONS.map((opt) => (
                                      <label
                                        key={opt}
                                        className={`rpt-check-card ${step1.relationship === opt ? "is-checked" : ""}`}
                                      >
                                        <input
                                          type="radio"
                                          name="relationship"
                                          checked={step1.relationship === opt}
                                          onChange={() => setStep1((prev) => ({ ...prev, relationship: opt }))}
                                        />
                                        <span>{opt}</span>
                                      </label>
                                    ))}
                                  </div>
                                  {step1.relationship === "Other" && (
                                    <input
                                      className="rpt-input"
                                      style={{ marginTop: 8 }}
                                      placeholder="Specify relationship..."
                                      value={step1.relationshipOther}
                                      onChange={(e) =>
                                        setStep1((prev) => ({ ...prev, relationshipOther: e.target.value }))
                                      }
                                    />
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {/* Victims (when filing on someone else's behalf or optionally when anonymous) */}
                      {!step1.isAffected && (
                        <div className="rpt-form-section">
                          <div className="rpt-form-section-head">
                            <h3 className="rpt-form-section-title">
                              <Users size={15} color="#047857" aria-hidden="true" />
                              Victim(s) / Affected Person(s){step1.filingPerspective === "anonymous" ? " (Optional)" : ""}
                            </h3>
                            <button type="button" className="rpt-btn rpt-btn-secondary rpt-btn-sm" onClick={addVictim}>
                              <Plus size={14} aria-hidden="true" />
                              Add Victim
                            </button>
                          </div>
                          <div className="rpt-form-section-body">
                            {step1.victims.length === 0 ? (
                              <span className="rpt-field-hint">
                                Click &quot;Add Victim&quot; to record the affected individual(s).
                              </span>
                            ) : (
                              step1.victims.map((v, idx) => (
                                <div key={v.id} className="rpt-repeater-card">
                                  <div className="rpt-repeater-head">
                                    <span className="rpt-repeater-title">Victim #{idx + 1}</span>
                                    <button
                                      type="button"
                                      className="rpt-btn rpt-btn-danger rpt-btn-sm"
                                      onClick={() => removeVictim(v.id)}
                                    >
                                      Remove
                                    </button>
                                  </div>
                                  <div className="rpt-form-grid">
                                    <div className="rpt-field">
                                      <label className="rpt-label">Full Name *</label>
                                      <StudentNameInput
                                        value={v.name}
                                        students={students}
                                        onChange={(val) => updateVictim(v.id, "name", val)}
                                        onSelect={(s) => fillVictim(v.id, s)}
                                      />
                                    </div>
                                    <div className="rpt-field">
                                      <label className="rpt-label">{getStudentIdFieldLabel(v.department || fixedDepartment)} *</label>
                                      <input
                                        className="rpt-input"
                                        inputMode={isDepEdDepartment(v.department || fixedDepartment) ? "numeric" : "text"}
                                        maxLength={getStudentIdMaxLength(v.department || fixedDepartment)}
                                        placeholder={`Auto-fill or ${getStudentIdPlaceholder(v.department || fixedDepartment)}`}
                                        value={v.studentNumber}
                                        onChange={(e) => selectVictimByNumber(v.id, e.target.value)}
                                      />
                                    </div>
                                    <div className="rpt-field">
                                      <label className="rpt-label">Gender *</label>
                                      <UnifiedSelect
                                        className="rpt-select"
                                        value={v.gender}
                                        onChange={(e) => updateVictim(v.id, "gender", e.target.value)}
                                      >
                                        <option value="">Select gender</option>
                                        <option value="Male">Male</option>
                                        <option value="Female">Female</option>
                                      </UnifiedSelect>
                                    </div>
                                    <div className="rpt-field">
                                      <label className="rpt-label">Department *</label>
                                      <UnifiedSelect
                                        className="rpt-select"
                                        value={v.department}
                                        disabled={!isSuperAdmin}
                                        onChange={(e) => updateVictim(v.id, "department", e.target.value)}
                                      >
                                        {isSuperAdmin && <option value="">Select department</option>}
                                        {DEPARTMENT_OPTIONS.map((d) => (
                                          <option key={d} value={d}>
                                            {d}
                                          </option>
                                        ))}
                                      </UnifiedSelect>
                                    </div>
                                    {isSeniorHighDepartment(fixedDepartment || v.department) && (
                                      <div className="rpt-field">
                                        <label className="rpt-label">SHS Strand</label>
                                        <UnifiedSelect
                                          className="rpt-select"
                                          value={v.strand}
                                          onChange={(e) => updateVictim(v.id, "strand", e.target.value)}
                                        >
                                          <option value="">Select strand</option>
                                          {SHS_STRAND_OPTIONS.map((opt) => (
                                            <option key={opt.code} value={opt.code}>
                                              {opt.label}
                                            </option>
                                          ))}
                                        </UnifiedSelect>
                                      </div>
                                    )}
                                    <div className="rpt-field">
                                      <label className="rpt-label">Year Level *</label>
                                      <UnifiedSelect
                                        className="rpt-select"
                                        value={v.year_level}
                                        disabled={!v.department}
                                        onChange={(e) => updateVictim(v.id, "year_level", e.target.value)}
                                      >
                                        <option value="">Select level</option>
                                        {(YEAR_LEVEL_MAP[v.department] || []).map((yr) => (
                                          <option key={yr} value={yr}>
                                            {yr}
                                          </option>
                                        ))}
                                      </UnifiedSelect>
                                    </div>
                                    <div className="rpt-field">
                                      <label className="rpt-label">Section *</label>
                                      <input
                                        className="rpt-input"
                                        value={v.section}
                                        onChange={(e) => updateVictim(v.id, "section", e.target.value)}
                                      />
                                    </div>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {step === 2 && (
                    <>
                      {/* Respondents */}
                      <div className="rpt-form-section">
                        <div className="rpt-form-section-head">
                          <h3 className="rpt-form-section-title">
                            <Users size={15} color="#047857" aria-hidden="true" />
                            Respondent(s) / Reported Party
                          </h3>
                          <button type="button" className="rpt-btn rpt-btn-secondary rpt-btn-sm" onClick={addRespondent}>
                            <Plus size={14} aria-hidden="true" />
                            Add Respondent
                          </button>
                        </div>
                        <div className="rpt-form-section-body">
                          {step1.respondents.map((r, idx) => (
                            <div key={r.id} className="rpt-repeater-card">
                              <div className="rpt-repeater-head">
                                <span className="rpt-repeater-title">Respondent #{idx + 1}</span>
                                {step1.respondents.length > 1 && (
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-danger rpt-btn-sm"
                                    onClick={() => removeRespondent(r.id)}
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                              <div className="rpt-form-grid">
                                <div className="rpt-field">
                                  <label className="rpt-label">
                                    Full Name <span className="rpt-req">*</span>
                                  </label>
                                  <StudentNameInput
                                    value={r.name}
                                    students={students}
                                    onChange={(val) => updateRespondent(r.id, "name", val)}
                                    onSelect={(s) => fillRespondent(r.id, s)}
                                  />
                                </div>
                                <div className="rpt-field">
                                  <label className="rpt-label">{getStudentIdFieldLabel(r.department || fixedDepartment)}</label>
                                  <input
                                    className="rpt-input"
                                    inputMode={isDepEdDepartment(r.department || fixedDepartment) ? "numeric" : "text"}
                                    maxLength={getStudentIdMaxLength(r.department || fixedDepartment)}
                                    placeholder={`Auto-fill or ${getStudentIdPlaceholder(r.department || fixedDepartment)}`}
                                    value={r.student_number}
                                    onChange={(e) => selectRespondentByNumber(r.id, e.target.value)}
                                  />
                                </div>
                                <div className="rpt-field">
                                  <label className="rpt-label">Gender</label>
                                  <UnifiedSelect
                                    className="rpt-select"
                                    value={r.gender}
                                    onChange={(e) => updateRespondent(r.id, "gender", e.target.value)}
                                  >
                                    <option value="">Select gender</option>
                                    <option value="Male">Male</option>
                                    <option value="Female">Female</option>
                                  </UnifiedSelect>
                                </div>
                                <div className="rpt-field">
                                  <label className="rpt-label">Department</label>
                                  <UnifiedSelect
                                    className="rpt-select"
                                    value={r.department}
                                    disabled={!isSuperAdmin}
                                    onChange={(e) => updateRespondent(r.id, "department", e.target.value)}
                                  >
                                    {isSuperAdmin && <option value="">Select department</option>}
                                    {DEPARTMENT_OPTIONS.map((d) => (
                                      <option key={d} value={d}>
                                        {d}
                                      </option>
                                    ))}
                                  </UnifiedSelect>
                                </div>
                                {isSeniorHighDepartment(fixedDepartment || r.department) && (
                                  <div className="rpt-field">
                                    <label className="rpt-label">SHS Strand</label>
                                    <UnifiedSelect
                                      className="rpt-select"
                                      value={r.strand}
                                      onChange={(e) => updateRespondent(r.id, "strand", e.target.value)}
                                    >
                                      <option value="">Select strand</option>
                                      {SHS_STRAND_OPTIONS.map((opt) => (
                                        <option key={opt.code} value={opt.code}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </UnifiedSelect>
                                  </div>
                                )}
                                <div className="rpt-field">
                                  <label className="rpt-label">Year Level</label>
                                  <UnifiedSelect
                                    className="rpt-select"
                                    value={r.year_level}
                                    disabled={!r.department}
                                    onChange={(e) => updateRespondent(r.id, "year_level", e.target.value)}
                                  >
                                    <option value="">Select level</option>
                                    {(YEAR_LEVEL_MAP[r.department] || []).map((yr) => (
                                      <option key={yr} value={yr}>
                                        {yr}
                                      </option>
                                    ))}
                                  </UnifiedSelect>
                                </div>
                                <div className="rpt-field">
                                  <label className="rpt-label">Section</label>
                                  <input
                                    className="rpt-input"
                                    placeholder="e.g. Rizal"
                                    value={r.section}
                                    onChange={(e) => updateRespondent(r.id, "section", e.target.value)}
                                  />
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Witnesses */}
                      <div className="rpt-form-section">
                        <div className="rpt-form-section-head">
                          <h3 className="rpt-form-section-title">
                            <Users size={15} color="#047857" aria-hidden="true" />
                            Witnesses (Optional)
                          </h3>
                          <button type="button" className="rpt-btn rpt-btn-secondary rpt-btn-sm" onClick={addWitness}>
                            <Plus size={14} aria-hidden="true" />
                            Add Witness
                          </button>
                        </div>
                        <div className="rpt-form-section-body">
                          {step1.witnesses.length === 0 && (
                            <p className="rpt-hint" style={{ margin: 0 }}>
                              No witnesses added yet. Click &ldquo;Add Witness&rdquo; if anyone observed the incident.
                            </p>
                          )}
                          {step1.witnesses.map((w, idx) => (
                            <div key={w.id} className="rpt-repeater-card">
                              <div className="rpt-repeater-head">
                                <span className="rpt-repeater-title">Witness #{idx + 1}</span>
                                <button
                                  type="button"
                                  className="rpt-btn rpt-btn-danger rpt-btn-sm"
                                  onClick={() => removeWitness(w.id)}
                                >
                                  Remove
                                </button>
                              </div>
                              <div className="rpt-form-grid">
                                <div className="rpt-field">
                                  <label className="rpt-label">Role</label>
                                  <UnifiedSelect
                                    className="rpt-select"
                                    value={w.witness_role}
                                    onChange={(e) => updateWitness(w.id, "witness_role", e.target.value)}
                                  >
                                    <option value="">Select role</option>
                                    {WITNESS_ROLES.map((r) => (
                                      <option key={r} value={r}>
                                        {r}
                                      </option>
                                    ))}
                                  </UnifiedSelect>
                                </div>
                                <div className="rpt-field">
                                  <label className="rpt-label">Department</label>
                                  <UnifiedSelect
                                    className="rpt-select"
                                    value={w.department}
                                    onChange={(e) => updateWitness(w.id, "department", e.target.value)}
                                  >
                                    <option value="">Select department</option>
                                    {DEPARTMENT_OPTIONS.map((d) => (
                                      <option key={d} value={d}>
                                        {d}
                                      </option>
                                    ))}
                                  </UnifiedSelect>
                                </div>
                                <div className="rpt-field">
                                  <label className="rpt-label">Full Name</label>
                                  <StudentNameInput
                                    value={w.name}
                                    students={students}
                                    onChange={(val) => updateWitness(w.id, "name", val)}
                                    onSelect={(s) => fillWitness(w.id, s)}
                                  />
                                </div>
                                <div className="rpt-field">
                                  <label className="rpt-label">Contact / Section</label>
                                  <input
                                    className="rpt-input"
                                    placeholder="09XXXXXXXXX or section"
                                    maxLength={isPhoneMode(w.contact) ? 11 : WITNESS_CONTACT_MAX}
                                    value={w.contact}
                                    onChange={(e) =>
                                      updateWitness(w.id, "contact", sanitizeWitnessContact(e.target.value))
                                    }
                                  />
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {step === 3 && (
                    <>
                      {/* Stage 3: Incident Details & Narrative */}
                      <div className="rpt-form-section">
                        <div className="rpt-form-section-head">
                          <h3 className="rpt-form-section-title">
                            <AlertCircle size={15} color="#047857" aria-hidden="true" />
                            Incident Details &amp; Category
                          </h3>
                        </div>
                        <div className="rpt-form-section-body">
                          <div className="rpt-form-grid-3">
                            <div className="rpt-field">
                              <label className="rpt-label">
                                Date of Incident <span className="rpt-req">*</span>
                              </label>
                              <UnifiedDatePicker
                                value={step2.dateOfIncident}
                                onChange={(e) =>
                                  setStep2((prev) => ({ ...prev, dateOfIncident: e.target.value }))
                                }
                              />
                            </div>
                            <div className="rpt-field">
                              <label className="rpt-label">
                                Time of Incident <span className="rpt-req">*</span>
                              </label>
                              <UnifiedTimePicker
                                value={step2.timeOfIncident}
                                onChange={(e) =>
                                  setStep2((prev) => ({ ...prev, timeOfIncident: e.target.value }))
                                }
                              />
                            </div>
                            <div className="rpt-field">
                              <label className="rpt-label">
                                Location <span className="rpt-req">*</span>
                              </label>
                              <input
                                className="rpt-input"
                                placeholder="e.g. Main Building, 2F"
                                value={step2.location}
                                onChange={(e) =>
                                  setStep2((prev) => ({ ...prev, location: e.target.value }))
                                }
                              />
                            </div>
                          </div>

                          <div className="rpt-field">
                            <label className="rpt-label">
                              Nature of Complaint <span className="rpt-req">*</span>
                            </label>
                            <NatureOfComplaintSelector
                              mode="multiple"
                              commonTitles={commonNatureOptions}
                              otherRules={otherNatureRules}
                              resolveOffenseTheme={resolveOffenseTheme}
                              selectedValues={step2.natureComplaint}
                              onToggleValue={toggleNature}
                              otherCustomValue={step2.natureOther}
                              onOtherCustomChange={(next) =>
                                setStep2((prev) => ({ ...prev, natureOther: next }))
                              }
                            />
                          </div>

                          <div className="rpt-field">
                            <label className="rpt-label">
                              Incident Narrative <span className="rpt-req">*</span>
                            </label>
                            <textarea
                              className="rpt-textarea"
                              placeholder="Provide a clear chronological description of what occurred..."
                              value={step2.narration}
                              onChange={(e) =>
                                setStep2((prev) => ({ ...prev, narration: e.target.value }))
                              }
                            />
                          </div>

                          <div className="rpt-field">
                            <label className="rpt-label">Additional Remarks / Request (Optional)</label>
                            <textarea
                              className="rpt-textarea"
                              style={{ minHeight: 74 }}
                              placeholder="Any supplementary notes or immediate safety requests..."
                              value={step2.additionalRemarks}
                              onChange={(e) =>
                                setStep2((prev) => ({ ...prev, additionalRemarks: e.target.value }))
                              }
                            />
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {step === 4 && (
                    <>
                      {/* Stage 4: Evidence Upload + P2P Phone Transfer & Certification */}
                      <div className="rpt-form-section">
                        <div className="rpt-form-section-head">
                          <h3 className="rpt-form-section-title">
                            <Upload size={15} color="#047857" aria-hidden="true" />
                            Supporting Digital Evidence ({step2.evidenceFiles.length}/{MAX_EVIDENCE_FILES})
                          </h3>
                        </div>
                        <div className="rpt-form-section-body">
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 12,
                              padding: "10px 14px",
                              borderRadius: 7,
                              border: "1px solid #d3e4d9",
                              background: "#f8fbf9",
                              flexWrap: "wrap",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                              <Smartphone size={18} color="#047857" aria-hidden="true" />
                              <div>
                                <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                                  Wireless Local Wi-Fi Transfer
                                </div>
                                <div style={{ fontSize: 12, color: "#475569", display: "flex", gap: 10, alignItems: "center" }}>
                                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                    <Wifi size={12} color="#047857" /> Encrypted LAN link
                                  </span>
                                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                    <ShieldCheck size={12} color="#047857" /> SHA-256 verified
                                  </span>
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              className="rpt-btn rpt-btn-primary rpt-btn-sm"
                              onClick={() => setPhoneModalOpen(true)}
                            >
                              <QrCode size={14} aria-hidden="true" />
                              Open Phone QR
                            </button>
                          </div>

                          <label
                            className={`rpt-dropzone ${dragOver ? "is-drag" : ""}`}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOver(true);
                            }}
                            onDragLeave={() => setDragOver(false)}
                            onDrop={(e) => handleDrop(e as unknown as DragEvent<HTMLDivElement>)}
                          >
                            <input
                              type="file"
                              hidden
                              multiple
                              accept={ACCEPTED_TYPES}
                              onChange={(e) => {
                                if (e.target.files) appendFiles(e.target.files);
                              }}
                            />
                            <Upload size={22} color="#047857" strokeWidth={1.75} aria-hidden="true" />
                            <strong style={{ fontSize: 13, color: "#0f172a" }}>
                              Drop evidence files here or click to browse
                            </strong>
                            <span style={{ fontSize: 12, color: "#64748b" }}>
                              Accepted formats: JPG, PNG, MP4, PDF (max {MAX_FILE_MB} MB per file)
                            </span>
                          </label>

                          {step2.evidenceFiles.length > 0 && (
                            <div className="rpt-file-list">
                              {step2.evidenceFiles.map((file, idx) => (
                                <div key={`${file.name}-${idx}`} className="rpt-file-item">
                                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                                    {file.type.startsWith("video") ? (
                                      <Film size={15} color="#047857" />
                                    ) : file.type === "application/pdf" ? (
                                      <FileText size={15} color="#047857" />
                                    ) : (
                                      <ImageIcon size={15} color="#047857" />
                                    )}
                                    <span
                                      style={{
                                        fontWeight: 600,
                                        color: "#0f172a",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      {file.name}
                                    </span>
                                    <span style={{ fontSize: 11.5, color: "#64748b" }}>
                                      ({formatBytes(file.size)})
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                                    onClick={() =>
                                      setStep2((prev) => ({
                                        ...prev,
                                        evidenceFiles: prev.evidenceFiles.filter((_, i) => i !== idx),
                                      }))
                                    }
                                  >
                                    <Trash2 size={14} color="#be123c" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}

                          <label
                            className={`rpt-check-card ${step2.certified ? "is-checked" : ""}`}
                            style={{ padding: "12px 14px" }}
                          >
                            <input
                              type="checkbox"
                              checked={step2.certified}
                              onChange={(e) =>
                                setStep2((prev) => ({ ...prev, certified: e.target.checked }))
                              }
                            />
                            <span style={{ fontSize: 12.5, lineHeight: 1.45 }}>
                              I certify that the information and evidence submitted are accurate to the best of my knowledge.
                            </span>
                          </label>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <div className="rpt-wizard-footer">
                  <button
                    type="button"
                    className="rpt-btn rpt-btn-secondary"
                    onClick={() => {
                      setStep1(emptyStep1());
                      setStep2(emptyStep2());
                      goToStep(1);
                    }}
                  >
                    Reset Form
                  </button>

                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    {step > 1 && (
                      <button
                        type="button"
                        className="rpt-btn rpt-btn-secondary"
                        onClick={() => goToStep((step - 1) as ComplaintStage)}
                      >
                        <ChevronLeft size={15} aria-hidden="true" />
                        Previous Stage
                      </button>
                    )}

                    {step < 4 ? (
                      <button
                        type="button"
                        className="rpt-btn rpt-btn-primary"
                        onClick={() => goToStep((step + 1) as ComplaintStage)}
                      >
                        Next: {stages[step].label}
                        <ChevronRight size={15} aria-hidden="true" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="rpt-btn rpt-btn-primary"
                        disabled={isSubmitting}
                        onClick={() => void handleSubmitComplaint()}
                      >
                        {isSubmitting ? "Submitting..." : "Submit Complaint"}
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* Secondary 30% Live Readiness Telemetry */}
              <aside className="rpt-rail" aria-label="Complaint filing checklist">
                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <CheckCircle2 size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Filing Readiness</h2>
                    </div>
                    <span className="rpt-panel-meta">
                      {checklist.filter((c) => c.done).length}/{checklist.length}
                    </span>
                  </div>
                  <div className="rpt-checklist">
                    {checklist.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        className={`rpt-check-item ${item.done ? "is-done" : ""}`}
                        onClick={() => goToStep(item.stage)}
                        title={`Go to Stage ${item.stage}`}
                      >
                        <span>{item.label}</span>
                        {item.done ? (
                          <CheckCircle2 size={15} color="#15803d" aria-hidden="true" />
                        ) : (
                          <span style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>
                            Stage {item.stage}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <Layers size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Complaint Summary</h2>
                    </div>
                  </div>
                  <div className="rpt-stat-list">
                    <div className="rpt-stat-row">
                      <span className="rpt-stat-label">Affected Parties</span>
                      <span className="rpt-stat-val">
                        {step1.isAffected ? 1 : step1.victims.length}
                      </span>
                    </div>
                    <div className="rpt-stat-row">
                      <span className="rpt-stat-label">Respondents</span>
                      <span className="rpt-stat-val">{step1.respondents.length}</span>
                    </div>
                    <div className="rpt-stat-row">
                      <span className="rpt-stat-label">Witnesses</span>
                      <span className="rpt-stat-val">{step1.witnesses.length}</span>
                    </div>
                    <div className="rpt-stat-row">
                      <span className="rpt-stat-label">Evidence Files</span>
                      <span className="rpt-stat-val">
                        {step2.evidenceFiles.length} ({formatBytes(totalEvidenceBytes)})
                      </span>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </main>
      </div>

      <EvidencePhoneUploadModal
        isOpen={phoneModalOpen}
        onClose={() => setPhoneModalOpen(false)}
        onEvidencesAttached={handlePhoneEvidencesAttached}
        maxFiles={MAX_EVIDENCE_FILES}
        existingCount={step2.evidenceFiles.length}
      />

      <StudentDatabaseImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        defaultDepartment={fixedDepartment || step1.department}
        onImportSuccess={(summary) => {
          setStudentRefreshTick((t) => t + 1);
          setStatusMessage({
            type: "success",
            title: "Student Database Synced",
            message: `Successfully imported ${summary.insertedCount} new student(s) and updated ${summary.updatedCount} existing record(s). Clicking any student name or typing their ID will now auto-fill their existing profile information.`,
          });
        }}
      />

      <UnifiedModal
        open={Boolean(statusMessage)}
        onClose={() => setStatusMessage(null)}
        size="sm"
        tone={
          statusMessage?.type === "error"
            ? "danger"
            : statusMessage?.type === "warning"
              ? "warning"
              : "emerald"
        }
        eyebrow={
          statusMessage?.type === "error"
            ? "Filing Blocked"
            : statusMessage?.type === "warning"
              ? "Attention Required"
              : "Complaint Intake"
        }
        title={statusMessage?.title || ""}
        icon={
          statusMessage?.type === "success" ? (
            <CheckCircle2 size={18} strokeWidth={2} />
          ) : statusMessage?.type === "warning" ? (
            <AlertTriangle size={18} strokeWidth={2} />
          ) : (
            <AlertCircle size={18} strokeWidth={2} />
          )
        }
        footer={
          <button
            type="button"
            className={`svms-popup-btn ${statusMessage?.type === "error"
              ? "svms-popup-btn--danger"
              : statusMessage?.type === "warning"
                ? "svms-popup-btn--warning"
                : "svms-popup-btn--primary"
              }`}
            onClick={() => setStatusMessage(null)}
          >
            OK
          </button>
        }
      >
        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: "#334155" }}>
          {statusMessage?.message}
        </p>
      </UnifiedModal>
    </div>
  );
}
