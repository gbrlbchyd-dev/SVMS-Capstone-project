# SVMS Desktop — ISO/IEC 25010 Software Product Quality Benchmark Report

- **Generated:** 2026-12-03T19:35:45.798Z
- **Standard Alignment:** ISO/IEC 25010:2011 (8 Product Quality Characteristics) + ISO/IEC 25010:2023 Safety
- **Overall ISO/IEC 25010:2011 Score (8 Core Characteristics):** **95.8%** — **4.83 / 5.00 (Highly Acceptable)**
- **Overall ISO/IEC 25010:2023 Score (Including Safety):** **96.3%** — **4.85 / 5.00 (Highly Acceptable)**

---

## Executive Scorecard

| ISO/IEC 25010 Characteristic | Sub-Characteristics Covered | Automated Checks | Score (%) | Rating (1–5 Scale) | Qualitative Verdict |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **1. Functional Suitability** | Completeness, Correctness, Appropriateness | 4/4 | **100%** | **5.00** | Highly Acceptable |
| **2. Performance Efficiency** | Time Behavior, Resource Utilization, Capacity (>5,000–15,000+ Students) | 4/4 | **100%** | **5.00** | Highly Acceptable |
| **3. Compatibility** | Co-existence, Interoperability | 3/3 | **100%** | **5.00** | Highly Acceptable |
| **4. Usability (Interaction Capability)** | Recognizability, Learnability, Operability, Error Protection, UI Aesthetics, Accessibility | 3/3 | **100%** | **5.00** | Highly Acceptable |
| **5. Reliability** | Maturity, Availability, Fault Tolerance, Recoverability | 3/3 | **100%** | **5.00** | Highly Acceptable |
| **6. Security** | Confidentiality, Integrity, Non-repudiation, Accountability, Authenticity | 3/3 | **100%** | **5.00** | Highly Acceptable |
| **7. Maintainability** | Modularity, Reusability, Analysability, Modifiability, Testability | 2/3 | **66.7%** | **3.67** | Acceptable |
| **8. Portability (Flexibility)** | Adaptability, Installability, Replaceability | 3/3 | **100%** | **5.00** | Highly Acceptable |
| **9. Safety (ISO/IEC 25010:2023 Extension)** | Operational Constraint, Risk Identification, Fail-Safe Student Privacy | 2/2 | **100%** | **5.00** | Highly Acceptable |
| **OVERALL (ISO 25010:2011 Core 8)** | All 8 Core Characteristics | 25/26 | **95.8%** | **4.83** | **Highly Acceptable** |
| **OVERALL (ISO 25010:2023 All 9)** | Core 8 + Safety | 27/28 | **96.3%** | **4.85** | **Highly Acceptable** |

---

## Detailed Evidence by Characteristic

### 1. Functional Suitability — 100% (5.00 / 5.00 · Highly Acceptable)
*Sub-characteristics: Completeness, Correctness, Appropriateness*

| Probe / Control | Status | Empirical Evidence |
| :--- | :---: | :--- |
| Business rule regression suite (DepEd LRN, College ID, CASE-GO, TOTP, Archive) | **PASS** | 8/8 rule checks passed in isolated SQLite sandbox |
| Functional E2E workflows (Cap A1–A6: intake, encrypted vault, 3+ resolutions, audit chain) | **PASS** | A1–A6 6/6 checks passed |
| Desktop diagnostics functional & DB schema checks | **PASS** | 33/33 integration & schema checks passed |
| Robust 5-layer PDF watermark & document verification pipeline | **PASS** | pdfWatermark.ts + /api/pdf-verifications ledger active |

### 2. Performance Efficiency — 100% (5.00 / 5.00 · Highly Acceptable)
*Sub-characteristics: Time Behavior, Resource Utilization, Capacity (>5,000–15,000+ Students)*

| Probe / Control | Status | Empirical Evidence |
| :--- | :---: | :--- |
| 5,000-student bulk import & 25-worker concurrency SLAs (Cap C1–C3) | **PASS** | 5k import=139ms (35971.2 rows/s), boot=1002.8ms |
| Above-5k Scale: Paginated /api/students & drilldown at 15,090 students / 20,043 violations | **PASS** | students(p1/50)=27.69ms/71.08ms (22.0KB); drilldown(p1/50)=42.96ms |
| Above-5k Scale: Sub-100ms student quick lookup & 20,000-row chunked bulk import | **PASS** | search=72.53ms cold / 9.76ms warm; 20k chunked import=1410.7ms |
| Resource utilization: byte-bounded server LRU cache & trimmed production bundle | **PASS** | LRU cap=48MB; dist/assets=4.95MB, entryJS=165.0KB, woff2=357.5KB, legacy .woff=0B |

### 3. Compatibility — 100% (5.00 / 5.00 · Highly Acceptable)
*Sub-characteristics: Co-existence, Interoperability*

| Probe / Control | Status | Empirical Evidence |
| :--- | :---: | :--- |
| Multi-format institutional data interoperability (SQLite, XLSX, DOCX, PDF) | **PASS** | parse-sqlite + xlsx + docx + mammoth + jspdf/autotable integrated |
| Dual Electron offline file:// bridge & HTTP LAN server co-existence | **PASS** | Electron file:// bridge & loopback Express IPC verified |
| Cross-device DPAPI + portable AES-256-GCM credential interoperability | **PASS** | test-dpapi-electron.mjs passed |

### 4. Usability (Interaction Capability) — 100% (5.00 / 5.00 · Highly Acceptable)
*Sub-characteristics: Recognizability, Learnability, Operability, Error Protection, UI Aesthetics, Accessibility*

| Probe / Control | Status | Empirical Evidence |
| :--- | :---: | :--- |
| Accessible semantics & keyboard navigation coverage across React UI | **PASS** | 1134 aria-*/role=/alt= attributes across 161 TS/TSX files; Ctrl+K command palette active |
| Visual hierarchy, typography legibility (>=12px), and pagination craft | **PASS** | 12 workspaces enforce TablePagination; >=12px table floor & >=36px hit targets |
| User error protection & draft preservation | **PASS** | Strict ID/LRN HTTP 400 validation + localStorage complaint draft autosave |

### 5. Reliability — 100% (5.00 / 5.00 · Highly Acceptable)
*Sub-characteristics: Maturity, Availability, Fault Tolerance, Recoverability*

| Probe / Control | Status | Empirical Evidence |
| :--- | :---: | :--- |
| Database integrity, WAL journal readiness & rolling recovery snapshots | **PASS** | PRAGMA quick_check OK + WAL checkpoint & rolling snapshot lifecycle |
| Encrypted backup tamper resistance & hot live restore (Cap D1) | **PASS** | AES-256-GCM wrong-password & ciphertext tamper rejected (401); live restore passed |
| Fault tolerance against unrecoverable cross-device TOTP secrets & oversized uploads | **PASS** | Cross-device DPAPI reset self-heals on boot; Multer enforces 10MB/file limits |

### 6. Security — 100% (5.00 / 5.00 · Highly Acceptable)
*Sub-characteristics: Confidentiality, Integrity, Non-repudiation, Accountability, Authenticity*

| Probe / Control | Status | Empirical Evidence |
| :--- | :---: | :--- |
| Zero auth bypass, RBAC isolation, SQLi/XSS/Traversal & P2P PIN defenses (Cap B1–B8) | **PASS** | B1–B8 8/8 adversarial security checks passed |
| Immutable SHA-256 audit hash chain & SQLite trigger enforcement | **PASS** | 917+ audit chain rows & 2 immutable SQLite BEFORE UPDATE/DELETE triggers verified |
| Electron renderer sandboxing & cryptographic vault key separation | **PASS** | sandbox=true, contextIsolation=true, nodeIntegration=false across Electron windows |

### 7. Maintainability — 66.7% (3.67 / 5.00 · Acceptable)
*Sub-characteristics: Modularity, Reusability, Analysability, Modifiability, Testability*

| Probe / Control | Status | Empirical Evidence |
| :--- | :---: | :--- |
| Zero ESLint errors & clean TypeScript compilation (tsc --noEmit) | **PASS** | ESLint=0 errors, tsc=0 errors |
| Modular workspace architecture & automated regression testability | **PASS** | 11 workspaces, 39 shared libs, 5 automated test harnesses |
| Monolith size discipline advisory (backend <= 8,000 LOC & stylesheet <= 15,000 LOC) | **ADVISORY** | Honest advisory: server.js=18,337 LOC, src/styles.css=29,222 LOC (recommend progressive route/CSS extraction) |

### 8. Portability (Flexibility) — 100% (5.00 / 5.00 · Highly Acceptable)
*Sub-characteristics: Adaptability, Installability, Replaceability*

| Probe / Control | Status | Empirical Evidence |
| :--- | :---: | :--- |
| Clean zero-PII install seed DB & baseline handbooks ready for fresh machines | **PASS** | seed-sqlite.db (516KB): 0 accounts/students/cases, 2 markdown handbook baselines |
| Environment-isolated desktop cold startup (electron . --smoke-test) | **PASS** | Cold smoke=96ms, 11/11 APIs, 15/15 DB checks, 0 stderr |
| Path & environment configurability (SVMS_DB_PATH, SVMS_DIST_DIR, SVMS_EVIDENCE_DIR) | **PASS** | All storage paths externally configurable without rebuild |

### 9. Safety (ISO/IEC 25010:2023 Extension) — 100% (5.00 / 5.00 · Highly Acceptable)
*Sub-characteristics: Operational Constraint, Risk Identification, Fail-Safe Student Privacy*

| Probe / Control | Status | Empirical Evidence |
| :--- | :---: | :--- |
| Anonymous Informant isolation (0 student PII records generated) | **PASS** | A3 verified anonymous reporting logs complaint without creating student records |
| OS screen-capture lock & role-masked student identifiers | **PASS** | Electron setContentProtection enabled by default + maskStudentNumbers privacy flag |

