import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";

type User = {
  id: number;
  employeeId: string;
  username: string;
  fullName: string;
  role: string;
  contact: string;
  address: string;
  profile: string;
  email: string;
  department?: string;
};

type Department = {
  id: number;
  name: string;
  users: User[];
};

type ModalState = {
  type: "add" | "edit" | "delete";
  deptId: number;
  user?: User;
} | null;

const styles = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap');
  @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap');

  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; padding: 0; background: #f2f5f2; font-family: 'Inter', sans-serif; }

  :root{
    --green-dark:#1a4d1a; --green-mid:#2e7d2e; --green-light:#e8f5e8;
    --border:#dfe7df; --sidebar-bg:#fff;
    --topbar-height:50px;
    --sidebar-width:64px; --sidebar-expand:220px;
    --sidebar-icon:#6b7280; --sidebar-hover:#045d08;
    --radius-sm:4px; --radius-md:8px; --radius-lg:12px;
  }

  .um-app{ display:flex; flex-direction:column; min-height:100vh; }

  /* ── FIXED TOPBAR ── */
  .um-topbar{
    position:fixed;
    top:0; left:0; right:0;
    height:var(--topbar-height);
    background:#045d08;
    z-index:100;
  }

  .um-lower{ display:flex; flex:1; padding-top:var(--topbar-height); }

  /* ── FIXED SIDEBAR (ported from Dashboard) ── */
  .sve-sidebar{
    position:fixed;
    top:var(--topbar-height);
    left:0;
    bottom:0;
    width:var(--sidebar-width);
    background:var(--sidebar-bg);
    border-right:1px solid #ddd;
    overflow:hidden;
    transition:width 0.2s ease;
    display:flex;
    flex-direction:column;
    z-index:90;
  }
  .sve-sidebar:hover{ width:var(--sidebar-expand); }
  .sve-sidebar:not(:hover) .sve-s-item{ justify-content:center; padding:12px 0; }
  .sve-sidebar:hover .sve-s-item{ justify-content:flex-start; padding:12px 20px; }
  .sve-sidebar:not(:hover) .sve-s-label,
  .sve-sidebar:not(:hover) .sve-s-arrow{ opacity:0; max-width:0; overflow:hidden; }
  .sve-sidebar:hover .sve-s-label,
  .sve-sidebar:hover .sve-s-arrow{ opacity:1; max-width:400px; }
  .sve-sidebar-nav{ display:flex; flex-direction:column; padding:16px 0; flex:1; overflow-y:auto; }
  .sve-s-group{ width:100%; display:flex; flex-direction:column; }
  .sve-s-item{
    display:flex; align-items:center; gap:14px; width:100%;
    padding:12px 20px; background:none; border:none; color:#333;
    text-decoration:none; cursor:pointer; transition:0.15s ease;
    font-size:14px; text-align:left; font-family:'IBM Plex Sans',sans-serif;
  }
  .sve-s-item:hover{ background:rgba(4,93,8,0.08); color:var(--sidebar-hover); }
  .sve-s-item.active{ background:rgba(4,93,8,0.12); color:var(--sidebar-hover); border-left:3px solid var(--sidebar-hover); font-weight:600; }
  .sve-s-icon{ width:24px; height:24px; display:flex; align-items:center; justify-content:center; flex-shrink:0; color:var(--sidebar-icon); font-size:18px; }
  .sve-s-item:hover .sve-s-icon,
  .sve-s-item.active .sve-s-icon{ color:var(--sidebar-hover); }
  .sve-s-label{ white-space:nowrap; display:flex; align-items:center; gap:8px; transition:opacity 0.2s ease, max-width 0.2s ease; width:100%; }
  .sve-s-arrow{ margin-left:auto; font-size:10px; transition:opacity 0.2s ease, max-width 0.2s ease; }
  .sve-s-submenu{ background:rgba(4,93,8,0.05); display:flex; flex-direction:column; width:100%; }
  .sve-s-sub{ padding:10px 55px; font-size:13px; color:#4b5563; cursor:pointer; transition:background 0.12s, color 0.12s; font-family:'IBM Plex Sans',sans-serif; }
  .sve-s-sub:hover{ background:rgba(4,93,8,0.08); color:var(--sidebar-hover); }
  .sve-sidebar-bottom{ padding-bottom:10px; flex-shrink:0; }

  /* ── MAIN CONTENT ── */
  .um-wrapper{
    flex:1;
    margin-left:var(--sidebar-width);
    min-width:0;
    transition:margin-left 0.2s ease;
  }
  .um-main{ padding:25px; overflow-x:hidden; }

  .um-page {
    width: 100%;
    max-width: 1100px;
    margin: 0 auto;
    padding: 30px 40px;
    background: #ffffff;
    border: 1px solid #ccc;
    border-radius: 16px;
    box-shadow: 0 4px 24px rgba(0,0,0,0.08);
    font-family: 'Inter', sans-serif;
  }

  .um-page h1 {
    font-size: 32px;
    font-weight: 700;
    color: #111;
    margin: 0 0 28px 0;
    font-family: 'Inter', sans-serif;
  }

  /* ── DEPARTMENTS WRAPPER ── */
  .departments {
    background: #f4f4f4;
    border-radius: 12px;
    padding: 20px 24px;
    display: flex;
    flex-direction: column;
    gap: 28px;
  }

  .dept-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  .dept-name { font-size: 16px; font-weight: 700; color: #111; font-family: 'Inter', sans-serif; }

  .dept-actions { display: flex; gap: 10px; }

  .dept-action-btn {
    background: none;
    border: none;
    cursor: pointer;
    font-size: 13px;
    color: #666;
    padding: 2px 6px;
    border-radius: 4px;
    font-family: 'Inter', sans-serif;
    transition: 0.15s;
  }

  .dept-action-btn:hover { background: #e0e0e0; color: #111; }

  /* ── TABLE ── */
  .dept-table {
    width: 100%;
    border-collapse: collapse;
    border-radius: 8px;
    overflow: hidden;
  }

  .dept-table thead tr { background: #c8c8c8; }

  .dept-table thead th {
    padding: 10px 14px;
    text-align: left;
    font-size: 13px;
    font-weight: 700;
    color: #333;
    font-family: 'Inter', sans-serif;
  }

  .dept-table thead th.th-actions { text-align: right; width: 80px; }
  .dept-table thead th.th-add { width: 36px; padding: 10px 10px; }

  .dept-table tbody tr {
    background: #d9d9d9;
    border-top: 3px solid #f4f4f4;
    transition: 0.15s;
  }

  .dept-table tbody tr:hover { background: #cfcfcf; }

  .dept-table tbody td {
    padding: 10px 14px;
    font-size: 13px;
    color: #333;
    font-family: 'Inter', sans-serif;
  }

  .dept-table tbody td.td-actions { text-align: right; }
  .dept-table tbody td.td-add { width: 36px; padding: 10px 10px; }

  .add-row-btn {
    background: none;
    border: none;
    cursor: pointer;
    color: #555;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2px;
    border-radius: 4px;
    transition: 0.15s;
  }

  .add-row-btn:hover { color: #1d6f00; background: #e8f5e2; }

  .row-btns { display: flex; gap: 8px; justify-content: flex-end; }

  .row-btn {
    background: none;
    border: none;
    cursor: pointer;
    color: #666;
    padding: 3px;
    border-radius: 4px;
    display: flex;
    align-items: center;
    transition: 0.15s;
  }

  .row-btn:hover { color: #111; background: #e0e0e0; }
  .row-btn.delete:hover { color: #cc0000; background: #ffe0e0; }

  .empty-row td {
    padding: 18px 14px !important;
    color: #999 !important;
    font-style: italic;
    font-size: 12px !important;
  }

  /* ── MODAL ── */
  .modal-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.4);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    animation: fadeIn 0.15s ease;
  }

  @keyframes fadeIn { from { opacity:0; } to { opacity:1; } }

  .modal {
    background: #fff;
    border-radius: 14px;
    padding: 32px 36px;
    width: 400px;
    max-width: 92%;
    box-shadow: 0 8px 40px rgba(0,0,0,0.18);
    font-family: 'Inter', sans-serif;
    animation: slideUp 0.18s ease;
  }

  @keyframes slideUp {
    from { transform: translateY(16px); opacity:0; }
    to   { transform: translateY(0);    opacity:1; }
  }

  .modal h2 { margin: 0 0 6px 0; font-size: 18px; color: #111; font-family: 'Inter', sans-serif; }
  .modal p  { margin: 0 0 20px 0; font-size: 13px; color: #666; line-height: 1.5; }

  .modal-field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 14px; }

  .modal-field label { font-size: 13px; font-weight: 600; color: #333; font-family: 'Inter', sans-serif; }

  .modal-field input {
    height: 36px;
    border: 1px solid #aaa;
    border-radius: 7px;
    padding: 0 12px;
    font-size: 13px;
    font-family: 'Inter', sans-serif;
    outline: none;
  }

  .modal-field input:focus { border-color: #6c6eff; }

  .modal-buttons { display: flex; gap: 10px; margin-top: 20px; }

  .modal-btn-cancel {
    flex: 1; padding: 9px; border: 1px solid #bbb; border-radius: 8px;
    background: #f5f5f5; font-size: 13px; cursor: pointer;
    font-family: 'Inter', sans-serif; transition: 0.15s;
  }

  .modal-btn-cancel:hover { background: #e8e8e8; }

  .modal-btn-confirm {
    flex: 1; padding: 9px; border: none; border-radius: 8px;
    background: #1d6f00; color: #fff; font-size: 13px; font-weight: 600;
    cursor: pointer; font-family: 'Inter', sans-serif; transition: 0.15s;
  }

  .modal-btn-confirm:hover { background: #165400; }

  .modal-btn-danger {
    flex: 1; padding: 9px; border: none; border-radius: 8px;
    background: #cc0000; color: #fff; font-size: 13px; font-weight: 600;
    cursor: pointer; font-family: 'Inter', sans-serif; transition: 0.15s;
  }

  .modal-btn-danger:hover { background: #aa0000; }

  /* ── TOAST ── */
  .toast {
    position: fixed;
    bottom: 28px;
    left: 50%;
    transform: translateX(-50%);
    background: #1d6f00;
    color: #fff;
    padding: 11px 26px;
    border-radius: 30px;
    font-family: 'Inter', sans-serif;
    font-size: 13px;
    z-index: 2000;
    animation: toastIn 0.2s ease;
    white-space: nowrap;
  }

  @keyframes toastIn {
    from { opacity:0; transform: translateX(-50%) translateY(8px); }
    to   { opacity:1; transform: translateX(-50%) translateY(0); }
  }
`;

// ─── SIDEBAR ICONS (ported from Dashboard) ────────────────────────────────────

const IconHome = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
  </svg>
);
const IconReports = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
    <line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
  </svg>
);
const IconDept = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><rect x="9" y="14" width="6" height="7"/>
  </svg>
);
const IconBook = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
  </svg>
);
const IconSettings = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3"/>
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
  </svg>
);
const IconLogout = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
  </svg>
);

const PlusIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
  >
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

const EditIcon = () => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);

const TrashIcon = () => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
    <path d="M9 6V4h6v2" />
  </svg>
);

const DEFAULT_DEPARTMENT_GROUPS = [
  { id: 1, name: "Elementary Department" },
  { id: 2, name: "Junior High School" },
  { id: 3, name: "Senior High School" },
  { id: 4, name: "College" },
];

export default function UserManagement() {
  const navigate = useNavigate();

  const [depts, setDepts] = useState<Department[]>(DEFAULT_DEPARTMENT_GROUPS.map((dept) => ({ ...dept, users: [] })));
  const [modal, setModal] = useState<ModalState>(null);
  const [form, setForm] = useState({
    id: 0,
    username: "",
    fullName: "",
    role: "",
    contact: "",
    address: "",
    profile: "",
    email: "",
  });
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── sidebar state (ported from Dashboard) ──
  const [activeNav, setActiveNav] = useState("Settings");
  const [reportsOpen, setReportsOpen]       = useState(false);
  const [departmentOpen, setDepartmentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen]     = useState(true);
  const [sidebarHovered, setSidebarHovered] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

const formatAdminUser = (row: any): User => ({
  id: row.id,
  employeeId: row.employee_id || "",
  username: row.username || "",
  fullName: row.full_name || row.username || "No Name",
  role: row.position || "",
  contact: row.contact || "",
  address: row.address || "",
  profile: row.profile || "",
  email: row.email || "",
  department: row.department || "",
});

const groupUsersByDepartment = (users: User[]): Department[] => {
  return [
    {
      id: 1,
      name: "Elementary Department",
      users: users.filter(
        (u) => (u.department || "").trim().toLowerCase() === "elementary"
      ),
    },
    {
      id: 2,
      name: "Junior High School",
      users: users.filter(
        (u) =>
          (u.department || "").trim().toLowerCase() ===
          "junior high school"
      ),
    },
    {
      id: 3,
      name: "Senior High School",
      users: users.filter(
        (u) =>
          (u.department || "").trim().toLowerCase() ===
          "senior high school"
      ),
    },
    {
      id: 4,
      name: "College",
      users: users.filter(
        (u) => (u.department || "").trim().toLowerCase() === "college"
      ),
    },
  ];
};

  useEffect(() => {
    const loadUsers = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/admin-users");
        if (!res.ok) {
          const msg = await res.text();
          throw new Error(msg || "Failed to load admin users.");
        }
        const rows = await res.json();

        console.log("FIRST ROW:", rows[0]);
        console.log("ALL ROWS:", rows);

        const users: User[] = rows.map(formatAdminUser);
        users.forEach((u) => {
        console.log(
        "USER:",
        u.employeeId,
        "| department =",
        JSON.stringify(u.department)
        );
        });

        const grouped = groupUsersByDepartment(users);
        console.log(
        "GROUPED:",
        JSON.stringify(grouped, null, 2)
        );

        setDepts(grouped);
      } catch (err) {
        setError((err as Error).message || "Failed to load admin users.");
      } finally {
        setLoading(false);
      }
    };

    loadUsers();
  }, []);

  const openAddUser = (deptId: number) => {
    setForm({
      id: 0,
      username: "",
      fullName: "",
      role: "",
      contact: "",
      address: "",
      profile: "",
      email: "",
    });
    setModal({ type: "add", deptId });
  };
  const openEditUser = (deptId: number, user: User) => {
    setForm({
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      contact: user.contact,
      address: user.address,
      profile: user.profile,
      email: user.email,
    });
    setModal({ type: "edit", deptId, user });
  };
  const openDelete = (deptId: number, user: User) => {
    setModal({ type: "delete", deptId, user });
  };

  const handleAddUser = async () => {
    if (!form.fullName.trim() || !form.email.trim() || !modal) return;
    const dept = depts.find((d) => d.id === modal.deptId);
    const derivedUsername = form.email.trim().split("@")[0];

    try {
      const response = await fetch("/api/admin-users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: derivedUsername,
          full_name: form.fullName.trim(),
          role: form.role.trim(),
          contact: form.contact.trim(),
          address: form.address.trim(),
          profile: form.profile.trim(),
          email: form.email.trim(),
          department: dept?.name || "",
        }),
      });

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to save admin user.");
      }

      const created = formatAdminUser(await response.json());
      setDepts((prev) =>
        prev.map((d) =>
          d.id === modal.deptId
            ? { ...d, users: [...d.users, created] }
            : d,
        ),
      );
      setModal(null);
      showToast("✅ User added successfully!");
    } catch (error) {
      showToast((error as Error).message || "Failed to add user.");
      console.error(error);
    }
  };

  const handleEditUser = async () => {
    if (!form.username.trim() || !form.email.trim() || !modal?.user) return;
    const dept = depts.find((d) => d.id === modal.deptId);

    try {
      const response = await fetch(`/api/admin-users/${modal.user.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: form.username.trim(),
          full_name: form.fullName.trim(),
          role: form.role.trim(),
          contact: form.contact.trim(),
          address: form.address.trim(),
          profile: form.profile.trim(),
          email: form.email.trim(),
        }),
      });

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to update admin user.");
      }

      const updated = formatAdminUser(await response.json());
      updated.department = dept?.name || updated.department;

      setDepts((prev) =>
        prev.map((d) =>
          d.id === modal.deptId
            ? {
                ...d,
                users: d.users.map((u) => (u.id === modal.user!.id ? updated : u)),
              }
            : d,
        ),
      );
      setModal(null);
      showToast("✅ User updated successfully!");
    } catch (error) {
      showToast((error as Error).message || "Failed to edit user.");
      console.error(error);
    }
  };

  const handleDeleteUser = async () => {
    if (!modal?.user) return;

    try {
      const response = await fetch(`/api/admin-users/${modal.user.id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to delete admin user.");
      }

      setDepts((prev) =>
        prev.map((d) =>
          d.id === modal.deptId
            ? { ...d, users: d.users.filter((u) => u.id !== modal.user!.id) }
            : d,
        ),
      );
      setModal(null);
      showToast("🗑️ User deleted.");
    } catch (error) {
      showToast((error as Error).message || "Failed to delete user.");
      console.error(error);
    }
  };

  const dept = modal ? depts.find((d) => d.id === modal.deptId) : null;

  return (
    <>
      <style>{styles}</style>

      <div className="um-app">

        {/* ── FIXED TOP BAR ── */}
        <header className="um-topbar" />

        <div className="um-lower">

          {/* ── FIXED SIDEBAR (ported from Dashboard) ── */}
          <aside
            className="sve-sidebar"
            onMouseEnter={() => setSidebarHovered(true)}
            onMouseLeave={() => {
              setSidebarHovered(false);
              setReportsOpen(false);
              setDepartmentOpen(false);
              setSettingsOpen(false);
            }}
          >
            <nav className="sve-sidebar-nav">
              <Link
                to="/dash"
                className={`sve-s-item ${activeNav==="Home" ? "active" : ""}`}
                onClick={() => setActiveNav("Home")}
              >
                <span className="sve-s-icon"><IconHome /></span>
                <span className="sve-s-label">Home</span>
              </Link>

              <div className="sve-s-group">
                <button type="button"
                  className={`sve-s-item ${activeNav==="Reports" ? "active" : ""}`}
                  onClick={() => { setReportsOpen(!reportsOpen); setDepartmentOpen(false); setSettingsOpen(false); setActiveNav("Reports"); }}
                >
                  <span className="sve-s-icon"><IconReports /></span>
                  <span className="sve-s-label">Reports<span className="sve-s-arrow">{reportsOpen?"▲":"▼"}</span></span>
                </button>
                {reportsOpen && sidebarHovered && (
                  <div className="sve-s-submenu">
                    {[{name:"Student Violation",path:"/sv"},{name:"Investigation",path:"/investigation"},{name:"Complainant",path:"/complain"}].map(r=>(
                      <div key={r.name} className="sve-s-sub" onClick={()=>navigate(r.path)}>{r.name}</div>
                    ))}
                  </div>
                )}
              </div>

              <div className="sve-s-group">
                <button type="button"
                  className={`sve-s-item ${activeNav==="Department" ? "active" : ""}`}
                  onClick={() => { setDepartmentOpen(!departmentOpen); setReportsOpen(false); setSettingsOpen(false); setActiveNav("Department"); }}
                >
                  <span className="sve-s-icon"><IconDept /></span>
                  <span className="sve-s-label">Department<span className="sve-s-arrow">{departmentOpen?"▲":"▼"}</span></span>
                </button>
                {departmentOpen && sidebarHovered && (
                  <div className="sve-s-submenu">
                    {[{name:"Elementary",path:"/elementary"},{name:"Junior High",path:"/jh"},{name:"Senior High",path:"/sh"},{name:"College",path:"/college"}].map(d=>(
                      <div key={d.name} className="sve-s-sub" onClick={()=>navigate(d.path)}>{d.name}</div>
                    ))}
                  </div>
                )}
              </div>

              <Link
                to="/handbook"
                className={`sve-s-item ${activeNav==="Student Handbook" ? "active" : ""}`}
                onClick={() => setActiveNav("Student Handbook")}
              >
                <span className="sve-s-icon"><IconBook /></span>
                <span className="sve-s-label">Student Handbook</span>
              </Link>

              <div className="sve-s-group">
                <button type="button"
                  className={`sve-s-item ${activeNav==="Settings" ? "active" : ""}`}
                  onClick={() => { setSettingsOpen(!settingsOpen); setReportsOpen(false); setDepartmentOpen(false); setActiveNav("Settings"); }}
                >
                  <span className="sve-s-icon"><IconSettings /></span>
                  <span className="sve-s-label">Settings<span className="sve-s-arrow">{settingsOpen?"▲":"▼"}</span></span>
                </button>
                {settingsOpen && sidebarHovered && (
                  <div className="sve-s-submenu">
                    {[{name:"Profile",path:"/settings_profile"},{name:"Activity Log",path:"/user_log"},{name:"Academic Settings",path:"/academic-settings"},{name:"User Management",path:"/user-management"}].map(item=>(
                      <div key={item.name} className="sve-s-sub" onClick={()=>navigate(item.path)}>{item.name}</div>
                    ))}
                  </div>
                )}
              </div>
            </nav>

            <div className="sve-sidebar-bottom">
              <button type="button" className="sve-s-item" onClick={()=>navigate("/login")}>
                <span className="sve-s-icon"><IconLogout /></span>
                <span className="sve-s-label">Log Out</span>
              </button>
            </div>
          </aside>

          {/* ── SCROLLABLE MAIN CONTENT ── */}
          <div className="um-wrapper">
            <main className="um-main">

              <div className="um-page">
                <h1>User Management</h1>

                <div className="departments">
                  {depts.map((dept) => (
                    <div key={dept.id} className="dept-block">
                      <div className="dept-header">
                        <span className="dept-name">{dept.name}</span>
                        <div className="dept-actions">
                          <button className="dept-action-btn">• • •</button>
                        </div>
                      </div>

                      <table className="dept-table">
                        <thead>
                          <tr>
                            <th className="th-add">
                              <button
                                className="add-row-btn"
                                onClick={() => openAddUser(dept.id)}
                                title="Add user"
                              >
                                <PlusIcon />
                              </button>
                            </th>
                            <th>Employee ID</th>
                            <th>Full Name</th>
                            <th>Position</th>
                            <th>Email</th>
                            <th className="th-actions">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dept.users.length === 0 ? (
                            <tr className="empty-row">
                              <td colSpan={6}>No users yet — click ⊕ to add one</td>
                            </tr>
                          ) : (
                            dept.users.map((user) => (
                              <tr key={user.id}>
                                <td className="td-add"></td>
                                <td>{user.employeeId || user.id}</td>
                                <td>{user.fullName}</td>
                                <td>{user.role}</td>
                                <td>{user.email}</td>
                                <td className="td-actions">
                                  <div className="row-btns">
                                    <button
                                      className="row-btn"
                                      onClick={() => openEditUser(dept.id, user)}
                                      title="Edit"
                                    >
                                      <EditIcon />
                                    </button>
                                    <button
                                      className="row-btn delete"
                                      onClick={() => openDelete(dept.id, user)}
                                      title="Delete"
                                    >
                                      <TrashIcon />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              </div>

            </main>
          </div>

        </div>
      </div>

      {/* ── ADD USER MODAL ── */}
      {modal?.type === "add" && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Add User</h2>
            <p>
              Adding to <strong>{dept?.name}</strong>
            </p>
            <div className="modal-field">
              <label>Employee ID</label>
              <input
                autoFocus
                value={form.id.toString()}
                onChange={(e) =>
                  setForm({ ...form, id: parseInt(e.target.value) || 0 })
                }
                placeholder="e.g. 006"
              />
            </div>
            <div className="modal-field">
              <label>Full Name</label>
              <input
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="e.g. Juan Dela Cruz"
              />
            </div>
            <div className="modal-field">
              <label>Position</label>
              <input
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                placeholder="e.g. Administrator"
              />
            </div>
            <div className="modal-field">
              <label>Email</label>
              <input
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="e.g. jdelacruz@school.edu"
              />
            </div>
            <div className="modal-buttons">
              <button
                className="modal-btn-cancel"
                onClick={() => setModal(null)}
              >
                Cancel
              </button>
              <button className="modal-btn-confirm" onClick={handleAddUser}>
                Add User
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── EDIT USER MODAL ── */}
      {modal?.type === "edit" && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Edit User</h2>
            <p>
              Editing user in <strong>{dept?.name}</strong>
            </p>
            <div className="modal-field">
              <label>Username</label>
              <input
                autoFocus
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
              />
            </div>
            <div className="modal-field">
              <label>Email</label>
              <input
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="modal-buttons">
              <button
                className="modal-btn-cancel"
                onClick={() => setModal(null)}
              >
                Cancel
              </button>
              <button className="modal-btn-confirm" onClick={handleEditUser}>
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DELETE MODAL ── */}
      {modal?.type === "delete" && modal.user && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>🗑️ Delete User?</h2>
            <p>
              Are you sure you want to delete{" "}
              <strong>{modal.user.username}</strong>?<br />
              This action cannot be undone.
            </p>
            <div className="modal-buttons">
              <button
                className="modal-btn-cancel"
                onClick={() => setModal(null)}
              >
                Cancel
              </button>
              <button className="modal-btn-danger" onClick={handleDeleteUser}>
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </>
  );
}