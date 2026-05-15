import { useState } from "react";
import "./profile.css";

interface ViolationRecord {
  id: number;
  type: string;
  sanction: string;
  status: "Pending" | "Outgoing" | "Resolved";
  yearSection: string;
  dateResolved: string;
  evidence: string;
  encodedBy: string;
}

interface StudentProfile {
  name: string;
  studentId: string;
  department: string;
  gender: string;
  strand: string;
  studentType: string;
  yearLevel: string;
  contactNo: string;
  section: string;
  totalViolations: number;
  firstRecorded: string;
  currentStatus: string;
  violations: ViolationRecord[];
}

// Sample student data
const sampleStudent: StudentProfile = {
  name: "Esteban, Abba C.",
  studentId: "2021-00145",
  department: "Senior High School",
  gender: "Male",
  strand: "General Academic Strand",
  studentType: "Regular",
  yearLevel: "Grade 11",
  contactNo: "09123456789",
  section: "11-A",
  totalViolations: 20,
  firstRecorded: "May 7, 2026",
  currentStatus: "Monitored",
  violations: [
    {
      id: 1,
      type: "Late in class",
      sanction: "Late in class",
      status: "Pending",
      yearSection: "11-A",
      dateResolved: "-",
      evidence: "Optional",
      encodedBy: "Mr. Santos",
    },
    {
      id: 2,
      type: "Disrespect",
      sanction: "Written Notice",
      status: "Resolved",
      yearSection: "11-A",
      dateResolved: "May 8, 2026",
      evidence: "Optional",
      encodedBy: "Ms. Garcia",
    },
    {
      id: 3,
      type: "Improper Uniform",
      sanction: "Parent conference",
      status: "Resolved",
      yearSection: "11-A",
      dateResolved: "May 10, 2026",
      evidence: "Optional",
      encodedBy: "Mr. Reyes",
    },
    {
      id: 4,
      type: "Absence without notice",
      sanction: "Suspension",
      status: "Resolved",
      yearSection: "11-A",
      dateResolved: "May 12, 2026",
      evidence: "Optional",
      encodedBy: "Ms. Cruz",
    },
  ],
};

export default function StudentProfile() {
  const [student, setStudent] = useState<StudentProfile>(sampleStudent);

  const statusOptions: ViolationRecord["status"][] = ["Pending", "Outgoing", "Resolved"];

  const handleStatusChange = (id: number, newStatus: ViolationRecord["status"]) => {
    setStudent((prev) => ({
      ...prev,
      violations: prev.violations.map((violation) =>
        violation.id === id ? { ...violation, status: newStatus } : violation
      ),
    }));
  };

  return (
    <div className="profile-page">
      {/* Header Section */}
      <div className="profile-top">
        <div className="profile-left">
          <h1>{student.name}</h1>
          <div className="info-list">
            <p>
              <strong>Student ID:</strong> {student.studentId}
            </p>
            <p>
              <strong>Department:</strong> {student.department}
            </p>
            <p>
              <strong>Gender:</strong> {student.gender}
            </p>
            <p>
              <strong>Strand:</strong> {student.strand}
            </p>
          </div>
        </div>

        <div className="profile-right">
          <div className="info-list">
            <p>
              <strong>Student Type:</strong> {student.studentType}
            </p>
            <p>
              <strong>Current Year Level:</strong> {student.yearLevel}
            </p>
            <p>
              <strong>Contact No.:</strong> {student.contactNo}
            </p>
            <p>
              <strong>Current Section:</strong> {student.section}
            </p>
          </div>
        </div>
      </div>

      {/* Violation Records Section */}
      <div className="records-section">
        <h2>Violation Records</h2>
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Violation</th>
                <th>Attempt</th>
                <th>Sanction</th>
                <th>Status</th>
                <th>Year & Section</th>
                <th>Date Resolved</th>
                <th>Evidence</th>
                <th>Encoded By</th>
              </tr>
            </thead>
            <tbody>
              {student.violations.map((v) => (
                <tr key={v.id}>
                  <td>{v.id}{v.id === 1 ? "st" : v.id === 2 ? "nd" : v.id === 3 ? "rd" : "th"}</td>
                  <td>{v.type}</td>
                  <td>{v.sanction}</td>
                  <td>
                    <select
                      className={`status-select ${v.status.toLowerCase()}`}
                      value={v.status}
                      onChange={(e) => handleStatusChange(v.id, e.target.value as ViolationRecord["status"])}
                    >
                      {statusOptions.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>{v.yearSection}</td>
                  <td>{v.dateResolved}</td>
                  <td>{v.evidence}</td>
                  <td>{v.encodedBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Summary Section */}
      <div className="summary-container">
        <div className="summary-card">
          <div>
            <h3>Total Violations</h3>
            <p>Count of all recorded violations</p>
          </div>
          <div style={{ fontSize: "32px", fontWeight: "bold", color: "#1b5e20" }}>
            {student.totalViolations}
          </div>
        </div>

        <div className="summary-card">
          <div>
            <h3>First Recorded</h3>
            <p>Date of first violation</p>
          </div>
          <div style={{ fontSize: "18px", color: "#1b5e20" }}>
            {student.firstRecorded}
          </div>
        </div>

        <div className="summary-card">
          <div>
            <h3>Current Status</h3>
            <p>Student status in the system</p>
          </div>
          <div style={{ fontSize: "18px", color: "#1b5e20" }}>
            {student.currentStatus}
          </div>
        </div>
      </div>

      {/* Notice Box */}
      <div className="notice-box">
        <div style={{ fontSize: "24px" }}>ⓘ</div>
        <div>
          <p style={{ marginBottom: "12px", fontWeight: "500" }}>Confidentiality Notice</p>
          <p style={{ fontSize: "14px", color: "#666", margin: 0 }}>
            All student information in this system is treated with strict confidentiality and is accessible only to authorized personnel. 
            The system is designed to protect sensitive data by restricting access and preventing unauthorized use, modification, or disclosure. 
            Any misuse of information is strictly prohibited and subject to disciplinary action.
          </p>
        </div>
      </div>

      {/* Footer Notes */}
      <div className="footer-note">
        <p style={{ fontSize: "14px", color: "#666" }}>
          This system is developed and implemented with the approval of the school administration. It is intended solely for official use, 
          ensuring that all student data are handled with strict confidentiality and accessed only by authorized personnel.
        </p>
        <h4>Approved by the Office of the President</h4>
      </div>
    </div>
  );
}