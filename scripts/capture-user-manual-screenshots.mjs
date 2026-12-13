import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

const require = createRequire(import.meta.url);
const electronMod = require("electron");

// Respawn via Electron runtime cleanly when invoked with `node scripts/capture-user-manual-screenshots.mjs`
if (typeof electronMod === "string") {
  const { spawnSync } = require("node:child_process");
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const res = spawnSync(electronMod, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
    stdio: "inherit",
    env,
  });
  process.exit(res.status ?? 0);
}

const { app, BrowserWindow, ipcMain } = electronMod;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const SCREENS_DIR = path.join(ROOT, "docs", "assets", "manual", "screens");
const COORDS_OUT_PATH = path.join(ROOT, "docs", "assets", "manual", "callout-coords.json");

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "svms-manual-cap-"));
const TMP_USERDATA = path.join(TMP_DIR, "userdata");
fs.mkdirSync(TMP_USERDATA, { recursive: true });
fs.mkdirSync(SCREENS_DIR, { recursive: true });

app.disableHardwareAcceleration();
app.commandLine.appendSwitch("disable-gpu");
app.commandLine.appendSwitch("force-device-scale-factor", "1");
app.setPath("userData", TMP_USERDATA);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function computeTotpAtMs(base32Secret, nowMs) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of String(base32Secret || "").toUpperCase().replace(/[^A-Z2-7]/g, "")) {
    const idx = alphabet.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const key = Buffer.from(bytes);
  const step = Math.floor(nowMs / 30_000);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(step));
  const digest = crypto.createHmac("sha1", key).update(counterBuf).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

function encryptPortableTotpSecret(secret, seed) {
  const salt = crypto.createHash("sha256").update("SVMS-TOTP-SALT::MFMC-GLOBAL-V1").digest().subarray(0, 16);
  const key = crypto.scryptSync(seed, salt, 32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return `enc:v1:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${ciphertext.toString("hex")}`;
}

function hashScrypt(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `scrypt$${salt}$${crypto.scryptSync(password, salt, 64).toString("hex")}`;
}

function trimWhiteBorder(pngPath) {
  if (!fs.existsSync(pngPath)) return;
  const png = PNG.sync.read(fs.readFileSync(pngPath));
  let maxX = png.width - 1;
  let maxY = png.height - 1;
  const isWhite = (x, y) => {
    const idx = (png.width * y + x) << 2;
    return png.data[idx] >= 250 && png.data[idx + 1] >= 250 && png.data[idx + 2] >= 250;
  };
  while (maxX > 200) {
    let allWhite = true;
    for (let y = 0; y < png.height; y += 2) {
      if (!isWhite(maxX, y)) { allWhite = false; break; }
    }
    if (!allWhite) break;
    maxX -= 1;
  }
  while (maxY > 200) {
    let allWhite = true;
    for (let x = 0; x <= maxX; x += 2) {
      if (!isWhite(x, maxY)) { allWhite = false; break; }
    }
    if (!allWhite) break;
    maxY -= 1;
  }
  const w = maxX + 1;
  const h = maxY + 1;
  if (w < png.width || h < png.height) {
    const cropped = new PNG({ width: w, height: h });
    PNG.bitblt(png, cropped, 0, 0, w, h, 0, 0);
    fs.writeFileSync(pngPath, PNG.sync.write(cropped));
    console.log(`Trimmed installer ${path.basename(pngPath)} -> ${w}x${h}`);
  }
}

async function captureScreen(win, fileName) {
  await sleep(300);
  const img = await win.webContents.capturePage();
  const outPath = path.join(SCREENS_DIR, fileName);
  fs.writeFileSync(outPath, img.toPNG());
  const size = img.getSize();
  console.log(`Captured ${fileName} (${size.width}x${size.height})`);
  return outPath;
}

async function waitForSelector(win, jsExpr, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const hit = await win.webContents.executeJavaScript(`Boolean(${jsExpr})`).catch(() => false);
    if (hit) return true;
    await sleep(120);
  }
  return false;
}

async function setInputValue(win, selectorExpr, value) {
  await win.webContents.executeJavaScript(`(() => {
    const el = ${selectorExpr};
    if (!el) return false;
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
}

async function measureBoxes(win, entries) {
  const boxes = await win.webContents.executeJavaScript(`(() => {
    const specs = ${JSON.stringify(entries)};
    const out = [];
    for (const s of specs) {
      let el = null;
      if (s.selector) el = document.querySelector(s.selector);
      if (!el && s.textRegex) {
        const re = new RegExp(s.textRegex, 'i');
        el = [...document.querySelectorAll(s.tagFilter || 'button, a, h1, h2, h3, label, .stat-card, .rpt-tabs, input, section, div')]
          .find(candidate => re.test((candidate.textContent || '').trim()));
      }
      if (el && s.useParent && el.parentElement) el = el.parentElement;
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const x = Math.max(0, Math.round(r.left));
      const y = Math.max(0, Math.round(r.top));
      const w = Math.min(Math.round(r.width), 1440 - x - 4);
      const h = Math.min(Math.round(r.height), 900 - y - 4);
      if (w <= 0 || h <= 0) continue;
      out.push({
        num: s.num,
        label: s.label,
        box: [x, y, w, h],
        side: s.side || 'auto',
      });
    }
    return out;
  })()`);
  return boxes;
}

function buildCalloutsFromBoxes(measured, imgW = 1440, imgH = 900) {
  return measured.map((m) => {
    const [x, y, w, h] = m.box;
    let side = m.side;
    if (side === "auto") {
      if (x > 260) side = "left";
      else if (x + w + 130 < imgW) side = "right";
      else side = y > 140 ? "top" : "bottom";
    }
    let from;
    let to;
    if (side === "left") {
      from = [Math.max(40, x - 75), Math.min(imgH - 40, Math.round(y + h / 2))];
      to = [x - 4, Math.round(y + h / 2)];
    } else if (side === "right") {
      from = [Math.min(imgW - 40, x + w + 75), Math.min(imgH - 40, Math.round(y + h / 2))];
      to = [x + w + 4, Math.round(y + h / 2)];
    } else if (side === "top") {
      from = [Math.round(x + w / 2), Math.max(40, y - 65)];
      to = [Math.round(x + w / 2), y - 4];
    } else {
      from = [Math.round(x + w / 2), Math.min(imgH - 40, y + h + 65)];
      to = [Math.round(x + w / 2), y + h + 4];
    }
    return { num: m.num, box: [x, y, w, h], from, to };
  });
}

async function spawnServer({ dbPath, port, extraEnv = {} }) {
  const srv = spawn(process.execPath, [path.join(ROOT, "server.js")], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: "production",
      SVMS_DB_PATH: dbPath,
      SVMS_DIST_DIR: path.join(ROOT, "dist"),
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) break;
    } catch {
      // wait
    }
    await sleep(150);
  }
  return { srv, baseUrl };
}

async function loginThroughPortal(win, baseUrl, username, password, secret, isSubAdmin = false) {
  await win.loadURL(`${baseUrl}/`);
  await waitForSelector(win, `document.querySelector('#login-identifier, input[type="text"]')`);
  if (isSubAdmin) {
    await win.webContents.executeJavaScript(`(() => {
      [...document.querySelectorAll('button')].find(b => /sub\\s*admin/i.test(b.textContent || ''))?.click();
    })()`);
    await sleep(150);
  }
  await setInputValue(win, `document.querySelector('#login-identifier, input[type="text"]')`, username);
  await setInputValue(win, `document.querySelector('#login-password, input[type="password"]')`, password);
  await sleep(100);
  await win.webContents.executeJavaScript(`(() => {
    document.querySelector('#login-password, input[type="password"]')?.closest('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await waitForSelector(win, `document.querySelector('input[inputmode="numeric"], input[maxlength="6"]')`);
  const timeJson = await (await fetch(`${baseUrl}/api/auth/time-sync`)).json();
  const code = computeTotpAtMs(secret, Number(timeJson.serverTimeMs || Date.now()));
  await setInputValue(win, `document.querySelector('input[inputmode="numeric"], input[maxlength="6"]')`, code);
  await sleep(100);
  await win.webContents.executeJavaScript(`(() => {
    (document.querySelector('input[inputmode="numeric"], input[maxlength="6"]') || [...document.querySelectorAll('input')].pop())?.closest('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await waitForSelector(win, `window.location.pathname !== '/' && Boolean((sessionStorage.getItem('token') || '').trim())`, 10000);
  await sleep(600);
}

app.whenReady().then(async () => {
  const calloutMap = {};
  let cleanSrv = null;
  let mainSrv = null;
  let win = null;
  let mobileWin = null;
  let exitCode = 0;

  try {
    // Trim installer dialog borders so 01-03 look crisp
    for (const instImg of ["01-installer-options.png", "02-installer-directory.png", "03-installer-finish.png"]) {
      trimWhiteBorder(path.join(SCREENS_DIR, instImg));
    }

    win = new BrowserWindow({
      width: 1440,
      height: 900,
      useContentSize: true,
      show: true,
      backgroundColor: "#f8fafc",
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition: "manual-clean" },
    });

    // ── STAGE 1A: 04-boot-splash.png ──
    const bootSplashHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      *{box-sizing:border-box} html,body{margin:0;height:100%;font-family:"Inter","Segoe UI",system-ui,sans-serif;background:#f8faf9;color:#0f172a;display:grid;place-items:center}
      .boot-loader{display:inline-flex;flex-direction:column;align-items:center;gap:14px}
      .boot-ring-stage{position:relative;width:64px;height:64px;display:grid;place-items:center}
      .boot-ring-outer{position:absolute;inset:0;width:64px;height:64px}
      .boot-ring-inner{width:42px;height:42px}
      .boot-ring-dot{position:absolute;width:6px;height:6px;border-radius:999px;background:#12472d}
      .boot-ring-label{font-size:13px;font-weight:500;color:#475569}
    </style></head><body>
      <div class="boot-loader">
        <div class="boot-ring-stage">
          <svg class="boot-ring-outer" viewBox="0 0 64 64" fill="none">
            <circle cx="32" cy="32" r="28" stroke="#d3e4d9" stroke-width="2.75" />
            <path d="M32 4A28 28 0 0 1 60 32" stroke="#12472d" stroke-width="2.75" stroke-linecap="round" />
          </svg>
          <svg class="boot-ring-inner" viewBox="0 0 42 42" fill="none">
            <circle cx="21" cy="21" r="17" stroke="rgba(16, 185, 129, 0.22)" stroke-width="2.25" />
            <path d="M21 4A17 17 0 0 1 38 21" stroke="#10b981" stroke-width="2.25" stroke-linecap="round" />
          </svg>
          <span class="boot-ring-dot"></span>
        </div>
        <span class="boot-ring-label">Verifying SQLCipher vault &amp; starting local service…</span>
      </div>
    </body></html>`;
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(bootSplashHtml)}`);
    await captureScreen(win, "04-boot-splash.png");

    // ── STAGE 1B: Initial Super Admin Setup (Clean DB -> 05, 06, 07) ──
    const cleanDbPath = path.join(TMP_DIR, "clean.sqlite.db");
    const seedSrc = fs.existsSync(path.join(ROOT, "build", "seed-sqlite.db"))
      ? path.join(ROOT, "build", "seed-sqlite.db")
      : path.join(ROOT, "db", "sqlite.db");
    fs.copyFileSync(seedSrc, cleanDbPath);

    const { openSvmsDatabase, PORTABLE_APP_DB_SEED } = await import(`file:///${ROOT.replace(/\\/g, "/")}/server/lib/encryptedSqlite.js`);
    const cleanWrap = await openSvmsDatabase(cleanDbPath);
    cleanWrap.nativeDb.exec("DELETE FROM recovery_codes; DELETE FROM admin; DELETE FROM sub_admin;");
    cleanWrap.nativeDb.close();

    const cleanEvidenceDir = path.join(TMP_DIR, "clean-ev");
    const cleanHandbookDir = path.join(TMP_DIR, "clean-hb");
    fs.mkdirSync(cleanEvidenceDir, { recursive: true });
    fs.mkdirSync(cleanHandbookDir, { recursive: true });
    const startedClean = await spawnServer({
      dbPath: cleanDbPath,
      port: 5445,
      extraEnv: { SVMS_EVIDENCE_DIR: cleanEvidenceDir, SVMS_HANDBOOK_DIR: cleanHandbookDir },
    });
    cleanSrv = startedClean.srv;

    await win.loadURL(`${startedClean.baseUrl}/`);
    await waitForSelector(win, `document.querySelector('#primary-fullname, .setup-rail')`);
    await setInputValue(win, `document.querySelector('#primary-fullname')`, "Dr. Elena Santos");
    await setInputValue(win, `document.querySelector('#primary-username')`, "esantos.admin");
    await setInputValue(win, `document.querySelector('#primary-email')`, "esantos@mfmc.edu.ph");
    await setInputValue(win, `document.querySelector('#primary-password')`, "ManualSetup!2026");
    await setInputValue(win, `document.querySelector('#primary-confirm')`, "ManualSetup!2026");
    await sleep(300);
    await captureScreen(win, "05-initial-setup-step1-account.png");
    calloutMap["05-initial-setup-step1-account.png"] = buildCalloutsFromBoxes(
      await measureBoxes(win, [
        { num: 1, label: "Setup Progress", selector: ".setup-rail__steps", side: "right" },
        { num: 2, label: "Full Name & Username", selector: "#primary-fullname", side: "left" },
        { num: 3, label: "Master Password", selector: "#primary-password", side: "left" },
        { num: 4, label: "Continue Button", selector: "button.setup-btn--primary", side: "top" },
      ]),
    );

    // Advance Stage 1 -> Stage 2 (2FA QR)
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('button.setup-btn--primary')?.click();
    })()`);
    await waitForSelector(win, `document.querySelector('.setup-qr-frame img, .setup-key-code, input[inputmode="numeric"]')`, 8000);
    await sleep(600);
    await captureScreen(win, "06-initial-setup-step2-2fa-qr.png");
    calloutMap["06-initial-setup-step2-2fa-qr.png"] = buildCalloutsFromBoxes(
      await measureBoxes(win, [
        { num: 1, label: "Authenticator QR", selector: ".setup-qr-frame", side: "left" },
        { num: 2, label: "Setup Key Box", selector: ".setup-key-box", side: "top" },
        { num: 3, label: "6-Digit Code Input", selector: ".auth-otp-container, input[inputmode='numeric']", side: "bottom" },
        { num: 4, label: "Create Vault Button", selector: "button.setup-btn--primary", side: "top" },
      ]),
    );

    // Extract live Base32 secret rendered in Stage 2 and complete bootstrap -> Stage 3 Recovery Keys
    const setupSecret = await win.webContents.executeJavaScript(`(() => {
      const codeEl = document.querySelector('.setup-key-code');
      const txt = (codeEl?.textContent || '').trim().replace(/\\s+/g, '');
      return /^[A-Z2-7]{16,}$/.test(txt) ? txt : '';
    })()`);
    if (setupSecret) {
      const setupCode = computeTotpAtMs(setupSecret, Date.now());
      await setInputValue(win, `document.querySelector('#otp-primary, input[inputmode="numeric"], input[maxlength="6"]')`, setupCode);
      await sleep(150);
      await win.webContents.executeJavaScript(`(() => {
        document.querySelector('button.setup-btn--primary')?.click();
      })()`);
      const stage3Ready = await waitForSelector(win, `document.querySelector('.auth-recovery-ack input[type="checkbox"], .setup-recovery-grid')`, 10000);
      if (stage3Ready) {
        await sleep(400);
        await captureScreen(win, "07-initial-setup-step3-recovery.png");
      }
    }
    try { cleanSrv.kill("SIGTERM"); } catch {}
    cleanSrv = null;

    // ── STAGE 2-7: Full Seeded DB Session (Super Admin, Kiosk, Phone, Sub-Admin) ──
    const mainDbPath = path.join(TMP_DIR, "main.sqlite.db");
    fs.copyFileSync(path.join(ROOT, "db", "sqlite.db"), mainDbPath);
    for (const suffix of ["-wal", "-shm"]) {
      const src = path.join(ROOT, "db", `sqlite.db${suffix}`);
      if (fs.existsSync(src)) fs.copyFileSync(src, `${mainDbPath}${suffix}`);
    }

    const wrap = await openSvmsDatabase(mainDbPath);
    const db = wrap.nativeDb;
    const pwd = "ManualUser!2026";
    const secret = "JBSWY3DPEHPK3PXP";
    const pwdHash = hashScrypt(pwd);
    const encSecret = encryptPortableTotpSecret(secret, PORTABLE_APP_DB_SEED);
    db.prepare(
      `INSERT INTO admin (employee_id, username, full_name, email, department, role, password, is_active, totp_secret, two_factor_enabled, last_totp_step)
       VALUES (?, ?, 'Dr. Gustavo Fring', 'manual.admin@mfmc.edu.ph', 'All', 'super_admin', ?, 1, ?, 1, 0)`
    ).run(`EMP-MN-${Date.now()}`, "manualadmin", pwdHash, encSecret);
    db.prepare(
      `INSERT INTO sub_admin (employee_id, username, email, full_name, department, position, password, two_factor_enabled, totp_secret, last_totp_step)
       VALUES (?, ?, 'manual.elem@mfmc.edu.ph', 'Ma. Clara Reyes', 'Elementary', 'Registered Guidance Counselor', ?, 1, ?, 0)`
    ).run(`EMP-EL-${Date.now()}`, "manualelem", pwdHash, encSecret);
    db.prepare(
      `INSERT INTO sub_admin (employee_id, username, email, full_name, department, position, password, two_factor_enabled, totp_secret, last_totp_step)
       VALUES (?, ?, 'manual.shs@mfmc.edu.ph', 'Rafael Mendoza', 'Senior High School', 'Guidance Counselor', ?, 1, ?, 0)`
    ).run(`EMP-SH-${Date.now()}`, "manualshs", pwdHash, encSecret);

    const anyStudent = db.prepare("SELECT student_id, full_name, student_number, department FROM students LIMIT 1").get();
    const anyComplaint = db.prepare("SELECT complaint_id FROM complaints ORDER BY complaint_id DESC LIMIT 1").get();
    const elemStudent = db.prepare("SELECT student_id FROM students WHERE LOWER(department) LIKE '%elementary%' LIMIT 1").get();
    db.close();

    const mainEvidenceDir = path.join(TMP_DIR, "main-ev");
    const mainHandbookDir = path.join(TMP_DIR, "main-hb");
    fs.mkdirSync(mainEvidenceDir, { recursive: true });
    fs.mkdirSync(mainHandbookDir, { recursive: true });
    const startedMain = await spawnServer({
      dbPath: mainDbPath,
      port: 5446,
      extraEnv: { SVMS_EVIDENCE_DIR: mainEvidenceDir, SVMS_HANDBOOK_DIR: mainHandbookDir },
    });
    mainSrv = startedMain.srv;
    const baseUrl = startedMain.baseUrl;

    win.close();
    win = new BrowserWindow({
      width: 1440,
      height: 900,
      useContentSize: true,
      show: true,
      backgroundColor: "#f8fafc",
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition: "manual-super" },
    });

    // ── STAGE 2: Login Portal & 2FA & Recovery (08–11) ──
    await win.loadURL(`${baseUrl}/`);
    await waitForSelector(win, `document.querySelector('#login-identifier, input[type="text"]')`);
    await sleep(300);
    await captureScreen(win, "08-login-superadmin.png");
    calloutMap["08-login-superadmin.png"] = buildCalloutsFromBoxes(
      await measureBoxes(win, [
        { num: 1, label: "Portal Tabs", textRegex: "^Authorized Personnel$", tagFilter: "button", useParent: true, side: "bottom" },
        { num: 2, label: "Role Toggle", textRegex: "^Sub Admin$", tagFilter: "button", side: "right" },
        { num: 3, label: "Identifier Input", selector: "#login-identifier, input[type='text']", side: "left" },
        { num: 4, label: "Forgot Password", textRegex: "Forgot password", tagFilter: "button, a", side: "right" },
        { num: 5, label: "Sign In Button", selector: 'button[type="submit"]', side: "bottom" },
      ]),
    );

    // Click Sub Admin toggle
    await win.webContents.executeJavaScript(`(() => {
      [...document.querySelectorAll('button')].find(b => /sub\\s*admin/i.test(b.textContent || ''))?.click();
    })()`);
    await sleep(250);
    await captureScreen(win, "09-login-subadmin-toggle.png");

    // Click Forgot Password recovery flow
    await win.webContents.executeJavaScript(`(() => {
      [...document.querySelectorAll('button, a')].find(b => /Forgot password/i.test(b.textContent || ''))?.click();
    })()`);
    await sleep(350);
    await captureScreen(win, "11-login-forgot-password-recovery.png");

    // Back to Login -> submit Super Admin credentials -> Step 2 (2FA) -> open Clock Calibrator
    await win.loadURL(`${baseUrl}/`);
    await waitForSelector(win, `document.querySelector('#login-identifier, input[type="text"]')`);
    await setInputValue(win, `document.querySelector('#login-identifier, input[type="text"]')`, "manualadmin");
    await setInputValue(win, `document.querySelector('#login-password, input[type="password"]')`, pwd);
    await sleep(100);
    await win.webContents.executeJavaScript(`(() => {
      (document.querySelector('#login-password, input[type="password"]') || [...document.querySelectorAll('input')].pop())?.closest('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    })()`);
    await waitForSelector(win, `document.querySelector('input[inputmode="numeric"], input[maxlength="6"]')`);
    await sleep(300);
    await win.webContents.executeJavaScript(`(() => {
      [...document.querySelectorAll('button')].find(b => /Refreshes in/i.test(b.textContent || ''))?.click();
    })()`);
    await sleep(350);
    await captureScreen(win, "10-login-2fa-clock-calibrator.png");

    // Close calibrator & finish sign-in
    await win.webContents.executeJavaScript(`(() => {
      [...document.querySelectorAll('button')].find(b => /Close|Done|Cancel/i.test(b.textContent || ''))?.click();
    })()`);
    await sleep(150);

    // ── STAGE 3: Public Kiosk & P2P QR Upload + Mobile View (12–15) ──
    await win.loadURL(`${baseUrl}/complain_form`);
    await waitForSelector(win, `document.querySelector('h1, .cf-hero, button')`);
    await sleep(700);
    await captureScreen(win, "12-kiosk-report-incident.png");
    calloutMap["12-kiosk-report-incident.png"] = buildCalloutsFromBoxes(
      await measureBoxes(win, [
        { num: 1, label: "Anonymous Toggle", textRegex: "Submit as Anonymous Informant", tagFilter: "label, span, button", side: "left" },
        { num: 2, label: "Respondent Lookup", selector: 'input[placeholder*="type a name" i]', side: "left" },
      ]),
    );

    // Fill Stage 1 respondent minimally & click Next -> Stage 2 ("Scan QR from Phone")
    await setInputValue(win, `document.querySelector('input[placeholder*="type a name" i]')`, "John Bonham");
    await sleep(150);
    await win.webContents.executeJavaScript(`(() => {
      [...document.querySelectorAll('button')].find(b => /^Next$/i.test((b.textContent || '').trim()))?.click();
    })()`);
    await waitForSelector(win, `[...document.querySelectorAll('button')].some(b => /Scan QR from Phone|Upload via Phone|Show QR/i.test(b.textContent || ''))`, 6000);
    await sleep(350);
    await win.webContents.executeJavaScript(`(() => {
      [...document.querySelectorAll('button')].find(b => /Scan QR from Phone|Upload via Phone|Show QR/i.test(b.textContent || ''))?.click();
    })()`);
    await waitForSelector(win, `document.querySelector('.p2p-qr-canvas, .p2p-pin-digits')`, 6000);
    await sleep(600);
    await captureScreen(win, "13-p2p-qr-waiting-modal.png");
    calloutMap["13-p2p-qr-waiting-modal.png"] = buildCalloutsFromBoxes(
      await measureBoxes(win, [
        { num: 1, label: "QR Frame", selector: ".p2p-qr-canvas", side: "left" },
        { num: 2, label: "4-Digit PIN", selector: ".p2p-pin-digits", side: "top" },
        { num: 3, label: "Pairing Steps", selector: ".p2p-steps-region", side: "right" },
        { num: 4, label: "Direct URL Bar", selector: ".p2p-url-region", side: "bottom" },
      ]),
    );

    // Extract live mobile upload URL
    const mobileUrlInfo = await win.webContents.executeJavaScript(`(() => {
      const raw = document.querySelector('.p2p-url-region')?.getAttribute('title')
        || document.querySelector('.p2p-url-code')?.textContent
        || document.body.innerText;
      const match = (raw || '').match(/(\\/mobile-evidence\\?session=[a-zA-Z0-9-]+&pin=\\d{4}[^\\s"']*)/);
      return match ? match[1] : null;
    })()`);
    if (mobileUrlInfo) {
      mobileWin = new BrowserWindow({
        width: 390,
        height: 844,
        useContentSize: true,
        show: true,
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition: "manual-mobile" },
      });
      await mobileWin.loadURL(`${baseUrl}${mobileUrlInfo}`);
      await waitForSelector(mobileWin, `document.querySelector('input[type="file"], button')`, 6000);
      await sleep(700);
      await captureScreen(mobileWin, "14-p2p-mobile-browser-upload.png");

      // Upload valid PNG evidence files into the live session via fetch so Desktop Queue shows Verified
      const params = new URLSearchParams(mobileUrlInfo.split("?")[1] || "");
      const sId = params.get("session");
      const pinVal = params.get("pin");
      if (sId && pinVal) {
        const tinyPng = new PNG({ width: 64, height: 64 });
        const pngBuf = PNG.sync.write(tinyPng);
        const upForm = new FormData();
        upForm.set("session", sId);
        upForm.set("pin", pinVal);
        upForm.append("evidence", new Blob([pngBuf], { type: "image/png" }), "corridor_cctv_frame.png");
        upForm.append("evidence", new Blob([pngBuf], { type: "image/png" }), "incident_scene_photo.png");
        await fetch(`${baseUrl}/api/evidence-transfer/upload?session=${encodeURIComponent(sId)}&pin=${encodeURIComponent(pinVal)}`, {
          method: "POST",
          body: upForm,
        });
        await waitForSelector(win, `document.querySelector('.p2p-verified-bar')`, 6000);
        await sleep(500);
      }
      mobileWin.close();
      mobileWin = null;
    }
    await captureScreen(win, "15-p2p-desktop-received-queue.png");

    // ── STAGE 4-7: Sign in as Super Admin -> Capture all Super Admin modules ──
    await loginThroughPortal(win, baseUrl, "manualadmin", pwd, secret, false);

    // 16: Super Admin Dashboard (/dash)
    await win.loadURL(`${baseUrl}/dash`);
    await waitForSelector(win, `document.querySelectorAll('.recharts-bar-rectangle, .recharts-pie-sector').length >= 10`);
    await sleep(900);
    await captureScreen(win, "16-superadmin-dashboard.png");
    calloutMap["16-superadmin-dashboard.png"] = buildCalloutsFromBoxes(
      await measureBoxes(win, [
        { num: 1, label: "KPI Strip", selector: ".stats-grid, .stat-card.highlighted", side: "bottom" },
        { num: 2, label: "Offense Breakdown", selector: ".offense-tier-panel", side: "top" },
        { num: 3, label: "Analytics Chart", selector: ".recharts-wrapper", side: "right" },
        { num: 4, label: "Export / PDF", textRegex: "Download PDF Report", tagFilter: "button", side: "left" },
      ]),
    );

    // 17: Dashboard Drill-Down Modal (click CASE-LO tier card)
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('.offense-tier-cell')?.click();
    })()`);
    await waitForSelector(win, `document.querySelector('.unified-modal, [role="dialog"]')`, 4000);
    await sleep(450);
    await captureScreen(win, "17-dashboard-drilldown-modal.png");
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('.unified-modal__close, button[aria-label*="Close" i]')?.click();
    })()`);
    await sleep(250);

    // 18: Header Calendar Popover
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('.header-calendar__btn')?.click();
    })()`);
    await sleep(500);
    await captureScreen(win, "18-header-calendar-popover.png");
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('.header-calendar__btn')?.click();
    })()`);
    await sleep(200);

    // 19: Header Incident Notifications Popover
    await win.webContents.executeJavaScript(`(() => {
      const bell = document.querySelector('.header-notif__btn, button[aria-label*="notification" i]');
      bell?.click();
    })()`);
    await sleep(500);
    await captureScreen(win, "19-header-incident-notifications.png");
    await win.webContents.executeJavaScript(`(() => {
      const markRead = [...document.querySelectorAll('button')].find(b => /Mark all read/i.test(b.textContent || ''));
      const closeBtn = markRead?.parentElement?.querySelector('button:last-child');
      (closeBtn || document.querySelector('.header-notif__btn'))?.click();
    })()`);
    await sleep(300);

    // 20: Expanded Unified Navigation Sidebar (Ctrl+B)
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('.sidebar-toggle-btn')?.click();
    })()`);
    await sleep(350);
    await win.webContents.executeJavaScript(`(() => {
      const subBtn = [...document.querySelectorAll('nav button')].find(b => /Departments|Reports/i.test(b.textContent || ''));
      if (subBtn && subBtn.getAttribute('aria-expanded') === 'false') subBtn.click();
    })()`);
    await sleep(350);
    await captureScreen(win, "20-sidebar-navigation-expanded.png");
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('.sidebar-toggle-btn')?.click();
    })()`);
    await sleep(250);

    // 22: Student Directory / Department Roster (/elementary)
    await win.loadURL(`${baseUrl}/elementary`);
    await waitForSelector(win, `document.querySelector('table tbody tr')`, 8000);
    await sleep(600);
    await captureScreen(win, "22-department-roster.png");
    calloutMap["22-department-roster.png"] = buildCalloutsFromBoxes(
      await measureBoxes(win, [
        { num: 1, label: "Search Input", selector: 'input[placeholder*="Search" i]', side: "bottom" },
        { num: 2, label: "Department Tabs", textRegex: "Junior High", tagFilter: "button, a", useParent: true, side: "bottom" },
        { num: 3, label: "Student Table", selector: "table", side: "top" },
      ]),
    );

    // 24: Individual Student Profile Detail (/profile/:studentId)
    if (anyStudent?.student_id) {
      await win.loadURL(`${baseUrl}/profile/${anyStudent.student_id}`);
      await waitForSelector(win, `document.querySelector('h1, .profile-header, .sp-card')`, 8000);
      await sleep(700);
      await captureScreen(win, "24-student-profile-detail.png");
    }

    // 25: Student Violations Workspace (/sv)
    await win.loadURL(`${baseUrl}/sv`);
    await waitForSelector(win, `document.querySelector('table tbody tr, .sv-workspace')`, 8000);
    await sleep(700);
    await captureScreen(win, "25-student-violations-workspace.png");
    calloutMap["25-student-violations-workspace.png"] = buildCalloutsFromBoxes(
      await measureBoxes(win, [
        { num: 1, label: "Add Violation", textRegex: "Add|Record Violation", tagFilter: "button", side: "left" },
        { num: 2, label: "Actions Menu", selector: 'button[aria-haspopup="menu"]', side: "bottom" },
        { num: 3, label: "Violations Table", selector: "table", side: "top" },
      ]),
    );

    // 26: Repeat Offenders / Resolution Modal (StudentResolutionModal)
    await win.webContents.executeJavaScript(`(() => {
      const menuBtn = document.querySelector('button[aria-haspopup="menu"]');
      if (menuBtn) menuBtn.click();
    })()`);
    await sleep(250);
    await win.webContents.executeJavaScript(`(() => {
      [...document.querySelectorAll('button')].find(b => /3\\+ Offenses Resolutions|Repeat Offender|Formal Resolution/i.test(b.textContent || ''))?.click();
    })()`);
    await waitForSelector(win, `document.querySelector('.unified-modal, [role="dialog"]')`, 4000);
    await sleep(500);
    await captureScreen(win, "26-repeat-offender-resolution-modal.png");

    // 27: Complaints Intake Workspace (/complain)
    await win.loadURL(`${baseUrl}/complain`);
    await waitForSelector(win, `document.querySelector('h1, form, .cf-card')`, 8000);
    await sleep(700);
    await captureScreen(win, "27-complaints-workspace.png");

    // 28: Investigations Queue (/investigation)
    await win.loadURL(`${baseUrl}/investigation`);
    await waitForSelector(win, `document.querySelector('table, .rpt-workspace')`, 8000);
    await sleep(700);
    await captureScreen(win, "28-investigations-queue.png");

    // 29: Investigation Report 4-Stage Workflow (/investigation-report/:caseId)
    if (anyComplaint?.complaint_id) {
      await win.loadURL(`${baseUrl}/investigation-report/${anyComplaint.complaint_id}`);
      await waitForSelector(win, `document.querySelector('.rpt-stepper, .rpt-form-section')`, 8000);
      await sleep(700);
      await captureScreen(win, "29-investigation-report-workflow.png");
      calloutMap["29-investigation-report-workflow.png"] = buildCalloutsFromBoxes(
        await measureBoxes(win, [
          { num: 1, label: "4-Stage Progress", selector: ".svms-stage-rail", side: "bottom" },
          { num: 2, label: "Case Metadata", selector: ".rpt-form-section", side: "right" },
          { num: 3, label: "Checklist Rail", selector: ".rpt-grid > :nth-child(2)", side: "left" },
        ]),
      );
    }

    // 30: Resolved Cases & Appeals (/resolved-cases)
    await win.loadURL(`${baseUrl}/resolved-cases`);
    await waitForSelector(win, `document.querySelector('table, .rpt-workspace')`, 8000);
    await sleep(700);
    await captureScreen(win, "30-resolved-cases-appeals.png");

    // 31: Good Moral Certificates (/good-moral)
    await win.loadURL(`${baseUrl}/good-moral`);
    await waitForSelector(win, `document.querySelector('table, .gm-workspace')`, 8000);
    await sleep(700);
    await captureScreen(win, "31-good-moral-certificates.png");
    calloutMap["31-good-moral-certificates.png"] = buildCalloutsFromBoxes(
      await measureBoxes(win, [
        { num: 1, label: "Purpose Filter", selector: '.unified-select, input[placeholder*="Search" i]', side: "bottom" },
        { num: 2, label: "Eligible Rows", selector: "table", side: "top" },
      ]),
    );

    // 32: Student Handbook & Sanctions Matrix (/handbook)
    await win.loadURL(`${baseUrl}/handbook`);
    await waitForSelector(win, `document.querySelector('table, .hm-workspace')`, 8000);
    await sleep(700);
    await captureScreen(win, "32-student-handbook-offenses.png");

    // 33: Academic Period Settings (/acad_period) & 23: Student SQLite Import Modal
    await win.loadURL(`${baseUrl}/acad_period`);
    await waitForSelector(win, `document.querySelector('h1, button')`, 8000);
    await sleep(600);
    await captureScreen(win, "33-academic-period-settings.png");

    await win.webContents.executeJavaScript(`(() => {
      [...document.querySelectorAll('button')].find(b => /Upload Student Masterlist|Import Student Database/i.test(b.textContent || ''))?.click();
    })()`);
    await waitForSelector(win, `document.querySelector('.unified-modal, [role="dialog"]')`, 4000);
    await sleep(500);
    await captureScreen(win, "23-student-sqlite-import-modal.png");

    // 34: User Management (/user-management)
    await win.loadURL(`${baseUrl}/user-management`);
    await waitForSelector(win, `document.querySelector('h1, .um-workspace')`, 8000);
    await sleep(700);
    await captureScreen(win, "34-user-management-governance.png");

    // 35 & 36: Settings Profile, Digital Signature & Encrypted Backups (/settings_profile)
    await win.loadURL(`${baseUrl}/settings_profile`);
    await waitForSelector(win, `document.querySelector('h1, canvas, input')`, 8000);
    await sleep(700);
    await captureScreen(win, "35-settings-profile-signature.png");

    await win.webContents.executeJavaScript(`(() => {
      const target = [...document.querySelectorAll('h2, h3, section')].find(el => /Encrypted Database Backup|Recovery Keys/i.test(el.textContent || ''));
      target?.scrollIntoView({ behavior: 'instant', block: 'center' });
    })()`);
    await sleep(400);
    await captureScreen(win, "36-settings-encrypted-backup-restore.png");

    // 37: Activity Audit Log & SHA-256 Chain Verification (/user_log)
    await win.loadURL(`${baseUrl}/user_log`);
    await waitForSelector(win, `document.querySelector('table, .al-workspace')`, 8000);
    await sleep(700);
    await captureScreen(win, "37-activity-audit-log-chain.png");

    win.close();
    win = null;

    // 38: In-App Electron QA & Bug Inspector Overlay (preload.cjs)
    ipcMain.on("svms:get-qa-enabled", (e) => { e.returnValue = true; });
    ipcMain.handle("svms:run-diagnostics", async () => {
      const t0 = Date.now();
      const selfRes = await fetch(`${baseUrl}/api/diagnostics/self-test`).then((r) => r.json()).catch(() => null);
      return {
        ok: true,
        totalDurationMs: Date.now() - t0,
        capturedRuntimeErrorsCount: 0,
        capturedRuntimeErrors: [],
        system: {
          electronVersion: process.versions.electron,
          chromeVersion: process.versions.chrome,
          nodeVersion: process.versions.node,
          activeDbPath: mainDbPath,
        },
        endpointResults: [
          { name: "Health Check (/api/health)", endpoint: "/api/health", status: "PASS", statusCode: 200, durationMs: 4, detail: "HTTP 200 • status=ok" },
          { name: "Database Self-Test (/api/diagnostics/self-test)", endpoint: "/api/diagnostics/self-test", status: "PASS", statusCode: 200, durationMs: 12, detail: `HTTP 200 • ${selfRes?.passedChecks ?? 15}/${selfRes?.totalChecks ?? 15} DB checks passed` },
          { name: "Dashboard Metrics Guard (/api/dashboard/metrics)", endpoint: "/api/dashboard/metrics", status: "PASS", statusCode: 401, durationMs: 3, detail: "HTTP 401 (Auth Guard Active)" },
          { name: "Audit Log Hash Chain (/api/activity-logs)", endpoint: "/api/activity-logs", status: "PASS", statusCode: 401, durationMs: 3, detail: "HTTP 401 (Auth Guard Active)" },
        ],
        databaseSelfTest: selfRes,
      };
    });
    const qaWin = new BrowserWindow({
      width: 1440,
      height: 900,
      useContentSize: true,
      show: true,
      backgroundColor: "#f8fafc",
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        preload: path.join(ROOT, "electron", "preload.cjs"),
        partition: "manual-super",
      },
    });
    await loginThroughPortal(qaWin, baseUrl, "manualadmin", pwd, secret, false);
    await qaWin.loadURL(`${baseUrl}/dash`);
    await waitForSelector(qaWin, `document.querySelectorAll('.recharts-bar-rectangle, .recharts-pie-sector').length >= 10`);
    await sleep(600);
    qaWin.webContents.send("svms:open-qa-panel-and-run");
    await sleep(900);
    await captureScreen(qaWin, "38-desktop-qa-inspector-overlay.png");
    qaWin.close();

    // ── STAGE 4B: Elementary Sub-Admin Dashboard & Profile (21) ──
    win = new BrowserWindow({
      width: 1440,
      height: 900,
      useContentSize: true,
      show: true,
      backgroundColor: "#f8fafc",
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition: "manual-subadmin" },
    });
    await loginThroughPortal(win, baseUrl, "manualelem", pwd, secret, true);
    await win.loadURL(`${baseUrl}/elemdash`);
    await waitForSelector(win, `document.querySelectorAll('.recharts-bar-rectangle, .recharts-pie-sector').length >= 4`, 8000);
    await sleep(900);
    await captureScreen(win, "21-subadmin-department-dashboards.png");

    // If Elementary student exists, capture Sub-Admin roster view if desired; also verify 38 via QA diagnostics panel preview card or SHS view
    if (elemStudent?.student_id) {
      await win.loadURL(`${baseUrl}/shdash`).catch(() => {});
    }
    win.close();
    win = null;

    fs.writeFileSync(COORDS_OUT_PATH, JSON.stringify(calloutMap, null, 2), "utf8");
    console.log(`Saved callout measurements -> ${COORDS_OUT_PATH}`);
    console.log(`Captured screenshots saved to ${SCREENS_DIR}`);
  } catch (err) {
    exitCode = 1;
    console.error("Manual screenshot capture failed:", err);
  } finally {
    try { if (mobileWin && !mobileWin.isDestroyed()) mobileWin.close(); } catch {}
    try { if (win && !win.isDestroyed()) win.close(); } catch {}
    try { if (cleanSrv) cleanSrv.kill("SIGTERM"); } catch {}
    try { if (mainSrv) mainSrv.kill("SIGTERM"); } catch {}
    await sleep(400);
    try { fs.rmSync(TMP_DIR, { recursive: true, force: true }); } catch {}
    app.exit(exitCode);
  }
});
