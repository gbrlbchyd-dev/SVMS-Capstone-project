# SVMS - Student Violation Monitoring System
## Project Context & Architecture Master Brief

> **Institution:** Marcelino Fule Memorial College (MFMC), Alaminos, Laguna, Philippines  
> **Environment:** Standalone Offline Desktop Kiosk / Administration Workstation  
> **Repository:** `svms-caps-project`

---

## 1. System Overview & Core Purpose
The **Student Violation Monitoring System (SVMS)** is an offline desktop administrative and intake platform designed for the MFMC Guidance Office. It centralizes student misconduct recording, informant incident complaints, disciplinary case investigations, and descriptive analytics across four distinct academic tiers:
1. **Elementary Department** (`elem`)
2. **Junior High School Department** (`jh`)
3. **Senior High School Department** (`sh`)
4. **College Department** (`col`)

---

## 2. Technology Stack Architecture

| Layer | Technologies | Role & Scope |
| :--- | :--- | :--- |
| **Presentation Tier** | React 19, TypeScript, Vite, React Router 7, Lucide Icons, Recharts | Interactive UI, KPI analytics, data tables, public intake forms, QR modals |
| **Application Tier** | Node.js, Express 5, Multer, Crypto, OS, QRCode | Local REST API, LAN IP discovery, file ingestion, session tokens |
| **Data Tier** | SQLite (`db/sqlite.db`), Scrypt password hashing | Local relational storage, encrypted auth hashes, evidence metadata |
| **Reporting / Export** | jsPDF, jspdf-autotable, HTML5 Canvas | Formal incident briefs and academic reports with official MFMC watermarks |

---

## 3. Security & Access Control Model

### A. Dual-Role Access Strategy (Landing View)
* **Informant Portal (Public Kiosk Mode):**
  * Zero credentials, zero account, no 2FA.
  * **Write-Only Privilege (`INSERT`):** Submits incident reports directly to SQLite with `PENDING_REVIEW` status.
  * Informants cannot view or query disciplinary history (Principle of Least Privilege).
  * **12-Second Kiosk Privacy Auto-Reset:** Displays a confirmation reference code (`REF-YYYY-XXXX`) and wipes form state from memory after 12 seconds.
* **Authorized Personnel Mode (Administrative Access):**
  * Super Admin & 4 Department Sub-Admins (Counselors).
  * **Multi-Factor Authentication (MFA):** Scrypt-hashed password + TOTP 6-digit 2FA (Google Authenticator / Duo).
  * **Single-Use Recovery Key Vault:** Five 20-character emergency keys. Used keys are permanently invalidated and replaced.
  * Role-Based Access Control (RBAC): Sub-Admins are strictly sandboxed to their assigned department's data.

### B. Offline Digital Evidence & Peer-to-Peer LAN Pipeline
* **Local Wi-Fi QR Code Transfer:** Desktop terminal discovers LAN IP (`192.168.x.x`) via `os.networkInterfaces()`, creates an ephemeral 5-minute session (`crypto.randomUUID()`), and shows a dynamic QR code.
* **Smartphone Connection:** Phone scans the QR code over the local Wi-Fi router (no internet required) and loads `/mobile-evidence`.
* **Chain of Custody:**
  1. **UUID v4 File Renaming:** Strips client file names to prevent path-traversal attacks.
  2. **Magic Number Signature Inspection:** Verifies file header bytes (JPEG, PNG, PDF, MP4).
  3. **SHA-256 Checksum:** Computes cryptographic hash upon arrival and records it immutably in SQLite.

---

## 4. Database Schema Summary (`db/sqlite.db`)

* **`admin` / `sub_admin`:** Administrator identities, scrypt hash, salt, department scope, active state, TOTP secrets.
* **`auth_sessions`:** HttpOnly session tracking, token hash, expiration timestamps.
* **`students`:** Student identification number, full name, department, grade/year level, section, guardian contact.
* **`violations`:** Disciplinary offenses, infraction severity, date of incident, academic year/period, assigned sanctions.
* **`complaints`:** Informant/complainant reports, respondent student ID, narrative testimony, status (`PENDING_REVIEW`, `INVESTIGATING`, `RESOLVED`).
* **`complaint_evidence`:** File name, original name, MIME type, file size, SHA-256 hash, physical disk path, timestamp.
* **`investigations`:** Formal hearing summaries, case notes, evidence cross-examination, recommended actions.
* **`academic_period`:** School year definitions, active quarter/semester toggle.
* **`activity_logs`:** Audit trail recording user actions, timestamps, and impacted entities.

---

## 5. UI/UX & Design System Tokens

* **Primary Colors:**
  * Institutional Emerald: `#14532d` (base), `#166534` (hover), `#ecfdf5` (tint)
  * Neutrals: `#0f172a` (Slate 900 text), `#64748b` (Slate 500), `#f8fafc` (Canvas), `#e2e8f0` (Borders)
* **Department Themed Accents:**
  * Elementary: Mint `#10b981` (`#ecfdf5` pill)
  * Junior High: Royal Blue `#2563eb` (`#eff6ff` pill)
  * Senior High: Warm Amber `#f59e0b` (`#fffbeb` pill)
  * College: Rose / Coral `#e11d48` (`#fff1f2` pill)
* **Navigation Architecture:**
  * Fixed 60px Topbar (`AppHeader.tsx`)
  * Unified Click-to-Toggle Sidebar (`AdminSidebar.tsx`): **No mouse-hover auto-expansion**. Toggled via dedicated button and persisted in `localStorage`.
  * Desktop Fluid Layout: Scrollable viewport canvas, container queries (`@container`), and height-aware breakpoints for 1366×768 school monitors up to 2K/4K displays.

---

## 6. Key Source Files Directory

```
svms-caps-project/
├── server.js                        # Express 5 backend, SQLite schema, auth & evidence transfer APIs
├── electron/                        # Desktop Electron main & preload scripts
├── scripts/                         # Diagnostic & verification scripts
├── src/
│   ├── main.tsx                     # React Router routes, global session timeout, providers
│   ├── App.tsx                      # Dual-access portal, login form, 2FA & recovery flows
│   ├── styles.css                   # Master stylesheet (tokens, fluid typography, auth, forms)
│   ├── assets/                      # Static branding images and SVG icons
│   ├── types/                       # TypeScript ambient module declarations
│   ├── lib/                         # API clients, severity rules, PDF exports, hooks & helpers
│   ├── components/                  # Shared UI components, headers, sidebars, modals & inputs
│   │   └── auth/                    # Initial setup, TOTP enrollment & sub-admin modals
│   ├── workspaces/                  # Role-shared feature workspaces (Violations, Complaints, Handbook, etc.)
│   ├── pages/                       # Super Admin & top-level route entry pages
│   └── departments/                 # Department counselor route modules
│       ├── college/
│       ├── elementary/
│       ├── junior-high/
│       └── senior-high/
└── db/
    ├── sqlite.db                    # Active SQLite database file
    ├── evidences/                   # Encrypted/isolated evidence storage
    ├── handbooks/                   # Department & master Markdown/DOCX handbook storage
    ├── schema/                      # svms.sql and svms.dbml reference schema files
    └── backups/                     # Historical SQLite database snapshots
```
