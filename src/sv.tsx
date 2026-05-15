import "./profile.css";
import "./sv.css";
import { useState, useRef, useEffect } from "react";

interface ViolationRecord {
  id: number;
  name: string;
  section: string;
  department: string;
  violation: string;
  sanction: string;
  date: string;
  status: string;
  sy: string;
  evidence?: string;
}

const DEPARTMENTS = [
  "Elementary",
  "Junior High School",
  "Senior High School",
  "College",
];

const YEAR_LEVELS_MAP: Record<string, string[]> = {
  Elementary: ["Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"],
  "Junior High School": ["Grade 7", "Grade 8", "Grade 9", "Grade 10"],
  "Senior High School": ["Grade 11", "Grade 12"],
  College: ["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year"],
};

const GENDERS = ["Male", "Female", "Prefer not to say"];

// Image Upload Component
const EvidenceUpload: React.FC<{
  onImageUpload: (file: File | null, preview?: string | null) => void;
  preview?: string | null;
  error?: string;
}> = ({ onImageUpload, preview, error }) => {
  const [dragActive, setDragActive] = useState(false);
  const [localPreview, setLocalPreview] = useState<string | null>(preview || null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLocalPreview(preview || null);
  }, [preview]);

  const handleDrag = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type.startsWith('image/') && file.size < 5 * 1024 * 1024) {
        const reader = new FileReader();
        reader.onload = (e) => {
          const previewUrl = e.target?.result as string;
          setLocalPreview(previewUrl);
          onImageUpload(file, previewUrl);
        };
        reader.readAsDataURL(file);
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
        const file = e.target.files[0];
        if (file.type.startsWith('image/') && file.size < 5 * 1024 * 1024) {
          const reader = new FileReader();
          reader.onload = (e) => {
            const previewUrl = e.target?.result as string;
            setLocalPreview(previewUrl);
            onImageUpload(file, previewUrl);
          };
          reader.readAsDataURL(file);
        }
      }
    };
  const removeImage = () => {
    setLocalPreview(null);
    onImageUpload(null);
  };

  return (
    <div style={{ marginTop: "20px" }}>
      <div
        className={`upload-area ${dragActive ? 'drag-active' : ''} ${localPreview ? 'has-preview' : ''}`}
        style={{
          border: "2px dashed #1a5c1a",
          borderRadius: "8px",
          padding: "24px",
          textAlign: "center",
          backgroundColor: "#f8fff8",
          transition: "all 0.3s ease",
          cursor: "pointer",
          minHeight: "120px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          gap: "12px",
          position: "relative",
        }}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        {localPreview ? (
          <>
            <div style={{ position: "relative", display: "flex", justifyContent: "center" }}>
              <img 
                src={localPreview} 
                alt="Evidence Preview" 
                style={{
                  maxWidth: "200px",
                  maxHeight: "150px",
                  borderRadius: "8px",
                  boxShadow: "0 4px 12px rgba(0,0,0,0.1)",
                }} 
              />
              <button 
                type="button"
                style={{
                  position: "absolute",
                  top: "-8px",
                  right: "-8px",
                  width: "28px",
                  height: "28px",
                  borderRadius: "50%",
                  background: "#dc2626",
                  color: "white",
                  border: "none",
                  fontSize: "14px",
                  fontWeight: "bold",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  removeImage();
                }}
              >
                ✕
              </button>
            </div>
            <p style={{ fontSize: "14px", color: "#1a5c1a", margin: 0 }}>
              Image uploaded successfully
            </p>
          </>
        ) : (
          <>
            <div style={{ fontSize: "2.5rem", marginBottom: "12px" }}>📷</div>
            <p style={{ fontSize: "16px", fontWeight: "500", color: "#1a5c1a", margin: 0 }}>
              Drag & drop evidence image here
            </p>
            <p style={{ fontSize: "14px", color: "#4b5563", margin: "4px 0 0 0" }}>
              or click to upload (Max 5MB, JPG/PNG)
            </p>
          </>
        )}
        
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          style={{ display: "none" }}
        />
      </div>
      
      {error && (
        <div style={{
          marginTop: "12px",
          padding: "8px 12px",
          backgroundColor: "#fef2f2",
          border: "1px solid #fecaca",
          borderRadius: "6px",
          color: "#dc2626",
          fontSize: "14px",
        }}>
          ❌ {error}
        </div>
      )}
    </div>
  );
};

export default function NewViolationCase() {
  const [form, setForm] = useState({
    studentName: "",
    studentNumber: "",
    gender: "",
    yearLevel: "",
    section: "",
    department: "",
    contactNo: "",
    witnessName: "",
    dateOfIncident: "",
    violation: "",
  });

  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [evidencePreview, setEvidencePreview] = useState<string | null>(null);
  const [records, setRecords] = useState<ViolationRecord[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Get year levels based on selected department
  const availableYearLevels = form.department ? YEAR_LEVELS_MAP[form.department] ?? [] : [];

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;

    if (name === "contactNo") {
      const digitsOnly = value.replace(/\D/g, "").slice(0, 11);
      setForm((prev) => ({ ...prev, contactNo: digitsOnly }));
      setErrors((prev) => ({
        ...prev,
        contactNo:
          digitsOnly.length > 0 && digitsOnly.length < 11
            ? "Contact number must be exactly 11 digits"
            : "",
      }));
      return;
    }

    // When department changes, reset yearLevel since options will change
    if (name === "department") {
      setForm((prev) => ({ ...prev, department: value, yearLevel: "" }));
      if (errors.department) setErrors((prev) => ({ ...prev, department: "" }));
      return;
    }

    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const handleEvidenceUpload = (file: File | null, preview?: string | null) => {
    setEvidenceFile(file);
    setEvidencePreview(file ? preview || null : null);
  };

  const validate = () => {
    const newErrors: Record<string, string> = {};
    if (!form.studentName.trim()) newErrors.studentName = "Required";
    if (!form.studentNumber.trim()) newErrors.studentNumber = "Required";
    if (!form.gender) newErrors.gender = "Required";
    if (!form.yearLevel) newErrors.yearLevel = "Required";
    if (!form.section.trim()) newErrors.section = "Required";
    if (!form.department) newErrors.department = "Required";
    if (!form.dateOfIncident) newErrors.dateOfIncident = "Required";
    if (!form.violation.trim()) newErrors.violation = "Required";
    if (form.contactNo && form.contactNo.length !== 11)
      newErrors.contactNo = "Contact number must be exactly 11 digits";
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) return;

    const newRecord: ViolationRecord = {
      id: records.length + 1,
      name: form.studentName,
      section: form.section,
      department: form.department,
      violation: form.violation,
      sanction: "Pending",
      date: form.dateOfIncident,
      status: "Open",
      sy: "N/A",
      evidence: evidenceFile ? evidenceFile.name : "None",
    };

    setRecords((prev) => [...prev, newRecord]);

    alert("Violation case submitted successfully with evidence!");

    setForm({
      studentName: "",
      studentNumber: "",
      gender: "",
      yearLevel: "",
      section: "",
      department: "",
      contactNo: "",
      witnessName: "",
      dateOfIncident: "",
      violation: "",
    });
    setEvidenceFile(null);
    setEvidencePreview(null);
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "12px 14px",
    border: "1px solid #ccc",
    borderRadius: "4px",
    fontSize: "16px",
    backgroundColor: "#fff",
    boxSizing: "border-box",
    color: "#222",
    outline: "none",
    height: "48px",
  };

  const disabledSelectStyle: React.CSSProperties = {
    ...inputStyle,
    backgroundColor: "#f0f0f0",
    color: "#999",
    cursor: "not-allowed",
  };

  const labelStyle: React.CSSProperties = {
    fontSize: "15px",
    color: "#333",
    fontWeight: "500",
    marginBottom: "6px",
    display: "block",
  };

  const fieldStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
  };

  const tdStyle: React.CSSProperties = {
    padding: "14px 12px",
    fontSize: "15px",
    color: "#333",
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        width: "100%",
        backgroundColor: "#e8e8e8",
        fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
        boxSizing: "border-box",
      }}
    >
      {/* Top bar */}
      <div style={{ height: "8px", backgroundColor: "#1a5c1a" }} />
      <div style={{ height: "5px", backgroundColor: "#2e7d32" }} />

      <div style={{ padding: "40px 48px" }}>
        <div
          style={{
            backgroundColor: "#f5f5f5",
            border: "1px solid #ccc",
            borderRadius: "8px",
            padding: "48px 56px",
            width: "100%",
            boxSizing: "border-box",
          }}
        >
          {/* Title */}
          <h1 style={{ fontSize: "32px", fontWeight: "700", color: "#1a1a1a", marginBottom: "24px", marginTop: 0 }}>
            New Violation Case
          </h1>

          {/* Back Button */}
          <button
            style={{
              backgroundColor: "#1a5c1a",
              color: "#fff",
              border: "none",
              borderRadius: "5px",
              padding: "10px 22px",
              fontSize: "15px",
              cursor: "pointer",
              marginBottom: "36px",
              fontWeight: "500",
            }}
            onClick={() => window.history.back()}
          >
            ← Back
          </button>

          {/* Form Grid */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr 1fr",
              gap: "28px 40px",
              marginBottom: "36px",
              alignItems: "start",
            }}
          >
            {/* Student Name */}
            <div style={fieldStyle}>
              <label style={labelStyle}>Student Name</label>
              <input name="studentName" value={form.studentName} onChange={handleChange} style={inputStyle} />
              {errors.studentName && <span style={{ fontSize: "12px", color: "#c0392b", marginTop: "4px" }}>{errors.studentName}</span>}
            </div>

            {/* Section */}
            <div style={fieldStyle}>
              <label style={labelStyle}>Section</label>
              <input name="section" value={form.section} onChange={handleChange} style={inputStyle} />
              {errors.section && <span style={{ fontSize: "12px", color: "#c0392b", marginTop: "4px" }}>{errors.section}</span>}
            </div>

            {/* Date of Incident */}
            <div style={fieldStyle}>
              <label style={labelStyle}>Date of Incident</label>
              <input type="date" name="dateOfIncident" value={form.dateOfIncident} onChange={handleChange} style={inputStyle} />
              {errors.dateOfIncident && <span style={{ fontSize: "12px", color: "#c0392b", marginTop: "4px" }}>{errors.dateOfIncident}</span>}
            </div>

            {/* Student Number */}
            <div style={fieldStyle}>
              <label style={labelStyle}>Student Number</label>
              <input name="studentNumber" value={form.studentNumber} onChange={handleChange} placeholder="e.g. 2021-00001" style={inputStyle} />
              {errors.studentNumber && <span style={{ fontSize: "12px", color: "#c0392b", marginTop: "4px" }}>{errors.studentNumber}</span>}
            </div>

            {/* Department */}
            <div style={fieldStyle}>
              <label style={labelStyle}>Department</label>
              <select name="department" value={form.department} onChange={handleChange} style={inputStyle}>
                <option value="">Select</option>
                {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              {errors.department && <span style={{ fontSize: "12px", color: "#c0392b", marginTop: "4px" }}>{errors.department}</span>}
            </div>

            {/* Violation */}
            <div style={fieldStyle}>
              <label style={labelStyle}>Violation</label>
              <input name="violation" value={form.violation} onChange={handleChange} style={inputStyle} />
              {errors.violation && <span style={{ fontSize: "12px", color: "#c0392b", marginTop: "4px" }}>{errors.violation}</span>}
            </div>

            {/* Gender */}
            <div style={fieldStyle}>
              <label style={labelStyle}>Gender</label>
              <select name="gender" value={form.gender} onChange={handleChange} style={inputStyle}>
                <option value="">Select</option>
                {GENDERS.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
              {errors.gender && <span style={{ fontSize: "12px", color: "#c0392b", marginTop: "4px" }}>{errors.gender}</span>}
            </div>

            {/* Contact No. */}
            <div style={fieldStyle}>
              <label style={labelStyle}>Contact No.</label>
              <input name="contactNo" value={form.contactNo} onChange={handleChange} maxLength={11} inputMode="numeric" placeholder="09XXXXXXXXX" style={inputStyle} />
              {errors.contactNo && <span style={{ fontSize: "12px", color: "#c0392b", marginTop: "4px" }}>{errors.contactNo}</span>}
            </div>

            {/* Empty spacer */}
            <div />

            {/* Year Level - dynamic based on department */}
            <div style={fieldStyle}>
              <label style={labelStyle}>
                Year Level
                {!form.department && (
                  <span style={{ fontSize: "12px", color: "#999", fontWeight: "400", marginLeft: "8px" }}>
                    (Select a department first)
                  </span>
                )}
              </label>
              <select
                name="yearLevel"
                value={form.yearLevel}
                onChange={handleChange}
                disabled={!form.department}
                style={form.department ? inputStyle : disabledSelectStyle}
              >
                <option value="">Select</option>
                {availableYearLevels.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
              {errors.yearLevel && <span style={{ fontSize: "12px", color: "#c0392b", marginTop: "4px" }}>{errors.yearLevel}</span>}
            </div>

            {/* Witness Name */}
            <div style={fieldStyle}>
              <label style={labelStyle}>Witness Name</label>
              <input name="witnessName" value={form.witnessName} onChange={handleChange} style={inputStyle} />
            </div>

            {/* Evidence Upload */}
            <div className="evidence-container" style={{ alignSelf: "start" }}>
              <label className="evidence-label">📷 Upload Evidence (Optional)</label>
              <div className="small-upload">
                <EvidenceUpload
                  onImageUpload={handleEvidenceUpload}
                  preview={evidencePreview}
                />
              </div>
            </div>
          </div>
          {/* Submit Button */}
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "32px", marginTop: "24px" }}>
            <button
              onClick={handleSubmit}
              style={{
                backgroundColor: "#1a5c1a",
                color: "#fff",
                border: "none",
                borderRadius: "5px",
                padding: "13px 40px",
                fontSize: "17px",
                fontWeight: "600",
                cursor: "pointer",
                letterSpacing: "0.5px",
              }}
            >
              Submit
            </button>
          </div>

          {/* Table */}
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ backgroundColor: "#1a5c1a" }}>
                  {["ID", "Name", "Section", "Department", "Violation", "Sanction", "Date", "Status", "S.Y", "Evidence (Optional)"].map((col) => (
                    <th
                      key={col}
                      style={{
                        color: "#c8e6c9",
                        fontSize: "14px",
                        fontWeight: "500",
                        padding: "16px 14px",
                        textAlign: "left",
                        letterSpacing: "0.3px",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={10} style={{ backgroundColor: "#fff", padding: "24px", height: "52px" }} />
                  </tr>
                ) : (
                  records.map((r) => (
                    <tr key={r.id} style={{ backgroundColor: "#fff", borderBottom: "1px solid #eee" }}>
                      <td style={tdStyle}>{r.id}</td>
                      <td style={tdStyle}>{r.name}</td>
                      <td style={tdStyle}>{r.section}</td>
                      <td style={tdStyle}>{r.department}</td>
                      <td style={tdStyle}>{r.violation}</td>
                      <td style={tdStyle}>{r.sanction}</td>
                      <td style={tdStyle}>{r.date}</td>
                      <td style={tdStyle}>{r.status}</td>
                      <td style={tdStyle}>{r.sy}</td>
                      <td style={tdStyle}>{r.evidence}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* View More */}
          <div style={{ textAlign: "right", marginTop: "14px" }}>
            <span style={{ fontSize: "15px", color: "#555", cursor: "pointer" }} onClick={() => alert("View More clicked")}>
              View More
            </span>
          </div>

        </div>
      </div>
    </div>
  );
}