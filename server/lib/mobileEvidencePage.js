/**
 * Renders the self-contained, zero-CDN mobile evidence upload portal
 * served to smartphones on local LAN via GET /mobile-evidence.
 */
export function renderMobileEvidencePage({ session, pin }) {
  const safeSession = typeof session === "string" ? session.replace(/[^a-zA-Z0-9-]/g, "") : "";
  const safePin = typeof pin === "string" ? pin.replace(/\D/g, "").slice(0, 4) : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <meta name="theme-color" content="#072214">
  <title>MFMC SVMS · P2P Mobile Evidence Intake</title>
  <style>
    :root {
      --forest-950: #072214;
      --forest-900: #0d3822;
      --forest-800: #14532d;
      --emerald-500: #10b981;
      --emerald-600: #059669;
      --emerald-50: #ecfdf5;
      --emerald-100: #d1fae5;
      --emerald-200: #a7f3d0;
      --bg: #eef6f1;
      --surface: #ffffff;
      --subtle: #f8fafc;
      --border: #e2e8f0;
      --border-strong: #cbd5e1;
      --text: #0f172a;
      --muted: #64748b;
      --danger: #dc2626;
      --danger-bg: #fef2f2;
      --danger-border: #fecaca;
      --amber: #d97706;
      --font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
    }

    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }

    html, body {
      margin: 0;
      padding: 0;
      min-height: 100%;
      background: linear-gradient(160deg, #eff8f2 0%, #e1f1e7 55%, #d6ebde 100%);
      color: var(--text);
      font-family: var(--font);
      -webkit-font-smoothing: antialiased;
    }

    body {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding-bottom: env(safe-area-inset-bottom, 16px);
    }

    /* Compact Forest-Emerald App Header */
    .mob-header {
      width: 100%;
      background:
        radial-gradient(circle at 85% 18%, rgba(52, 211, 153, 0.2) 0%, transparent 52%),
        linear-gradient(148deg, var(--forest-950) 0%, var(--forest-900) 52%, var(--forest-800) 100%);
      color: #ffffff;
      padding: calc(16px + env(safe-area-inset-top, 0px)) 18px 18px;
      border-bottom: 1px solid rgba(167, 243, 208, 0.22);
      box-shadow: 0 8px 24px -8px rgba(7, 34, 20, 0.32);
    }

    .mob-header-inner {
      max-width: 500px;
      margin: 0 auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .mob-brand {
      display: flex;
      align-items: center;
      gap: 11px;
      min-width: 0;
    }

    .mob-shield {
      width: 40px;
      height: 40px;
      border-radius: 11px;
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(167, 243, 208, 0.32);
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .mob-shield svg {
      width: 21px;
      height: 21px;
      stroke: #34d399;
      stroke-width: 2;
      fill: none;
    }

    .mob-brand-kicker {
      font-size: 0.65rem;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #86efac;
      margin-bottom: 2px;
    }

    .mob-brand-title {
      margin: 0;
      font-size: 1.02rem;
      font-weight: 700;
      letter-spacing: -0.015em;
      color: #ffffff;
      line-height: 1.2;
    }

    .mob-quota-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(167, 243, 208, 0.28);
      color: #ecfdf5;
      font-size: 0.72rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .mob-subbar {
      max-width: 500px;
      margin: 12px auto 0;
      padding-top: 10px;
      border-top: 1px solid rgba(255, 255, 255, 0.12);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 0.72rem;
      color: #d1fae5;
    }

    .mob-live-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-weight: 600;
    }

    .mob-pulse {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #34d399;
      box-shadow: 0 0 8px #34d399;
      animation: mobPulse 1.8s infinite;
    }

    @keyframes mobPulse {
      0%, 100% { transform: scale(0.95); opacity: 0.85; }
      50% { transform: scale(1.3); opacity: 1; }
    }

    /* Container & Card Architecture */
    .mob-wrap {
      width: 100%;
      max-width: 500px;
      padding: 14px 14px 26px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      flex: 1;
    }

    .mob-alert {
      display: none;
      padding: 12px 14px;
      border-radius: 10px;
      font-size: 0.8rem;
      font-weight: 500;
      line-height: 1.45;
      background: var(--danger-bg);
      border: 1px solid var(--danger-border);
      color: #b91c1c;
    }

    .mob-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 16px;
      box-shadow: 0 2px 8px rgba(7, 34, 20, 0.06);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    /* Pairing Verification Strip */
    .mob-pin-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 11px 13px;
      border-radius: 10px;
      background: var(--subtle);
      border: 1px solid var(--border);
    }

    .mob-pin-meta-title {
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
    }

    .mob-pin-meta-sub {
      font-size: 0.76rem;
      color: #334155;
      margin-top: 2px;
      font-weight: 500;
    }

    .mob-pin-pill {
      font-family: var(--mono);
      font-size: 1.2rem;
      font-weight: 700;
      letter-spacing: 0.22em;
      color: var(--forest-800);
      background: var(--emerald-50);
      border: 1px solid var(--emerald-200);
      padding: 5px 11px;
      border-radius: 8px;
      font-variant-numeric: tabular-nums;
    }

    .mob-pin-input {
      font-family: var(--mono);
      font-size: 1.2rem;
      font-weight: 700;
      letter-spacing: 0.22em;
      text-align: center;
      width: 112px;
      height: 40px;
      border: 1.5px solid #94a3b8;
      border-radius: 8px;
      color: var(--text);
      background: #ffffff;
    }

    .mob-pin-input:focus {
      outline: none;
      border-color: var(--emerald-600);
      box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.2);
    }

    .mob-synced-banner {
      display: none;
      padding: 9px 12px;
      border-radius: 9px;
      background: var(--emerald-50);
      border: 1px solid var(--emerald-200);
      color: var(--forest-800);
      font-size: 0.76rem;
      font-weight: 600;
      text-align: center;
    }

    /* Touch-First Capture Actions */
    .mob-picker-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }

    .mob-pick-btn {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 7px;
      min-height: 92px;
      padding: 14px 10px;
      border-radius: 12px;
      border: 1.5px solid var(--border-strong);
      background: var(--subtle);
      color: var(--text);
      font-family: inherit;
      cursor: pointer;
      touch-action: manipulation;
      transition: transform 140ms ease, border-color 140ms ease, background-color 140ms ease;
    }

    .mob-pick-btn.is-camera {
      background: linear-gradient(180deg, #f2fbf6 0%, #ecfdf5 100%);
      border-color: var(--emerald-200);
    }

    .mob-pick-btn:active {
      transform: scale(0.97);
      border-color: var(--forest-800);
      background: var(--emerald-100);
    }

    .mob-pick-icon {
      width: 38px;
      height: 38px;
      border-radius: 10px;
      background: #ffffff;
      border: 1px solid var(--border);
      display: grid;
      place-items: center;
      color: var(--forest-800);
    }

    .mob-pick-btn.is-camera .mob-pick-icon {
      border-color: var(--emerald-200);
      color: var(--emerald-600);
    }

    .mob-pick-icon svg {
      width: 20px;
      height: 20px;
      stroke: currentColor;
      stroke-width: 2;
      fill: none;
    }

    .mob-pick-title {
      font-size: 0.82rem;
      font-weight: 700;
      color: var(--text);
    }

    .mob-pick-sub {
      font-size: 0.69rem;
      color: var(--muted);
      font-weight: 500;
    }

    /* Staged Files List */
    .mob-queue-box {
      display: none;
      flex-direction: column;
      gap: 10px;
      padding: 12px;
      border-radius: 11px;
      background: var(--subtle);
      border: 1px solid var(--border);
    }

    .mob-queue-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.76rem;
      font-weight: 700;
      color: var(--forest-800);
      font-variant-numeric: tabular-nums;
    }

    .mob-clear-btn {
      background: #ffffff;
      border: 1px solid var(--danger-border);
      color: var(--danger);
      border-radius: 6px;
      padding: 4px 9px;
      font-size: 0.71rem;
      font-weight: 700;
      cursor: pointer;
    }

    .mob-queue-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 260px;
      overflow-y: auto;
    }

    .mob-queue-item {
      display: flex;
      align-items: center;
      gap: 10px;
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 9px;
      padding: 8px;
    }

    .mob-thumb {
      width: 48px;
      height: 48px;
      border-radius: 7px;
      object-fit: cover;
      border: 1px solid var(--border);
      flex-shrink: 0;
      background: #ffffff;
    }

    .mob-file-badge {
      width: 48px;
      height: 48px;
      border-radius: 7px;
      background: var(--emerald-50);
      border: 1px solid var(--emerald-200);
      color: var(--forest-800);
      font-family: var(--mono);
      font-size: 0.68rem;
      font-weight: 700;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .mob-file-info {
      flex: 1;
      min-width: 0;
    }

    .mob-file-name {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .mob-file-meta {
      font-size: 0.7rem;
      color: var(--muted);
      margin-top: 2px;
      font-variant-numeric: tabular-nums;
    }

    .mob-remove-btn {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: #ffffff;
      color: var(--muted);
      font-size: 0.9rem;
      font-weight: 700;
      display: grid;
      place-items: center;
      cursor: pointer;
      flex-shrink: 0;
    }

    .mob-remove-btn:active {
      background: var(--danger-bg);
      border-color: var(--danger-border);
      color: var(--danger);
    }

    /* Remarks Input */
    .mob-label {
      display: block;
      font-size: 0.76rem;
      font-weight: 700;
      color: #334155;
      margin-bottom: 6px;
    }

    .mob-textarea {
      width: 100%;
      min-height: 68px;
      padding: 10px 12px;
      border: 1px solid var(--border-strong);
      border-radius: 9px;
      font-family: inherit;
      font-size: 0.84rem;
      color: var(--text);
      background: #ffffff;
      resize: vertical;
    }

    .mob-textarea:focus {
      outline: none;
      border-color: var(--emerald-600);
      box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.16);
    }

    /* Primary CTA */
    .mob-submit-btn {
      width: 100%;
      min-height: 48px;
      padding: 12px 18px;
      border: 1px solid #0d3822;
      border-radius: 11px;
      background: linear-gradient(180deg, #1b6540 0%, #14532d 100%);
      color: #ffffff;
      font-family: inherit;
      font-size: 0.92rem;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 9px;
      cursor: pointer;
      touch-action: manipulation;
      box-shadow: 0 4px 14px rgba(20, 83, 45, 0.25);
      transition: transform 140ms ease, opacity 140ms ease;
    }

    .mob-submit-btn:disabled {
      background: #94a3b8;
      border-color: #94a3b8;
      box-shadow: none;
      opacity: 0.7;
      cursor: not-allowed;
    }

    .mob-submit-btn:not(:disabled):active {
      transform: scale(0.985);
    }

    /* Progress Bar */
    .mob-progress {
      display: none;
      flex-direction: column;
      gap: 6px;
      padding: 10px 12px;
      border-radius: 9px;
      background: var(--subtle);
      border: 1px solid var(--border);
    }

    .mob-progress-track {
      width: 100%;
      height: 9px;
      background: #e2e8f0;
      border-radius: 999px;
      overflow: hidden;
    }

    .mob-progress-fill {
      width: 0%;
      height: 100%;
      background: linear-gradient(90deg, #10b981, #059669);
      transition: width 160ms linear;
    }

    .mob-progress-meta {
      display: flex;
      justify-content: space-between;
      font-size: 0.74rem;
      font-weight: 600;
      color: #334155;
      font-variant-numeric: tabular-nums;
    }

    /* Success Receipt Card */
    .mob-success-card {
      display: none;
      text-align: center;
      align-items: center;
      padding: 22px 16px;
    }

    .mob-success-badge {
      width: 60px;
      height: 60px;
      border-radius: 50%;
      background: var(--emerald-100);
      border: 2px solid #86efac;
      color: #15803d;
      display: grid;
      place-items: center;
      margin-bottom: 4px;
    }

    .mob-success-badge svg {
      width: 30px;
      height: 30px;
      stroke: currentColor;
      stroke-width: 2.5;
      fill: none;
    }

    .mob-hash-card {
      width: 100%;
      background: var(--subtle);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px 12px;
      text-align: left;
    }

    .mob-hash-kicker {
      font-size: 0.68rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      margin-bottom: 8px;
    }

    .mob-hash-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 0;
      border-top: 1px solid var(--border);
    }

    .mob-hash-row:first-of-type {
      border-top: none;
      padding-top: 0;
    }

    .mob-hash-name {
      font-size: 0.76rem;
      font-weight: 600;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .mob-hash-val {
      font-family: var(--mono);
      font-size: 0.68rem;
      color: #475569;
      word-break: break-all;
    }

    .mob-copy-mini {
      background: #ffffff;
      border: 1px solid var(--border-strong);
      border-radius: 6px;
      padding: 4px 8px;
      font-size: 0.68rem;
      font-weight: 600;
      color: var(--forest-800);
      cursor: pointer;
      flex-shrink: 0;
    }

    .mob-footer {
      text-align: center;
      font-size: 0.7rem;
      color: #475569;
      padding: 4px 12px 14px;
      line-height: 1.5;
    }
  </style>
</head>
<body>
  <header class="mob-header">
    <div class="mob-header-inner">
      <div class="mob-brand">
        <div class="mob-shield" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
        </div>
        <div>
          <div class="mob-brand-kicker">Marcelino Fule Memorial College</div>
          <h1 class="mob-brand-title">P2P Mobile Evidence Intake</h1>
        </div>
      </div>
      <div id="quotaBadge" class="mob-quota-chip">0 / 10 Sent</div>
    </div>
    <div class="mob-subbar">
      <div class="mob-live-pill">
        <span class="mob-pulse" aria-hidden="true"></span>
        <span id="connectionStatusText">Direct Local Wi-Fi Sync · No Cloud</span>
      </div>
      <span id="ttlDisplay" style="font-variant-numeric: tabular-nums; font-weight: 600;">Active Session</span>
    </div>
  </header>

  <main class="mob-wrap">
    <div id="errorBanner" class="mob-alert" role="alert"></div>

    <section id="uploadCard" class="mob-card" aria-label="Evidence Transfer">
      <div class="mob-pin-strip">
        <div>
          <div class="mob-pin-meta-title">Kiosk Session Pairing</div>
          <div id="pinSubtext" class="mob-pin-meta-sub">Verified from scanned QR link</div>
        </div>
        <span id="pinDisplay" class="mob-pin-pill">----</span>
        <input type="text" id="pinInput" class="mob-pin-input" inputmode="numeric" maxlength="4" placeholder="PIN" style="display:none;" />
      </div>

      <div id="sessionSyncedBanner" class="mob-synced-banner"></div>

      <input type="file" id="cameraInput" accept="image/jpeg,image/png,video/mp4" capture="environment" style="display:none;" />
      <input type="file" id="galleryInput" multiple accept="image/jpeg,image/png,application/pdf,video/mp4" style="display:none;" />

      <div class="mob-picker-grid">
        <button type="button" id="cameraBtn" class="mob-pick-btn is-camera">
          <span class="mob-pick-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
              <circle cx="12" cy="13" r="4"/>
            </svg>
          </span>
          <span class="mob-pick-title">Take Photo / Video</span>
          <span class="mob-pick-sub">Opens device camera</span>
        </button>

        <button type="button" id="galleryBtn" class="mob-pick-btn">
          <span class="mob-pick-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
            </svg>
          </span>
          <span class="mob-pick-title">Choose Files</span>
          <span class="mob-pick-sub">JPG, PNG, PDF, MP4</span>
        </button>
      </div>

      <div id="previewCard" class="mob-queue-box">
        <div class="mob-queue-head">
          <span id="queueCountText">0 files queued</span>
          <button type="button" id="clearAllBtn" class="mob-clear-btn">Clear Queue</button>
        </div>
        <div id="previewQueueList" class="mob-queue-list"></div>
      </div>

      <div>
        <label class="mob-label" for="evidenceDesc">Incident Context / Notes (Optional)</label>
        <textarea id="evidenceDesc" class="mob-textarea" placeholder="Add brief notes for the Guidance Office terminal (e.g., corridor photo, chat screenshot)..."></textarea>
      </div>

      <button type="button" id="submitBtn" class="mob-submit-btn" disabled>
        <svg style="width: 19px; height: 19px; stroke: currentColor; fill: none; stroke-width: 2.2;" viewBox="0 0 24 24">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="17 8 12 3 7 8"/>
          <line x1="12" y1="3" x2="12" y2="15"/>
        </svg>
        <span id="submitBtnLabel">Select Evidence Files First</span>
      </button>

      <div id="progressWrap" class="mob-progress" aria-live="polite">
        <div class="mob-progress-track">
          <div id="progressBar" class="mob-progress-fill"></div>
        </div>
        <div class="mob-progress-meta">
          <span id="progressStatus">Sending over local Wi-Fi...</span>
          <span id="progressPercent">0%</span>
        </div>
      </div>
    </section>

    <section id="successCard" class="mob-card mob-success-card" aria-live="polite">
      <div class="mob-success-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>
      </div>
      <h2 id="successTitle" style="font-size: 1.12rem; font-weight: 700; color: #0f172a; margin: 4px 0 0;">Evidence Received!</h2>
      <p id="successSubtitle" style="font-size: 0.82rem; color: #475569; margin: 0; line-height: 1.45;">
        Files transferred directly to the desktop kiosk and sealed with SHA-256 verification.
      </p>

      <div class="mob-hash-card">
        <div class="mob-hash-kicker">Verified SHA-256 Integrity Fingerprints</div>
        <div id="successHashList"></div>
      </div>

      <p style="font-size: 0.76rem; color: #64748b; margin: 0; line-height: 1.45;">
        Your attachments are appearing on the desktop complaint form now. No second QR scan is needed to send more files.
      </p>

      <button type="button" id="anotherBtn" class="mob-submit-btn">
        + Send More Evidence (Same Session)
      </button>
    </section>

    <footer class="mob-footer">
      Marcelino Fule Memorial College · SVMS Air-Gapped LAN Transfer<br>
      JPG, PNG, PDF, MP4 up to 10 MB per file · Encrypted local intake
    </footer>
  </main>

  <script>
    (function() {
      const urlParams = new URLSearchParams(window.location.search);
      const sessionId = (urlParams.get('session') || ${JSON.stringify(safeSession)}).trim();
      const pinParam = (urlParams.get('pin') || ${JSON.stringify(safePin)}).replace(/\\D/g, '').slice(0, 4);
      let maxFiles = Math.min(10, Math.max(1, parseInt(urlParams.get('max') || '10', 10) || 10));

      const quotaBadge = document.getElementById('quotaBadge');
      const ttlDisplay = document.getElementById('ttlDisplay');
      const connectionStatusText = document.getElementById('connectionStatusText');
      const pinDisplay = document.getElementById('pinDisplay');
      const pinInput = document.getElementById('pinInput');
      const pinSubtext = document.getElementById('pinSubtext');
      const sessionSyncedBanner = document.getElementById('sessionSyncedBanner');
      const cameraBtn = document.getElementById('cameraBtn');
      const galleryBtn = document.getElementById('galleryBtn');
      const cameraInput = document.getElementById('cameraInput');
      const galleryInput = document.getElementById('galleryInput');
      const previewCard = document.getElementById('previewCard');
      const queueCountText = document.getElementById('queueCountText');
      const clearAllBtn = document.getElementById('clearAllBtn');
      const previewQueueList = document.getElementById('previewQueueList');
      const evidenceDesc = document.getElementById('evidenceDesc');
      const submitBtn = document.getElementById('submitBtn');
      const submitBtnLabel = document.getElementById('submitBtnLabel');
      const progressWrap = document.getElementById('progressWrap');
      const progressBar = document.getElementById('progressBar');
      const progressPercent = document.getElementById('progressPercent');
      const progressStatus = document.getElementById('progressStatus');
      const uploadCard = document.getElementById('uploadCard');
      const successCard = document.getElementById('successCard');
      const successTitle = document.getElementById('successTitle');
      const successSubtitle = document.getElementById('successSubtitle');
      const successHashList = document.getElementById('successHashList');
      const anotherBtn = document.getElementById('anotherBtn');
      const errorBanner = document.getElementById('errorBanner');

      let queuedFiles = [];
      let previewObjectUrls = [];
      let uploadedSessionTotal = 0;
      let sessionExpiresAt = 0;

      function updateQuotaUI() {
        quotaBadge.textContent = uploadedSessionTotal + ' / ' + maxFiles + ' Sent';
      }

      function showError(msg) {
        errorBanner.textContent = msg;
        errorBanner.style.display = 'block';
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      function clearError() {
        errorBanner.style.display = 'none';
        errorBanner.textContent = '';
      }

      function formatBytes(bytes) {
        if (!bytes || bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
      }

      function revokeQueueUrls() {
        previewObjectUrls.forEach(function(u) {
          try { URL.revokeObjectURL(u); } catch (_) {}
        });
        previewObjectUrls = [];
      }

      if (pinParam) {
        pinDisplay.textContent = pinParam;
        pinDisplay.style.display = 'inline-block';
        pinInput.style.display = 'none';
        pinInput.value = pinParam;
      } else {
        pinDisplay.style.display = 'none';
        pinInput.style.display = 'inline-block';
        pinSubtext.textContent = 'Enter the 4-digit PIN shown on the kiosk screen';
      }

      if (!sessionId) {
        showError('Session token missing. Scan the QR code displayed on the desktop kiosk.');
        submitBtn.disabled = true;
      } else {
        fetch('/api/evidence-transfer/session/' + encodeURIComponent(sessionId), { cache: 'no-store' })
          .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, status: r.status, data: d }; }); })
          .then(function(res) {
            if (!res.ok) {
              showError((res.data && res.data.error) || 'This QR session has expired. Generate a fresh QR code on the kiosk.');
              connectionStatusText.textContent = 'Session Expired / Unavailable';
              submitBtn.disabled = true;
              return;
            }
            if (res.data) {
              maxFiles = Number(res.data.maxFiles) || maxFiles;
              uploadedSessionTotal = Number(res.data.count) || 0;
              sessionExpiresAt = Number(res.data.expiresAt) || 0;
              updateQuotaUI();
              if (uploadedSessionTotal > 0) {
                sessionSyncedBanner.textContent = uploadedSessionTotal + ' of ' + maxFiles + ' evidence item(s) already synced in this session';
                sessionSyncedBanner.style.display = 'block';
              }
            }
          })
          .catch(function() {
            // Keep upload form usable if preflight poll hits transient LAN hiccup
          });
      }

      setInterval(function() {
        if (!sessionExpiresAt) return;
        const left = Math.max(0, Math.floor((sessionExpiresAt - Date.now()) / 1000));
        const mins = String(Math.floor(left / 60)).padStart(2, '0');
        const secs = String(left % 60).padStart(2, '0');
        ttlDisplay.textContent = left > 0 ? (mins + ':' + secs + ' left') : 'Expired';
        if (left === 0) {
          showError('Transfer session timed out. Please refresh the QR code on the desktop kiosk.');
          submitBtn.disabled = true;
        }
      }, 1000);

      function renderQueue() {
        revokeQueueUrls();
        previewQueueList.innerHTML = '';
        updateQuotaUI();

        if (queuedFiles.length === 0) {
          previewCard.style.display = 'none';
          submitBtn.disabled = true;
          submitBtnLabel.textContent = 'Select Evidence Files First';
          return;
        }

        const totalBytes = queuedFiles.reduce(function(acc, f) { return acc + f.size; }, 0);
        const remainingSlots = Math.max(0, maxFiles - uploadedSessionTotal);
        queueCountText.textContent = queuedFiles.length + ' queued · ' + formatBytes(totalBytes) + ' (' + remainingSlots + ' slots left)';
        submitBtnLabel.textContent = 'Send ' + queuedFiles.length + ' Item' + (queuedFiles.length === 1 ? '' : 's') + ' to Kiosk';
        submitBtn.disabled = !sessionId;
        previewCard.style.display = 'flex';

        queuedFiles.forEach(function(file, idx) {
          const item = document.createElement('div');
          item.className = 'mob-queue-item';

          if (file.type.startsWith('image/')) {
            const img = document.createElement('img');
            img.className = 'mob-thumb';
            img.alt = file.name;
            const objUrl = URL.createObjectURL(file);
            previewObjectUrls.push(objUrl);
            img.src = objUrl;
            item.appendChild(img);
          } else {
            const badge = document.createElement('div');
            badge.className = 'mob-file-badge';
            badge.textContent = file.name.toLowerCase().endsWith('.pdf') ? 'PDF' : 'MP4';
            item.appendChild(badge);
          }

          const info = document.createElement('div');
          info.className = 'mob-file-info';
          const fname = document.createElement('div');
          fname.className = 'mob-file-name';
          fname.textContent = file.name;
          const fmeta = document.createElement('div');
          fmeta.className = 'mob-file-meta';
          fmeta.textContent = formatBytes(file.size) + ' · Ready to sync';
          info.appendChild(fname);
          info.appendChild(fmeta);
          item.appendChild(info);

          const remBtn = document.createElement('button');
          remBtn.type = 'button';
          remBtn.className = 'mob-remove-btn';
          remBtn.textContent = '×';
          remBtn.setAttribute('aria-label', 'Remove ' + file.name);
          remBtn.addEventListener('click', function() {
            queuedFiles.splice(idx, 1);
            renderQueue();
          });
          item.appendChild(remBtn);

          previewQueueList.appendChild(item);
        });
      }

      function handleFilesSelected(fileList) {
        clearError();
        if (!fileList || fileList.length === 0) return;

        const maxBytes = 10 * 1024 * 1024;
        const validTypes = ['image/jpeg', 'image/png', 'application/pdf', 'video/mp4'];
        const validExts = ['jpg', 'jpeg', 'png', 'pdf', 'mp4'];
        const remainingSlots = Math.max(0, maxFiles - uploadedSessionTotal);
        const rejected = [];

        for (let i = 0; i < fileList.length; i++) {
          const file = fileList[i];
          if (queuedFiles.length >= remainingSlots) {
            rejected.push('Session limit (' + maxFiles + ' files) reached.');
            break;
          }
          if (file.size > maxBytes) {
            rejected.push(file.name + ' exceeds 10 MB.');
            continue;
          }
          const ext = file.name.slice(((file.name.lastIndexOf('.') - 1) >>> 0) + 2).toLowerCase();
          if (!validTypes.includes(file.type) && !validExts.includes(ext)) {
            rejected.push(file.name + ' is not JPG, PNG, PDF, or MP4.');
            continue;
          }
          const dup = queuedFiles.some(function(q) { return q.name === file.name && q.size === file.size; });
          if (!dup) queuedFiles.push(file);
        }

        if (rejected.length > 0) showError(rejected[0]);
        renderQueue();
      }

      cameraBtn.addEventListener('click', function() { cameraInput.click(); });
      galleryBtn.addEventListener('click', function() { galleryInput.click(); });

      cameraInput.addEventListener('change', function(e) {
        if (e.target.files && e.target.files.length > 0) {
          handleFilesSelected(e.target.files);
          cameraInput.value = '';
        }
      });

      galleryInput.addEventListener('change', function(e) {
        if (e.target.files && e.target.files.length > 0) {
          handleFilesSelected(e.target.files);
          galleryInput.value = '';
        }
      });

      clearAllBtn.addEventListener('click', function() {
        queuedFiles = [];
        cameraInput.value = '';
        galleryInput.value = '';
        renderQueue();
      });

      anotherBtn.addEventListener('click', function() {
        successCard.style.display = 'none';
        uploadCard.style.display = 'flex';
        queuedFiles = [];
        cameraInput.value = '';
        galleryInput.value = '';
        renderQueue();
        evidenceDesc.value = '';
        progressWrap.style.display = 'none';
        progressBar.style.width = '0%';
        clearError();
      });

      submitBtn.addEventListener('click', function() {
        if (queuedFiles.length === 0) {
          showError('Capture or choose at least one evidence file.');
          return;
        }
        const effectivePin = (pinInput.value || pinParam || '').trim();
        if (!effectivePin || effectivePin.length !== 4) {
          showError('Enter the 4-digit PIN displayed on the desktop kiosk.');
          return;
        }

        clearError();
        submitBtn.disabled = true;
        progressWrap.style.display = 'flex';
        progressBar.style.width = '0%';
        progressPercent.textContent = '0%';
        progressStatus.textContent = 'Uploading ' + queuedFiles.length + ' file(s) over LAN...';

        const formData = new FormData();
        queuedFiles.forEach(function(file) { formData.append('evidence', file); });
        formData.append('session', sessionId);
        formData.append('pin', effectivePin);
        formData.append('description', (evidenceDesc.value || '').trim());

        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/evidence-transfer/upload', true);

        xhr.upload.onprogress = function(e) {
          if (e.lengthComputable) {
            const percent = Math.round((e.loaded / e.total) * 100);
            progressBar.style.width = percent + '%';
            progressPercent.textContent = percent + '%';
            if (percent >= 100) {
              progressStatus.textContent = 'Computing SHA-256 verification seal...';
            }
          }
        };

        xhr.onload = function() {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const res = JSON.parse(xhr.responseText);
              const transferred = Array.isArray(res.files) && res.files.length > 0
                ? res.files
                : [{ originalName: res.fileName || 'Evidence', sha256Hash: res.sha256Hash || 'Verified' }];
              maxFiles = Number(res.maxFiles) || maxFiles;
              uploadedSessionTotal = Number(res.sessionTotal) || (uploadedSessionTotal + transferred.length);
              updateQuotaUI();
              sessionSyncedBanner.textContent = uploadedSessionTotal + ' of ' + maxFiles + ' evidence item(s) synced to kiosk';
              sessionSyncedBanner.style.display = 'block';
              successTitle.textContent = transferred.length + ' Evidence Item' + (transferred.length === 1 ? '' : 's') + ' Received!';
              successSubtitle.textContent = 'Synced to kiosk terminal (' + uploadedSessionTotal + ' of ' + maxFiles + ' slots used).';

              successHashList.innerHTML = '';
              transferred.forEach(function(f) {
                const row = document.createElement('div');
                row.className = 'mob-hash-row';
                const left = document.createElement('div');
                left.style.minWidth = '0';
                left.style.flex = '1';
                const nm = document.createElement('div');
                nm.className = 'mob-hash-name';
                nm.textContent = String(f.originalName || 'Evidence File');
                const hv = document.createElement('div');
                hv.className = 'mob-hash-val';
                const hashText = String(f.sha256Hash || 'Verified');
                hv.textContent = hashText;
                left.appendChild(nm);
                left.appendChild(hv);

                const cp = document.createElement('button');
                cp.type = 'button';
                cp.className = 'mob-copy-mini';
                cp.textContent = 'Copy';
                cp.addEventListener('click', function() {
                  if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(hashText).then(function() {
                      cp.textContent = 'Copied';
                      setTimeout(function() { cp.textContent = 'Copy'; }, 1500);
                    }).catch(function() {});
                  }
                });
                row.appendChild(left);
                row.appendChild(cp);
                successHashList.appendChild(row);
              });

              anotherBtn.style.display = uploadedSessionTotal >= maxFiles ? 'none' : 'inline-flex';
              uploadCard.style.display = 'none';
              successCard.style.display = 'flex';
            } catch (_) {
              showError('Unexpected response from kiosk server.');
              submitBtn.disabled = false;
            }
          } else {
            let errorText = 'Upload failed.';
            try {
              const errObj = JSON.parse(xhr.responseText);
              if (errObj.error) errorText = errObj.error;
            } catch (_) {
              errorText = 'Server returned status ' + xhr.status;
            }
            showError(errorText);
            submitBtn.disabled = false;
            progressWrap.style.display = 'none';
          }
        };

        xhr.onerror = function() {
          showError('Network error. Confirm your phone is connected to the school Wi-Fi network.');
          submitBtn.disabled = false;
          progressWrap.style.display = 'none';
        };

        xhr.send(formData);
      });

      updateQuotaUI();
    })();
  </script>
</body>
</html>`;
}
