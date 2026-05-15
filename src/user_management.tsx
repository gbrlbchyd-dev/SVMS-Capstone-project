import { useState } from "react";

type User = {
  id: number;
  username: string;
  email: string;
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
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; padding: 0; background: #f0f0f0; }

  .um-page {
    width: 90%;
    max-width: 1100px;
    margin: 24px auto;
    padding: 30px 40px;
    background: #ffffff;
    border: 1px solid #ccc;
    border-radius: 16px;
    box-shadow: 0 4px 24px rgba(0,0,0,0.08);
    font-family: "Courier New", Courier, monospace;
  }

  .um-page h1 {
    font-size: 32px;
    font-weight: bold;
    color: #111;
    margin: 0 0 28px 0;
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

  /* ── DEPARTMENT BLOCK ── */
  .dept-block {}

  .dept-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  .dept-name {
    font-size: 16px;
    font-weight: 700;
    color: #111;
  }

  .dept-actions {
    display: flex;
    gap: 10px;
  }

  .dept-action-btn {
    background: none;
    border: none;
    cursor: pointer;
    font-size: 13px;
    color: #666;
    padding: 2px 6px;
    border-radius: 4px;
    font-family: "Courier New", Courier, monospace;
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

  .dept-table thead tr {
    background: #c8c8c8;
  }

  .dept-table thead th {
    padding: 10px 14px;
    text-align: left;
    font-size: 13px;
    font-weight: 700;
    color: #333;
    font-family: "Courier New", Courier, monospace;
  }

  .dept-table thead th.th-actions {
    text-align: right;
    width: 80px;
  }

  .dept-table thead th.th-add {
    width: 36px;
    padding: 10px 10px;
  }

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
    font-family: "Courier New", Courier, monospace;
  }

  .dept-table tbody td.td-actions {
    text-align: right;
  }

  .dept-table tbody td.td-add {
    width: 36px;
    padding: 10px 10px;
  }

  /* ── ADD ROW BUTTON ── */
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

  /* ── ROW ACTION BUTTONS ── */
  .row-btns {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }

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

  /* ── EMPTY STATE ── */
  .empty-row td {
    padding: 18px 14px !important;
    color: #999 !important;
    font-style: italic;
    font-size: 12px !important;
  }

  /* ── INLINE EDIT INPUT ── */
  .inline-input {
    background: #fff;
    border: 1px solid #aaa;
    border-radius: 5px;
    padding: 3px 8px;
    font-size: 13px;
    font-family: "Courier New", Courier, monospace;
    width: 100%;
    outline: none;
  }

  .inline-input:focus { border-color: #6c6eff; }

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
    font-family: "Courier New", Courier, monospace;
    animation: slideUp 0.18s ease;
  }

  @keyframes slideUp {
    from { transform: translateY(16px); opacity:0; }
    to   { transform: translateY(0);    opacity:1; }
  }

  .modal h2 { margin: 0 0 6px 0; font-size: 18px; color: #111; }
  .modal p  { margin: 0 0 20px 0; font-size: 13px; color: #666; line-height: 1.5; }

  .modal-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    margin-bottom: 14px;
  }

  .modal-field label {
    font-size: 13px;
    font-weight: 600;
    color: #333;
  }

  .modal-field input {
    height: 36px;
    border: 1px solid #aaa;
    border-radius: 7px;
    padding: 0 12px;
    font-size: 13px;
    font-family: "Courier New", Courier, monospace;
    outline: none;
  }

  .modal-field input:focus { border-color: #6c6eff; }

  .modal-buttons {
    display: flex;
    gap: 10px;
    margin-top: 20px;
  }

  .modal-btn-cancel {
    flex: 1;
    padding: 9px;
    border: 1px solid #bbb;
    border-radius: 8px;
    background: #f5f5f5;
    font-size: 13px;
    cursor: pointer;
    font-family: "Courier New", Courier, monospace;
    transition: 0.15s;
  }

  .modal-btn-cancel:hover { background: #e8e8e8; }

  .modal-btn-confirm {
    flex: 1;
    padding: 9px;
    border: none;
    border-radius: 8px;
    background: #1d6f00;
    color: #fff;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    font-family: "Courier New", Courier, monospace;
    transition: 0.15s;
  }

  .modal-btn-confirm:hover { background: #165400; }

  .modal-btn-danger {
    flex: 1;
    padding: 9px;
    border: none;
    border-radius: 8px;
    background: #cc0000;
    color: #fff;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    font-family: "Courier New", Courier, monospace;
    transition: 0.15s;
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
    font-family: "Courier New", Courier, monospace;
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

/* ── SVG ICONS ── */
const PlusIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
  </svg>
);

const EditIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
  </svg>
);

const TrashIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
    <path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
  </svg>
);

/* ── INITIAL DATA ── */
const INITIAL_DEPTS = [
  {
    id: 1, name: "Elementary Department",
    users: [
      { id: 1, username: "jdelacruz", email: "jdelacruz@school.edu" },
      { id: 2, username: "msantos",   email: "msantos@school.edu" },
    ],
  },
  {
    id: 2, name: "High School Department",
    users: [
      { id: 3, username: "rreyes",    email: "rreyes@school.edu" },
    ],
  },
  {
    id: 3, name: "Senior High Department",
    users: [
      { id: 4, username: "abautista", email: "abautista@school.edu" },
      { id: 5, username: "lgarcia",   email: "lgarcia@school.edu" },
    ],
  },
  {
    id: 4, name: "College",
    users: [],
  },
];

// Compute next ID globally across all departments
const getNextId = (depts: Department[]): number => {
  const allIds = depts.flatMap(d => d.users.map(u => u.id));
  return allIds.length === 0 ? 1 : Math.max(...allIds) + 1;
};

export default function UserManagement() {
  const [depts, setDepts]       = useState<Department[]>(INITIAL_DEPTS);
  const [modal, setModal]       = useState<ModalState>(null);
  const [form, setForm]         = useState({ id: 0, username: "", email: "" });
  const [toast, setToast]       = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  /* ── OPEN MODALS ── */
  const openAddUser  = (deptId: number) => { setForm({ id: getNextId(depts), username: "", email: "" }); setModal({ type: "add", deptId }); };
  const openEditUser = (deptId: number, user: User) => { setForm({ id: user.id, username: user.username, email: user.email }); setModal({ type: "edit", deptId, user }); };
  const openDelete   = (deptId: number, user: User) => { setModal({ type: "delete", deptId, user }); };

  /* ── ACTIONS ── */
  const handleAddUser = () => {
    if (!form.username.trim() || !form.email.trim()) return;
    if (modal) {
      setDepts(prev => prev.map(d =>
        d.id === modal.deptId
          ? { ...d, users: [...d.users, { id: form.id, username: form.username.trim(), email: form.email.trim() }] }
          : d
      ));
      setModal(null);
      showToast("✅ User added successfully!");
    }
  };

  const handleEditUser = () => {
    if (!form.username.trim() || !form.email.trim()) return;
    if (modal && modal.user) {
      setDepts(prev => prev.map(d =>
        d.id === modal.deptId
          ? { ...d, users: d.users.map(u => u.id === modal.user!.id ? { ...u, username: form.username.trim(), email: form.email.trim() } : u) }
          : d
      ));
      setModal(null);
      showToast("✅ User updated successfully!");
    }
  };

  const handleDeleteUser = () => {
    if (modal && modal.user) {
      setDepts(prev => prev.map(d =>
        d.id === modal.deptId
          ? { ...d, users: d.users.filter(u => u.id !== modal.user!.id) }
          : d
      ));
      setModal(null);
      showToast("🗑️ User deleted.");
    }
  };

  const dept = modal ? depts.find(d => d.id === modal.deptId) : null;

  return (
    <>
      <style>{styles}</style>

      <div className="um-page">
        <h1>User Management</h1>

        <div className="departments">
          {depts.map(dept => (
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
                      <button className="add-row-btn" onClick={() => openAddUser(dept.id)} title="Add user">
                        <PlusIcon />
                      </button>
                    </th>
                    <th>ID</th>
                    <th>Username</th>
                    <th>Email</th>
                    <th className="th-actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {dept.users.length === 0 ? (
                    <tr className="empty-row">
                      <td colSpan={5}>No users yet — click ⊕ to add one</td>
                    </tr>
                  ) : (
                    dept.users.map(user => (
                      <tr key={user.id}>
                        <td className="td-add"></td>
                        <td>{user.id}</td>
                        <td>{user.username}</td>
                        <td>{user.email}</td>
                        <td className="td-actions">
                          <div className="row-btns">
                            <button className="row-btn" onClick={() => openEditUser(dept.id, user)} title="Edit">
                              <EditIcon />
                            </button>
                            <button className="row-btn delete" onClick={() => openDelete(dept.id, user)} title="Delete">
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

      {/* ── ADD USER MODAL ── */}
      {modal?.type === "add" && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h2>Add User</h2>
            <p>Adding to <strong>{dept?.name}</strong></p>
            <div className="modal-field">
              <label>ID</label>
              <input autoFocus value={form.id.toString()} onChange={e => setForm({ ...form, id: parseInt(e.target.value) || 0 })} placeholder="e.g. 006" />
            </div>
            <div className="modal-field">
              <label>Username</label>
              <input value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} placeholder="e.g. jdelacruz" />
            </div>
            <div className="modal-field">
              <label>Email</label>
              <input value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="e.g. jdelacruz@school.edu" />
            </div>
            <div className="modal-buttons">
              <button className="modal-btn-cancel" onClick={() => setModal(null)}>Cancel</button>
              <button className="modal-btn-confirm" onClick={handleAddUser}>Add User</button>
            </div>
          </div>
        </div>
      )}

      {/* ── EDIT USER MODAL ── */}
      {modal?.type === "edit" && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h2>Edit User</h2>
            <p>Editing user in <strong>{dept?.name}</strong></p>
            <div className="modal-field">
              <label>Username</label>
              <input autoFocus value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} />
            </div>
            <div className="modal-field">
              <label>Email</label>
              <input value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="modal-buttons">
              <button className="modal-btn-cancel" onClick={() => setModal(null)}>Cancel</button>
              <button className="modal-btn-confirm" onClick={handleEditUser}>Save Changes</button>
            </div>
          </div>
        </div>
      )}

      {modal?.type === "delete" && modal.user && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h2>🗑️ Delete User?</h2>
            <p>
              Are you sure you want to delete <strong>{modal.user.username}</strong>?<br />
              This action cannot be undone.
            </p>
            <div className="modal-buttons">
              <button className="modal-btn-cancel" onClick={() => setModal(null)}>Cancel</button>
              <button className="modal-btn-danger" onClick={handleDeleteUser}>Yes, Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* ── TOAST ── */}
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}