const { contextBridge, ipcRenderer } = require("electron");

const desktopApi = {
  isDesktopApp: true,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  runDiagnostics: () => ipcRenderer.invoke("svms:run-diagnostics"),
  getLogsAndErrors: () => ipcRenderer.invoke("svms:get-logs-and-errors"),
  clearErrors: () => ipcRenderer.invoke("svms:clear-errors"),
  reportRendererError: (payload) => ipcRenderer.invoke("svms:report-renderer-error", payload),
  toggleDevTools: () => ipcRenderer.invoke("svms:toggle-devtools"),
  openAppData: () => ipcRenderer.invoke("svms:open-appdata"),
  exportDiagnostics: () => ipcRenderer.invoke("svms:export-diagnostics"),
};

contextBridge.exposeInMainWorld("svmsDesktop", desktopApi);

let qaToolsEnabled = false;
try {
  qaToolsEnabled = Boolean(ipcRenderer.sendSync("svms:get-qa-enabled"));
} catch {
  qaToolsEnabled = false;
}

// ─── IN-APP QA & DEVELOPER BUG INSPECTOR OVERLAY ──────────────────────────────
// Captures uncaught exceptions, unhandled promise rejections, and HTTP 5xx errors
// only when QA tools are enabled (development or SVMS_ENABLE_QA_TOOLS=1).

const capturedIssues = [];
let panelVisible = false;
let badgeElement = null;
let modalElement = null;

function recordIssue(kind, message, detail = "") {
  if (!qaToolsEnabled) return;
  const issue = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toLocaleTimeString(),
    kind,
    message: String(message || "Unknown issue"),
    detail: String(detail || ""),
  };
  capturedIssues.unshift(issue);
  if (capturedIssues.length > 150) capturedIssues.pop();
  ipcRenderer.invoke("svms:report-renderer-error", issue).catch(() => {});
  updateQaBadge();
  if (panelVisible) {
    renderIssuesList();
  }
}

window.addEventListener("error", (event) => {
  recordIssue(
    "Uncaught Error",
    event.message || "Window runtime error",
    `${event.filename || ""}:${event.lineno || 0}:${event.colno || 0}\n${event.error?.stack || ""}`,
  );
});

window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  recordIssue(
    "Unhandled Promise",
    reason instanceof Error ? reason.message : String(reason),
    reason instanceof Error ? reason.stack || "" : "",
  );
});

window.addEventListener("DOMContentLoaded", () => {
  if (!qaToolsEnabled) return;

  // Hook fetch in renderer to flag 5xx server bugs or network failures automatically
  try {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const url = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
      try {
        const response = await originalFetch(...args);
        if (response.status >= 500) {
          recordIssue(
            `HTTP ${response.status} API Error`,
            `${response.status} ${response.statusText} on ${url}`,
            "Server returned a 5xx status code.",
          );
        }
        return response;
      } catch (err) {
        recordIssue(
          "Network / Fetch Error",
          `Failed fetch: ${url}`,
          err instanceof Error ? err.message : String(err),
        );
        throw err;
      }
    };
  } catch (_) {}

  mountQaInspectorUi();
});

function updateQaBadge() {
  if (!badgeElement) return;
  const countEl = badgeElement.querySelector("#svms-qa-count");
  if (!countEl) return;
  const count = capturedIssues.length;
  countEl.textContent = count === 0 ? "0 Bugs" : `${count} Issue${count === 1 ? "" : "s"}`;
  badgeElement.style.borderColor = count === 0 ? "rgba(16, 185, 129, 0.45)" : "rgba(239, 68, 68, 0.7)";
  countEl.style.background = count === 0 ? "#059669" : "#dc2626";
}

function renderIssuesList() {
  if (!modalElement) return;
  const listEl = modalElement.querySelector("#svms-qa-issues-list");
  if (!listEl) return;

  if (capturedIssues.length === 0) {
    listEl.innerHTML = `
      <div style="padding:18px;text-align:center;color:#94a3b8;background:#0f172a;border-radius:10px;border:1px dashed #334155;font-size:12.5px;">
        ✓ Zero uncaught frontend exceptions, unhandled rejections, or 5xx API errors detected in this session.
      </div>
    `;
    return;
  }

  listEl.innerHTML = capturedIssues
    .slice(0, 40)
    .map(
      (item) => `
      <div style="padding:10px 12px;background:#0f172a;border:1px solid #334155;border-left:3px solid #ef4444;border-radius:8px;margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;font-size:11px;color:#fca5a5;font-weight:700;margin-bottom:4px;">
          <span>${escapeHtml(item.kind)}</span>
          <span style="color:#64748b;">${escapeHtml(item.timestamp)}</span>
        </div>
        <div style="font-size:12px;color:#f8fafc;font-weight:600;word-break:break-word;">${escapeHtml(item.message)}</div>
        ${
          item.detail
            ? `<pre style="margin-top:6px;font-size:10.5px;color:#94a3b8;white-space:pre-wrap;word-break:break-word;max-height:90px;overflow:auto;">${escapeHtml(item.detail)}</pre>`
            : ""
        }
      </div>
    `,
    )
    .join("");
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function executeSelfTestInModal() {
  if (!modalElement) return;
  const resultsEl = modalElement.querySelector("#svms-qa-selftest-results");
  if (!resultsEl) return;

  resultsEl.innerHTML = `
    <div style="padding:16px;text-align:center;color:#38bdf8;font-size:12.5px;">
      Running 10 API endpoint probes &amp; 12 SQLite schema/integrity checks...
    </div>
  `;

  try {
    const report = await ipcRenderer.invoke("svms:run-diagnostics");
    const dbChecks = report.databaseSelfTest?.checks || [];
    const epChecks = report.endpointResults || [];

    const summaryBg = report.ok ? "rgba(16, 185, 129, 0.14)" : "rgba(239, 68, 68, 0.16)";
    const summaryBorder = report.ok ? "#10b981" : "#ef4444";
    const summaryTitle = report.ok
      ? "ALL SYSTEM, DATABASE & API DIAGNOSTIC CHECKS PASSED"
      : "SOME DIAGNOSTIC CHECKS FAILED — INSPECT DETAILS BELOW";

    resultsEl.innerHTML = `
      <div style="padding:12px 14px;border-radius:10px;background:${summaryBg};border:1px solid ${summaryBorder};margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;">
        <div>
          <div style="font-size:12px;font-weight:800;color:#f8fafc;">${summaryTitle}</div>
          <div style="font-size:11px;color:#cbd5e1;margin-top:2px;">
            Completed in ${report.totalDurationMs}ms • Electron ${escapeHtml(report.system.electronVersion)} • SQLite: ${escapeHtml(report.system.activeDbPath)}
          </div>
        </div>
        <span style="padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700;background:${summaryBorder};color:#fff;">
          ${report.ok ? "HEALTHY" : "ISSUES FOUND"}
        </span>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:10px;">
          <div style="font-size:11px;font-weight:700;color:#94a3b8;text-transform:uppercase;margin-bottom:8px;">
            API Endpoint Probes (${epChecks.filter((c) => c.status === "PASS").length}/${epChecks.length})
          </div>
          ${epChecks
            .map(
              (c) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid #1e293b;font-size:11.5px;">
              <span style="color:#e2e8f0;font-weight:500;">${escapeHtml(c.name)}</span>
              <span style="color:${c.status === "PASS" ? "#34d399" : "#f87171"};font-weight:700;white-space:nowrap;margin-left:8px;">
                ${c.status} (${c.durationMs}ms)
              </span>
            </div>
          `,
            )
            .join("")}
        </div>
        <div style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:10px;">
          <div style="font-size:11px;font-weight:700;color:#94a3b8;text-transform:uppercase;margin-bottom:8px;">
            SQLite &amp; Bundle Integrity (${dbChecks.filter((c) => c.status === "PASS").length}/${dbChecks.length})
          </div>
          ${dbChecks
            .map(
              (c) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid #1e293b;font-size:11.5px;">
              <span style="color:#e2e8f0;font-weight:500;">${escapeHtml(c.name)}</span>
              <span style="color:${c.status === "PASS" ? "#34d399" : "#f87171"};font-weight:700;white-space:nowrap;margin-left:8px;">
                ${escapeHtml(c.detail)}
              </span>
            </div>
          `,
            )
            .join("")}
        </div>
      </div>
    `;
  } catch (err) {
    resultsEl.innerHTML = `<div style="padding:12px;color:#f87171;">Failed to run diagnostics: ${escapeHtml(err?.message || err)}</div>`;
  }
}

function toggleQaModal(forceOpen) {
  panelVisible = typeof forceOpen === "boolean" ? forceOpen : !panelVisible;
  if (modalElement) {
    modalElement.style.display = panelVisible ? "flex" : "none";
    if (panelVisible) {
      renderIssuesList();
    }
  }
}

function mountQaInspectorUi() {
  if (document.getElementById("svms-desktop-qa-root")) return;

  const root = document.createElement("div");
  root.id = "svms-desktop-qa-root";
  root.innerHTML = `
    <div id="svms-qa-badge" title="Click to open SVMS Desktop QA & Bug Inspector (Ctrl+Shift+D)" style="
      position:fixed;bottom:14px;right:14px;z-index:2147483640;
      display:inline-flex;align-items:center;gap:8px;
      background:rgba(15, 23, 42, 0.92);color:#f8fafc;
      padding:6px 12px;border-radius:999px;
      border:1px solid rgba(16, 185, 129, 0.45);
      box-shadow:0 10px 25px rgba(0,0,0,0.35);
      font-family:system-ui,-apple-system,sans-serif;font-size:11.5px;font-weight:600;
      cursor:pointer;user-select:none;backdrop-filter:blur(8px);
    ">
      <span style="color:#94a3b8;">QA Inspector</span>
      <span id="svms-qa-count" style="background:#059669;color:#fff;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:700;">0 Bugs</span>
    </div>

    <div id="svms-qa-modal" style="
      display:none;position:fixed;inset:0;z-index:2147483645;
      background:rgba(2, 6, 23, 0.68);backdrop-filter:blur(4px);
      align-items:center;justify-content:center;padding:24px;
      font-family:system-ui,-apple-system,sans-serif;
    ">
      <div style="
        width:min(960px, 95vw);max-height:88vh;display:flex;flex-direction:column;
        background:#1e293b;color:#f8fafc;border:1px solid #334155;border-radius:16px;
        box-shadow:0 25px 50px rgba(0,0,0,0.55);overflow:hidden;
      ">
        <div style="padding:16px 20px;background:#0f172a;border-bottom:1px solid #334155;display:flex;justify-content:space-between;align-items:center;">
          <div>
            <div style="font-size:15px;font-weight:800;letter-spacing:-0.01em;">
              SVMS Desktop — Developer Bug &amp; Diagnostics Console
            </div>
            <div style="font-size:11.5px;color:#94a3b8;margin-top:2px;">
              Shortcut: <b>Ctrl+Shift+D</b> • DevTools: <b>F12</b> • Self-Test: <b>Ctrl+Shift+T</b>
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <button id="svms-qa-btn-run" type="button" style="background:#10b981;color:#052e16;border:none;padding:7px 13px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">
              ▶ Run Full Self-Test
            </button>
            <button id="svms-qa-btn-devtools" type="button" style="background:#334155;color:#f8fafc;border:1px solid #475569;padding:7px 12px;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer;">
              Open DevTools (F12)
            </button>
            <button id="svms-qa-btn-export" type="button" style="background:#334155;color:#f8fafc;border:1px solid #475569;padding:7px 12px;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer;">
              Export Report (.json)
            </button>
            <button id="svms-qa-btn-close" type="button" style="background:transparent;color:#94a3b8;border:none;font-size:20px;line-height:1;padding:4px 8px;cursor:pointer;">
              ✕
            </button>
          </div>
        </div>

        <div style="padding:18px 20px;overflow-y:auto;display:flex;flex-direction:column;gap:16px;">
          <div id="svms-qa-selftest-results">
            <div style="padding:14px;background:#0f172a;border:1px solid #334155;border-radius:10px;font-size:12.5px;color:#cbd5e1;">
              Click <b>"▶ Run Full Self-Test"</b> to verify all 10 REST API endpoints, SQLite database integrity, table row counts, and file system permissions.
            </div>
          </div>

          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <span style="font-size:12px;font-weight:700;color:#94a3b8;text-transform:uppercase;">
                Real-Time Captured Runtime &amp; Network Errors
              </span>
              <button id="svms-qa-btn-clear" type="button" style="background:none;border:none;color:#38bdf8;font-size:11.5px;font-weight:600;cursor:pointer;">
                Clear List
              </button>
            </div>
            <div id="svms-qa-issues-list"></div>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(root);
  badgeElement = root.querySelector("#svms-qa-badge");
  modalElement = root.querySelector("#svms-qa-modal");

  badgeElement?.addEventListener("click", () => toggleQaModal());
  root.querySelector("#svms-qa-btn-close")?.addEventListener("click", () => toggleQaModal(false));
  root.querySelector("#svms-qa-btn-run")?.addEventListener("click", () => executeSelfTestInModal());
  root.querySelector("#svms-qa-btn-devtools")?.addEventListener("click", () => {
    ipcRenderer.invoke("svms:toggle-devtools");
  });
  root.querySelector("#svms-qa-btn-export")?.addEventListener("click", () => {
    ipcRenderer.invoke("svms:export-diagnostics");
  });
  root.querySelector("#svms-qa-btn-clear")?.addEventListener("click", () => {
    capturedIssues.length = 0;
    ipcRenderer.invoke("svms:clear-errors");
    updateQaBadge();
    renderIssuesList();
  });

  renderIssuesList();
}

ipcRenderer.on("svms:toggle-qa-panel", () => {
  if (!qaToolsEnabled) return;
  toggleQaModal();
});

ipcRenderer.on("svms:open-qa-panel-and-run", () => {
  if (!qaToolsEnabled) return;
  toggleQaModal(true);
  executeSelfTestInModal();
});

ipcRenderer.on("svms:runtime-error", (_event, entry) => {
  if (!qaToolsEnabled) return;
  if (entry && entry.source !== "renderer") {
    capturedIssues.unshift({
      id: entry.id || String(Date.now()),
      timestamp: new Date().toLocaleTimeString(),
      kind: `Backend (${entry.source})`,
      message: entry.message || "Backend error",
      detail: "",
    });
    updateQaBadge();
    if (panelVisible) renderIssuesList();
  }
});

