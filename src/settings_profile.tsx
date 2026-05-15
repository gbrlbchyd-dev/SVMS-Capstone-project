import { useRef, useState } from "react";

const styles = `
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; padding: 0; background: #f0f0f0; }

  .profile-container {
    width: 90%;
    max-width: 1100px;
    margin: 24px auto;
    padding: 30px 40px;
    background: #ffffff;
    border: 1px solid #ccc;
    border-radius: 16px;
    box-shadow: 0 4px 24px rgba(0, 0, 0, 0.08);
    font-family: "Courier New", Courier, monospace;
    display: flex;
    flex-direction: column;
  }

  .profile-container::before {
    content: "Account Info";
    display: block;
    font-size: 32px;
    font-weight: bold;
    margin-bottom: 28px;
    color: #111;
  }

  .profile-body {
    display: flex;
    gap: 32px;
    align-items: flex-start;
  }

  .profile-left {
    width: 200px;
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .avatar {
    width: 150px;
    height: 150px;
    border-radius: 50%;
    background: #1d6f00;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 14px;
    overflow: hidden;
  }

  .avatar-icon {
    font-size: 64px;
    color: white;
  }

  .profile-image {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: 50%;
  }

  .btn {
    padding: 8px 14px;
    border: 1px solid #666;
    border-radius: 8px;
    background: #fff;
    cursor: pointer;
    font-size: 14px;
    transition: 0.2s ease;
    font-family: "Courier New", Courier, monospace;
  }

  .btn:hover { background: #ececec; }

  .profile-right {
    flex: 1;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 18px 30px;
  }

  .profile-right label {
    display: flex;
    flex-direction: column;
    font-size: 15px;
    color: #222;
    font-weight: 600;
  }

  .profile-right input {
    margin-top: 7px;
    height: 38px;
    border: 1px solid #777;
    border-radius: 8px;
    padding: 0 12px;
    background: #fff;
    font-size: 14px;
    outline: none;
    font-family: "Courier New", Courier, monospace;
  }

  .password-field {
    position: relative;
    display: flex;
    align-items: center;
  }

  .password-field input {
    width: 100%;
    padding-right: 40px;
  }

  .eye-icon {
    position: absolute;
    right: 10px;
    cursor: pointer;
    color: #555;
    display: flex;
    align-items: center;
    user-select: none;
  }

  .security-section {
    grid-column: span 2;
    background: #cdd5ea;
    border-radius: 10px;
    padding: 22px 26px;
    margin-top: 10px;
  }

  .security-section h3 {
    margin: 0 0 16px 0;
    font-size: 22px;
    color: #111;
    font-family: "Courier New", Courier, monospace;
  }

  .security-section label {
    width: 100%;
    display: flex;
    flex-direction: column;
    font-size: 15px;
    color: #222;
    font-weight: 600;
    margin-bottom: 14px;
    font-family: "Courier New", Courier, monospace;
  }

  .security-section input {
    margin-top: 7px;
    height: 38px;
    border: 1px solid #777;
    border-radius: 8px;
    padding: 0 12px;
    background: #fff;
    font-size: 14px;
    outline: none;
    width: 100%;
    max-width: 700px;
    font-family: "Courier New", Courier, monospace;
  }

  .security-buttons {
    display: flex;
    justify-content: flex-end;
    gap: 12px;
  }

  .security-buttons .btn {
    border: 2px solid #7c82ff;
    color: #6c6eff;
    background: #f7f7ff;
    min-width: 140px;
    font-weight: 600;
  }

  .security-buttons .btn:hover { background: #e8e9ff; }

  /* ── MODAL ── */
  .modal-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    animation: fadeIn 0.15s ease;
  }

  @keyframes fadeIn {
    from { opacity: 0; }
    to   { opacity: 1; }
  }

  .modal {
    background: #fff;
    border-radius: 14px;
    padding: 36px 40px;
    width: 420px;
    max-width: 90%;
    box-shadow: 0 8px 40px rgba(0,0,0,0.18);
    font-family: "Courier New", Courier, monospace;
    animation: slideUp 0.18s ease;
  }

  @keyframes slideUp {
    from { transform: translateY(20px); opacity: 0; }
    to   { transform: translateY(0);    opacity: 1; }
  }

  .modal-icon {
    font-size: 42px;
    text-align: center;
    margin-bottom: 12px;
  }

  .modal h2 {
    margin: 0 0 8px 0;
    font-size: 20px;
    color: #111;
    text-align: center;
  }

  .modal p {
    margin: 0 0 28px 0;
    font-size: 14px;
    color: #555;
    text-align: center;
    line-height: 1.6;
  }

  .modal-buttons {
    display: flex;
    gap: 12px;
  }

  .modal-btn-cancel {
    flex: 1;
    padding: 10px;
    border: 1px solid #bbb;
    border-radius: 8px;
    background: #f5f5f5;
    font-size: 14px;
    cursor: pointer;
    font-family: "Courier New", Courier, monospace;
    transition: 0.2s;
  }

  .modal-btn-cancel:hover { background: #e8e8e8; }

  .modal-btn-confirm {
    flex: 1;
    padding: 10px;
    border: none;
    border-radius: 8px;
    background: #6c6eff;
    color: #fff;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    font-family: "Courier New", Courier, monospace;
    transition: 0.2s;
  }

  .modal-btn-confirm:hover { background: #5a5ce0; }

  /* ── TOAST ── */
  .toast {
    position: fixed;
    bottom: 30px;
    left: 50%;
    transform: translateX(-50%);
    background: #1d6f00;
    color: #fff;
    padding: 12px 28px;
    border-radius: 30px;
    font-family: "Courier New", Courier, monospace;
    font-size: 14px;
    z-index: 2000;
    animation: toastIn 0.2s ease;
  }

  @keyframes toastIn {
    from { opacity: 0; transform: translateX(-50%) translateY(10px); }
    to   { opacity: 1; transform: translateX(-50%) translateY(0); }
  }

  @media (max-width: 850px) {
    .profile-body { flex-direction: column; }
    .profile-right { grid-template-columns: 1fr; }
    .security-section { grid-column: span 1; }
    .security-buttons { justify-content: flex-start; flex-wrap: wrap; }
  }
`;

const EyeIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
    <circle cx="12" cy="12" r="3"/>
  </svg>
);

const EyeOffIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
    <line x1="1" y1="1" x2="23" y2="23"/>
  </svg>
);

export default function UserProfile() {
  const [showPassword, setShowPassword] = useState(false);
  const [profileImage, setProfileImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showModal, setShowModal] = useState(false);
  const [showToast, setShowToast] = useState(false);

  const [formData, setFormData] = useState({
    id: "12345",
    username: "abba",
    email: "abba@example.com",
    password: "SecretPass123",
    currentPassword: "",
  });

  // IMAGE UPLOAD — papasok sa circle
  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const imageUrl = URL.createObjectURL(file);
      setProfileImage(imageUrl);
    }
  };

  // CONFIRM CHANGE PASSWORD
  const handleConfirm = () => {
    setShowModal(false);
    // TODO: ilagay dito ang actual API call mo para i-update ang password
    // Update the password field with the current password value
    setFormData({ ...formData, password: formData.currentPassword, currentPassword: "" });
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  };

  return (
    <>
      <style>{styles}</style>

      <div className="profile-container">
        <div className="profile-body">

          {/* LEFT SIDE */}
          <div className="profile-left">
            <div className="avatar">
              {profileImage ? (
                <img src={profileImage} alt="Profile" className="profile-image" />
              ) : (
                <span className="avatar-icon">👤</span>
              )}
            </div>

            <input
              type="file"
              accept="image/*"
              ref={fileInputRef}
              style={{ display: "none" }}
              onChange={handleImageUpload}
            />

            <button className="btn" onClick={() => fileInputRef.current?.click()}>
              Change Photo
            </button>
          </div>

          {/* RIGHT SIDE */}
          <div className="profile-right">
            <label>
              ID
              <input type="text" value={formData.id} readOnly />
            </label>

            <label>
              Username
              <input type="text" value={formData.username} readOnly />
            </label>

            <label>
              Email
              <input type="email" value={formData.email} readOnly />
            </label>

            <label>
              Password
              <div className="password-field">
                <input
                  type={showPassword ? "text" : "password"}
                  value={formData.password}
                  readOnly
                />
                <span className="eye-icon" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                </span>
              </div>
            </label>

            {/* SECURITY SECTION */}
            <div className="security-section">
              <h3>Security & Access</h3>

              <label>
                Current Password
                <input
                  type="password"
                  name="currentPassword"
                  value={formData.currentPassword}
                  onChange={(e) =>
                    setFormData({ ...formData, currentPassword: e.target.value })
                  }
                />
              </label>

              <div className="security-buttons">
                <button className="btn" onClick={() => setShowModal(true)}>
                  Change Password
                </button>
                <button className="btn">Manage 2FA</button>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* ── CONFIRM MODAL ── */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">🔒</div>
            <h2>Update Password?</h2>
            <p>
              Are you sure you want to update your account password?<br />
              Make sure your current password is correct before confirming.
            </p>
            <div className="modal-buttons">
              <button className="modal-btn-cancel" onClick={() => setShowModal(false)}>
                Cancel
              </button>
              <button className="modal-btn-confirm" onClick={handleConfirm}>
                Yes, Update
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── SUCCESS TOAST ── */}
      {showToast && (
        <div className="toast">✅ Password updated successfully!</div>
      )}
    </>
  );
}