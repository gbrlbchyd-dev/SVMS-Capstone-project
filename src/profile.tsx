import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import marcellinoLogo from "./marcellino.png";
import alaminosLogo from "./alaminos.png";

/* -------------------------------------------------------------------------
   DATA ARCHITECTURE & INTERFACES
   ------------------------------------------------------------------------- */
interface StudentDbRecord {
  student_id: number;
  student_number: string;
  full_name: string;
  gender: string;
  department: string;
  year_level: string;
  section: string;
  created_at: string;
}

const formatStudentName = (student: StudentDbRecord | null) => {
  if (!student?.full_name) return "Student Profile";

  const gender = student.gender?.trim().toLowerCase();
  const title = gender === "male" || gender === "m" ? "Mr." :
    gender === "female" || gender === "f" ? "Ms." : "";

  return title ? `${title} ${student.full_name}` : student.full_name;
};

/** These three mirror the shapes the Complaint Form actually submits
 *  (see ComplaintForm.tsx's `payload.victims` / `.respondents` / `.witnesses`). */
interface VictimRecord {
  name: string;
  student_number: string;
  department: string;
  year_level: string;
  section: string;
  contact_number: string;
}

interface RespondentRecord {
  name: string;
  gender: string;
  year_level: string;
  section: string;
  department: string;
  investigation_status: string;
  hearing_dates: string[];
}

interface WitnessRecord {
  name: string;
  contact: string;
  witness_role?: string;
}

/** Matches the payload shape POSTed by ComplaintForm.tsx to /api/complaints.
 *  TODO: confirm these field names against what /api/students/:id/details
 *  actually returns — rename here if the backend uses different keys. */
interface ComplaintDbRecord {
  complaint_id: number;
  is_affected_person: boolean;
  complainant_name: string;
  complainant_student_number?: string;
  complainant_gender?: string;
  complain_student_number?: string;
  complain_gender?: string;
  complain_department?: string;
  relationship?: string;
  complainant_student_number?: string;
  complainant_gender?: string;
  complainant_year_level: string;
  complainant_relationship?: string;
  complainant_contact: string;
  complainant_email: string;
  complainant_section: string;
  complainant_department: string;
  victims: VictimRecord[];
  victim_names: string;
  respondents: RespondentRecord[];
  respondent_names: string;
  witnesses: WitnessRecord[];
  witness_names: string;
  witness_details: string;
  assigned_officer: string;
  assigned_officer_department: string;
  incident_date: string;
  incident_time: string;
  incident_location: string;
  complaint_category: string;
  incident_narrative: string;
  complainant_remarks: string;
  evidence_file: string;
  status: string;
  date_filed: string;
}

/** Respondent info as completed during the Investigation (student number +
 *  contact number get filled in there, on top of what the complaint had). */
interface InvestigationRespondentRecord {
  name: string;
  gender: string;
  year_level: string;
  section: string;
  department: string;
  student_number: string;
  contact_number: string;
}

interface InvestigationPersonNotified {
  name: string;
  role: string;
}

interface InvestigationEvidenceFile {
  name: string;
  size: number;
  type: string;
}

/** Matches InvestigationReport.tsx's FormData shape (snake_case, as the API
 *  would presumably store/return it). TODO: confirm against whatever
 *  /api/students/:id/details actually returns for investigations — rename
 *  here if the backend uses different keys. */
interface InvestigationDbRecord {
  investigation_id: number;
  complaint_id: number;
  case_reference_no: string;
  current_status: string;
  hearing1_date: string;
  hearing1_time: string;
  hearing1_venue: string;
  hearing2_date: string;
  hearing2_time: string;
  hearing2_venue: string;
  has_second_hearing: boolean;
  respondents: InvestigationRespondentRecord[];
  persons_notified: InvestigationPersonNotified[];
  respondent_statement: string;
  complainant_statement: string;
  evidence_summary: string;
  evidence_files: InvestigationEvidenceFile[];
  recommended_action: string;
  action_details: string;
  officer_remarks: string;
  certified: boolean;
  date_filed: string;
}

/** Display-side shape for the Complaint panel — keeps the full lists
 *  (victims / respondents / witnesses) instead of collapsing them to
 *  a single name each. */
interface ComplaintData {
  affectedCount: number;
  complainantName: string;
  complainantStudentNumber: string;
  complainantGender: string;
  complainantYearLevel: string;
  complainantRole: string;
  complainantContact: string;
  complainantEmail: string;
  complainantSection: string;
  complainantDepartment: string;
  victims: VictimRecord[];
  respondents: RespondentRecord[];
  witnesses: WitnessRecord[];
  assignedOfficer: string;
  assignedOfficerDepartment: string;
  dateInc: string;
  timeInc: string;
  location: string;
  nature: string;
  narration: string;
  remarks: string;
  evidence: string;
}

interface HearingData {
  date: string;
  time: string;
  venue: string;
}

interface InvestigationData {
  caseRef: string;
  filed: string;
  officerAssigned: string;
  currentStatus: string;
  h1: HearingData | null;
  h2: HearingData | null;
  respondents: InvestigationRespondentRecord[];
  complainant: string;
  charge: string;
  personsNotified: InvestigationPersonNotified[];
  respStatement: string;
  compStatement: string;
  evidence: string;
  evidenceFiles: InvestigationEvidenceFile[];
  action: string;
  actionDetail: string;
  remarks: string;
  certified: boolean;
}

interface ViolationRecord {
  attempt: string;
  violation: string;
  sanction: string;
  status: "Pending" | "Resolved";
  complaint: ComplaintData;
  inv: InvestigationData;
}

/* -------------------------------------------------------------------------
   HELPER SUB-COMPONENTS FOR SYSTEM READABILITY
   ------------------------------------------------------------------------- */
const PanelSection = ({
  label,
  value,
  bold,
  full,
}: {
  label: string;
  value?: string;
  bold?: boolean;
  full?: boolean;
}) => (
  <div className={`vp-panel-section ${full ? "full" : ""}`}>
    <div className="vp-panel-label">{label}</div>
    <div className={`vp-panel-value ${bold ? "bold" : ""}`}>
      {value || "—"}
    </div>
  </div>
);

const SectionHeader = ({ title }: { title: string }) => (
  <div className="vp-panel-section-header full">
    <span className="vp-section-tag">{title}</span>
  </div>
);

const ComplaintPanel = ({ c }: { c: ComplaintData }) => (
  <div className="vp-data-panel">
    <div className="vp-panel-grid">
      <SectionHeader title="Complainant information" />
      <PanelSection label="Full name" value={c.complainantName} bold />
      <PanelSection label="Student number" value={c.complainantStudentNumber} />
      <PanelSection label="Gender" value={c.complainantGender} />
      <PanelSection label="Contact number" value={c.complainantContact} />
      <PanelSection label="Email address" value={c.complainantEmail} />
      <PanelSection label="Year Level" value={c.complainantYearLevel} />
      <PanelSection label="Section" value={c.complainantSection} />
      <PanelSection label="Department" value={c.complainantDepartment} />
      <PanelSection label="Relationship" value={c.complainantRole} full />

      <SectionHeader title={`Victim(s) / affected person(s) — ${c.victims.length}`} />
      <div className="vp-panel-section full">
        {c.victims.length === 0 ? (
          <span className="vp-muted">None recorded</span>
        ) : (
          <div className="vp-entry-list">
            {c.victims.map((v, i) => (
              <div key={i} className="vp-entry-card">
                <div className="vp-entry-header">Victim #{i + 1}</div>
                <div className="vp-entry-grid">
                  <span><strong>{v.name || "—"}</strong></span>
                  <span>{v.student_number || "—"}</span>
                  <span>{v.department || "—"}</span>
                  <span>{v.year_level || "—"}</span>
                  <span>{v.section || "—"}</span>
                  <span>{v.contact_number || "—"}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <SectionHeader title={`Witnesses — ${c.witnesses.length}`} />
      <div className="vp-panel-section full">
        {c.witnesses.length === 0 ? (
          <span className="vp-muted">None recorded</span>
        ) : (
          <div className="vp-chip-row">
            {c.witnesses.map((w, i) => (
              <span key={i} className="vp-badge person">
                {w.name}
                {w.witness_role ? ` · ${w.witness_role}` : ""}
                {w.contact ? ` · ${w.contact}` : ""}
              </span>
            ))}
          </div>
        )}
      </div>

      <SectionHeader title="Assigned officer / handler (for office use)" />
      <PanelSection label="Officer name" value={c.assignedOfficer} bold />
      <PanelSection label="Officer department" value={c.assignedOfficerDepartment} full />

      <SectionHeader title="Incident details" />
      <PanelSection label="Date of incident" value={c.dateInc} />
      <PanelSection label="Time of incident" value={c.timeInc} />
      <PanelSection label="Location / place" value={c.location} />
      <PanelSection label="Nature of complaint" value={c.nature} />
      <PanelSection label="Detailed narration of incident" value={c.narration} full />
      <PanelSection label="Supporting evidence (optional)" value={c.evidence} />
      <PanelSection label="Additional remarks / request" value={c.remarks} full />
    </div>
  </div>
);

const InvestigationPanel = ({ inv }: { inv: InvestigationData }) => {
  return (
    <div className="vp-data-panel">
      <div className="vp-panel-grid">
        <SectionHeader title={`Persons Involved / Notified — ${inv.personsNotified.length}`} />
        <div className="vp-panel-section full">
          {inv.personsNotified.length === 0 ? (
            <span className="vp-muted">None recorded</span>
          ) : (
            <div className="vp-entry-list">
              {inv.personsNotified.map((p, i) => (
                <div key={i} className="vp-entry-card">
                  <div className="vp-entry-grid">
                    <span><strong>{p.name || "—"}</strong></span>
                    <span>{p.role || "—"}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <SectionHeader title="Investigation Findings" />
        <PanelSection
          label="Summary of Respondent's Statement"
          value={inv.respStatement}
          full
        />
        <PanelSection
          label="Summary of Complainant's Statement"
          value={inv.compStatement}
          full
        />
        <div className="vp-panel-section full">
          <div className="vp-panel-label">Upload Evidence — Picture or Video</div>
          {inv.evidenceFiles.length > 0 ? (
            <div className="vp-chip-row">
              {inv.evidenceFiles.map((f, i) => (
                <span key={i} className="vp-badge person">
                  {f.name}
                </span>
              ))}
            </div>
          ) : (
            <span className="vp-muted">No files uploaded</span>
          )}
        </div>
        <PanelSection
          label="Summary of Evidence & Witness Accounts"
          value={inv.evidence}
          full
        />

        <div className="vp-panel-section">
          <div className="vp-panel-label">Current Status</div>
          <span className="vp-badge info">{inv.currentStatus}</span>
        </div>
        <div className="vp-panel-section">
          <div className="vp-panel-label">Sanction</div>
          <span className="vp-badge action">{inv.action}</span>
        </div>
        <PanelSection
          label="Action Matrix Details & Implementation Schedule"
          value={inv.actionDetail}
          full
        />
        <PanelSection label="Concluding Case Notes" value={inv.remarks} full />
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------
   PRIMARY PROFILE ELEMENT CONTAINER WITH MOST-LEFT SIDEBAR & ACTIONS
   ------------------------------------------------------------------------- */
export default function ViolationProfile() {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [activePanels, setActivePanels] = useState<{
    [key: number]: "complaint" | "investigation" | null;
  }>({});
  const [student, setStudent] = useState<StudentDbRecord | null>(null);
  const [violations, setViolations] = useState<any[]>([]);
  const [complaints, setComplaints] = useState<ComplaintDbRecord[]>([]);
  const [investigations, setInvestigations] = useState<InvestigationDbRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const navigate = useNavigate();
  const params = useParams();

  useEffect(() => {
    const studentIdFromParams = params.studentId
      ? parseInt(params.studentId, 10)
      : undefined;

    if (!studentIdFromParams) {
      setFetchError("Unable to load profile: missing student ID.");
      setLoading(false);
      return;
    }

    const fetchProfile = async () => {
      try {
        setLoading(true);
        const response = await fetch(
          `/api/students/${studentIdFromParams}/details`,
        );
        if (!response.ok) {
          const errorBody = await response.json().catch(() => ({}));
          throw new Error(
            errorBody.error || `Failed to load profile (${response.status})`,
          );
        }
        const data = await response.json();
        setStudent(data.student ?? null);
        setViolations(data.violations || []);
        setComplaints(data.complaints || []);
        setInvestigations(data.investigations || []);
        setFetchError(null);
      } catch (error) {
        setFetchError(
          (error as Error).message || "Failed to load student profile.",
        );
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, [params.studentId]);

  const convertToDisplayViolations = (
    dbViolations: any[],
    complaintRecords: ComplaintDbRecord[],
    investigationRecords: InvestigationDbRecord[],
  ): ViolationRecord[] =>
    dbViolations.map((v, index) => {
      const complaintRecord =
        complaintRecords[index] || complaintRecords[0] || null;
      const investigationRecord =
        investigationRecords[index] || investigationRecords[0] || null;

      // Fallback respondent list: if the complaint record has none, at least
      // show the current student's profile as the (sole) respondent so the
      // panel isn't empty for older/incomplete records.
      const fallbackRespondents: RespondentRecord[] = student
        ? [
            {
              name: student.full_name,
              gender: student.gender,
              year_level: student.year_level,
              section: student.section,
              department: student.department,
              investigation_status:
                v.status === "Open" || v.status === "Pending" ? "Under Investigation" : "Resolved",
              hearing_dates: [],
            },
          ]
        : [];

      const complaint: ComplaintData = {
        affectedCount: Number(complaintRecord?.is_affected_person || 0),
        complainantName: complaintRecord?.complainant_name || "—",
        complainantStudentNumber:
          complaintRecord?.complainant_student_number ||
          complaintRecord?.complain_student_number ||
          complaintRecord?.complainant_student_number ||
          "—",
        complainantGender:
          complaintRecord?.complainant_gender ||
          complaintRecord?.complain_gender ||
          complaintRecord?.complainant_gender ||
          "—",
        complainantYearLevel: complaintRecord?.complainant_year_level || "—",
        complainantRole:
          complaintRecord?.relationship ||
          complaintRecord?.complainant_relationship ||
          complaintRecord?.complainant_role ||
          "—",
        complainantContact: complaintRecord?.complainant_contact || "—",
        complainantEmail: complaintRecord?.complainant_email || "—",
        complainantSection: complaintRecord?.complainant_section || "—",
        complainantDepartment:
          complaintRecord?.complain_department ||
          complaintRecord?.complainant_department ||
          student?.department ||
          "—",
        victims: complaintRecord?.victims && complaintRecord.victims.length > 0
          ? complaintRecord.victims
          : [],
        respondents:
          complaintRecord?.respondents && complaintRecord.respondents.length > 0
            ? complaintRecord.respondents
            : fallbackRespondents,
        witnesses: complaintRecord?.witnesses || [],
        assignedOfficer: complaintRecord?.assigned_officer || "—",
        assignedOfficerDepartment: complaintRecord?.assigned_officer_department || "—",
        dateInc:
          complaintRecord?.incident_date ||
          v.date_incident ||
          v.dateOfIncident ||
          "—",
        timeInc: complaintRecord?.incident_time || "—",
        location: complaintRecord?.incident_location || v.place_incident || "—",
        nature:
          complaintRecord?.complaint_category ||
          v.violation_type ||
          v.violation ||
          "—",
        narration:
          complaintRecord?.incident_narrative ||
          "Violation recorded in the system",
        remarks: complaintRecord?.complainant_remarks || "—",
        evidence: complaintRecord?.evidence_file || v.evidence || "—",
      };

      const hearing1 = investigationRecord?.hearing1_date ||
        investigationRecord?.hearing1_time ||
        investigationRecord?.hearing1_venue
        ? {
            date: investigationRecord?.hearing1_date || "—",
            time: investigationRecord?.hearing1_time || "—",
            venue: investigationRecord?.hearing1_venue || "—",
          }
        : null;

      const hearing2 = investigationRecord?.hearing2_date ||
        investigationRecord?.hearing2_time ||
        investigationRecord?.hearing2_venue
        ? {
            date: investigationRecord?.hearing2_date || "—",
            time: investigationRecord?.hearing2_time || "—",
            venue: investigationRecord?.hearing2_venue || "—",
          }
        : null;

      // Investigation respondents (with student number / contact filled in during
      // the investigation) — fall back to the complaint's respondent list if the
      // investigation hasn't recorded its own yet.
      const investigationRespondents: InvestigationRespondentRecord[] =
        investigationRecord?.respondents && investigationRecord.respondents.length > 0
          ? investigationRecord.respondents
          : complaint.respondents.map((r) => ({
              name: r.name,
              gender: r.gender,
              year_level: r.year_level,
              section: r.section,
              department: r.department,
              student_number: "",
              contact_number: "",
            }));

      const inv: InvestigationData = {
        caseRef:
          investigationRecord?.case_reference_no ||
          `CASE-2025-${String(v.violation_id || v.id || index + 1).padStart(
            4,
            "0",
          )}`,
        filed:
          complaintRecord?.date_filed ||
          complaintRecord?.incident_date ||
          v.date_incident ||
          v.dateOfIncident ||
          "—",
        officerAssigned: complaintRecord?.assigned_officer || complaint.complainantName || "System",
        currentStatus:
          investigationRecord?.current_status ||
          (v.status === "Open" || v.status === "Pending"
            ? "Under Investigation"
            : "Resolved"),
        h1: hearing1,
        h2: hearing2,
        respondents: investigationRespondents,
        complainant: complaint.complainantName,
        charge:
          investigationRecord?.recommended_action ||
          complaintRecord?.complaint_category ||
          v.violation_type ||
          v.violation ||
          "—",
        personsNotified: investigationRecord?.persons_notified || [],
        respStatement: investigationRecord?.respondent_statement || "—",
        compStatement: investigationRecord?.complainant_statement || "—",
        evidence:
          investigationRecord?.evidence_summary ||
          complaintRecord?.evidence_file ||
          v.evidence ||
          "—",
        evidenceFiles: investigationRecord?.evidence_files || [],
        action:
          investigationRecord?.recommended_action ||
          v.sanction ||
          "—",
        actionDetail: investigationRecord?.action_details || "—",
        remarks: investigationRecord?.officer_remarks || "—",
        certified: investigationRecord?.certified ?? false,
      };

      return {
        attempt: `${index + 1}${
          index === 0 ? "st" : index === 1 ? "nd" : index === 2 ? "rd" : "th"
        }`,
        violation: v.violation_type || v.violation || "—",
        sanction: v.sanction || "—",
        status:
          v.status === "Open" || v.status === "Pending"
            ? "Pending"
            : "Resolved",
        complaint,
        inv,
      };
    });

  const displayViolations = convertToDisplayViolations(
    violations,
    complaints,
    investigations,
  );

  const handleRowClick = (idx: number) => {
    if (openIdx === idx) {
      setOpenIdx(null);
      setActivePanels((prev) => ({ ...prev, [idx]: null }));
    } else {
      setOpenIdx(idx);
    }
  };

  const handlePanelToggle = (
    idx: number,
    type: "complaint" | "investigation",
    e: React.MouseEvent,
  ) => {
    e.stopPropagation();
    setActivePanels((prev) => ({
      ...prev,
      [idx]: prev[idx] === type ? null : type,
    }));
  };

  const handleBackAction = () => {
    navigate(-1);
  };

  if (loading) {
    return (
      <div style={{ padding: "50px", textAlign: "center" }}>
        Loading student profile...
      </div>
    );
  }

  if (fetchError) {
    return (
      <div style={{ padding: "50px", textAlign: "center", color: "red" }}>
        {fetchError}
      </div>
    );
  }

  if (!student) {
    return (
      <div style={{ padding: "50px", textAlign: "center" }}>
        No student data found.
      </div>
    );
  }

  const cssStyles = `
    .vp-wrapper * { box-sizing: border-box; margin: 0; padding: 0; }
    .vp-wrapper { font-family: 'Inter','Segoe UI',system-ui,sans-serif; font-size: 13px; color: #1a1a1a; line-height: 1.5; background: #f4f4f4; padding: 24px 16px; min-height: 100vh; }
    
    .vp-layout-grid { 
      display: grid; 
      grid-template-columns: 100px 1fr 100px; 
      gap: 24px; 
      width: 100%;
      max-width: 1400px;
      margin: 0 auto; 
      align-items: start; 
    }
    
    .vp-sidebar-left { 
      position: sticky; 
      top: 24px; 
      grid-column: 1;
      display: flex; 
      flex-direction: column; 
      justify-content: flex-start;
    }
    
    .vp-main-content {
      grid-column: 2;
      width: 100%;
      max-width: 700px;
      justify-self: center;
    }
    
    .vp-back-btn { 
      display: inline-flex; 
      align-items: center; 
      justify-content: center; 
      gap: 6px; 
      background: #ffffff; 
      border: 1px solid #d4d4d4; 
      padding: 9px 12px; 
      border-radius: 6px; 
      color: #444; 
      font-size: 12px; 
      font-weight: 500; 
      font-family: inherit; 
      cursor: pointer; 
      transition: all 0.1s ease; 
      width: 100%; 
      box-shadow: 0 1px 2px rgba(0,0,0,0.03); 
    }
    .vp-back-btn:hover { background: #f9f9f9; border-color: #b5b5b5; color: #111; }
    
    .vp-card { border: 1px solid #d4d4d4; border-radius: 12px; overflow: hidden; background: #ffffff; width: 100%; box-shadow: 0 1px 3px rgba(0,0,0,0.02); }

    /* ── LETTERHEAD (copied/adapted from the Student Handbook design) ── */
    .vp-letterhead {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 3px double #1a4f2a;
      padding: 16px 22px;
      background: #ffffff;
    }
    .vp-lh-logo { width: 56px; height: 56px; flex-shrink: 0; object-fit: contain; }
    .vp-lh-center { text-align: center; flex: 1; padding: 0 12px; }
    .vp-lh-school { font-size: 16px; font-weight: 700; color: #1a4f2a; font-style: italic; margin: 0; font-family: 'EB Garamond','Times New Roman',serif; }
    .vp-lh-addr { font-size: 11px; color: #555; font-style: italic; margin: 2px 0 0; font-family: 'EB Garamond','Times New Roman',serif; }
    
    .vp-student-info { padding: 20px 22px 22px; border-bottom: 1px solid #e8e8e8; background: linear-gradient(180deg, #fafcfa 0%, #ffffff 100%); }
    .vp-student-name { font-size: 26px; font-weight: 600; color: #111; margin: 0 0 16px; padding-bottom: 12px; border-bottom: 1px solid #eef2ee; }
    .vp-info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 0; position: relative; }
    .vp-info-grid > div:first-child { padding-right: 24px; }
    .vp-info-grid > div:last-child { padding-left: 24px; border-left: 1px solid #e8e8e8; }
    .vp-info-row { display: flex; gap: 6px; font-size: 12px; padding: 4px 0; }
    .vp-info-label { color: #7a8a7a; min-width: 88px; flex-shrink: 0; font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: .4px; padding-top: 1px; }
    .vp-info-value { color: #1a1a1a; font-weight: 500; }
    .vp-section-title { padding: 10px 22px 8px; font-size: 12px; font-weight: 600; color: #080808; border-bottom: 1px solid #e8e8e8; background: #f9f9f9; }
    .vp-table-wrapper { overflow-x: hidden; }
    .vp-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .vp-table thead tr { background: linear-gradient(180deg, #c2c1c1 0%, #a7a4a4 100%); }
    .vp-table th { color: #010101; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: .3px; padding: 8px 6px; text-align: left; white-space: normal; word-break: break-word; line-height: 1.25; }
    .vp-table th:nth-child(1){width:11%}.vp-table th:nth-child(2){width:15%}.vp-table th:nth-child(3){width:15%}.vp-table th:nth-child(4){width:11%}.vp-table th:nth-child(5){width:13%}.vp-table th:nth-child(6){width:12%}.vp-table th:nth-child(7){width:11%}.vp-table th:nth-child(8){width:12%}
    .vp-vio-row { cursor: pointer; border-bottom: 1px solid #f9f3f3; transition: background .13s; }
    .vp-vio-row:hover td { background: #f2f8f2; }
    .vp-vio-row.open td { background: #e8f4e8; border-bottom: none; }
    .vp-vio-row td { padding: 8px 6px; font-size: 11px; color: #1a1a1a; vertical-align: middle; word-break: break-word; }
    .vp-attempt-badge { display: inline-block; background: #2d6a2d; color: #fff; font-size: 11px; font-weight: 600; padding: 2px 9px; border-radius: 20px; }
    .vp-chevron { float: right; color: #2d6a2d; transition: transform .22s ease; display: inline-flex; align-items: center; }
    .vp-chevron.open { transform: rotate(180deg); }
    .vp-status { display: inline-block; font-size: 11px; font-weight: 500; padding: 2px 9px; border-radius: 20px; }
    .vp-status.pending { background: #fff4e0; color: #854f0b; }
    .vp-status.resolved { background: #e1f5ee; color: #0f6e56; }
    .vp-muted { color: #aaa; font-style: italic; }
    .vp-expand-cell { padding: 0 !important; border-bottom: 1px solid #d4d4d4; }
    .vp-choice-bar { display: flex; gap: 12px; padding: 14px 18px; background: #f5f5f5; border-bottom: 1px solid #e8e8e8; }
    .vp-choice-btn { flex: 1; display: flex; align-items: center; gap: 12px; padding: 12px 16px; border: 1px solid #d4d4d4; border-radius: 10px; background: #ffffff; cursor: pointer; font-size: 13px; color: #333; text-align: left; transition: all .15s ease; font-family: inherit; }
    .vp-choice-btn:hover { border-color: #2d6a2d; background: #f2f8f2; color: #2d6a2d; }
    .vp-choice-btn.selected { background: #2d6a2d; border-color: #2d6a2d; color: #fff; }
    .vp-choice-icon { flex-shrink: 0; display: flex; align-items: center; opacity: .85; }
    .vp-choice-text { flex: 1; display: flex; flex-direction: column; gap: 2px; }
    .vp-choice-title { font-weight: 600; font-size: 13px; }
    .vp-choice-sub { font-size: 11px; opacity: .7; font-weight: 400; }
    .vp-choice-arrow { font-size: 14px; opacity: .6; flex-shrink: 0; }
    .vp-data-panel { padding: 16px 18px; background: #fafafa; }
    .vp-panel-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .vp-panel-section { background: #ffffff; border: 1px solid #e8e8e8; border-radius: 8px; padding: 10px 13px; }
    .vp-panel-section.full { grid-column: 1 / -1; }
    .vp-panel-section-header { grid-column: 1 / -1; margin-top: 6px; }
    .vp-section-tag { display: inline-block; font-size: 10px; font-weight: 700; letter-spacing: .6px; text-transform: uppercase; color: #2d6a2d; border-bottom: 2px solid #2d6a2d; padding-bottom: 2px; }
    .vp-panel-label { font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: .5px; color: #888; margin-bottom: 4px; }
    .vp-panel-value { font-size: 12px; color: #1a1a1a; line-height: 1.5; }
    .vp-panel-value.bold { font-weight: 600; }
    .vp-panel-sub { font-size: 11px; color: #999; margin-top: 3px; }
    .vp-hearing-row { display: flex; align-items: center; gap: 8px; font-size: 12px; }
    .vp-chip-row { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
    .vp-badge { display: inline-block; font-size: 11px; font-weight: 500; padding: 2px 9px; border-radius: 20px; }
    .vp-badge.hearing { background: #eaf3de; color: #27500a; }
    .vp-badge.person { background: #eeedfe; color: #3c3489; }
    .vp-badge.action { background: #faece7; color: #712b13; }
    .vp-badge.info { background: #e6f1fb; color: #0c447c; }
    .vp-badge.owner-badge { background: #2d6a2d; color: #fff; }
    .vp-entry-list { display: flex; flex-direction: column; gap: 8px; }
    .vp-entry-card { border: 1px solid #e8e8e8; border-radius: 8px; padding: 10px 13px; background: #fff; }
    .vp-entry-card.owner { border-color: #2d6a2d; background: #f2f8f2; }
    .vp-entry-header { font-size: 11px; font-weight: 700; color: #3d5c28; margin-bottom: 6px; display: flex; align-items: center; gap: 8px; }
    .vp-entry-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 6px; font-size: 12px; color: #1a1a1a; }
    .vp-footer-stats { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid #e8e8e8; }
    .vp-stat-cell { padding: 14px 18px; text-align: center; border-right: 1px solid #e8e8e8; }
    .vp-stat-cell:last-child { border-right: none; }
    .vp-stat-icon { margin-bottom: 4px; display: flex; justify-content: center; }
    .vp-stat-label { font-size: 10px; color: #888; margin-bottom: 2px; }
    .vp-stat-value { font-size: 14px; font-weight: 600; color: #1a1a1a; }
    .vp-confidentiality { padding: 14px 22px; border-top: 1px solid #e8e8e8; background: #f9f9f9; text-align: center; }
    .vp-confidentiality p { font-size: 11px; color: #666; line-height: 1.6; max-width: 640px; margin: 0 auto; }
    .vp-system-notice { padding: 10px 22px; border-top: 1px solid #e8e8e8; text-align: center; }
    .vp-system-notice p { font-size: 10.5px; color: #999; line-height: 1.6; max-width: 600px; margin: 0 auto; }
    .vp-approval { padding: 12px 22px 16px; border-top: 1px solid #e8e8e8; text-align: center; }
    .vp-approval p { font-size: 12px; font-weight: 600; color: #444; }
    
    @media(max-width: 1000px) {
      .vp-layout-grid { grid-template-columns: 90px 1fr; }
    }
    @media(max-width: 800px) {
      .vp-layout-grid { grid-template-columns: 1fr; gap: 14px; }
      .vp-sidebar-left { position: relative; top: 0; grid-column: 1; }
      .vp-main-content { grid-column: 1; }
      .vp-back-btn { width: auto; align-self: start; }
    }
    @media(max-width: 500px) {
      .vp-info-grid, .vp-panel-grid { grid-template-columns: 1fr; }
      .vp-info-grid > div:last-child { padding-left: 0; border-left: none; border-top: 1px solid #e8e8e8; padding-top: 10px; margin-top: 4px; }
      .vp-choice-bar { flex-direction: column; }
      .vp-panel-section.full, .vp-panel-section-header { grid-column: 1; }
      .vp-entry-grid { grid-template-columns: 1fr; }
      .vp-letterhead { padding: 12px 14px; }
      .vp-lh-logo { width: 44px; height: 44px; }
      .vp-lh-school { font-size: 13px; }
    }
  `;

  return (
    <div className="vp-wrapper">
      <style>{cssStyles}</style>

      <div className="vp-layout-grid">
        <aside className="vp-sidebar-left">
          <button className="vp-back-btn" onClick={handleBackAction}>
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="19" y1="12" x2="5" y2="12"></line>
              <polyline points="12 19 5 12 12 5"></polyline>
            </svg>
            Back
          </button>
        </aside>

        <main className="vp-main-content vp-card">
          <div className="vp-letterhead">
            <img
              src={marcellinoLogo}
              alt="Marcelino Fule Memorial College"
              className="vp-lh-logo"
            />
            <div className="vp-lh-center">
              <p className="vp-lh-school">Marcelino Fule Memorial College</p>
              <p className="vp-lh-addr">
                M.H. Del Pilar Street, 1, Alaminos, Laguna
              </p>
            </div>
            <img
              src={alaminosLogo}
              alt="Alaminos, Laguna"
              className="vp-lh-logo"
            />
          </div>

          <div className="vp-student-info">
            <h1 className="vp-student-name">
              {formatStudentName(student)}
            </h1>
            {fetchError ? (
              <div
                style={{ margin: "12px 0", color: "#b91c1c", fontWeight: 600 }}
              >
                {fetchError}
              </div>
            ) : null}
            <div className="vp-info-grid">
              <div>
                <div className="vp-info-row">
                  <span className="vp-info-label">Student ID</span>
                  <span className="vp-info-value">
                    {student?.student_number ?? "—"}
                  </span>
                </div>
                <div className="vp-info-row">
                  <span className="vp-info-label">Gender</span>
                  <span className="vp-info-value">
                    {student?.gender ?? "—"}
                  </span>
                </div>
                <div className="vp-info-row">
                  <span className="vp-info-label">Department</span>
                  <span className="vp-info-value">
                    {student?.department ?? "—"}
                  </span>
                </div>
                <div className="vp-info-row">
                  <span className="vp-info-label">Year Level</span>
                  <span className="vp-info-value">
                    {student?.year_level ?? "—"}
                  </span>
                </div>
              </div>
              <div>
                <div className="vp-info-row">
                  <span className="vp-info-label">Section</span>
                  <span className="vp-info-value">
                    {student?.section ?? "—"}
                  </span>
                </div>
                <div className="vp-info-row">
                  <span className="vp-info-label">Created</span>
                  <span className="vp-info-value">
                    {student?.created_at
                      ? new Date(student.created_at).toLocaleDateString()
                      : "—"}
                  </span>
                </div>
                <div className="vp-info-row">
                  <span className="vp-info-label">Violations</span>
                  <span className="vp-info-value">{violations.length}</span>
                </div>
                <div className="vp-info-row">
                  <span className="vp-info-label">Complaints</span>
                  <span className="vp-info-value">{complaints.length}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="vp-section-title">Violation Records</div>
          <div className="vp-table-wrapper">
            <table className="vp-table">
              <thead>
                <tr>
                  <th>Violation Attempt</th>
                  <th>Violation</th>
                  <th>Sanction</th>
                  <th>Status</th>
                  <th>Year &amp; Section</th>
                  <th>Date Resolved</th>
                  <th>Evidence</th>
                  <th>Encoded By</th>
                </tr>
              </thead>
              <tbody>
                {displayViolations.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      style={{
                        textAlign: "center",
                        padding: "20px",
                        color: "#999",
                      }}
                    >
                      No violation records found
                    </td>
                  </tr>
                ) : (
                  displayViolations.map((v, i) => {
                    const isOpen = openIdx === i;
                    const activePanel = activePanels[i] || null;

                    return (
                      <React.Fragment key={i}>
                        <tr
                          className={`vp-vio-row ${isOpen ? "open" : ""}`}
                          onClick={() => handleRowClick(i)}
                        >
                          <td>
                            <span className="vp-attempt-badge">{v.attempt}</span>
                            <span
                              className={`vp-chevron ${isOpen ? "open" : ""}`}
                            >
                              <svg
                                width="12"
                                height="12"
                                viewBox="0 0 12 12"
                                fill="none"
                              >
                                <path
                                  d="M2 4l4 4 4-4"
                                  stroke="currentColor"
                                  strokeWidth="1.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            </span>
                          </td>
                          <td>{v.violation}</td>
                          <td>{v.sanction}</td>
                          <td>
                            <span
                              className={`vp-status ${
                                v.status === "Pending" ? "pending" : "resolved"
                              }`}
                            >
                              {v.status}
                            </span>
                          </td>
                          <td className="vp-muted">
                            {student.year_level} - {student.section}
                          </td>
                          <td className="vp-muted">{v.complaint.dateInc}</td>
                          <td className="vp-muted">{v.complaint.evidence}</td>
                          <td className="vp-muted">{v.complaint.complainantName}</td>
                        </tr>

                        {isOpen && (
                          <tr>
                            <td colSpan={8} className="vp-expand-cell">
                              <div className="vp-choice-bar">
                                <button
                                  className={`vp-choice-btn ${
                                    activePanel === "complaint" ? "selected" : ""
                                  }`}
                                  onClick={(e) =>
                                    handlePanelToggle(i, "complaint", e)
                                  }
                                >
                                  <span className="vp-choice-icon">
                                    <svg
                                      width="20"
                                      height="20"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="1.5"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    >
                                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                      <polyline points="14 2 14 8 20 8" />
                                      <line x1="16" y1="13" x2="8" y2="13" />
                                      <line x1="16" y1="17" x2="8" y2="17" />
                                      <line x1="10" y1="9" x2="8" y2="9" />
                                    </svg>
                                  </span>
                                  <span className="vp-choice-text">
                                    <span className="vp-choice-title">
                                      Complaint form
                                    </span>
                                    <span className="vp-choice-sub">
                                      Complainant, victims, respondents, witnesses
                                    </span>
                                  </span>
                                  <span className="vp-choice-arrow">
                                    {activePanel === "complaint" ? "▾" : "›"}
                                  </span>
                                </button>

                                <button
                                  className={`vp-choice-btn ${
                                    activePanel === "investigation"
                                      ? "selected"
                                      : ""
                                  }`}
                                  onClick={(e) =>
                                    handlePanelToggle(i, "investigation", e)
                                  }
                                >
                                  <span className="vp-choice-icon">
                                    <svg
                                      width="20"
                                      height="20"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="1.5"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    >
                                      <circle cx="11" cy="11" r="8" />
                                      <line
                                        x1="21"
                                        y1="21"
                                        x2="16.65"
                                        y2="16.65"
                                      />
                                    </svg>
                                  </span>
                                  <span className="vp-choice-text">
                                    <span className="vp-choice-title">
                                      Investigation &amp; consultation
                                    </span>
                                    <span className="vp-choice-sub">
                                      Case details, hearings, findings
                                    </span>
                                  </span>
                                  <span className="vp-choice-arrow">
                                    {activePanel === "investigation" ? "▾" : "›"}
                                  </span>
                                </button>
                              </div>

                              {activePanel === "complaint" && (
                                <ComplaintPanel c={v.complaint} />
                              )}
                              {activePanel === "investigation" && (
                                <InvestigationPanel inv={v.inv} studentName={student?.full_name} />
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="vp-footer-stats">
            <div className="vp-stat-cell">
              <div className="vp-stat-icon">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#2d6a2d"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
              </div>
              <div className="vp-stat-label">Total Violation</div>
              <div className="vp-stat-value">{violations.length}</div>
            </div>
            <div className="vp-stat-cell">
              <div className="vp-stat-icon">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#2d6a2d"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
              </div>
              <div className="vp-stat-label">First Recorded</div>
              <div className="vp-stat-value">
                {student.created_at
                  ? new Date(student.created_at).toLocaleDateString()
                  : "—"}
              </div>
            </div>
            <div className="vp-stat-cell">
              <div className="vp-stat-icon">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#2d6a2d"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </div>
              <div className="vp-stat-label">Current Status</div>
              <div className="vp-stat-value">Monitored</div>
            </div>
          </div>

          <div className="vp-confidentiality">
            <p>
              All student information in this system is treated with strict
              confidentiality and is accessible only to authorized personnel.
              The system is designed to protect sensitive data by restricting
              access and preventing unauthorized use, modification, or
              disclosure. Any misuse of information is strictly prohibited and
              subject to disciplinary action.
            </p>
          </div>

          <div className="vp-system-notice">
            <p>
              This system is developed and implemented with the approval of the
              school administration. It is intended solely for official use,
              ensuring that all student data are handled with strict
              confidentiality and accessed only by authorized personnel.
            </p>
          </div>

          <div className="vp-approval">
            <p>Approved by the Office of the President</p>
          </div>
        </main>
      </div>
    </div>
  );
}