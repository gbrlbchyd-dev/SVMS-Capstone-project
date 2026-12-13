# Marcelino Fule Memorial College (MFMC)
# Student Violation Management System (SVMS Desktop)
## Official Client User Manual · Version 1.0.0

---

## Document Information

| Field | Details |
| :--- | :--- |
| **Application Name** | SVMS Desktop (`Student Violation Management System`) |
| **Version** | `1.0.0` |
| **Institution** | Marcelino Fule Memorial College (MFMC) |
| **Target Audience** | Primary Super Admin, Associate Super Admins, Department Guidance Counselors (Sub-Admins), and Incident Kiosk Users |
| **Platform** | Windows 10 / Windows 11 (64-bit Desktop Application) |
| **Architecture** | Offline-First Embedded Express Server + SQLCipher Encrypted Database + Windows DPAPI Vault |

---

## Chapter 1 · System Overview & Minimum Requirements

**SVMS Desktop** is an offline-first student discipline, incident reporting, investigation, and Good Moral clearance platform built specifically for **Marcelino Fule Memorial College (MFMC)**. All student records, confidential investigation narratives, evidence attachments, and audit trails are stored locally on the institution's workstation inside an encrypted **SQLCipher** database protected by **Windows DPAPI** and **AES-256-GCM** encryption.

### 1.1 Minimum Workstation Requirements
- **Operating System:** Windows 10 or Windows 11 (64-bit, `x64`).
- **Memory & Storage:** Minimum `4 GB` RAM (`8 GB` recommended); `1.5 GB` free disk space for application files, encrypted evidence, and rolling backups.
- **Display Resolution:** `1366 × 768` minimum (`1920 × 1080` recommended).
- **Authenticator App (Required for Personnel Login):** Google Authenticator, Microsoft Authenticator, Authy, or any RFC-6238 TOTP app on a mobile device.
- **Local Wi-Fi (Optional):** Required only when using **Upload via Phone (QR)** to transfer evidence photos/PDFs/videos from a smartphone to the desktop workstation.

### 1.2 Built-In Privacy & Security Protections
- **OS Screen-Capture Protection:** By default, SVMS enables Windows content protection so external screen-recording or screen-sharing tools cannot capture confidential student disciplinary data.
- **Loopback Network Isolation:** Administrative, student, and database APIs accept connections only from the local workstation (`127.0.0.1`). External devices on the local Wi-Fi can access only the time-limited, PIN-protected QR evidence upload portal.
- **Single-Instance Guard:** Opening SVMS Desktop while it is already running focuses the existing window rather than creating conflicting database processes.

---

## Chapter 2 · Installation, Upgrades & Cross-Device Setup

### 2.1 Installing SVMS Desktop on a Windows PC
1. Copy `SVMS-Setup-1.0.0.exe` to the target Windows workstation.
2. Double-click `SVMS-Setup-1.0.0.exe` to launch the setup wizard.
3. Choose the installation directory (or accept the default per-user directory) and click **Install**.
4. Keep **Run SVMS Desktop** checked and click **Finish** (Desktop and Start Menu shortcuts are created automatically).
5. On first launch, SVMS initializes its local writable encrypted database and handbook files inside `%APPDATA%\SVMS Desktop\db\` and seals a device-specific 256-bit **DPAPI** key.

![Installer Options](./assets/manual/screens/01-installer-options.png)
*Figure 2.0a: Windows NSIS Installer — Installation Options (`SVMS-Setup-1.0.0.exe`)*

![Installer Directory Selection](./assets/manual/screens/02-installer-directory.png)
*Figure 2.0b: Windows NSIS Installer — Destination Folder Selection*

![Installer Finish Screen](./assets/manual/screens/03-installer-finish.png)
*Figure 2.0c: Windows NSIS Installer — Completing Setup & Auto-Launch*

> [!IMPORTANT]
> Wait a few seconds on the **Starting SVMS Desktop...** splash screen during the very first launch while the local database and encrypted vault finish initializing.

![Boot Verification Splash](./assets/manual/screens/04-boot-splash.png)
*Figure 2.0d: First-Launch Local SQLCipher Vault Initialization Splash*

### 2.2 First-Time Account Setup vs. Pre-Seeded Installer
- **Pre-Seeded Institution Build:** Existing MFMC administrator and department counselor accounts are already present in the database. On your first login on a new laptop, verify your password and 6-digit authenticator code (or complete the guided 2FA re-pairing prompt if prompted).
- **Clean Empty Build:** If no accounts exist yet, SVMS opens the **Initial Super Admin Setup** wizard (`Create Primary Super Admin`) where you set your employee ID, username, email, password, and bind your 2FA authenticator app, then save your emergency recovery keys.

![Figure 2.1: Initial Super Admin Setup Wizard](./assets/manual/fig-02-setup-annotated.png)
*Figure 2.1: Initial Super Admin Setup Wizard — Step 1 Account Credentials*

| Callout | Control / Interface Element | Operational Guidance |
| :---: | :--- | :--- |
| **[1]** | **3-Stage Progress Rail** | Tracks Step 1 (Credentials), Step 2 (2FA Binding), and Step 3 (Recovery Vault). |
| **[2]** | **Full Name & Profile Inputs** | Enter administrator full name, spaceless username, and institutional email. |
| **[3]** | **Master Password Policy** | Set and confirm a strong administrative password (8+ chars, upper/lower, number). |
| **[4]** | **Continue to 2FA Setup** | Validates profile fields and advances to authenticator QR provisioning. |

![Figure 2.2: Initial Setup Step 2 Authenticator QR Binding](./assets/manual/fig-02b-setup-2fa-annotated.png)
*Figure 2.2: Initial Setup — Step 2 Authenticator QR Pairing (`1` QR Matrix, `2` Base32 Secret Key, `3` 6-Digit Verification Slots, `4` Vault Creation Action)*

![Figure 2.3: Initial Setup Step 3 Emergency Recovery Vault](./assets/manual/screens/07-initial-setup-step3-recovery.png)
*Figure 2.3: Initial Setup — Step 3 Single-Use Emergency Recovery Vault & Download*

### 2.3 Upgrading or Moving to Another Laptop
- **Upgrading In-Place:** Running a newer `SVMS-Setup-1.0.0.exe` preserves your existing `%APPDATA%\SVMS Desktop\db\` records. Any outdated machine-bound TOTP keys are automatically healed or routed to safe 2FA re-pairing without losing data or burning login attempts.
- **Moving Live Records to Another Laptop:** Export an encrypted **`.svms-enc`** backup from **Settings → Profile & Security** on Laptop A, install SVMS Desktop on Laptop B, sign in, and restore the `.svms-enc` file on Laptop B.

---

## Chapter 3 · User Roles & Access Control Matrix

| Capability / Module | Primary Super Admin | Associate Super Admin | Department Sub-Admin | Public / Anonymous Kiosk |
| :--- | :---: | :---: | :---: | :---: |
| **System-Wide Dashboard & Analytics** | Full (All 4 Depts) | Full (All 4 Depts) | Assigned Dept Only | No |
| **Student Violations & Complaints** | All Departments | All Departments | Assigned Dept Only | File Complaint Only |
| **Investigation Reports & Due Process PDFs** | All Departments | All Departments | Assigned Dept Only | No |
| **Resolved Cases & Appeals** | All Departments | All Departments | Assigned Dept Only | No |
| **Good Moral Certificates (Single & Batch)** | All Departments | All Departments | Assigned Dept Only | No |
| **3+ Repeat Offender Formal Resolutions** | Yes | Yes | No | No |
| **Student Bulk SQLite Import** | Yes | Yes | No | No |
| **Student Handbook Editing & DOCX/PDF Circulars** | Yes | Yes | Read-Only | Offense List Only |
| **User Management (Sub-Admins & Associates)** | Yes | Sub-Admins Only | No | No |
| **Transfer Primary Super Admin Ownership** | Yes | No | No | No |
| **Encrypted Database Backup & Restore (`.svms-enc`)** | Yes | Yes | No | No |
| **SHA-256 Audit Log Chain Verification** | Yes | Yes | No | No |

> [!NOTE]
> **Strict Department Isolation:** Department Sub-Admins (`Elementary`, `Junior High School`, `Senior High School`, `College`) can view and manage only students, complaints, investigations, and certificates belonging to their assigned department.

---

## Chapter 4 · Signing In, 2FA & Emergency Recovery

### 4.1 Standard Sign-In (Password + 6-Digit Authenticator Code)
1. On the login portal, verify the **Authorized Personnel** tab is active.
2. Select your role: **Super Admin** (Primary or Associate) or **Sub Admin** (Department Counselor).
3. Enter your **Email or username** and **Password**, then click **Sign In**.
4. Open your mobile authenticator app and enter the **6-digit authenticator code** before the `Refreshes in Xs` timer expires.
5. Click **Verify & Sign In** to open your dashboard.

### 4.2 Fixing Authenticator Time Drift
If your 6-digit code is rejected even though you typed it accurately, your workstation clock and phone clock may be slightly out of sync:
1. Click the **`Refreshes in Xs`** badge above the 6-digit code boxes to open the **Clock Calibrator**.
2. Click **`Resync UTC`** to synchronize with authoritative UTC time (if online), or use **`-1s` / `+1s`** to fine-tune the offset manually.

![Figure 4.1: Personnel Sign-In Portal and 2FA Calibrator](./assets/manual/fig-04-login-annotated.png)
*Figure 4.1: Authorized Personnel Sign-In Portal*

| Callout | Control / Interface Element | Operational Guidance |
| :---: | :--- | :--- |
| **[1]** | **Portal Mode Tabs** | Switch between **Authorized Personnel** login and public **Report Incident** intake. |
| **[2]** | **Role Selector Toggle** | Select **Super Admin** (Primary/Associate) or **Sub Admin** (Department Counselor). |
| **[3]** | **Username / Email Input** | Enter institutional username or email address followed by your password. |
| **[4]** | **Forgot Password Recovery** | Open offline recovery reset using your single-use `XXXXX-XXXXX-XXXXX` key. |
| **[5]** | **Sign In Action** | Verifies credentials and proceeds to Step 2 (`2FA Authenticator Verification`). |

![Figure 4.2: Sub-Admin Role Selection View](./assets/manual/screens/09-login-subadmin-toggle.png)
*Figure 4.2: Department Sub-Admin Sign-In Toggle State*

![Figure 4.3: Step 2 2FA Code & Built-In UTC Clock Calibrator](./assets/manual/screens/10-login-2fa-clock-calibrator.png)
*Figure 4.3: 6-Digit TOTP Verification with Built-In UTC Clock Offset Calibrator*

![Figure 4.4: Offline Password Reset via Recovery Vault Key](./assets/manual/screens/11-login-forgot-password-recovery.png)
*Figure 4.4: Offline Account Password Reset Using Single-Use Recovery Key*

### 4.3 Login Lockout Policy
- **5 consecutive wrong password or 2FA attempts** trigger a temporary **15-minute lockout** for that account/IP.
- Stale non-locked attempt counters automatically expire after 15 minutes.
- Authenticator decryption checks during cross-device re-pairing **never** count as failed login attempts.

### 4.4 Using Emergency Recovery Keys & Password Reset
- **Lost Phone / Cannot Access Authenticator:** On the 2FA screen, click **Use an emergency recovery key** and enter one of your single-use codes (`XXXXX-XXXXX-XXXXX`). SVMS will guide you to bind a new authenticator QR code immediately.
- **Forgot Password:** Click **Forgot password?** on the login screen, enter your email/username, provide an emergency recovery key, and set a new password. Each recovery key is single-use and automatically replaced once consumed.

---

## Chapter 5 · Public Incident Reporting & QR Mobile Evidence Upload

Anyone on the workstation (students, faculty, staff, guardians, or confidential informants) can submit an incident report **without logging in**.

### 5.1 Submitting an Incident Report (Kiosk Mode)
1. On the login screen, click the **Report Incident** tab at the top (or navigate to `/complain_form`).
2. **Section 01 — Reporter Identity:**
   - Check **Submit Anonymously (Confidential Informant)** if you wish to remain unnamed. *No personal details are required and no student account is created.*
   - Otherwise, select your role (**Student**, **Faculty / Staff**, **Parent / Guardian**, **Visitor / Witness**) and fill in your details.
3. **Section 02 — Respondent(s):** Search or enter the involved student's name, ID/LRN, department, year level, and section. You may add multiple respondents, victims, and witnesses.
4. **Section 03 — Incident Details:** Choose the **Date of Incident** (`Today` shortcut available), **Time** (`Just Now` shortcut available), **Location**, **Violation Category**, and **Detailed Narration**.
5. **Section 04 — Supporting Evidence (Optional):** Attach files from the computer or via **Upload via Phone (QR)**.
6. Click **Submit Incident Report**. Save or print the **Incident Reference Code** (`CASE-LO-*`, `CASE-MO-*`, or `CASE-GO-*`).

![Figure 5.1: Public / Anonymous Incident Reporting Kiosk](./assets/manual/fig-05-kiosk-annotated.png)
*Figure 5.1: Public and Anonymous Incident Reporting Kiosk (Stage 1 of 2)*

| Callout | Control / Interface Element | Operational Guidance |
| :---: | :--- | :--- |
| **[1]** | **Anonymous Informant Toggle** | Recommended default; submits without collecting personal identity or accounts. |
| **[2]** | **Respondent Student Lookup** | Search or enter the reported student's name/LRN to auto-route to their department. |
| **[3]** | **Respondent Department** | Select Elementary, Junior High, Senior High, or College when reporting manually. |
| **[4]** | **Next Stage Button** | Advances cleanly to **Stage 2: Incident & Evidence** (`Scan QR from Phone`). |

### 5.2 Uploading Evidence from a Phone via QR Code
1. Click **Upload via Phone (QR)** inside the Complaint Form.
2. Scan the QR code using your smartphone camera (phone and PC must be on the **same local Wi-Fi**).
3. On your phone browser, enter the **4-digit PIN** shown on the kiosk screen.
4. Select up to **10 files** (`JPG`, `PNG`, `PDF`, or `MP4`, maximum **10 MB per file**).
5. The files transfer directly over local Wi-Fi into the encrypted evidence vault within the **10-minute** session window.

![Figure 5.2: QR Code Mobile Evidence Upload Portal](./assets/manual/fig-05-qr-upload-annotated.png)
*Figure 5.2: Offline LAN Phone Evidence Transfer Modal (Awaiting Phone)*

| Callout | Control / Interface Element | Operational Guidance |
| :---: | :--- | :--- |
| **[1]** | **Dynamic Session QR Code** | Scan with smartphone camera over the same local Wi-Fi network. |
| **[2]** | **One-Time 4-Digit PIN** | Auto-filled via QR or verified manually inside the phone intake page. |
| **[3]** | **3-Step Pairing Instructions** | Guides the complainant through Wi-Fi check, QR scan, and 10 MB file rules. |
| **[4]** | **Local LAN Transfer Link** | Displays direct workstation URL with one-click **Copy Link** fallback. |

![Figure 5.3: Mobile Phone Browser Evidence Intake UI](./assets/manual/screens/14-p2p-mobile-browser-upload.png)
*Figure 5.3: Responsive Mobile Browser Intake Portal (`390x844` Phone Viewport)*

![Figure 5.4: Desktop P2P Transfer Modal — SHA-256 Verified Staged Queue](./assets/manual/screens/15-p2p-desktop-received-queue.png)
*Figure 5.4: Desktop Modal Showing Synced Evidence Files with Live SHA-256 Integrity Digests*

---

## Chapter 6 · Dashboards, Analytics & Report Exports

### 6.1 Super Admin & Department Dashboards
- **Super Admin (`/dash`):** Displays institution-wide KPIs (Total Enrolled Students, Active Violators, Recorded Violations, Filed Complaints, Victims, Witnesses), department breakdowns, severity counts (`Light`, `Major`, `Grave`), and multi-year trend charts.
- **Department Sub-Admin Dashboards (`/elemdash`, `/jhdash`, `/shdash`, `/collegedash`):** Displays the same interactive KPI cards, severity distribution, and quick-action links scoped strictly to that counselor's department.
- **Interactive Drill-Downs:** Click any KPI card or chart segment to open the **Drill-Down Modal** showing the exact underlying student/case records.

![Figure 6.1: Super Admin Multi-Department Executive Dashboard](./assets/manual/fig-06-superadmin-dash-annotated.png)
*Figure 6.1: Super Admin Multi-Department Executive Dashboard*

| Callout | Control / Interface Element | Operational Guidance |
| :---: | :--- | :--- |
| **[1]** | **Highlighted Institutional KPI** | Total violations counter alongside live Active vs. Resolved breakdown. |
| **[2]** | **Severity Breakdown Panel** | Click **Light (LO)**, **Major (MO)**, or **Grave (GO)** cards to open drill-down modals. |
| **[3]** | **Interactive Offense Charts** | Hover or click chart segments and top-offense bars to inspect matching cases. |
| **[4]** | **Export & PDF Report Action** | Export tabular spreadsheets or generate formatted Institutional Summary PDFs. |

![Figure 6.2: Department Guidance Counselor Dashboard](./assets/manual/fig-06-subadmin-dash-annotated.png)
*Figure 6.2: Department Guidance Counselor (Sub-Admin) Operational Dashboard*

| Callout | Control / Interface Element | Operational Guidance |
| :---: | :--- | :--- |
| **[1]** | **Department Scoped Title** | Displays the counselor's locked school level (e.g., Elementary Department). |
| **[2]** | **Term Filter & Action KPIs** | Filter by term (`All`, `1st Term`, `2nd Term`, `3rd Term`) and inspect active counts. |
| **[3]** | **Cases by Grade / Year Level** | Click any grade tile to inspect records strictly for that level. |
| **[4]** | **Department-Locked Sidebar** | Collapsible navigation rail scoped exclusively to the assigned department. |

![Figure 6.3: Dashboard Severity Drill-Down Modal](./assets/manual/screens/17-dashboard-drilldown-modal.png)
*Figure 6.3: Interactive Severity Drill-Down Modal (`CASE-LO · Light Offenses`)*

![Figure 6.4: Topbar Academic Calendar Popover](./assets/manual/screens/18-header-calendar-popover.png)
*Figure 6.4: Topbar Calendar & Active School Year Overview Popover*

![Figure 6.5: Topbar Incident Notification Center](./assets/manual/screens/19-header-incident-notifications.png)
*Figure 6.5: Live Unread Incidents & 3+ Infractions Alert Popover*

![Figure 6.6: Expanded Unified Navigation Sidebar](./assets/manual/screens/20-sidebar-navigation-expanded.png)
*Figure 6.6: Expanded Navigation Drawer (`Ctrl + B`) Showing Hierarchical Modules*

### 6.2 Academic Year Filter & Official Exports
- Use the **Academic Year Selector Banner** at the top to switch between the active school year, archived school years, or **All Years**.
- Click **Export** in dashboards or tables to generate formatted **PDF Reports** (with MFMC seal and signatory block) or **Excel (`.xlsx`)** spreadsheets.

---

## Chapter 7 · Student Directory, ID Standards & Bulk Import

### 7.1 Student ID & Strand Rules
| Department | ID Format Rule | Additional Required / Supported Fields |
| :--- | :--- | :--- |
| **Elementary** | **DepEd LRN:** Exactly **12 digits** (e.g., `402615000101`) | Grade 1 – Grade 6, Section |
| **Junior High School** | **DepEd LRN:** Exactly **12 digits** (e.g., `402615000201`) | Grade 7 – Grade 10, Section |
| **Senior High School** | **DepEd LRN:** Exactly **12 digits** (e.g., `402615000301`) | Grade 11 – Grade 12, **Strand** (`STEM`, `ABM`, `HUMSS`, `GAS`, `TVL`), Section |
| **College** | **College Student ID:** `5–20` alphanumeric/hyphen characters (e.g., `2026-00101`) | 1st Year – 4th Year, Course/Section |

### 7.2 Bulk Importing Students from SQLite (`Super Admin`)
1. Open any Department Roster page and click **Import Student Database**.
2. Upload a valid `.sqlite` / `.db` file (maximum `50 MB`).
3. Choose the import mode:
   - **Upsert (Update existing + Insert new)** or **Insert Only**.
   - Optional rollover action (e.g., mark graduating seniors or missing students inactive).
4. Review the preview table and click **Confirm Import** (imports thousands of records in under 1 second).

![Figure 7.1: Student Directory and Master Enrollment Roster](./assets/manual/fig-07-student-roster-annotated.png)
*Figure 7.1: Student Directory, Department Tabs and Master Roster*

| Callout | Control / Interface Element | Operational Guidance |
| :---: | :--- | :--- |
| **[1]** | **Universal Search Bar** | Instant multi-field search by 12-digit LRN, student ID, last name, or section. |
| **[2]** | **Department Filter Tabs** | Switch roster view between Elementary, Junior High, Senior High, and College. |
| **[3]** | **Student Roster Data Grid** | Click **Profile** on any row to open full conduct history and certificate controls. |
| **[4]** | **Export PDF Action** | Generate formatted department rosters or spreadsheet exports (`.xlsx`). |

![Figure 7.2: Bulk SQLite Student Database Import Modal](./assets/manual/screens/23-student-sqlite-import-modal.png)
*Figure 7.2: Upload & Sync Student Database Masterlist (`.sqlite` / `.db`)*

![Figure 7.3: Individual Student Conduct & Good Moral Profile](./assets/manual/screens/24-student-profile-detail.png)
*Figure 7.3: Individual Student Conduct Dossier & Violation History Detail View*

---

## Chapter 8 · End-to-End Case Management Lifecycle

### 8.1 Case Reference Severity Codes
SVMS automatically assigns a severity-prefixed Case Reference Number to every complaint, escalating to the highest severity present:
- **`CASE-GO-<id>` (Grave Offense):** Highest priority (e.g., bullying, physical assault, weapons, substance use, vandalism, theft, cyberbullying).
- **`CASE-MO-<id>` (Major Offense):** Moderate/major infractions (e.g., cheating, cutting classes, smoking, PDA, disrespect).
- **`CASE-LO-<id>` (Light Offense):** Minor infractions (e.g., tardiness, uniform/ID violation, littering).

### 8.2 Step-by-Step Case Workflow
1. **Student Violations:** Log a direct violation or view all active and historical infractions per student. Resolving a violation automatically removes the student from the active `Violations Only` queue while retaining their history.

![Figure 8.1: Student Violations Workspace](./assets/manual/fig-08-violations-annotated.png)
*Figure 8.1: Student Violations Workspace and Intake Actions*

| Callout | Control / Interface Element | Operational Guidance |
| :---: | :--- | :--- |
| **[1]** | **Add Violation Button** | Open the multi-student intake modal to record a direct violation entry. |
| **[2]** | **Actions & 3+ Offenses Menu** | Access repeat-offender formal resolution queue and roster export actions. |
| **[3]** | **Violations Data Table** | Inspect severity badges (`Light`, `Major`, `Grave`), offense count, and **Inspect** actions. |

![Figure 8.1b: Repeat Offenders & 3+ Offenses Resolution Modal](./assets/manual/screens/26-repeat-offender-resolution-modal.png)
*Figure 8.1b: Disciplinary Resolutions & 3+ Offenses Flagged Students Modal*

![Figure 8.1c: Formal Complaints Intake Workspace](./assets/manual/screens/27-complaints-workspace.png)
*Figure 8.1c: Internal 4-Stage Complaint Filing Workspace (`/complain`)*

![Figure 8.1d: Active Investigation Queue](./assets/manual/screens/28-investigations-queue.png)
*Figure 8.1d: Active Due-Process Investigation Queue (`/investigation`)*

2. **Complaints:** Review incoming public/kiosk or admin-filed complaints, inspect attached evidence in the **in-app evidence viewer modal**, and mark complaints as reviewed.
3. **Investigations & Investigation Report:**
   - Open an investigation dossier for a complaint. Confidential fields (`Respondent Summary`, `Complainant Summary`, `Evidence/Witness Summary`, `Case Notes`, `Appeal Notes`) are automatically **encrypted at rest**.
   - Schedule hearings, record **Parent/Guardian Notification**, and generate a **Written Due Process Notice PDF**.
   - **DepEd Order No. 40, s. 2012 Safeguard:** For Basic Education students (`Elementary`, `JHS`, `SHS`), SVMS blocks resolving a case with **Suspension** or **Expulsion** unless parent/guardian notification details are recorded.
   - Change status to **Resolved** (or `Closed` / `Dismissed` / `Completed`) to automatically sync linked violations and close the case.

![Figure 8.2: Investigation Report and Due Process Workspace](./assets/manual/fig-08-investigations-annotated.png)
*Figure 8.2: 4-Stage Formal Investigation Report & Due Process Workflow*

| Callout | Control / Interface Element | Operational Guidance |
| :---: | :--- | :--- |
| **[1]** | **4-Stage Investigation Rail** | Navigate through Complaint Summary, Findings, Investigation Status, and Recommendation. |
| **[2]** | **Encrypted Metadata & Statements** | Review case reference metadata, hearing dates, guardian notifications, and findings. |
| **[3]** | **Case Summary & Readiness Rail** | Real-time DepEd Order No. 40 readiness checklist before case resolution. |

![Figure 8.2b: Resolved Cases Archive & Appeals](./assets/manual/screens/30-resolved-cases-appeals.png)
*Figure 8.2b: Finalized Cases Archive, Appeals & Case Dossier Exports*

4. **Resolved Cases:** Browse finalized cases, record **Appeals**, and download official **Resolved Case Dossier PDFs**.
5. **Repeat Offenders (`3+` Offenses — Super Admin):** In **Student Violations → Repeat Offenders**, issue a formal **Disciplinary Resolution (`RES-YYYY-XXXX`)** for any student with 3 or more recorded offenses, optionally marking all open violations resolved in one step.

### 8.3 Good Moral Certificates
1. Open **Good Moral** from the sidebar.
2. Check each student's **Clearance Status**:
   - **Eligible (Cleared):** Zero active/unresolved violations.
   - **Blocked:** Has at least one pending or under-investigation violation (must be resolved first).
3. Select a **Purpose** (e.g., `Enrollment / Admission`, `Transfer Credentials`, `Scholarship Application`, `Graduation Clearance`, `Employment / OJT`, `Board / Licensure Examination`, or `Custom Purpose`).
4. Click **Preview / Issue PDF** for a single student (`GMC-YYYY-XXXX`) or select multiple eligible students for **Batch Certificate Issuance**.

![Figure 8.3: Good Moral Clearance and Certificate Issuance](./assets/manual/fig-08-resolved-goodmoral-annotated.png)
*Figure 8.3: Good Moral Clearance Workspace and Certificate Generation*

| Callout | Control / Interface Element | Operational Guidance |
| :---: | :--- | :--- |
| **[1]** | **Search & Purpose Controls** | Search students by name/LRN, filter by clearance status, and set certificate purpose. |
| **[2]** | **Eligibility & PDF Controls** | Verify `Good standing` / `Cleared (Resolved)` badges and download official `GMC` PDFs. |

---

## Chapter 9 · Student Handbook & Policy Management

- **Viewing the Handbook:** Available to all personnel (scoped to their department or Master Handbook). Includes full-text search and downloadable PDF circulars.
- **Editing & Revisions (`Super Admin` / `Associate Super Admin`):**
  - Edit Markdown pages or structured **Offense Rules** (`Minor` / `Major` / `Grave` with 1st/2nd/3rd offense sanctions).
  - **Import / Export `.docx`:** Upload a Word document to update handbook sections or export the live handbook as a formatted `.docx`.
  - **Official PDF Circulars:** Attach a signed PDF circular per scope (`master`, `elementary`, `junior_high`, `senior_high`, `college`) and restore prior revisions anytime from revision history.

![Figure 9.1: Interactive Student Handbook and Offense Matrix](./assets/manual/fig-09-handbook-annotated.png)
*Figure 9.1: Interactive Student Handbook and Sanctions Matrix*

| Callout | Control / Interface Element | Operational Guidance |
| :---: | :--- | :--- |
| **[1]** | **Severity Category Tabs** | Switch rules across **Light Offenses**, **Major Offenses**, and **Grave Offenses**. |
| **[2]** | **Quick-Add Violation Bar** | Inline rule creation specifying 1st, 2nd, and 3rd offense sanctions. |
| **[3]** | **Upload Word Handbook (`.docx`)** | Import or synchronize updated handbook tables directly from Word documents. |
| **[4]** | **Live Rule Filter Input** | Quickly locate any violation entry using keyboard search (`/` or `Ctrl+K`). |

---

## Chapter 10 · Settings, Academic Periods & User Management

### 10.1 Academic Period Settings
- Configure the active **School Year** (e.g., `2026-2027`) and per-department grading terms (**Quarter** `1–4`, **Trimester** `1–3`, or **Semester** `1–2`).

### 10.2 User Management (`Super Admin`)
- **Department Sub-Admins:** Add counselors, edit profile/department assignments, transfer caseloads, or delete accounts (deleting a Sub-Admin preserves historical audit log entries without breaking the SHA-256 chain).
- **Associate Super Admins:** Grant or revoke institution-wide access, permanently disable compromised accounts, or **Transfer Primary Ownership** (Primary Super Admin only).

![Academic Period & Enrollment Sync](./assets/manual/screens/33-academic-period-settings.png)
*Figure 10.0: Academic Period Lifecycle & School Year Configuration (`/acad_period`)*

![Figure 10.1: Settings and User Account Administration](./assets/manual/fig-10-settings-users-annotated.png)
*Figure 10.1: User Accounts, Associates & Department Counselor Governance*

| Callout | Control / Interface Element | Operational Guidance |
| :---: | :--- | :--- |
| **[1]** | **Refresh Roster Action** | Synchronize live Super Admin, Associate, and Counselor status counts. |
| **[2]** | **Search & Account Role Tabs** | Filter roster across All Accounts, Super Admins, Counselors, or Vacant seats. |
| **[3]** | **Primary & Associate Cards** | Inspect active credentials, 2FA verification badges, and role transfer controls. |
| **[4]** | **Account & 2FA Status Summary** | Live staffing ledger verifying all 4 academic departments have 2FA active. |

### 10.3 Profile, E-Signature & Institutional Settings (`Settings → Profile & Security`)
- Update full name, contact info, profile photo, or password.
- **Digital Signature:** Upload or draw your signatory signature for official Good Moral Certificates, Investigation Reports, and Due Process Notices.
- **Active Sessions:** View current session metadata and click **Terminate Other Sessions** if needed.
- **2FA Migration & Recovery Keys:** Re-bind your authenticator app to a new phone or regenerate emergency recovery keys (with configurable key length policies for Super Admin vs. Sub-Admin).
- **Institutional Settings:** Customize Institution Name, Subhead, Institution President/Signatory name, and Seal text.

![Profile & Digital Signatory Seal](./assets/manual/screens/35-settings-profile-signature.png)
*Figure 10.2: Administrator Profile, Wet-Ink/Digital Signature & Active Sessions*

---

## Chapter 11 · Audit Logs, Encrypted Backups (`.svms-enc`) & Recovery

### 11.1 Tamper-Evident Activity Logs
- Every login, creation, edit, export, and security event is recorded in `activity_logs` with a **SHA-256 cryptographic hash chain** (`prev_hash` → `entry_hash`) and protected by SQLite `UPDATE`/`DELETE` immutability triggers.
- Super Admins can click **Verify Hash Chain** in **Activity Log** at any time to confirm `100%` log integrity.

### 11.2 Encrypted Database Backup & Restore (`.svms-enc`)
1. Go to **Settings → Profile & Security → Encrypted Database Backup**.
2. **To Export:** Enter your password (and 2FA code if enabled) and click **Download Encrypted Backup** to save `svms-mfmc-backup-YYYY-MM-DD.svms-enc` (gzip-compressed + `AES-256-GCM` encrypted).
3. **To Verify or Restore:** Select a `.svms-enc` file, enter the backup password, and click **Verify Archive Integrity** or **Restore Database**. SVMS verifies the `SVMSENC1` header, GCM authentication tag, and SQLite `PRAGMA quick_check` before hot-swapping the live database.
4. **Automatic Rolling Snapshots:** SVMS Desktop automatically saves up to **7 rolling encrypted recovery snapshots** in `%LOCALAPPDATA%\SVMS Desktop\recovery-snapshots\` and auto-recovers if the active database file goes missing.

![Figure 11.1: Cryptographic Activity Log and Encrypted Backups](./assets/manual/fig-11-audit-backups-annotated.png)
*Figure 11.1: Tamper-Evident Activity Log & SHA-256 Chain Verification*

| Callout | Control / Interface Element | Operational Guidance |
| :---: | :--- | :--- |
| **[1]** | **Search & Department Filters** | Search logs by operator, action ID, record reference, or department scope. |
| **[2]** | **Immutable Activity Event Table** | Inspect chronologically chained events (`Login`, `Added`, `Edited`, `Exported`). |
| **[3]** | **Live Chain Integrity Badge** | Confirms continuous cryptographic validation across all logged audit rows. |
| **[4]** | **SHA-256 Event Details Card** | Displays exact operator, loopback/client IP, timestamp, and entry digest. |

![Encrypted Database Backup & Restore](./assets/manual/screens/36-settings-encrypted-backup-restore.png)
*Figure 11.2: Encrypted `.svms-enc` Database Backup & Disaster Restore Controls*

---

## Chapter 12 · Keyboard Shortcuts & Troubleshooting FAQ

### 12.1 Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| **`Ctrl + B`** (or `Cmd + B`) | Toggle expanded **Unified Navigation Sidebar** |
| **`Ctrl + K`** or **`/`** | Focus active search input across tables and workspaces |
| **`Esc`** | Close active modal, popover, or expanded navigation panel |
| **`Ctrl + Shift + D`** | Toggle **In-App QA & Bug Inspector Panel** (Desktop menu) |
| **`Ctrl + Shift + T`** | Run Automated System & API Self-Test |
| **`Ctrl + Shift + E`** | Export Developer Diagnostics JSON Report |
| **`F12`** | Toggle Developer Tools |

![Desktop QA Diagnostics Overlay](./assets/manual/screens/38-desktop-qa-inspector-overlay.png)
*Figure 12.1: Built-In Electron QA & Database Integrity Inspector Overlay (`Ctrl + Shift + D`)*

### 12.2 Troubleshooting FAQ

- **"Invalid or expired 6-digit authenticator code":**
  Click **`Refreshes in Xs`** → **`Resync UTC`**, or use `+1s` / `-1s` to align with your phone clock. If you changed phones, click **Use an emergency recovery key** to re-pair.
- **"Authenticator key on this device cannot be decrypted":**
  Ensure you are running **SVMS Desktop v1.0.0** or newer. On startup, the app auto-heals portable keys or automatically opens the **2FA Re-Enrollment** QR screen after you enter your password (no login attempts are burned).
- **Locked out after 5 failed attempts:**
  Wait **15 minutes** for the automatic lockout timer to expire, or use an authorized Super Admin / recovery workflow once unlocked.
- **Phone cannot open the QR Evidence Upload page:**
  Confirm both the workstation and smartphone are connected to the **same local Wi-Fi network** (not cellular data), and check that Windows Firewall allows SVMS Desktop on private/local networks.
- **Screen looks black in screenshots or Zoom/OBS screen share:**
  This is expected behavior caused by SVMS's built-in **OS Screen-Capture Protection** to protect confidential student records.
