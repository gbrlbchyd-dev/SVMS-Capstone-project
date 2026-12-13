import express from "express";
import cors from "cors";
import {
  isPlaintextSqliteFile,
  openAnyValidReadonlySnapshot,
  openPlaintextReadonlySqlite,
  openSvmsDatabase,
  PORTABLE_APP_DB_SEED,
} from "./server/lib/encryptedSqlite.js";
import multer from "multer";
import crypto from "crypto";
import zlib from "zlib";
import fs from "fs";
import path from "path";
import os from "os";
import dgram from "node:dgram";
import https from "node:https";
import util from "node:util";
import { createStudentIdHelpers } from "./server/lib/studentIds.js";
import { renderMobileEvidencePage } from "./server/lib/mobileEvidencePage.js";

Object.defineProperty(util, "_extend", {
  value: Object.assign,
  writable: true,
  configurable: true,
});
import { fileURLToPath } from "url";

let _qrcodeModulePromise = null;
const getQrCode = async () => {
  if (!_qrcodeModulePromise) {
    _qrcodeModulePromise = import("qrcode").then((m) => m.default || m);
  }
  return _qrcodeModulePromise;
};

let _mammothModulePromise = null;
const getMammoth = async () => {
  if (!_mammothModulePromise) {
    _mammothModulePromise = import("mammoth").then((m) => m.default || m);
  }
  return _mammothModulePromise;
};

let _docxModulePromise = null;
const getDocx = async () => {
  if (!_docxModulePromise) {
    _docxModulePromise = import("docx");
  }
  return _docxModulePromise;
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = process.env.SVMS_DB_PATH
  ? path.resolve(process.env.SVMS_DB_PATH)
  : path.join(__dirname, "db", "sqlite.db");

const app = express();
const configuredClientOrigin = process.env.CLIENT_ORIGIN;
app.use(cors({
  origin: (origin, callback) => {
    const isLocalOrPrivateLanOrigin = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$/.test(origin || "");
    if (!origin || origin === configuredClientOrigin || isLocalOrPrivateLanOrigin) {
      callback(null, true);
      return;
    }
    callback(new Error("Origin is not allowed by the CORS policy."));
  },
  credentials: true,
}));
const largeJsonParser = express.json({ limit: "25mb" });
const standardJsonParser = express.json({ limit: "2mb" });
const largeJsonPaths = new Set([
  "/api/students/bulk-import",
  "/api/students/bulk-import/finalize-rollover",
  "/api/admin/backup/restore-encrypted",
  "/api/handbook/restore",
]);
app.use((req, res, next) => {
  if (largeJsonPaths.has(req.path)) {
    return largeJsonParser(req, res, next);
  }
  return standardJsonParser(req, res, next);
});

// Lightweight built-in HTTP gzip compression for JSON/text responses >= 1 KB
app.use((req, res, next) => {
  const acceptEncoding = String(req.headers["accept-encoding"] || "");
  if (req.method === "HEAD" || !/\bgzip\b/i.test(acceptEncoding)) {
    return next();
  }
  const originalSend = res.send;
  res.send = function (body) {
    if (res.headersSent || res.getHeader("Content-Encoding")) {
      return originalSend.call(this, body);
    }
    if (body !== null && typeof body === "object" && !Buffer.isBuffer(body)) {
      if (!res.getHeader("Content-Type")) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
      }
      body = JSON.stringify(body);
    }
    const contentType = String(res.getHeader("Content-Type") || "");
    const isCompressible = /^(application\/json|text\/|application\/javascript|image\/svg\+xml)/i.test(contentType);
    if (isCompressible && (typeof body === "string" || Buffer.isBuffer(body))) {
      res.vary("Accept-Encoding");
      const rawBuffer = Buffer.isBuffer(body) ? body : Buffer.from(body, "utf8");
      if (rawBuffer.length >= 1024) {
        try {
          const gzBuffer = zlib.gzipSync(rawBuffer, { level: zlib.constants.Z_BEST_SPEED });
          res.setHeader("Content-Encoding", "gzip");
          res.setHeader("Content-Length", String(gzBuffer.length));
          return originalSend.call(this, gzBuffer);
        } catch {
          // Fall back to uncompressed response if compression fails
        }
      }
    }
    return originalSend.call(this, body);
  };
  next();
});

let authoritativeUtcOffsetMs = 0;
let authoritativeUtcSynced = false;
let lastUtcSyncAtMs = 0;
let pendingUtcSyncPromise = null;

function probeNtpUtcMs(host, timeoutMs = 850) {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket("udp4");
    const packet = Buffer.alloc(48);
    packet[0] = 0x1b;
    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.close(); } catch { }
      if (err) reject(err);
      else resolve(val);
    };
    const timer = setTimeout(() => finish(new Error("NTP timeout")), timeoutMs);
    const t0 = Date.now();
    socket.on("message", (msg) => {
      const t1 = Date.now();
      if (!msg || msg.length < 48) {
        return finish(new Error("Malformed NTP packet"));
      }
      const seconds = msg.readUInt32BE(40);
      const fraction = msg.readUInt32BE(44);
      const NTP_UNIX_EPOCH_OFFSET = 2208988800;
      const ntpUnixMs = (seconds - NTP_UNIX_EPOCH_OFFSET) * 1000 + Math.round((fraction * 1000) / 4294967296);
      const rttHalf = Math.max(0, Math.round((t1 - t0) / 2));
      const trueNowAtReply = ntpUnixMs + rttHalf;
      if (!Number.isFinite(trueNowAtReply) || trueNowAtReply < 1_700_000_000_000) {
        return finish(new Error("Out-of-range NTP reply"));
      }
      finish(null, trueNowAtReply - t1);
    });
    socket.on("error", (err) => finish(err));
    socket.send(packet, 0, packet.length, 123, host, (err) => {
      if (err) finish(err);
    });
  });
}

function probeHttpsDateOffsetMs(urlString, timeoutMs = 1100) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const req = https.request(urlString, { method: "HEAD", timeout: timeoutMs }, (res) => {
      const t1 = Date.now();
      const dateHeader = res.headers?.date;
      res.resume();
      const parsedMs = dateHeader ? Date.parse(dateHeader) : NaN;
      if (!Number.isFinite(parsedMs)) {
        return reject(new Error("Missing HTTP Date header"));
      }
      const rttHalf = Math.max(0, Math.round((t1 - t0) / 2));
      const estimatedUtcAtT1 = parsedMs + 500 + rttHalf;
      if (!Number.isFinite(estimatedUtcAtT1) || estimatedUtcAtT1 < 1_700_000_000_000 || estimatedUtcAtT1 > 4_102_444_800_000) {
        return reject(new Error("Out-of-range HTTP Date header"));
      }
      resolve(estimatedUtcAtT1 - t1);
    });
    req.on("timeout", () => req.destroy(new Error("HTTP Date timeout")));
    req.on("error", reject);
    req.end();
  });
}

async function refreshAuthoritativeUtcOffset(force = false) {
  const now = Date.now();
  if (!force && authoritativeUtcSynced && now - lastUtcSyncAtMs < 15 * 60 * 1000) {
    return authoritativeUtcOffsetMs;
  }
  if (pendingUtcSyncPromise) return pendingUtcSyncPromise;
  pendingUtcSyncPromise = (async () => {
    try {
      let offset = null;
      for (const host of ["time.google.com", "pool.ntp.org"]) {
        try {
          offset = await probeNtpUtcMs(host, 850);
          break;
        } catch { }
      }
      if (offset === null) {
        for (const url of ["https://www.google.com/generate_204", "https://1.1.1.1/"]) {
          try {
            offset = await probeHttpsDateOffsetMs(url, 1000);
            break;
          } catch { }
        }
      }
      if (typeof offset === "number" && Number.isFinite(offset)) {
        const candidateUtcMs = Date.now() + offset;
        if (candidateUtcMs >= 1_700_000_000_000 && candidateUtcMs <= 4_102_444_800_000) {
          authoritativeUtcOffsetMs = offset;
          authoritativeUtcSynced = true;
        }
      }
    } finally {
      lastUtcSyncAtMs = Date.now();
      pendingUtcSyncPromise = null;
    }
    return authoritativeUtcOffsetMs;
  })();
  return pendingUtcSyncPromise;
}

const getAuthoritativeNowMs = () => Date.now() + authoritativeUtcOffsetMs;
const SERVER_ENTRY_MTIME_MS = (() => {
  try {
    return Math.round(fs.statSync(fileURLToPath(import.meta.url)).mtimeMs);
  } catch {
    return 0;
  }
})();

app.get("/api/health", (_req, res) => {
  let schemaVersion = null;
  try {
    schemaVersion = SVMS_SCHEMA_VERSION;
  } catch {
    schemaVersion = null;
  }
  res.json({
    status: "ok",
    app: "SVMS",
    schemaVersion,
    serverMtimeMs: SERVER_ENTRY_MTIME_MS,
    timestamp: new Date(getAuthoritativeNowMs()).toISOString(),
    serverTimeMs: getAuthoritativeNowMs(),
    utcSynced: authoritativeUtcSynced,
  });
});

app.get("/api/auth/time-sync", async (_req, res) => {
  await Promise.race([
    refreshAuthoritativeUtcOffset(true),
    new Promise((r) => setTimeout(r, 950)),
  ]);
  res.json({
    serverTimeMs: getAuthoritativeNowMs(),
    utcSynced: authoritativeUtcSynced,
    driftMs: Math.round(authoritativeUtcOffsetMs),
  });
});
const EVIDENCE_MIME_TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
};
const complaintEvidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const expectedType = EVIDENCE_MIME_TYPES[extension];
    if (!expectedType || (file.mimetype !== expectedType && file.mimetype !== "application/octet-stream")) {
      callback(new Error("Evidence must be a JPG, PNG, PDF, or MP4 file."));
      return;
    }
    callback(null, true);
  },
});

const EVIDENCE_STORAGE_DIR = process.env.SVMS_EVIDENCE_DIR
  ? path.resolve(process.env.SVMS_EVIDENCE_DIR)
  : path.join(path.dirname(DB_PATH), "evidences");
if (!fs.existsSync(EVIDENCE_STORAGE_DIR)) {
  try {
    fs.mkdirSync(EVIDENCE_STORAGE_DIR, { recursive: true });
  } catch (err) {
    console.error("Failed to create evidence storage directory:", err);
  }
}

const HANDBOOK_STORAGE_DIR = process.env.SVMS_HANDBOOK_DIR
  ? path.resolve(process.env.SVMS_HANDBOOK_DIR)
  : path.join(path.dirname(DB_PATH), "handbooks");
const HANDBOOK_HISTORY_DIR = path.join(HANDBOOK_STORAGE_DIR, "history");
const HANDBOOK_ATTACHMENTS_DIR = path.join(HANDBOOK_STORAGE_DIR, "attachments");
const HANDBOOK_DOCX_VAULT_DIR = path.join(HANDBOOK_STORAGE_DIR, "docx-vault");
const SIMPLE_HANDBOOK_WORD_DIR = path.join(HANDBOOK_STORAGE_DIR, "word-files");
for (const dir of [
  HANDBOOK_STORAGE_DIR,
  HANDBOOK_HISTORY_DIR,
  HANDBOOK_ATTACHMENTS_DIR,
  HANDBOOK_DOCX_VAULT_DIR,
  SIMPLE_HANDBOOK_WORD_DIR,
]) {
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch (err) {
      console.error("Failed to create handbook storage directory:", dir, err);
    }
  }
}

const getLocalLanIp = () => {
  const interfaces = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === "IPv4" && !iface.internal) {
        if (iface.address.startsWith("192.168.")) {
          candidates.push({ ip: iface.address, priority: 1 });
        } else if (iface.address.startsWith("10.")) {
          candidates.push({ ip: iface.address, priority: 2 });
        } else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(iface.address)) {
          candidates.push({ ip: iface.address, priority: 3 });
        } else {
          candidates.push({ ip: iface.address, priority: 4 });
        }
      }
    }
  }
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates.length > 0 ? candidates[0].ip : "127.0.0.1";
};

const parseUserAgent = (ua = "") => {
  let os = "Windows 11 / 10";
  if (/windows nt 10/i.test(ua)) os = "Windows 11 / 10";
  else if (/windows nt 6\.3/i.test(ua)) os = "Windows 8.1";
  else if (/windows nt 6\.1/i.test(ua)) os = "Windows 7";
  else if (/macintosh|mac os x/i.test(ua)) os = "macOS";
  else if (/android/i.test(ua)) os = "Android";
  else if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/linux/i.test(ua)) os = "Linux";

  let browser = "Google Chrome";
  if (/electron\//i.test(ua)) browser = "SVMS Desktop (Electron)";
  else if (/edg\//i.test(ua)) browser = "Microsoft Edge";
  else if (/chrome|crios/i.test(ua) && !/edg\//i.test(ua)) browser = "Google Chrome";
  else if (/firefox|fxios/i.test(ua)) browser = "Mozilla Firefox";
  else if (/safari/i.test(ua) && !/chrome|crios|edg\//i.test(ua)) browser = "Apple Safari";
  else if (/trident|msie/i.test(ua)) browser = "Internet Explorer";

  return { os, browser };
};

const cleanupEvidenceSessionFiles = (session) => {
  if (!session) return;
  const sessionFiles = Array.isArray(session.files) ? session.files : session.fileData ? [session.fileData] : [];
  for (const item of sessionFiles) {
    if (!item?.fileName) continue;
    const targetPath = path.join(EVIDENCE_STORAGE_DIR, path.basename(item.fileName));
    try {
      if (fs.existsSync(targetPath)) {
        fs.rmSync(targetPath, { force: true });
      }
    } catch {
      // Non-fatal temp cleanup error
    }
  }
};

const evidenceUploadSessions = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [id, session] of evidenceUploadSessions.entries()) {
    if (now > session.expiresAt) {
      cleanupEvidenceSessionFiles(session);
      evidenceUploadSessions.delete(id);
    }
  }
}, 60000);
app.use((req, res, next) => {
  if (process.env.SVMS_VERBOSE_HTTP === "1") {
    console.log("REQUEST", req.method, req.originalUrl);
  }
  next();
});

const base32Encode = (bytes) => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  let encoded = "";

  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      encoded += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) encoded += alphabet[(value << (5 - bits)) & 31];
  return encoded;
};

const base32Decode = (secret) => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const bytes = [];

  for (const character of secret.toUpperCase().replace(/=+$/, "")) {
    const index = alphabet.indexOf(character);
    if (index < 0) throw new Error("Invalid authenticator secret.");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
};

// ============================================================================
// TOTP AES-256-GCM ENCRYPTION AT-REST & ANTI-REPLAY STEP CONSUMPTION
// ============================================================================

const deriveTotpVaultKey = (secretSeed, saltInput) => {
  const salt = crypto
    .createHash("sha256")
    .update(saltInput)
    .digest()
    .subarray(0, 16);
  return crypto.scryptSync(secretSeed, salt, 32);
};

const TOTP_SEED_DEFAULT = `SVMS-MFMC-TOTP-VAULT-KEY::${os.hostname()}::${os.platform()}::${os.arch()}`;
const TOTP_AT_REST_SECRET_SEED =
  process.env.SVMS_TOTP_MASTER_KEY || process.env.SVMS_MASTER_VAULT_KEY || PORTABLE_APP_DB_SEED;

// Location-independent primary key so packaged/relocated SVMS Desktop builds and dev DBs share the same vault key.
const TOTP_AT_REST_KEY = deriveTotpVaultKey(TOTP_AT_REST_SECRET_SEED, "SVMS-TOTP-SALT::MFMC-GLOBAL-V1");

// ============================================================================
// AT-REST AES-256-GCM DATA VAULT (SENSITIVE NARRATIVES + EVIDENCE/PHOTO FILES)
// ============================================================================

const DATA_VAULT_PREFIX = "svms:enc:v1:";
const FILE_VAULT_MAGIC = Buffer.from("SVMSFILE1", "ascii"); // 9 bytes
const DATA_VAULT_PRIMARY_SEED =
  process.env.SVMS_MASTER_VAULT_KEY || process.env.SVMS_TOTP_MASTER_KEY || PORTABLE_APP_DB_SEED;
const DATA_VAULT_PRIMARY_KEY = deriveTotpVaultKey(
  DATA_VAULT_PRIMARY_SEED,
  "SVMS-DATA-VAULT-SALT::MFMC-V1",
);
let _cachedDataVaultFallbackKeys = null;
const getDataVaultFallbackKeys = () => {
  if (_cachedDataVaultFallbackKeys) return _cachedDataVaultFallbackKeys;
  _cachedDataVaultFallbackKeys = Array.from(
    new Set([PORTABLE_APP_DB_SEED, TOTP_SEED_DEFAULT].filter((seed) => seed && seed !== DATA_VAULT_PRIMARY_SEED)),
  ).map((seed) => deriveTotpVaultKey(seed, "SVMS-DATA-VAULT-SALT::MFMC-V1"));
  return _cachedDataVaultFallbackKeys;
};

const isEncryptedWithCurrentDataVaultText = (storedValue) => {
  const raw = String(storedValue || "");
  if (!raw.startsWith(DATA_VAULT_PREFIX)) return false;
  const parts = raw.slice(DATA_VAULT_PREFIX.length).split(":");
  if (parts.length !== 3) return false;
  try {
    const iv = Buffer.from(parts[0], "hex");
    const authTag = Buffer.from(parts[1], "hex");
    const ciphertext = Buffer.from(parts[2], "hex");
    const decipher = crypto.createDecipheriv("aes-256-gcm", DATA_VAULT_PRIMARY_KEY, iv);
    decipher.setAuthTag(authTag);
    Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return true;
  } catch {
    return false;
  }
};

const isEncryptedWithCurrentDataVaultFile = (storedBuffer) => {
  if (!Buffer.isBuffer(storedBuffer) || storedBuffer.length < FILE_VAULT_MAGIC.length + 28) {
    return false;
  }
  if (!storedBuffer.subarray(0, FILE_VAULT_MAGIC.length).equals(FILE_VAULT_MAGIC)) {
    return false;
  }
  try {
    const ivStart = FILE_VAULT_MAGIC.length;
    const tagStart = ivStart + 12;
    const dataStart = tagStart + 16;
    const iv = storedBuffer.subarray(ivStart, tagStart);
    const authTag = storedBuffer.subarray(tagStart, dataStart);
    const ciphertext = storedBuffer.subarray(dataStart);
    const decipher = crypto.createDecipheriv("aes-256-gcm", DATA_VAULT_PRIMARY_KEY, iv);
    decipher.setAuthTag(authTag);
    Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return true;
  } catch {
    return false;
  }
};

const encryptVaultText = (rawValue) => {
  if (rawValue === null || rawValue === undefined) return rawValue;
  const text = String(rawValue);
  if (!text.trim()) return text;
  if (text.startsWith(DATA_VAULT_PREFIX)) return text;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", DATA_VAULT_PRIMARY_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${DATA_VAULT_PREFIX}${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
};

const decryptVaultText = (storedValue) => {
  if (storedValue === null || storedValue === undefined) return storedValue;
  const raw = String(storedValue);
  if (!raw.startsWith(DATA_VAULT_PREFIX)) return raw;
  const parts = raw.slice(DATA_VAULT_PREFIX.length).split(":");
  if (parts.length !== 3) return raw;
  const iv = Buffer.from(parts[0], "hex");
  const authTag = Buffer.from(parts[1], "hex");
  const ciphertext = Buffer.from(parts[2], "hex");
  for (const key of [DATA_VAULT_PRIMARY_KEY, ...getDataVaultFallbackKeys()]) {
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(authTag);
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    } catch (_) {
      // Try next fallback key
    }
  }
  return raw;
};

const encryptVaultFileBuffer = (plainBuffer) => {
  if (!Buffer.isBuffer(plainBuffer) || plainBuffer.length === 0) return plainBuffer;
  if (
    plainBuffer.length >= FILE_VAULT_MAGIC.length &&
    plainBuffer.subarray(0, FILE_VAULT_MAGIC.length).equals(FILE_VAULT_MAGIC)
  ) {
    return plainBuffer;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", DATA_VAULT_PRIMARY_KEY, iv);
  const ciphertext = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([FILE_VAULT_MAGIC, iv, authTag, ciphertext]);
};

const decryptVaultFileBuffer = (storedBuffer) => {
  if (!Buffer.isBuffer(storedBuffer) || storedBuffer.length < FILE_VAULT_MAGIC.length + 28) {
    return storedBuffer;
  }
  if (!storedBuffer.subarray(0, FILE_VAULT_MAGIC.length).equals(FILE_VAULT_MAGIC)) {
    return storedBuffer;
  }
  const ivStart = FILE_VAULT_MAGIC.length;
  const tagStart = ivStart + 12;
  const dataStart = tagStart + 16;
  const iv = storedBuffer.subarray(ivStart, tagStart);
  const authTag = storedBuffer.subarray(tagStart, dataStart);
  const ciphertext = storedBuffer.subarray(dataStart);
  for (const key of [DATA_VAULT_PRIMARY_KEY, ...getDataVaultFallbackKeys()]) {
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(authTag);
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch (_) {
      // Try next fallback key
    }
  }
  return storedBuffer;
};

const ENCRYPTED_INVESTIGATION_FIELDS = new Set([
  "summary_respondent",
  "summary_complainant",
  "summary_evidence_witness",
  "case_note",
  "appeal_notes",
]);

const decryptInvestigationRecord = (inv) => {
  if (!inv || typeof inv !== "object") return inv;
  return {
    ...inv,
    summary_respondent: decryptVaultText(inv.summary_respondent),
    summary_complainant: decryptVaultText(inv.summary_complainant),
    summary_evidence_witness: decryptVaultText(inv.summary_evidence_witness),
    case_note: decryptVaultText(inv.case_note),
    appeal_notes: decryptVaultText(inv.appeal_notes),
  };
};

// Legacy __dirname-salted, portable-seed, and default-seed fallback keys computed lazily only if primary TOTP decryption fails.
let _cachedLegacyTotpKeys = null;
const getLegacyTotpAtRestKeys = () => {
  if (_cachedLegacyTotpKeys) return _cachedLegacyTotpKeys;
  const keys = [];
  for (const portableOrDefault of new Set([PORTABLE_APP_DB_SEED, TOTP_SEED_DEFAULT])) {
    if (portableOrDefault && portableOrDefault !== TOTP_AT_REST_SECRET_SEED) {
      keys.push(deriveTotpVaultKey(portableOrDefault, "SVMS-TOTP-SALT::MFMC-GLOBAL-V1"));
    }
  }
  const candidateDirs = new Set();
  for (const dir of [
    __dirname,
    process.cwd(),
    path.resolve(__dirname, ".."),
    path.resolve(__dirname, "..", ".."),
    process.env.SVMS_TOTP_LEGACY_DIR,
  ]) {
    if (!dir) continue;
    candidateDirs.add(dir);
    candidateDirs.add(dir.replace(/^[a-z]:/, (c) => c.toUpperCase()));
    candidateDirs.add(dir.replace(/^[A-Z]:/, (c) => c.toLowerCase()));
  }
  for (const seed of new Set([TOTP_AT_REST_SECRET_SEED, PORTABLE_APP_DB_SEED, TOTP_SEED_DEFAULT])) {
    for (const dir of candidateDirs) {
      keys.push(deriveTotpVaultKey(seed, `SVMS-TOTP-SALT::${dir}`));
    }
  }
  _cachedLegacyTotpKeys = keys;
  return keys;
};

const encryptTotpSecret = (plainOrEncrypted) => {
  const raw = String(plainOrEncrypted || "").trim();
  if (!raw) return "";
  if (raw.startsWith("enc:v1:") && isEncryptedWithCurrentKey(raw)) return raw;
  const plain = raw.startsWith("enc:v1:") ? decryptTotpSecret(raw) : raw;
  const normalizedPlain = plain.toUpperCase().replace(/\s+/g, "");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", TOTP_AT_REST_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(normalizedPlain, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
};

const decryptTotpWithKey = (parts, key) => {
  const iv = Buffer.from(parts[2], "hex");
  const authTag = Buffer.from(parts[3], "hex");
  const ciphertext = Buffer.from(parts[4], "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8").trim().toUpperCase();
};

const isEncryptedWithCurrentKey = (storedValue) => {
  const raw = String(storedValue || "").trim();
  if (!raw.startsWith("enc:v1:")) return false;
  const parts = raw.split(":");
  if (parts.length !== 5) return false;
  try {
    decryptTotpWithKey(parts, TOTP_AT_REST_KEY);
    return true;
  } catch {
    return false;
  }
};

const decryptTotpSecret = (storedValue) => {
  const raw = String(storedValue || "").trim();
  if (!raw) return "";
  if (!raw.startsWith("enc:v1:")) {
    return raw.toUpperCase().replace(/\s+/g, "");
  }
  const parts = raw.split(":");
  if (parts.length !== 5) {
    throw new Error("Malformed encrypted TOTP secret.");
  }
  let lastError = null;
  try {
    return decryptTotpWithKey(parts, TOTP_AT_REST_KEY);
  } catch (err) {
    lastError = err;
  }
  for (const key of getLegacyTotpAtRestKeys()) {
    try {
      return decryptTotpWithKey(parts, key);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("Unable to decrypt TOTP secret.");
};

const canDecryptTotpSecret = (storedValue) => {
  try {
    const plain = decryptTotpSecret(storedValue);
    return Boolean(plain && plain.length >= 8);
  } catch {
    return false;
  }
};

const TOTP_DRIFT_OFFSETS = [0, -1, 1, -2, 2];

const inspectTotpMatch = (
  secretOrEncrypted,
  code,
  now = getAuthoritativeNowMs(),
  { driftSteps = TOTP_DRIFT_OFFSETS, clockOffsetSec = 0 } = {},
) => {
  const trimmedCode = String(code || "").trim();
  if (!/^\d{6}$/.test(trimmedCode)) return { status: "mismatch" };

  let plainSecret = "";
  try {
    plainSecret = decryptTotpSecret(secretOrEncrypted);
  } catch (err) {
    return {
      status: "decrypt_failed",
      error: err instanceof Error ? err.message : "Unable to decrypt TOTP secret.",
    };
  }
  if (!plainSecret) return { status: "decrypt_failed", error: "Stored authenticator secret is empty." };

  let key;
  try {
    key = base32Decode(plainSecret);
  } catch {
    return { status: "decrypt_failed", error: "Stored authenticator secret is malformed." };
  }

  const parsedOffset = Number(clockOffsetSec || 0);
  const clampedOffsetSec = Number.isFinite(parsedOffset)
    ? Math.max(-60, Math.min(60, Math.round(parsedOffset)))
    : 0;
  const counter = Math.floor((now + clampedOffsetSec * 1000) / 30_000);

  for (const drift of driftSteps) {
    const candidateStep = counter + drift;
    if (candidateStep < 0) continue;
    const counterBuffer = Buffer.alloc(8);
    counterBuffer.writeBigUInt64BE(BigInt(candidateStep));
    const digest = crypto.createHmac("sha1", key).update(counterBuffer).digest();
    const offset = digest[digest.length - 1] & 0x0f;
    const binary = (
      ((digest[offset] & 0x7f) << 24) |
      ((digest[offset + 1] & 0xff) << 16) |
      ((digest[offset + 2] & 0xff) << 8) |
      (digest[offset + 3] & 0xff)
    );
    const expected = String(binary % 1_000_000).padStart(6, "0");
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(trimmedCode))) {
      return { status: "matched", step: candidateStep };
    }
  }

  return { status: "mismatch" };
};

const matchTotpStep = (secretOrEncrypted, code, now = getAuthoritativeNowMs()) => {
  const result = inspectTotpMatch(secretOrEncrypted, code, now);
  return result.status === "matched" ? result.step : null;
};

const verifyTotp = (secret, code, now = getAuthoritativeNowMs()) => {
  return matchTotpStep(secret, code, now) !== null;
};

const verifyAndConsumeTotp = async (
  accountType,
  accountId,
  storedSecret,
  code,
  currentLastStep = null,
  options = {},
) => {
  const matchResult = inspectTotpMatch(storedSecret, code, getAuthoritativeNowMs(), options);
  if (matchResult.status === "decrypt_failed") {
    console.warn(`[TOTP] Failed to decrypt secret for ${accountType} #${accountId}: ${matchResult.error}`);
    return {
      valid: false,
      replay: false,
      decryptError: true,
      error: "Authenticator key on this device cannot be decrypted (possibly from a different installation). Sign in with a backup recovery key or use Developer & Bug Testing -> Reset Writable Database.",
    };
  }
  if (matchResult.status !== "matched") {
    return { valid: false, replay: false, error: "Invalid or expired 6-digit authenticator code." };
  }
  const matchedStep = matchResult.step;

  const tableName = accountType === "admin" ? "admin" : "sub_admin";
  let lastStep = currentLastStep;
  if (lastStep === null || lastStep === undefined) {
    const row = await getAsync(`SELECT last_totp_step FROM ${tableName} WHERE id = ?`, [accountId]);
    lastStep = Number(row?.last_totp_step || 0);
  } else {
    lastStep = Number(lastStep || 0);
  }

  if (matchedStep <= lastStep) {
    return {
      valid: false,
      replay: true,
      error: "This 6-digit authenticator code has already been used or predates the last recorded time step (replay rejected). Wait for a new 30-second code and check device clock sync.",
    };
  }

  const encryptedSecret = encryptTotpSecret(storedSecret);
  const updateResult = await runAsync(
    `UPDATE ${tableName}
     SET last_totp_step = ?, totp_secret = ?
     WHERE id = ? AND COALESCE(last_totp_step, 0) < ?`,
    [matchedStep, encryptedSecret, accountId, matchedStep],
  );

  if (!updateResult.changes) {
    return {
      valid: false,
      replay: true,
      error: "This 6-digit authenticator code has already been used (replay rejected). Wait for the next 30-second code.",
    };
  }

  return { valid: true, replay: false, step: matchedStep };
};

const isValidSqliteFile = () => {
  if (!fs.existsSync(DB_PATH)) {
    return false;
  }

  const stat = fs.statSync(DB_PATH);
  if (stat.size === 0) {
    return false;
  }
  return isPlaintextSqliteFile(DB_PATH) || stat.size >= 4096;
};

const hashPassword = (password, salt = crypto.randomBytes(16).toString("hex")) =>
  new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, derivedKey) => {
      if (error) return reject(error);
      resolve(`scrypt$${salt}$${derivedKey.toString("hex")}`);
    });
  });

const verifyPassword = async (password, storedPassword) => {
  if (typeof storedPassword !== "string") return false;
  const [algorithm, salt, expected] = storedPassword.split("$");
  if (algorithm !== "scrypt" || !salt || !expected) {
    const actualBuffer = Buffer.from(password);
    const expectedBuffer = Buffer.from(storedPassword);
    return actualBuffer.length === expectedBuffer.length
      && crypto.timingSafeEqual(actualBuffer, expectedBuffer);
  }

  const actual = await new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, derivedKey) => {
      if (error) return reject(error);
      resolve(derivedKey);
    });
  });
  const expectedBuffer = Buffer.from(expected, "hex");
  return actual.length === expectedBuffer.length && crypto.timingSafeEqual(actual, expectedBuffer);
};

const hashRecoveryCode = (code) =>
  crypto.createHash("sha256").update(String(code).trim().toUpperCase()).digest("hex");

const CONTACT_NUMBER_MAX_DIGITS = 11;

function normalizeContactNumberInput(rawValue) {
  if (rawValue === undefined) {
    return { provided: false, valid: true, value: null };
  }
  if (rawValue === null) {
    return { provided: true, valid: true, value: "" };
  }
  const trimmed = String(rawValue).trim();
  if (!trimmed) {
    return { provided: true, valid: true, value: "" };
  }
  const digits = trimmed.replace(/\D/g, "");
  if (/[^\d+\-\s()]/.test(trimmed) || !digits || digits.length > CONTACT_NUMBER_MAX_DIGITS) {
    return { provided: true, valid: false, value: digits };
  }
  return { provided: true, valid: true, value: digits };
}

const MAX_CONSECUTIVE_LOGIN_FAILURES = 5;
const LOGIN_LOCKOUT_MS = Math.max(5000, Number(process.env.SVMS_LOGIN_LOCKOUT_MS || 15 * 60 * 1000));

const normalizeAuthRateIdentifier = (raw) => {
  const trimmed = String(raw || "").trim();
  return trimmed.includes("@") ? trimmed.toLowerCase() : trimmed;
};

const buildLoginRateKeys = (req, { identifier = "", accountType = "", accountId = null, scope = "login" } = {}) => {
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const keys = new Set();
  const normalizedId = normalizeAuthRateIdentifier(identifier);
  if (normalizedId) keys.add(`${scope}:${ip}:id:${normalizedId}`);
  if (accountType && accountId) keys.add(`${scope}:${ip}:acct:${accountType}:${accountId}`);
  if (keys.size === 0) keys.add(`${scope}:${ip}:anon`);
  return Array.from(keys);
};

const formatLockoutDuration = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins > 0 && secs > 0) return `${mins}m ${secs}s`;
  if (mins > 0) return `${mins} minute${mins === 1 ? "" : "s"}`;
  return `${secs} second${secs === 1 ? "" : "s"}`;
};

const getLoginRateStatus = async (keys) => {
  const now = Date.now();
  if (!keys.length) {
    return {
      locked: false,
      failedAttempts: 0,
      maxAttempts: MAX_CONSECUTIVE_LOGIN_FAILURES,
      attemptsRemaining: MAX_CONSECUTIVE_LOGIN_FAILURES,
      retryAfterSeconds: 0,
      lockedUntil: 0,
    };
  }
  const placeholders = keys.map(() => "?").join(", ");
  const rows = await allAsync(
    `SELECT rate_key, consecutive_failures, locked_until, updated_at FROM login_rate_limits WHERE rate_key IN (${placeholders})`,
    keys,
  );
  let activeLockedUntil = 0;
  let activeFailures = 0;
  const expiredKeys = [];
  for (const row of rows) {
    const lockedUntil = Number(row.locked_until || 0);
    const updatedAt = Number(row.updated_at || 0);
    const isStaleNonLocked = lockedUntil === 0 && (updatedAt <= 0 || now - updatedAt >= LOGIN_LOCKOUT_MS);
    if (lockedUntil > now) {
      activeLockedUntil = Math.max(activeLockedUntil, lockedUntil);
      activeFailures = Math.max(activeFailures, Number(row.consecutive_failures || 0));
    } else if (lockedUntil > 0 || isStaleNonLocked) {
      expiredKeys.push(row.rate_key);
    } else {
      activeFailures = Math.max(activeFailures, Number(row.consecutive_failures || 0));
    }
  }
  if (expiredKeys.length > 0) {
    const expPlaceholders = expiredKeys.map(() => "?").join(", ");
    await runAsync(`DELETE FROM login_rate_limits WHERE rate_key IN (${expPlaceholders})`, expiredKeys);
  }
  const locked = activeLockedUntil > now;
  const failedAttempts = locked ? Math.max(MAX_CONSECUTIVE_LOGIN_FAILURES, activeFailures) : activeFailures;
  const retryAfterSeconds = locked ? Math.max(1, Math.ceil((activeLockedUntil - now) / 1000)) : 0;
  return {
    locked,
    failedAttempts,
    maxAttempts: MAX_CONSECUTIVE_LOGIN_FAILURES,
    attemptsRemaining: locked ? 0 : Math.max(0, MAX_CONSECUTIVE_LOGIN_FAILURES - failedAttempts),
    retryAfterSeconds,
    lockedUntil: locked ? activeLockedUntil : 0,
  };
};

const ensureLoginRateAllowed = async (res, keys) => {
  const status = await getLoginRateStatus(keys);
  if (status.locked) {
    res.setHeader("Retry-After", String(status.retryAfterSeconds));
    res.status(429).json({
      error: `Too many consecutive failed login attempts (${MAX_CONSECUTIVE_LOGIN_FAILURES}/${MAX_CONSECUTIVE_LOGIN_FAILURES}). Please wait ${formatLockoutDuration(status.retryAfterSeconds)} before trying again.`,
      locked: true,
      failedAttempts: status.failedAttempts,
      maxAttempts: MAX_CONSECUTIVE_LOGIN_FAILURES,
      attemptsRemaining: 0,
      retryAfterSeconds: status.retryAfterSeconds,
      lockedUntil: status.lockedUntil,
    });
    return false;
  }
  return true;
};

const recordLoginFailure = async (keys) => {
  const now = Date.now();
  if (!keys.length) {
    return { locked: false, failures: 1, attemptsRemaining: MAX_CONSECUTIVE_LOGIN_FAILURES - 1, retryAfterSeconds: 0, lockedUntil: 0 };
  }
  const placeholders = keys.map(() => "?").join(", ");
  const rows = await allAsync(
    `SELECT rate_key, consecutive_failures, locked_until, updated_at FROM login_rate_limits WHERE rate_key IN (${placeholders})`,
    keys,
  );
  let currentMaxFailures = 0;
  for (const row of rows) {
    const lockedUntil = Number(row.locked_until || 0);
    const updatedAt = Number(row.updated_at || 0);
    if (lockedUntil > 0 && lockedUntil <= now) continue;
    if (lockedUntil === 0 && (updatedAt <= 0 || now - updatedAt >= LOGIN_LOCKOUT_MS)) continue;
    currentMaxFailures = Math.max(currentMaxFailures, Number(row.consecutive_failures || 0));
  }
  const nextFailures = currentMaxFailures + 1;
  const locked = nextFailures >= MAX_CONSECUTIVE_LOGIN_FAILURES;
  const lockedUntil = locked ? now + LOGIN_LOCKOUT_MS : 0;
  for (const key of keys) {
    await runAsync(
      `INSERT INTO login_rate_limits (rate_key, consecutive_failures, locked_until, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(rate_key) DO UPDATE SET
         consecutive_failures = excluded.consecutive_failures,
         locked_until = excluded.locked_until,
         updated_at = excluded.updated_at`,
      [key, nextFailures, lockedUntil, now],
    );
  }
  return {
    locked,
    failures: nextFailures,
    attemptsRemaining: Math.max(0, MAX_CONSECUTIVE_LOGIN_FAILURES - nextFailures),
    retryAfterSeconds: locked ? Math.ceil(LOGIN_LOCKOUT_MS / 1000) : 0,
    lockedUntil,
  };
};

const clearLoginFailures = async (keys) => {
  if (!keys.length) return;
  const placeholders = keys.map(() => "?").join(", ");
  await runAsync(`DELETE FROM login_rate_limits WHERE rate_key IN (${placeholders})`, keys);
};

const sendLoginFailureResponse = async (res, keys, baseMessage) => {
  const outcome = await recordLoginFailure(keys);
  if (outcome.locked) {
    res.setHeader("Retry-After", String(outcome.retryAfterSeconds));
    return res.status(429).json({
      error: `Maximum ${MAX_CONSECUTIVE_LOGIN_FAILURES} consecutive failed attempts reached. Login temporarily locked for ${formatLockoutDuration(outcome.retryAfterSeconds)}.`,
      locked: true,
      failedAttempts: outcome.failures,
      maxAttempts: MAX_CONSECUTIVE_LOGIN_FAILURES,
      attemptsRemaining: 0,
      retryAfterSeconds: outcome.retryAfterSeconds,
      lockedUntil: outcome.lockedUntil,
    });
  }
  return res.status(401).json({
    error: `${baseMessage} Wrong attempt ${outcome.failures} of ${MAX_CONSECUTIVE_LOGIN_FAILURES} (${outcome.attemptsRemaining} remaining before temporary lockout).`,
    locked: false,
    failedAttempts: outcome.failures,
    maxAttempts: MAX_CONSECUTIVE_LOGIN_FAILURES,
    attemptsRemaining: outcome.attemptsRemaining,
  });
};

const authenticationAttempts = new Map();
const allowAuthenticationAttempt = (req, res, identity) => {
  const now = Date.now();
  for (const [key, entry] of authenticationAttempts) {
    if (now - entry.startedAt >= 15 * 60 * 1000) authenticationAttempts.delete(key);
  }
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const key = `${ip}:${String(identity || "bootstrap").trim().toLowerCase()}`;
  const current = authenticationAttempts.get(key);
  if (current && current.count >= 10) {
    res.status(429).json({ error: "Too many authentication attempts. Wait 15 minutes before trying again." });
    return false;
  }
  authenticationAttempts.set(key, current
    ? { ...current, count: current.count + 1 }
    : { startedAt: now, count: 1 });
  return true;
};

const isBootstrapRequestAllowed = (req) => {
  const remoteAddress = String(req.socket?.remoteAddress || req.ip || "");
  const isLoopback = remoteAddress === "::1"
    || remoteAddress === "127.0.0.1"
    || remoteAddress.startsWith("127.")
    || remoteAddress.startsWith("::ffff:127.");
  const configuredSecret = process.env.SVMS_BOOTSTRAP_SECRET;
  const suppliedSecret = String(req.get("x-bootstrap-secret") || "");
  const hasConfiguredSecret = Boolean(configuredSecret && suppliedSecret
    && Buffer.byteLength(configuredSecret) === Buffer.byteLength(suppliedSecret)
    && crypto.timingSafeEqual(Buffer.from(configuredSecret), Buffer.from(suppliedSecret)));
  return isLoopback || hasConfiguredSecret;
};

const DEFAULT_RECOVERY_KEY_COUNT = 5;
const DEFAULT_RECOVERY_KEY_LENGTH = 20;
const MIN_RECOVERY_KEY_LENGTH = 8;
const MAX_RECOVERY_KEY_LENGTH = 32;
const RECOVERY_KEY_PRESET_LENGTHS = [12, 16, 20, 24, 32];

const normalizeRecoveryKeyLength = (rawValue, fallback = DEFAULT_RECOVERY_KEY_LENGTH) => {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === "") {
    return { provided: false, valid: true, value: fallback };
  }
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < MIN_RECOVERY_KEY_LENGTH || parsed > MAX_RECOVERY_KEY_LENGTH) {
    return { provided: true, valid: false, value: fallback };
  }
  return { provided: true, valid: true, value: parsed };
};

const recoverySettingKeyForRole = (accountType) =>
  accountType === "sub_admin"
    ? "recovery_key_length_sub_admin"
    : "recovery_key_length_super_admin";

const getRecoveryKeyLengthForRole = async (accountType) => {
  const row = await getAsync(
    "SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1",
    [recoverySettingKeyForRole(accountType)],
  );
  const parsed = normalizeRecoveryKeyLength(row?.setting_value, DEFAULT_RECOVERY_KEY_LENGTH);
  return parsed.valid ? parsed.value : DEFAULT_RECOVERY_KEY_LENGTH;
};

const saveRecoveryKeyLengthForRole = async (accountType, keyLength) => {
  await runAsync(
    `INSERT INTO app_settings (setting_key, setting_value, updated_at)
     VALUES (?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(setting_key) DO UPDATE SET
       setting_value = excluded.setting_value,
       updated_at = CURRENT_TIMESTAMP`,
    [recoverySettingKeyForRole(accountType), String(keyLength)],
  );
};

const getReplacementRecoveryLength = async (accountType, retiredCode) => {
  const cleanedLen = String(retiredCode || "").replace(/[^A-Z0-9]/gi, "").length;
  if (cleanedLen >= MIN_RECOVERY_KEY_LENGTH && cleanedLen <= MAX_RECOVERY_KEY_LENGTH) {
    return cleanedLen;
  }
  return getRecoveryKeyLengthForRole(accountType);
};

const createRecoveryCodes = (options = {}) => {
  const {
    count = DEFAULT_RECOVERY_KEY_COUNT,
    keyLength = DEFAULT_RECOVERY_KEY_LENGTH,
  } = typeof options === "number" ? { keyLength: options } : (options || {});
  const safeCount = Math.max(1, Math.min(10, Number.isInteger(count) ? count : DEFAULT_RECOVERY_KEY_COUNT));
  const safeLength = Math.max(
    MIN_RECOVERY_KEY_LENGTH,
    Math.min(MAX_RECOVERY_KEY_LENGTH, Number.isInteger(keyLength) ? keyLength : DEFAULT_RECOVERY_KEY_LENGTH),
  );
  const byteCount = Math.max(8, Math.ceil((safeLength * 5) / 8) + 4);
  return Array.from({ length: safeCount }, () => {
    const raw = base32Encode(crypto.randomBytes(byteCount)).slice(0, safeLength);
    return (raw.match(/.{1,4}/g) || [raw]).join("-");
  });
};

const makeTotpSetup = (username) => {
  const secret = base32Encode(crypto.randomBytes(20));
  const label = encodeURIComponent(`SVMS:${username}`);
  const issuer = encodeURIComponent("SVMS");
  return {
    secret,
    otpauthUrl: `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`,
    serverTimeMs: getAuthoritativeNowMs(),
    utcSynced: authoritativeUtcSynced,
  };
};

const isSecureCookieRequest = (req) =>
  Boolean(req && (req.secure || String(req.get?.("x-forwarded-proto") || "").toLowerCase() === "https"));

const getSessionCookieOptions = (req, { withMaxAge = false } = {}) => ({
  httpOnly: true,
  sameSite: "lax",
  secure: isSecureCookieRequest(req),
  path: "/",
  ...(withMaxAge ? { maxAge: 8 * 60 * 60 * 1000 } : {}),
});

const createAuthenticatedSession = async (res, accountType, account, recoveryAcknowledged = true, req = null) => {
  const token = crypto.randomBytes(32).toString("base64url");
  const sessionHash = crypto.createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  const clientIp = req ? (req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket?.remoteAddress || getLocalLanIp()) : getLocalLanIp();
  const userAgent = req?.headers?.["user-agent"] || "";
  await runAsync(
    `INSERT INTO auth_sessions (session_hash, account_type, account_id, expires_at, recovery_acknowledged, ip_address, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [sessionHash, accountType, account.id, expiresAt, recoveryAcknowledged ? 1 : 0, clientIp, userAgent],
  );
  res.cookie("svms_session", token, getSessionCookieOptions(req, { withMaxAge: true }));
};

const createEnrollmentChallenge = async (
  accountType,
  accountId,
  secret,
  purpose = "enrollment",
  ttlMs = 10 * 60 * 1000,
) => {
  const challengeToken = crypto.randomBytes(32).toString("base64url");
  const challengeHash = crypto.createHash("sha256").update(challengeToken).digest("hex");
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  await runAsync(
    `INSERT INTO auth_challenges (challenge_hash, account_type, account_id, secret, purpose, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [challengeHash, accountType, accountId, secret, purpose, expiresAt],
  );
  return challengeToken;
};

const parseCookie = (header, name) => {
  const prefix = `${name}=`;
  const value = String(header || "").split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  if (!value) return "";
  try {
    return decodeURIComponent(value.slice(prefix.length));
  } catch {
    return "";
  }
};

if (!fs.existsSync(path.dirname(DB_PATH))) {
  try {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  } catch (err) {
    console.error("Failed to create database directory:", err);
  }
}

if (fs.existsSync(DB_PATH) && !isValidSqliteFile()) {
  fs.writeFileSync(DB_PATH, "");
}

let db = openSvmsDatabase(DB_PATH, (err) => {
  if (err) {
    console.error("Failed to open encrypted SQLite DB", err);
    process.exit(1);
  }
});

const closeActiveDatabase = () =>
  new Promise((resolve) => {
    if (!db) return resolve();
    db.close(() => resolve());
  });

const reopenActiveDatabase = async () => {
  await closeActiveDatabase();
  await new Promise((resolve, reject) => {
    const nextDb = openSvmsDatabase(DB_PATH, (err) => {
      if (err) return reject(err);
      db = nextDb;
      resolve();
    });
  });
  await initializeDatabase();
  tableColumnCache.clear();
  await refreshHandbookTierCache();
};

const parseJsonArray = (value, fallback = []) => {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string" || !value.trim()) return fallback;

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
};

const OFFENSE_TIER_RANK = { LO: 1, MO: 2, GO: 3 };
const handbookTierCache = new Map();

const mapCategoryToTierCode = (category) => {
  const norm = String(category || "").trim().toLowerCase();
  if (norm === "grave") return "GO";
  if (norm === "major") return "MO";
  return "LO";
};

const refreshHandbookTierCache = async () => {
  try {
    const rows = await allAsync("SELECT title, category FROM simple_handbook_rules");
    handbookTierCache.clear();
    for (const row of rows || []) {
      const cleanTitle = String(row?.title || "").trim().toLowerCase();
      if (!cleanTitle) continue;
      handbookTierCache.set(cleanTitle, mapCategoryToTierCode(row.category));
    }
  } catch {
    // Non-fatal: keyword fallback remains active
  }
};

const getOffenseTierCode = (violationType, details = "") => {
  const checkSingle = (value) => {
    const lower = String(value || "").trim().toLowerCase();
    if (!lower) return null;

    const exactHandbookCode = handbookTierCache.get(lower);
    if (exactHandbookCode) return exactHandbookCode;

    const lightKeywords = [
      "tampering of school id",
      "lending and tampering",
      "school id",
      "dress code",
      "campus policy",
      "tardiness",
      "tardy",
      "absence",
      "litter",
      "chewing gum",
      "loiter",
      "name-calling",
      "teasing",
      "eating inside",
      "out-slip",
      "unauthorized posting",
      "disturbance",
      "make-up",
      "hair dye",
      "earring",
      "cellphone",
      "gadget",
      "report card",
      "written warning",
      "counseling",
      "reprimand",
      "light offense",
      "light offenses",
      "minor",
    ];
    const graveKeywords = [
      "grave",
      "severe",
      "bullying",
      "cyberbull",
      "cyber bull",
      "online harassment",
      "harassment",
      "physical assault",
      "assault",
      "verbal abuse",
      "theft",
      "pilferage",
      "extort",
      "robbery",
      "gambl",
      "weapon",
      "explosive",
      "knife",
      "brawl",
      "fighting",
      "stabbing",
      "defamatory",
      "libel",
      "forging",
      "forgery",
      "falsif",
      "narcotic",
      "shabu",
      "marijuana",
      "substance use",
      "drug",
      "lewd",
      "immoral",
      "elopement",
      "discourtesy",
      "expulsion",
      "dismissal",
      "malicious",
    ];
    const majorKeywords = [
      "major",
      "academic dishonesty",
      "cheating",
      "plagiar",
      "codigo",
      "property damage",
      "vandal",
      "misconduct",
      "disrespect",
      "truancy",
      "cutting class",
      "smok",
      "liquor",
      "intoxic",
      "drunk",
      "fraternity",
      "sorority",
      "pornograph",
      "obscene",
      "abusive use",
      "public display of affection",
      "pda",
      "suspension",
      "community service",
      "probation",
      "average",
      "moderate",
    ];
    // Always escalate mixed/overlapping severity keywords: Grave (GO) > Major (MO) > Light (LO)
    if (graveKeywords.some((kw) => lower.includes(kw))) return "GO";
    if (majorKeywords.some((kw) => lower.includes(kw))) return "MO";
    if (lightKeywords.some((kw) => lower.includes(kw))) return "LO";
    return null;
  };

  const checkMulti = (rawValue) => {
    const trimmed = String(rawValue || "").trim();
    if (!trimmed) return null;

    const exactFull = handbookTierCache.get(trimmed.toLowerCase());
    if (exactFull) return exactFull;

    const parts = trimmed
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    let best = null;
    for (const part of parts) {
      const code = checkSingle(part);
      if (!code) continue;
      if (!best || OFFENSE_TIER_RANK[code] > OFFENSE_TIER_RANK[best]) {
        best = code;
      }
      if (best === "GO") return "GO";
    }
    return best;
  };

  return checkMulti(violationType) || checkMulti(details) || "LO";
};

const formatCaseReferenceNo = (complaintId, violationType, details = "") => {
  const code = getOffenseTierCode(violationType, details);
  return `CASE-${code}-${complaintId}`;
};

const normalizeComplaintRecord = (complaint) => {
  if (!complaint) return complaint;

  const decryptedDetails = decryptVaultText(complaint.complaint_details);
  const decryptedRemarks = decryptVaultText(complaint.additional_remarks);
  return {
    ...complaint,
    complaint_details: decryptedDetails,
    additional_remarks: decryptedRemarks,
    case_reference_no: formatCaseReferenceNo(
      complaint.complaint_id,
      complaint.violation_type || complaint.complaint_category,
      decryptedDetails,
    ),
    victims: parseJsonArray(complaint.victims),
    respondents: parseJsonArray(complaint.respondents),
    witnesses: parseJsonArray(complaint.witnesses),
  };
};

const buildComplaintSpecificViolation = (complaintDetails) =>
  String(complaintDetails || "").trim();

const createAdminTableSql = `
CREATE TABLE IF NOT EXISTS admin (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  full_name TEXT,
  role TEXT,
  contact TEXT,
  address TEXT,
  profile TEXT,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  department TEXT,
  last_login TEXT,
  last_logout TEXT,
  two_factor_enabled INTEGER DEFAULT 0,
  totp_secret TEXT,
  last_totp_step INTEGER DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  permanently_disabled INTEGER NOT NULL DEFAULT 0,
  signature_data TEXT,
  designation TEXT DEFAULT 'Chief Disciplinary Administrator',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`;

const createSubAdminTableSql = `
CREATE TABLE IF NOT EXISTS sub_admin (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  full_name TEXT,
  contact TEXT,
  address TEXT,
  profile TEXT,
  verified_by TEXT,
  date_verified TEXT,
  position TEXT,
  department TEXT,
  last_login TEXT,
  last_logout TEXT,
  two_factor_enabled INTEGER DEFAULT 0,
  totp_secret TEXT,
  last_totp_step INTEGER DEFAULT 0,
  signature_data TEXT,
  designation TEXT DEFAULT 'Registered Guidance Counselor (RGC)',
  prc_license_no TEXT,
  prc_validity_date TEXT,
  office_hours TEXT DEFAULT 'Mon-Fri 1:00 PM - 4:00 PM',
  office_venue TEXT DEFAULT 'Guidance Office'
);
`;

const createActivityLogsTableSql = `
CREATE TABLE IF NOT EXISTS activity_logs (
  log_id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER,
  sub_admin_id INTEGER,
  action TEXT NOT NULL,
  affected_record TEXT,
  details TEXT,
  ip_address TEXT DEFAULT '127.0.0.1',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  archived_at TEXT,
  prev_hash TEXT DEFAULT 'GENESIS',
  entry_hash TEXT,
  CHECK (admin_id IS NULL OR sub_admin_id IS NULL)
);
`;

const createAcademicSettingsTableSql = `
CREATE TABLE IF NOT EXISTS academic_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  department TEXT NOT NULL,
  school_year TEXT NOT NULL,
  period_type TEXT NOT NULL CHECK (period_type IN ('Trimester', 'Quarter', 'Semester')),
  period_number INTEGER NOT NULL,
  "begin" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ends" TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  CHECK (
    (period_type = 'Trimester' AND period_number BETWEEN 1 AND 3)
    OR (period_type = 'Quarter' AND period_number BETWEEN 1 AND 4)
    OR (period_type = 'Semester' AND period_number BETWEEN 1 AND 2)
  )
);
`;

const createAppSettingsTableSql = `
CREATE TABLE IF NOT EXISTS app_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`;

const createHandbookDocxVersionsTableSql = `
CREATE TABLE IF NOT EXISTS handbook_docx_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version_tag TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  stored_filename TEXT NOT NULL,
  sha256_hash TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  sections_count INTEGER NOT NULL DEFAULT 0,
  offenses_count INTEGER NOT NULL DEFAULT 0,
  uploaded_by TEXT NOT NULL,
  uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_active INTEGER NOT NULL DEFAULT 1
);
`;

const createHandbookSectionsTableSql = `
CREATE TABLE IF NOT EXISTS handbook_sections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version_id INTEGER,
  section_order INTEGER NOT NULL DEFAULT 1,
  section_key TEXT NOT NULL,
  heading_level TEXT NOT NULL DEFAULT 'h1',
  title TEXT NOT NULL,
  content_html TEXT NOT NULL DEFAULT '',
  content_text TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT 'Institutional Seed',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (version_id) REFERENCES handbook_docx_versions(id) ON DELETE SET NULL
);
`;

const createHandbookOffensesTableSql = `
CREATE TABLE IF NOT EXISTS handbook_offenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  offense_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Disciplinary Offense',
  severity TEXT NOT NULL CHECK (severity IN ('Minor', 'Major', 'Grave')),
  first_sanction TEXT NOT NULL DEFAULT '',
  second_sanction TEXT NOT NULL DEFAULT '',
  third_sanction TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  source_version_id INTEGER,
  updated_by TEXT NOT NULL DEFAULT 'Institutional Seed',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (source_version_id) REFERENCES handbook_docx_versions(id) ON DELETE SET NULL
);
`;

const createSimpleHandbookRulesTableSql = `
CREATE TABLE IF NOT EXISTS simple_handbook_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Minor', 'Major', 'Grave')),
  first_penalty TEXT NOT NULL DEFAULT '',
  second_penalty TEXT NOT NULL DEFAULT '',
  third_penalty TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`;

const migrateAcademicSettingsTable = async () => {
  const columns = await allAsync("PRAGMA table_info(academic_settings)");
  const columnNames = columns.map((column) => column.name);
  const currentRows = await allAsync("SELECT * FROM academic_settings");
  const globalSetting = await getAsync(
    "SELECT setting_value FROM app_settings WHERE setting_key = 'active_school_year'",
  );
  const legacySchoolYear =
    currentRows.find((row) => row.setting_key === "active_school_year")?.setting_value ||
    currentRows
      .filter((row) => /^\d{4}-\d{4}$/.test(row.school_year || ""))
      .sort((a, b) => Number(b.school_year.slice(0, 4)) - Number(a.school_year.slice(0, 4)))[0]?.school_year;
  const activeSchoolYear =
    globalSetting?.setting_value ||
    (/^\d{4}-\d{4}$/.test(legacySchoolYear || "") ? legacySchoolYear : "2026-2027");
  const requiredColumns = [
    "id",
    "department",
    "school_year",
    "period_type",
    "period_number",
    "begin",
    "ends",
    "is_active",
  ];
  const tableSchemaRow = await getAsync(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'academic_settings'",
  );
  const schemaSupportsTrimester = String(tableSchemaRow?.sql || "").includes("'Trimester'");
  const needsRebuild =
    !schemaSupportsTrimester ||
    columnNames.includes("setting_key") ||
    columnNames.includes("created_at") ||
    columnNames.includes("updated_at") ||
    requiredColumns.some((column) => !columnNames.includes(column));

  const validRows = currentRows.flatMap((row) => {
    if (!row.department || !row.school_year || !row.period_type || row.period_number == null) return [];
    let periodType = row.period_type.toString().trim();
    let periodNumber = Number(row.period_number);
    const department = row.department.toString().trim();
    if (
      !/^\d{4}-\d{4}$/.test(row.school_year) ||
      !["Trimester", "Quarter", "Semester"].includes(periodType) ||
      !Number.isInteger(periodNumber) ||
      (periodType === "Trimester" && (periodNumber < 1 || periodNumber > 3)) ||
      (periodType === "Quarter" && (periodNumber < 1 || periodNumber > 4)) ||
      (periodType === "Semester" && (periodNumber < 1 || periodNumber > 2))
    ) return [];
    // Align DepEd basic education (Elementary, JHS, SHS) to Three-Term Trimester from SY 2026-2027 onward
    const startYearNum = Number(String(row.school_year).slice(0, 4));
    if (
      startYearNum >= 2026 &&
      ["Elementary", "Junior High School", "Senior High School"].includes(department) &&
      periodType !== "Trimester"
    ) {
      periodType = "Trimester";
      periodNumber = Math.min(3, Math.max(1, periodNumber));
    }
    return [{
      department,
      schoolYear: row.school_year,
      periodType,
      periodNumber,
      begin: row.begin || row.created_at || null,
      ends: row.ends || row.updated_at || null,
      isActive: row.is_active === 0 ? 0 : 1,
      updatedAt: row.updated_at || row.created_at || "",
      id: Number(row.id) || null,
    }];
  });
  const latestByDepartment = new Map();
  validRows.forEach((row) => {
    if (row.schoolYear !== activeSchoolYear) return;
    const existing = latestByDepartment.get(row.department);
    if (
      !existing ||
      row.updatedAt.localeCompare(existing.updatedAt) > 0 ||
      (row.updatedAt === existing.updatedAt && (row.id || 0) > (existing.id || 0))
    ) latestByDepartment.set(row.department, row);
  });
  const migratedRows = validRows.map((row) => ({
    ...row,
    isActive: latestByDepartment.get(row.department) === row
      ? 1
      : 0,
    ends: latestByDepartment.get(row.department) === row
      ? null
      : row.ends || row.updatedAt || null,
  }));

  await runAsync("BEGIN IMMEDIATE");
  try {
    await runAsync(createAppSettingsTableSql);
    if (needsRebuild) {
      await runAsync("ALTER TABLE academic_settings RENAME TO academic_settings_legacy");
      await runAsync(createAcademicSettingsTableSql);
      for (const row of migratedRows) {
        await runAsync(
          `INSERT INTO academic_settings
            (department, school_year, period_type, period_number, "begin", "ends", is_active)
           VALUES (?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP), ?, ?)`,
          [row.department, row.schoolYear, row.periodType, row.periodNumber, row.begin, row.ends, row.isActive],
        );
      }
      await runAsync("DROP TABLE academic_settings_legacy");
    }
    await runAsync(
      `INSERT INTO app_settings (setting_key, setting_value)
       VALUES ('active_school_year', ?)
       ON CONFLICT(setting_key) DO NOTHING`,
      [activeSchoolYear],
    );
    await runAsync(
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_academic_settings_active_department ON academic_settings(department) WHERE is_active = 1",
    );
    await runAsync("COMMIT");
  } catch (error) {
    await runAsync("ROLLBACK");
    throw error;
  }
};

const createStudentsTableSql = `
CREATE TABLE IF NOT EXISTS students (
  student_id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_number TEXT UNIQUE,
  full_name TEXT NOT NULL,
  gender TEXT,
  department TEXT,
  year_level TEXT,
  section TEXT,
  contactNo TEXT,
  email TEXT,
  guardian_name TEXT,
  address TEXT,
  profile_photo TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`;

const createAssignedOfficersTableSql = `
CREATE TABLE IF NOT EXISTS assigned_officers (
  officer_id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL UNIQUE,
  officer_name TEXT NOT NULL,
  department TEXT,
  date_assigned TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE
);
`;

const createComplaintsTableSql = `
CREATE TABLE IF NOT EXISTS complaints (
  complaint_id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER,
  assigned_officer_student_id INTEGER,
  complainant_name TEXT NOT NULL,
  complainant_gender TEXT,
  complainant_student_number TEXT,
  relationship TEXT,
  complainant_role TEXT NOT NULL,
  complainant_contact TEXT,
  complainant_email TEXT,
  complainant_year_level TEXT,
  complainant_section TEXT,
  complainant_department TEXT,
  is_affected_person INTEGER DEFAULT 0,
  violation_type TEXT NOT NULL,
  complaint_details TEXT NOT NULL,
  date_of_incident TEXT NOT NULL,
  incident_time TEXT,
  incident_location TEXT,
  additional_remarks TEXT,
  encoded_by TEXT,
  date_filed TEXT DEFAULT CURRENT_TIMESTAMP,
  school_year TEXT,
  is_reviewed INTEGER DEFAULT 0,
  reviewed_at TEXT,
  reviewed_by TEXT,
  FOREIGN KEY (student_id) REFERENCES students(student_id),
  FOREIGN KEY (assigned_officer_student_id) REFERENCES students(student_id)
);
`;

const createComplaintEvidenceTableSql = `
CREATE TABLE IF NOT EXISTS complaint_evidence (
  evidence_id INTEGER PRIMARY KEY AUTOINCREMENT,
  complaint_id INTEGER NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  file_data BLOB NOT NULL,
  file_path TEXT,
  uploaded_by TEXT,
  sha256_hash TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_complaint_evidence_complaint_id
  ON complaint_evidence(complaint_id);
`;

const createComplaintVictimsTableSql = `
CREATE TABLE IF NOT EXISTS complaint_victims (
  victim_id INTEGER PRIMARY KEY AUTOINCREMENT,
  complaint_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  FOREIGN KEY (complaint_id)
    REFERENCES complaints(complaint_id)
    ON DELETE CASCADE,
  FOREIGN KEY (student_id)
    REFERENCES students(student_id)
    ON DELETE CASCADE
);
`;

const createComplaintVictimDetailsTableSql = `
CREATE TABLE IF NOT EXISTS complaint_victim_details (
  victim_detail_id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_victim_id INTEGER UNIQUE,
  complaint_id INTEGER NOT NULL,
  student_id INTEGER,
  full_name TEXT NOT NULL,
  student_number TEXT,
  gender TEXT,
  department TEXT,
  year_level TEXT,
  section TEXT,
  contact_number TEXT,
  FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(student_id)
);
`;

const createComplaintWitnessesTableSql = `
CREATE TABLE IF NOT EXISTS complaint_witnesses (
  witness_id INTEGER PRIMARY KEY AUTOINCREMENT,
  complaint_id INTEGER NOT NULL,
  student_id INTEGER,
  witness_role TEXT NOT NULL,
  witness_name TEXT,
  contact_info TEXT,
  department TEXT,
  FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id),
  FOREIGN KEY (student_id) REFERENCES students(student_id)
);
`;

const createInvestigationsTableSql = `
CREATE TABLE IF NOT EXISTS investigations (
  investigation_id INTEGER PRIMARY KEY AUTOINCREMENT,
  complaint_id INTEGER NOT NULL,
  student_id INTEGER,
  email TEXT,
  personinvolved_name TEXT,
  personinvolved_role TEXT,
  personinvolved_contact TEXT,
  summary_respondent TEXT,
  summary_complainant TEXT,
  summary_evidence_witness TEXT,
  current_status TEXT DEFAULT 'Under Investigation',
  recommended_action TEXT,
  action_matrix TEXT,
  case_note TEXT,
  school_year TEXT,
  date_filed TEXT DEFAULT CURRENT_TIMESTAMP,
  date_resolved TEXT,
  FOREIGN KEY (student_id)
    REFERENCES students(student_id),
  FOREIGN KEY (complaint_id)
    REFERENCES complaints(complaint_id)
);
`;

const createViolationsTableSql = `
CREATE TABLE IF NOT EXISTS violations (
  violation_id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER,
  complaint_id INTEGER,
  full_name TEXT,
  student_number TEXT,
  gender TEXT,
  year_level TEXT,
  section TEXT,
  department TEXT,
  contactNo TEXT,
  violation_type TEXT NOT NULL,
  specific_violation TEXT,
  sanction TEXT,
  status TEXT DEFAULT 'Pending',
  school_year TEXT,
  date_of_incident TEXT,
  date_resolved TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(student_id),
  FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id)
);
`;

const createStudentResolutionsTableSql = `
CREATE TABLE IF NOT EXISTS student_resolutions (
  resolution_id INTEGER PRIMARY KEY AUTOINCREMENT,
  resolution_number TEXT NOT NULL UNIQUE,
  student_id INTEGER,
  student_number TEXT,
  student_name TEXT NOT NULL,
  department TEXT,
  year_level TEXT,
  section TEXT,
  offense_count INTEGER NOT NULL DEFAULT 3,
  offenses_snapshot TEXT NOT NULL,
  resolution_title TEXT NOT NULL,
  disciplinary_action TEXT NOT NULL,
  resolution_summary TEXT NOT NULL,
  sanction_terms TEXT,
  effective_date TEXT NOT NULL,
  violations_marked_resolved INTEGER NOT NULL DEFAULT 0,
  issued_by_admin_id INTEGER,
  issued_by_name TEXT,
  issued_by_username TEXT,
  school_year TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(student_id)
);
`;

const createGuidanceCalendarEventsTableSql = `
CREATE TABLE IF NOT EXISTS guidance_calendar_events (
  event_id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'Parent Conference',
  event_date TEXT NOT NULL,
  event_time TEXT DEFAULT '',
  venue TEXT DEFAULT '',
  department TEXT DEFAULT 'All Departments',
  notes TEXT DEFAULT '',
  school_year TEXT,
  created_by TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`;

let dbReadEpoch = 0;
let hasStudentsFts = false;
let hasLegacyStudentDeptAliases = false;
const hotReadSnapshotCache = new Map();
const hotReadInFlight = new Map();
const sessionLookupCache = new Map();
const MAX_HOT_READ_ENTRIES = 128;
const MAX_HOT_READ_BYTES = 48 * 1024 * 1024;
const MAX_SINGLE_CACHE_JSON_BYTES = 6 * 1024 * 1024;
let hotReadCacheBytes = 0;
const getEntryByteSize = (entry) => (entry?.jsonBuf?.length || 0) + (entry?.gzipBuf?.length || 0);
const deleteHotReadCacheKey = (key) => {
  const existing = hotReadSnapshotCache.get(key);
  if (existing) {
    hotReadCacheBytes = Math.max(0, hotReadCacheBytes - getEntryByteSize(existing));
    hotReadSnapshotCache.delete(key);
  }
};
const setHotReadCacheEntry = (cacheKey, entry) => {
  if (!entry?.jsonBuf || entry.jsonBuf.length > MAX_SINGLE_CACHE_JSON_BYTES) return;
  deleteHotReadCacheKey(cacheKey);
  const entryBytes = getEntryByteSize(entry);
  while (
    hotReadSnapshotCache.size > 0 &&
    (hotReadSnapshotCache.size >= MAX_HOT_READ_ENTRIES || hotReadCacheBytes + entryBytes > MAX_HOT_READ_BYTES)
  ) {
    const oldestKey = hotReadSnapshotCache.keys().next().value;
    if (oldestKey === undefined) break;
    deleteHotReadCacheKey(oldestKey);
  }
  if (hotReadCacheBytes + entryBytes <= MAX_HOT_READ_BYTES) {
    hotReadSnapshotCache.set(cacheKey, entry);
    hotReadCacheBytes += entryBytes;
  }
};
const domainEpochs = {
  students: 0,
  violations: 0,
  complaints: 0,
  analytics: 0,
  handbook: 0,
  calendar: 0,
  logs: 0,
  verifications: 0,
};
const ALL_CACHE_DOMAINS = Object.keys(domainEpochs);
const CORE_READ_DOMAINS = ["students", "violations", "complaints", "analytics"];
const bumpDbReadEpoch = () => {
  dbReadEpoch += 1;
  for (const key of ALL_CACHE_DOMAINS) {
    domainEpochs[key] += 1;
  }
  hotReadSnapshotCache.clear();
  hotReadCacheBytes = 0;
  hotReadInFlight.clear();
  sessionLookupCache.clear();
};
const invalidateCacheBySql = (sql) => {
  const lower = String(sql || "").trimStart().toLowerCase();
  const isAuthSessionWrite =
    /\bauth_sessions\b/.test(lower) &&
    !/\b(admin|sub_admin|students|violations|complaints|investigations)\b/.test(lower);
  if (isAuthSessionWrite) {
    if (!/\bupdate\s+auth_sessions\s+set\s+ip_address\b/.test(lower)) {
      sessionLookupCache.clear();
    }
    return;
  }
  const isLogOnlyWrite =
    /\b(activity_logs|archived_activity_logs)\b/.test(lower) &&
    !/\b(students|violations|complaints|investigations|admin|sub_admin)\b/.test(lower);
  if (isLogOnlyWrite) {
    domainEpochs.logs += 1;
    return;
  }
  if (/\bdocument_verifications\b/.test(lower) && !/\b(students|violations|complaints)\b/.test(lower)) {
    domainEpochs.verifications += 1;
    return;
  }
  if (/\bguidance_calendar_events\b/.test(lower) && !/\b(students|violations|complaints)\b/.test(lower)) {
    domainEpochs.calendar += 1;
    return;
  }
  let matchedSpecific = false;
  if (/\bstudents\b/.test(lower)) {
    matchedSpecific = true;
    domainEpochs.students += 1;
    domainEpochs.analytics += 1;
    domainEpochs.violations += 1;
    domainEpochs.complaints += 1;
  }
  if (/\b(violations|student_resolutions)\b/.test(lower)) {
    matchedSpecific = true;
    domainEpochs.violations += 1;
    domainEpochs.students += 1;
    domainEpochs.complaints += 1;
    domainEpochs.analytics += 1;
  }
  if (/\b(complaints|complaint_victims|complaint_victim_details|complaint_witnesses|investigations|complaint_evidence|assigned_officers)\b/.test(lower)) {
    matchedSpecific = true;
    domainEpochs.complaints += 1;
    domainEpochs.violations += 1;
    domainEpochs.students += 1;
    domainEpochs.analytics += 1;
  }
  if (/\bstudent_infraction_acknowledgments\b/.test(lower)) {
    matchedSpecific = true;
    domainEpochs.violations += 1;
    domainEpochs.complaints += 1;
    domainEpochs.analytics += 1;
  }
  if (/\b(handbook|violation_types|simple_handbook|handbook_sections|handbook_offenses|handbook_meta)\b/.test(lower)) {
    matchedSpecific = true;
    domainEpochs.handbook += 1;
    domainEpochs.analytics += 1;
  }
  if (!matchedSpecific || /\b(admin|sub_admin|academic_settings|app_settings)\b/.test(lower)) {
    bumpDbReadEpoch();
  }
};
const getEffectiveReadVersion = (domains = CORE_READ_DOMAINS) => {
  let extVer = 0;
  try {
    if (db?.nativeDb?.pragma) {
      extVer = Number(db.nativeDb.pragma("data_version", { simple: true }) || 0);
    }
  } catch {
    // Ignore if DB handle is closed
  }
  const domainPart = domains.map((d) => domainEpochs[d] ?? 0).join(".");
  return `${dbReadEpoch}:${extVer}:${domainPart}`;
};
const buildHotReadCacheKey = (routeKey, req, domains = CORE_READ_DOMAINS) => {
  const role = req.auth?.accountType || "public";
  const dept = role === "sub_admin" ? String(req.auth?.department || "") : "all";
  return `${getEffectiveReadVersion(domains)}|${routeKey}|${role}|${dept}|${req.originalUrl}`;
};
const sendCachedOrComputeJson = async (routeKey, req, res, computeFn, domains = CORE_READ_DOMAINS) => {
  const wantsGzip = /\bgzip\b/i.test(String(req.headers["accept-encoding"] || ""));
  const writeEntry = (entry) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Vary", "Accept-Encoding");
    if (wantsGzip && entry.gzipBuf) {
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Content-Length", String(entry.gzipBuf.length));
      return res.end(entry.gzipBuf);
    }
    res.setHeader("Content-Length", String(entry.jsonBuf.length));
    return res.end(entry.jsonBuf);
  };
  if (req.headers["x-no-read-cache"] !== "1") {
    const cacheKey = buildHotReadCacheKey(routeKey, req, domains);
    const hit = hotReadSnapshotCache.get(cacheKey);
    if (hit) {
      hotReadSnapshotCache.delete(cacheKey);
      hotReadSnapshotCache.set(cacheKey, hit);
      return writeEntry(hit);
    }
    let pending = hotReadInFlight.get(cacheKey);
    if (!pending) {
      const startVer = getEffectiveReadVersion(domains);
      pending = (async () => {
        const payload = await computeFn();
        const jsonBuf = Buffer.from(JSON.stringify(payload), "utf8");
        const gzipBuf = jsonBuf.length >= 2048 ? zlib.gzipSync(jsonBuf, { level: 1 }) : null;
        const entry = { jsonBuf, gzipBuf };
        if (startVer === getEffectiveReadVersion(domains)) {
          setHotReadCacheEntry(cacheKey, entry);
        }
        return entry;
      })().finally(() => {
        hotReadInFlight.delete(cacheKey);
      });
      hotReadInFlight.set(cacheKey, pending);
    }
    const entry = await pending;
    return writeEntry(entry);
  }
  const payload = await computeFn();
  return res.json(payload);
};

const runAsync = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      const head = String(sql || "").trimStart().slice(0, 12).toUpperCase();
      if (!head.startsWith("PRAGMA") && !head.startsWith("BEGIN") && !head.startsWith("SELECT") && !head.startsWith("COMMIT")) {
        invalidateCacheBySql(sql);
      }
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });

const allAsync = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });

const getAsync = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });

const computeAuditEntryHash = ({
  prevHash = "GENESIS",
  adminId = null,
  subAdminId = null,
  action = "",
  affectedRecord = "",
  details = "",
  ipAddress = "127.0.0.1",
  createdAt = "",
}) => {
  const userIdPart =
    adminId != null
      ? `admin:${adminId}`
      : subAdminId != null
        ? `sub_admin:${subAdminId}`
        : "system";
  const payload = [
    String(prevHash || "GENESIS"),
    userIdPart,
    String(action || ""),
    String(affectedRecord || ""),
    String(details || ""),
    String(ipAddress || "127.0.0.1"),
    String(createdAt || ""),
  ].join("|");
  return crypto.createHash("sha256").update(payload, "utf8").digest("hex");
};

let auditLogChainMutex = Promise.resolve();

const insertActivityLog = (actor, action, affectedRecord, details, explicitIp = null) => {
  const executeChainedInsert = async () => {
    const adminId = actor?.adminId ?? null;
    const subAdminId = actor?.subAdminId ?? null;
    const ipAddress = String(explicitIp || actor?.ipAddress || "127.0.0.1").trim() || "127.0.0.1";
    const createdAt = new Date().toISOString().replace("T", " ").slice(0, 19);
    const lastRow = await getAsync(
      "SELECT entry_hash FROM activity_logs ORDER BY log_id DESC LIMIT 1",
    );
    const prevHash = lastRow?.entry_hash || "GENESIS";
    const entryHash = computeAuditEntryHash({
      prevHash,
      adminId,
      subAdminId,
      action,
      affectedRecord: affectedRecord ?? "",
      details: details ?? "",
      ipAddress,
      createdAt,
    });
    return runAsync(
      `INSERT INTO activity_logs
        (admin_id, sub_admin_id, action, affected_record, details, ip_address, created_at, prev_hash, entry_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        adminId,
        subAdminId,
        action,
        affectedRecord ?? null,
        details ?? null,
        ipAddress,
        createdAt,
        prevHash,
        entryHash,
      ],
    );
  };

  const nextOp = auditLogChainMutex.then(executeChainedInsert, executeChainedInsert);
  auditLogChainMutex = nextOp.catch(() => { });
  return nextOp;
};

const getClientIp = (req) => {
  if (!req) return "127.0.0.1";
  const socketIp = String(req.socket?.remoteAddress || req.ip || "127.0.0.1").trim();
  return socketIp || "127.0.0.1";
};

const isLoopbackAddress = (req) => {
  const remoteAddress = getClientIp(req);
  return (
    remoteAddress === "::1" ||
    remoteAddress === "127.0.0.1" ||
    remoteAddress.startsWith("127.") ||
    remoteAddress.startsWith("::ffff:127.")
  );
};

const getActor = (req) => {
  const ipAddress = getClientIp(req);
  if (!req?.auth) {
    return { ipAddress };
  }
  if (req.auth.accountType === "admin") {
    return { adminId: req.auth.accountId, ipAddress };
  }
  if (req.auth.accountType === "sub_admin") {
    return { subAdminId: req.auth.accountId, ipAddress };
  }
  return { ipAddress };
};

const resolveActivityActor = async (role, username) => {
  const normalizedRole = String(role || "").trim().toLowerCase().replace(/[-\s]+/g, "_");
  const normalizedUsername = String(username || "").trim();
  const tableName = ["admin", "administrator", "super_admin", "superadmin", "associate_super_admin"].includes(normalizedRole)
    ? "admin"
    : ["sub_admin", "subadmin", "sub_administrator", "subadministrator"].includes(normalizedRole)
      ? "sub_admin"
      : null;
  if (!tableName || !normalizedUsername) return null;
  const account = await getAsync(
    `SELECT id FROM ${tableName} WHERE username = ? OR email = ?`,
    [normalizedUsername, normalizedUsername],
  );
  if (!account) return null;
  return tableName === "admin" ? { adminId: account.id } : { subAdminId: account.id };
};

const hasValidEvidenceSignature = (file) => {
  const data = file.buffer;
  switch (path.extname(file.originalname).toLowerCase()) {
    case ".jpg":
    case ".jpeg":
      return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
    case ".png":
      return data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case ".pdf":
      return data.subarray(0, 5).toString("ascii") === "%PDF-";
    case ".mp4":
      return data.length >= 12 && data.subarray(4, 8).toString("ascii") === "ftyp";
    default:
      return false;
  }
};

let lastActivityLogArchiveAt = 0;
const ACTIVITY_LOG_ARCHIVE_INTERVAL_MS = 10 * 60 * 1000;
const archiveExpiredActivityLogs = async (force = false) => {
  const now = Date.now();
  if (!force && now - lastActivityLogArchiveAt < ACTIVITY_LOG_ARCHIVE_INTERVAL_MS) {
    return;
  }
  lastActivityLogArchiveAt = now;
  return runAsync(
    `UPDATE activity_logs
     SET archived_at = CURRENT_TIMESTAMP
     WHERE archived_at IS NULL
       AND datetime(created_at) < datetime('now', '-30 days')`,
  );
};

// Cache static table schemas across requests so hot endpoints avoid repeated PRAGMA table_info scans.
const ALLOWED_SCHEMA_CACHE_TABLES = new Set([
  "students",
  "violations",
  "complaints",
  "investigations",
  "activity_logs",
  "auth_sessions",
  "complaint_victim_details",
  "complaint_witnesses",
  "assigned_officers",
]);
const tableColumnCache = new Map();
const getTableColumnsCached = (tableName) => {
  if (!ALLOWED_SCHEMA_CACHE_TABLES.has(tableName)) {
    return Promise.reject(new Error(`Invalid table name for schema lookup: ${tableName}`));
  }
  if (!tableColumnCache.has(tableName)) {
    const lookup = allAsync(`PRAGMA table_info(${tableName})`).catch((err) => {
      tableColumnCache.delete(tableName);
      throw err;
    });
    tableColumnCache.set(tableName, lookup);
  }
  return tableColumnCache.get(tableName);
};

const SVMS_SCHEMA_VERSION = "2026.12.05.v3";

const initializeDatabase = () =>
  new Promise((resolve, reject) => {
    const runFastPathCheck = async () => {
      try {
        await runAsync("PRAGMA journal_mode = WAL");
        await runAsync("PRAGMA synchronous = NORMAL");
        await runAsync("PRAGMA temp_store = MEMORY");
        await runAsync("PRAGMA cache_size = -32000");
        await runAsync("PRAGMA mmap_size = 67108864");
      } catch (_) { }

      const expectedStamp = `${SVMS_SCHEMA_VERSION}::${crypto
        .createHash("sha256")
        .update(Buffer.concat([TOTP_AT_REST_KEY, DATA_VAULT_PRIMARY_KEY]))
        .digest("hex")
        .slice(0, 12)}`;

      try {
        const appSettingsExists = await getAsync(
          "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'app_settings'",
        );
        if (appSettingsExists) {
          const stampRow = await getAsync(
            "SELECT setting_value FROM app_settings WHERE setting_key = 'schema_migration_version'",
          );
          if (stampRow?.setting_value === expectedStamp) {
            const coreTablesRow = await getAsync(
              `SELECT COUNT(*) AS cnt FROM sqlite_master
               WHERE type = 'table'
                 AND name IN ('admin', 'sub_admin', 'activity_logs', 'auth_sessions', 'students', 'complaints', 'investigations', 'violations', 'simple_handbook_rules', 'guidance_calendar_events')`,
            );
            if (Number(coreTablesRow?.cnt || 0) === 10) {
              const nowMsForCleanup = Date.now();
              await runAsync(
                `DELETE FROM login_rate_limits
                 WHERE (locked_until > 0 AND locked_until <= ?)
                    OR (locked_until = 0 AND COALESCE(updated_at, 0) <= ?)`,
                [nowMsForCleanup, nowMsForCleanup - LOGIN_LOCKOUT_MS],
              );
              await runAsync("DELETE FROM auth_sessions WHERE expires_at <= ?", [new Date().toISOString()]);
              ensureHandbookBaselineFiles();
              await refreshHandbookTierCache();
              hasStudentsFts = Boolean(
                await getAsync("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'students_fts'"),
              );
              hasLegacyStudentDeptAliases = Boolean(
                await getAsync(
                  "SELECT 1 FROM students WHERE LOWER(TRIM(COALESCE(department, ''))) NOT IN ('elementary', 'junior high school', 'senior high school', 'college', '') LIMIT 1",
                ),
              );
              return { fastPath: true, expectedStamp };
            }
          }
        }
      } catch (_) { }
      return { fastPath: false, expectedStamp };
    };

    runFastPathCheck()
      .then(({ fastPath, expectedStamp }) => {
        if (fastPath) {
          resolve();
          return;
        }
        const initSql = `
      ${createAdminTableSql}
      ${createSubAdminTableSql}

      ${createActivityLogsTableSql}
      CREATE TABLE IF NOT EXISTS auth_sessions (
        session_hash TEXT PRIMARY KEY,
        account_type TEXT NOT NULL CHECK (account_type IN ('admin', 'sub_admin')),
        account_id INTEGER NOT NULL,
        expires_at TEXT NOT NULL,
        recovery_acknowledged INTEGER NOT NULL DEFAULT 1,
        ip_address TEXT,
        user_agent TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS auth_challenges (
        challenge_hash TEXT PRIMARY KEY,
        account_type TEXT NOT NULL CHECK (account_type IN ('admin', 'sub_admin')),
        account_id INTEGER NOT NULL,
        secret TEXT NOT NULL,
        purpose TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS login_rate_limits (
        rate_key TEXT PRIMARY KEY,
        consecutive_failures INTEGER NOT NULL DEFAULT 0,
        locked_until INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS recovery_codes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_type TEXT NOT NULL CHECK (account_type IN ('admin', 'sub_admin')),
        account_id INTEGER NOT NULL,
        code_hash TEXT NOT NULL UNIQUE,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      ${createAcademicSettingsTableSql}
      ${createAppSettingsTableSql}
      ${createHandbookDocxVersionsTableSql}
      ${createHandbookSectionsTableSql}
      ${createHandbookOffensesTableSql}
      ${createSimpleHandbookRulesTableSql}

      ${createStudentsTableSql}
      ${createAssignedOfficersTableSql}
      ${createComplaintsTableSql}
      ${createComplaintEvidenceTableSql}
      ${createComplaintVictimsTableSql}
      ${createComplaintWitnessesTableSql}
      ${createInvestigationsTableSql}
      ${createViolationsTableSql}
      ${createStudentResolutionsTableSql}
    `;

        db.exec(initSql, async (err) => {
          if (err) {
            console.error("Could not initialize database", err);
            reject(err);
            return;
          }

          try {
            await migrateAcademicSettingsTable();
            const assignedOfficerColumns = await allAsync("PRAGMA table_info(assigned_officers)");
            const assignedOfficerNames = assignedOfficerColumns.map((column) => column.name);
            if (!assignedOfficerNames.includes("date_assigned")) {
              await runAsync("ALTER TABLE assigned_officers ADD COLUMN date_assigned TEXT");
              await runAsync("UPDATE assigned_officers SET date_assigned = CURRENT_TIMESTAMP WHERE date_assigned IS NULL OR TRIM(date_assigned) = ''");
            }
            const complaintWitnessColumns = await allAsync("PRAGMA table_info(complaint_witnesses)");
            if (!complaintWitnessColumns.some((column) => column.name === "department")) {
              await runAsync("ALTER TABLE complaint_witnesses ADD COLUMN department TEXT");
            }

            const complaintEvidenceColumns = await allAsync("PRAGMA table_info(complaint_evidence)");
            if (!complaintEvidenceColumns.some((column) => column.name === "sha256_hash")) {
              await runAsync("ALTER TABLE complaint_evidence ADD COLUMN sha256_hash TEXT");
            }
            if (!complaintEvidenceColumns.some((column) => column.name === "file_path")) {
              await runAsync("ALTER TABLE complaint_evidence ADD COLUMN file_path TEXT");
            }
            const inlineEvidenceRows = await allAsync(
              `SELECT evidence_id, complaint_id, file_name, file_data, sha256_hash, file_path
           FROM complaint_evidence
           WHERE LENGTH(file_data) > 0`,
            );
            if (inlineEvidenceRows.length > 0) {
              if (!fs.existsSync(EVIDENCE_STORAGE_DIR)) {
                fs.mkdirSync(EVIDENCE_STORAGE_DIR, { recursive: true });
              }
              for (const row of inlineEvidenceRows) {
                const buf = Buffer.from(row.file_data);
                const hash = row.sha256_hash || crypto.createHash("sha256").update(buf).digest("hex");
                const rawExt = path.extname(row.file_name || "").toLowerCase();
                const safeExt = /^[.][a-z0-9]{1,8}$/.test(rawExt) ? rawExt : ".bin";
                const diskFileName = row.file_path
                  ? path.basename(row.file_path)
                  : `complaint-${row.complaint_id}-evidence-${row.evidence_id}-${hash.slice(0, 12)}${safeExt}`;
                const diskFullPath = path.join(EVIDENCE_STORAGE_DIR, diskFileName);
                if (!fs.existsSync(diskFullPath)) {
                  fs.writeFileSync(diskFullPath, buf);
                }
                await runAsync(
                  `UPDATE complaint_evidence
               SET file_path = ?, sha256_hash = COALESCE(sha256_hash, ?), file_data = X''
               WHERE evidence_id = ?`,
                  [diskFileName, hash, row.evidence_id],
                );
              }
              try {
                await runAsync("VACUUM");
                await runAsync("PRAGMA wal_checkpoint(TRUNCATE)");
              } catch (vacuumErr) {
                console.warn("Could not VACUUM database after offloading inline evidence BLOBs:", vacuumErr);
              }
            }

            let activityLogColumns = await allAsync("PRAGMA table_info(activity_logs)");
            let activityLogNames = activityLogColumns.map((column) => column.name);
            if (!activityLogNames.includes("archived_at")) {
              await runAsync("ALTER TABLE activity_logs ADD COLUMN archived_at TEXT");
              activityLogColumns = await allAsync("PRAGMA table_info(activity_logs)");
              activityLogNames = activityLogColumns.map((column) => column.name);
            }
            if (
              !activityLogNames.includes("admin_id") ||
              !activityLogNames.includes("sub_admin_id") ||
              activityLogNames.includes("user")
            ) {
              const oldActivityLogs = await allAsync("SELECT * FROM activity_logs ORDER BY log_id");
              await runAsync("PRAGMA foreign_keys = OFF");
              await runAsync("ALTER TABLE activity_logs RENAME TO activity_logs_legacy");
              await runAsync(createActivityLogsTableSql);
              const adminIds = new Set((await allAsync("SELECT id FROM admin")).map((row) => Number(row.id)));
              const subAdminIds = new Set((await allAsync("SELECT id FROM sub_admin")).map((row) => Number(row.id)));

              for (const log of oldActivityLogs) {
                let adminId = log.admin_id ? Number(log.admin_id) : null;
                let subAdminId = log.sub_admin_id ? Number(log.sub_admin_id) : null;
                const legacyUser = typeof log.user === "string" ? log.user.trim() : "";
                const adminMatch = legacyUser.match(/^Admin\s+(\d+)$/);
                const subAdminMatch = legacyUser.match(/^Sub_Admin\s+(\d+)$/);
                if (adminId === null && adminMatch) adminId = Number(adminMatch[1]);
                if (subAdminId === null && subAdminMatch) subAdminId = Number(subAdminMatch[1]);
                if (!adminIds.has(adminId)) adminId = null;
                if (!subAdminIds.has(subAdminId)) subAdminId = null;
                if (adminId !== null) subAdminId = null;

                await runAsync(
                  `INSERT INTO activity_logs
                (log_id, admin_id, sub_admin_id, action, affected_record, details, created_at, archived_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                  [log.log_id, adminId, subAdminId, log.action, log.affected_record, log.details, log.created_at, log.archived_at ?? null],
                );
              }

              await runAsync("DROP TABLE activity_logs_legacy");
              await runAsync("PRAGMA foreign_keys = ON");
            }
            await runAsync("CREATE INDEX IF NOT EXISTS idx_activity_logs_admin_id ON activity_logs(admin_id)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_activity_logs_sub_admin_id ON activity_logs(sub_admin_id)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_activity_logs_archived_created ON activity_logs(archived_at, created_at DESC)");
            await runAsync("DROP TABLE IF EXISTS users");

            const studentColumns = await allAsync("PRAGMA table_info(students)");
            if (!studentColumns.some((column) => column.name === "contactNo")) {
              await runAsync("ALTER TABLE students ADD COLUMN contactNo TEXT");
            }
            if (!studentColumns.some((column) => column.name === "email")) {
              await runAsync("ALTER TABLE students ADD COLUMN email TEXT");
            }
            if (!studentColumns.some((column) => column.name === "guardian_name")) {
              await runAsync("ALTER TABLE students ADD COLUMN guardian_name TEXT");
            }
            if (!studentColumns.some((column) => column.name === "address")) {
              await runAsync("ALTER TABLE students ADD COLUMN address TEXT");
            }
            if (!studentColumns.some((column) => column.name === "profile_photo")) {
              await runAsync("ALTER TABLE students ADD COLUMN profile_photo TEXT");
            }

            const subAdminColumns = await allAsync("PRAGMA table_info(sub_admin)");
            const subAdminNames = subAdminColumns.map((col) => col.name);

            // Migrate teacher_id to employee_id if needed
            if (subAdminNames.includes("teacher_id") && !subAdminNames.includes("employee_id")) {
              await runAsync("ALTER TABLE sub_admin RENAME COLUMN teacher_id TO employee_id");
            }

            let complaintColumns = await allAsync("PRAGMA table_info(complaints)");
            let complaintNames = complaintColumns.map((col) => col.name);

            if (complaintNames.length > 0 && !complaintNames.includes("complainant_name")) {
              await runAsync("PRAGMA foreign_keys = OFF");
              await runAsync("ALTER TABLE complaints RENAME TO complaints_migration_source");
              await runAsync(createComplaintsTableSql);
              await runAsync(`
            INSERT INTO complaints (
              complaint_id, student_id, complainant_name, complainant_role,
              complainant_contact, is_affected_person, violation_type,
              complaint_details, date_of_incident, date_filed, encoded_by
            )
            SELECT
              c.complaint_id, c.student_id, COALESCE(s.full_name, 'Unknown'),
              'Unknown', NULL, 1, COALESCE(c.complaint_type, 'Unspecified'),
              COALESCE(c.complaint_details, ''),
              COALESCE(c.date_filed, CURRENT_TIMESTAMP),
              COALESCE(c.date_filed, CURRENT_TIMESTAMP), c.encoded_by
            FROM complaints_migration_source c
            LEFT JOIN students s ON s.student_id = c.student_id
          `);
              await runAsync("DROP TABLE complaints_migration_source");
              await runAsync("PRAGMA foreign_keys = ON");
              complaintColumns = await allAsync("PRAGMA table_info(complaints)");
              complaintNames = complaintColumns.map((col) => col.name);
            }

            if (complaintNames.length > 0 && !complaintNames.includes("assigned_officer_student_id")) {
              await runAsync(
                "ALTER TABLE complaints ADD COLUMN assigned_officer_student_id INTEGER REFERENCES students(student_id)",
              );
              complaintColumns = await allAsync("PRAGMA table_info(complaints)");
              complaintNames = complaintColumns.map((col) => col.name);
            }

            if (complaintNames.includes("assigned_officer_student_id") &&
              (complaintNames.includes("assigned_officer_name") ||
                complaintNames.includes("assigned_officer_student_number"))) {
              const legacyOfficerRows = await allAsync(`
            SELECT complaint_id,
                   ${complaintNames.includes("assigned_officer_name") ? "assigned_officer_name" : "NULL"} AS officer_name,
                   ${complaintNames.includes("assigned_officer_student_number") ? "assigned_officer_student_number" : "NULL"} AS officer_student_number,
                   ${complaintNames.includes("assigned_officer_department") ? "assigned_officer_department" : "NULL"} AS officer_department
            FROM complaints
            WHERE assigned_officer_student_id IS NULL
          `);

              for (const assignment of legacyOfficerRows) {
                const officerName = String(assignment.officer_name || "").trim();
                const officerNumber = String(assignment.officer_student_number || "").trim();
                const officerDepartment = String(assignment.officer_department || "").trim();
                if (!officerName && !officerNumber) continue;

                let officer = officerNumber
                  ? await getAsync("SELECT * FROM students WHERE student_number = ? LIMIT 1", [officerNumber])
                  : null;
                if (officer && officerName &&
                  String(officer.full_name || "").trim().toLowerCase() !== officerName.toLowerCase()) {
                  throw new Error(
                    `Cannot migrate assigned officer for complaint ${assignment.complaint_id}: student number ${officerNumber} belongs to ${officer.full_name}.`,
                  );
                }

                if (!officer && officerName) {
                  officer = await getAsync(
                    "SELECT * FROM students WHERE full_name = ? COLLATE NOCASE LIMIT 1",
                    [officerName],
                  );
                }
                if (officer && officerNumber && officer.student_number &&
                  officer.student_number !== officerNumber) {
                  throw new Error(
                    `Cannot migrate assigned officer for complaint ${assignment.complaint_id}: ${officerName} has a different student number.`,
                  );
                }

                if (!officer) {
                  const { lastID } = await runAsync(
                    `INSERT INTO students (student_number, full_name, department)
                 VALUES (?, ?, ?)`,
                    [officerNumber || null, officerName || `Officer ${officerNumber}`, officerDepartment || null],
                  );
                  officer = await getAsync("SELECT * FROM students WHERE student_id = ?", [lastID]);
                }

                await runAsync(
                  `UPDATE students
               SET student_number = COALESCE(NULLIF(student_number, ''), ?),
                   department = COALESCE(NULLIF(department, ''), ?)
               WHERE student_id = ?`,
                  [officerNumber || null, officerDepartment || null, officer.student_id],
                );
                await runAsync(
                  "UPDATE complaints SET assigned_officer_student_id = ? WHERE complaint_id = ?",
                  [officer.student_id, assignment.complaint_id],
                );
              }
            }

            const complaintColumnsToAdd = {
              complainant_name: "TEXT",
              complainant_student_number: "TEXT",
              complainant_gender: "TEXT",
              relationship: "TEXT",
              complainant_role: "TEXT",
              complainant_contact: "TEXT",
              complainant_email: "TEXT",
              complainant_year_level: "TEXT",
              complainant_section: "TEXT",
              complainant_department: "TEXT",
              assigned_officer_student_id: "INTEGER REFERENCES students(student_id)",
              is_affected_person: "INTEGER DEFAULT 0",
              violation_type: "TEXT",
              date_of_incident: "TEXT",
              incident_time: "TEXT",
              incident_location: "TEXT",
              additional_remarks: "TEXT",
              is_reviewed: "INTEGER DEFAULT 0",
              reviewed_at: "TEXT",
              reviewed_by: "TEXT",
            };

            for (const [column, type] of Object.entries(complaintColumnsToAdd)) {
              if (!complaintNames.includes(column)) {
                await runAsync(`ALTER TABLE complaints ADD COLUMN ${column} ${type}`);
                complaintNames.push(column);
              }
            }

            for (const column of [
              "assigned_officer_name",
              "assigned_officer_student_number",
              "assigned_officer_department",
            ]) {
              if (complaintNames.includes(column)) {
                await runAsync(`ALTER TABLE complaints DROP COLUMN ${column}`);
                complaintNames = complaintNames.filter((existingColumn) => existingColumn !== column);
              }
            }

            const removedComplaintColumns = [
              "respondent_student_id",
              "assigned_officer_contact",
              "victims",
              "status",
            ];
            const hasRemovedColumns = removedComplaintColumns.some((column) =>
              complaintNames.includes(column),
            );

            if (hasRemovedColumns) {
              await runAsync("PRAGMA foreign_keys = OFF");
              await runAsync("PRAGMA legacy_alter_table = ON");
              await runAsync("ALTER TABLE complaints RENAME TO complaints_legacy_removed");
              await runAsync(createComplaintsTableSql);

              const legacyColumns = await allAsync("PRAGMA table_info(complaints_legacy_removed)");
              const cleanColumns = await allAsync("PRAGMA table_info(complaints)");
              const cleanColumnNames = new Set(cleanColumns.map((column) => column.name));
              const sharedColumns = legacyColumns
                .map((column) => column.name)
                .filter((column) => cleanColumnNames.has(column) && !removedComplaintColumns.includes(column));
              const quotedColumns = sharedColumns.map((column) => `"${column}"`).join(", ");

              if (quotedColumns) {
                await runAsync(
                  `INSERT INTO complaints (${quotedColumns})
               SELECT ${quotedColumns} FROM complaints_legacy_removed`,
                );
              }

              await runAsync("DROP TABLE complaints_legacy_removed");
              await runAsync("PRAGMA legacy_alter_table = OFF");
              await runAsync("PRAGMA foreign_keys = ON");
              complaintColumns = await allAsync("PRAGMA table_info(complaints)");
              complaintNames = complaintColumns.map((column) => column.name);
            }

            // Repair any child tables whose foreign key was rewritten to *_legacy_removed / *_migration_source
            // by an earlier SQLite table rename.
            const brokenFkTables = await allAsync(
              `SELECT name, sql FROM sqlite_master
           WHERE type = 'table'
             AND name NOT LIKE '%_legacy%'
             AND name NOT LIKE '%_migration_source%'
             AND (sql LIKE '%complaints_legacy_removed%' OR sql LIKE '%violations_migration_source%')`,
            );
            if (brokenFkTables.length > 0) {
              await runAsync("PRAGMA foreign_keys = OFF");
              await runAsync("PRAGMA legacy_alter_table = ON");
              for (const tbl of brokenFkTables) {
                const tblName = String(tbl.name || "");
                const cleanCreateSql = String(tbl.sql || "")
                  .replace(/"?complaints_legacy_removed"?/gi, "complaints")
                  .replace(/"?violations_migration_source"?/gi, "violations");
                const backupName = `${tblName}_fk_repair_tmp`;
                const cols = await allAsync(`PRAGMA table_info("${tblName}")`);
                const colList = cols.map((c) => `"${c.name}"`).join(", ");
                await runAsync(`DROP TABLE IF EXISTS "${backupName}"`);
                await runAsync(`ALTER TABLE "${tblName}" RENAME TO "${backupName}"`);
                await runAsync(cleanCreateSql);
                if (colList) {
                  await runAsync(
                    `INSERT INTO "${tblName}" (${colList}) SELECT ${colList} FROM "${backupName}"`,
                  );
                }
                await runAsync(`DROP TABLE "${backupName}"`);
              }
              await runAsync("PRAGMA legacy_alter_table = OFF");
              await runAsync("PRAGMA foreign_keys = ON");
            }

            await runAsync(`
          INSERT INTO assigned_officers (student_id, officer_name, department, date_assigned)
          SELECT s.student_id, s.full_name, s.department, MAX(c.date_filed)
          FROM complaints c
          JOIN students s ON s.student_id = c.assigned_officer_student_id
          GROUP BY s.student_id
          ON CONFLICT(student_id) DO UPDATE SET
            officer_name = excluded.officer_name,
            department = excluded.department
        `);

            await runAsync(createComplaintVictimDetailsTableSql);
            await runAsync(`
          INSERT OR IGNORE INTO complaint_victim_details
            (legacy_victim_id, complaint_id, student_id, full_name, student_number,
             gender, department, year_level, section, contact_number)
          SELECT cv.victim_id, cv.complaint_id, s.student_id, s.full_name, s.student_number,
                 s.gender, s.department, s.year_level, s.section, s.contactNo
          FROM complaint_victims cv
          JOIN students s ON s.student_id = cv.student_id
        `);

            await runAsync(`
          UPDATE complaints
          SET complainant_name = COALESCE(complainant_name, ''),
              complainant_student_number = COALESCE(complainant_student_number, ''),
              complainant_gender = COALESCE(complainant_gender, ''),
              relationship = COALESCE(relationship, complainant_role),
              complainant_role = COALESCE(complainant_role, 'Unknown'),
              violation_type = COALESCE(violation_type, 'Unspecified'),
              complaint_details = COALESCE(complaint_details, ''),
              date_of_incident = COALESCE(date_of_incident, date_filed, CURRENT_TIMESTAMP)
        `);

            let violationColumnsForMigration = await allAsync("PRAGMA table_info(violations)");
            let violationNamesForMigration = violationColumnsForMigration.map((col) => col.name);
            const migrationSourceExists = await getAsync(
              "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'violations_migration_source'",
            );
            const needsViolationMigration = violationNamesForMigration.length > 0 && (
              !violationNamesForMigration.includes("violation_id") ||
              !violationNamesForMigration.includes("student_id") ||
              !violationNamesForMigration.includes("violation_type") ||
              !violationNamesForMigration.includes("date_of_incident") ||
              violationNamesForMigration.includes("specific_violation_type") ||
              violationNamesForMigration.includes("sanction_status")
            );

            if (migrationSourceExists || needsViolationMigration) {
              const migrationSource = "violations_migration_source";
              if (!migrationSourceExists) {
                await runAsync("PRAGMA foreign_keys = OFF");
                await runAsync(`ALTER TABLE violations RENAME TO ${migrationSource}`);
                await runAsync(createViolationsTableSql);
              }

              const sourceColumns = await allAsync(`PRAGMA table_info(${migrationSource})`);
              const sourceNames = new Set(sourceColumns.map((column) => column.name));
              const sourceColumn = (candidates, fallback) => {
                const match = candidates.find((column) => sourceNames.has(column));
                return match ? `v."${match}"` : fallback;
              };
              const sourceViolationId = sourceColumn(["violation_id", "id"], "NULL");
              const sourceStudentId = sourceColumn(["student_id"], "NULL");
              const sourceComplaintId = sourceColumn(["complaint_id"], "NULL");
              const sourceStudentNumber = sourceColumn(["student_number", "studentNumber"], "s.student_number");
              const sourceFullName = sourceColumn(["full_name", "studentName"], "''");
              const sourceGender = sourceColumn(["gender"], "NULL");
              const sourceDepartment = sourceColumn(["department"], "s.department");
              const sourceYearLevel = sourceColumn(["year_level", "yearLevel"], "s.year_level");
              const sourceSection = sourceColumn(["section"], "s.section");
              const sourceContact = sourceColumn(["contactNo", "contact_no"], "NULL");
              const sourceViolationType = sourceColumn(["violation_type", "violation"], "'Unspecified'");
              const sourceSpecificViolation = sourceNames.has("specific_violation") && sourceNames.has("specific_violation_type")
                ? `COALESCE(NULLIF(v."specific_violation", ''), v."specific_violation_type", '')`
                : sourceColumn(["specific_violation", "specific_violation_type"], "''");
              const sourceSanction = sourceColumn(["sanction"], "NULL");
              const sourceStatus = sourceColumn(["status", "sanction_status"], "'Pending'");
              const sourceSchoolYear = sourceColumn(["school_year"], "NULL");
              const sourceIncidentDate = sourceColumn(["date_of_incident", "dateOfIncident", "date_incident", "createdAt", "created_at"], "CURRENT_TIMESTAMP");
              const sourceDateResolved = sourceColumn(["date_resolved"], "NULL");
              const sourceCreatedAt = sourceColumn(["created_at", "createdAt"], "CURRENT_TIMESTAMP");

              await runAsync(`
            INSERT INTO violations (
              violation_id, student_id, complaint_id, student_number, full_name, gender,
              department, year_level, section, contactNo, violation_type,
              specific_violation, sanction, status, school_year,
              date_of_incident, date_resolved, created_at
            )
            SELECT
              ${sourceViolationId},
              COALESCE(${sourceStudentId}, s.student_id),
              ${sourceComplaintId},
              COALESCE(${sourceStudentNumber}, s.student_number, ''),
              COALESCE(${sourceFullName}, s.full_name, ''),
              COALESCE(${sourceGender}, s.gender),
              COALESCE(${sourceDepartment}, s.department),
              COALESCE(${sourceYearLevel}, s.year_level),
              COALESCE(${sourceSection}, s.section),
              ${sourceContact},
              ${sourceViolationType},
              ${sourceSpecificViolation},
              ${sourceSanction},
              ${sourceStatus},
              ${sourceSchoolYear},
              ${sourceIncidentDate},
              ${sourceDateResolved},
              ${sourceCreatedAt}
            FROM ${migrationSource} v
            LEFT JOIN students s ON s.student_id = ${sourceStudentId}
          `);
              await runAsync(`DROP TABLE ${migrationSource}`);
              await runAsync("PRAGMA foreign_keys = ON");
              violationColumnsForMigration = await allAsync("PRAGMA table_info(violations)");
              violationNamesForMigration = violationColumnsForMigration.map((col) => col.name);
            }

            await runAsync("DROP TABLE IF EXISTS complaints_legacy");
            await runAsync("DROP TABLE IF EXISTS violations_legacy");

            const columns = await allAsync("PRAGMA table_info(admin)");
            const names = columns.map((col) => col.name);
            const alterIfMissing = async (column, type) => {
              if (!names.includes(column)) {
                await runAsync(`ALTER TABLE admin ADD COLUMN ${column} ${type}`);
              }
            };

            await alterIfMissing("full_name", "TEXT");
            await alterIfMissing("role", "TEXT");
            await alterIfMissing("contact", "TEXT");
            await alterIfMissing("address", "TEXT");
            await alterIfMissing("profile", "TEXT");
            await alterIfMissing("department", "TEXT");
            await alterIfMissing("last_login", "TEXT");
            await alterIfMissing("last_logout", "TEXT");
            await alterIfMissing("two_factor_enabled", "INTEGER DEFAULT 0");
            await alterIfMissing("is_active", "INTEGER NOT NULL DEFAULT 1");
            await alterIfMissing("permanently_disabled", "INTEGER NOT NULL DEFAULT 0");
            await alterIfMissing("totp_secret", "TEXT");
            await alterIfMissing("last_totp_step", "INTEGER DEFAULT 0");
            await alterIfMissing("signature_data", "TEXT");
            await alterIfMissing("designation", "TEXT DEFAULT 'Chief Disciplinary Administrator'");
            await alterIfMissing("created_at", "TEXT");

            await runAsync("UPDATE admin SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL");

            const subAdminColumnsForAlter = await allAsync("PRAGMA table_info(sub_admin)");
            const subAdminNamesForAlter = subAdminColumnsForAlter.map((col) => col.name);

            const alterSubAdminIfMissing = async (column, type) => {
              if (!subAdminNamesForAlter.includes(column)) {
                await runAsync(`ALTER TABLE sub_admin ADD COLUMN ${column} ${type}`);
              }
            };

            await alterSubAdminIfMissing("full_name", "TEXT");
            await alterSubAdminIfMissing("contact", "TEXT");
            await alterSubAdminIfMissing("address", "TEXT");
            await alterSubAdminIfMissing("profile", "TEXT");
            await alterSubAdminIfMissing("last_login", "TEXT");
            await alterSubAdminIfMissing("last_logout", "TEXT");
            await alterSubAdminIfMissing("two_factor_enabled", "INTEGER DEFAULT 0");
            await alterSubAdminIfMissing("totp_secret", "TEXT");
            await alterSubAdminIfMissing("last_totp_step", "INTEGER DEFAULT 0");

            // Transparently encrypt plaintext secrets, migrate legacy TOTP secrets, or auto-heal from bundled portable seed DB
            const loadBundledPortableTotpSecret = (tableName, username) => {
              const seedPath = String(process.env.SVMS_SEED_DB_PATH || "").trim();
              if (!seedPath || !username || path.resolve(seedPath) === path.resolve(DB_PATH) || !fs.existsSync(seedPath)) {
                return "";
              }
              let seedSnap = null;
              try {
                seedSnap = openAnyValidReadonlySnapshot(seedPath);
                const seedRow = seedSnap.nativeDb
                  .prepare(`SELECT totp_secret FROM ${tableName} WHERE LOWER(TRIM(username)) = LOWER(TRIM(?)) LIMIT 1`)
                  .get(username);
                if (!seedRow || !seedRow.totp_secret) return "";
                return decryptTotpSecret(seedRow.totp_secret);
              } catch (seedErr) {
                console.log(`[TOTP] Portable seed DB lookup skipped for ${tableName} (${username}):`, seedErr instanceof Error ? seedErr.message : seedErr);
                return "";
              } finally {
                try { seedSnap?.close(); } catch { }
              }
            };
            const migrateTotpTable = async (tableName) => {
              const rows = await allAsync(
                `SELECT id, username, totp_secret FROM ${tableName} WHERE totp_secret IS NOT NULL AND TRIM(totp_secret) != ''`,
              );
              for (const row of rows) {
                if (isEncryptedWithCurrentKey(row.totp_secret)) continue;
                try {
                  const reEncrypted = encryptTotpSecret(row.totp_secret);
                  await runAsync(`UPDATE ${tableName} SET totp_secret = ? WHERE id = ?`, [reEncrypted, row.id]);
                } catch {
                  const healedPlain = loadBundledPortableTotpSecret(tableName, row.username);
                  if (healedPlain) {
                    const reEncrypted = encryptTotpSecret(healedPlain);
                    await runAsync(`UPDATE ${tableName} SET totp_secret = ?, last_totp_step = 0 WHERE id = ?`, [reEncrypted, row.id]);
                    console.log(`[TOTP] Auto-healed ${tableName} #${row.id} (${row.username}) from portable seed DB.`);
                  } else {
                    // Reset unrecoverable cross-device/foreign-DPAPI secrets cleanly so startup emits zero [STDERR]
                    // and the user is guided into fresh 2FA QR enrollment on next login.
                    await runAsync(
                      `UPDATE ${tableName} SET totp_secret = NULL, two_factor_enabled = 0, last_totp_step = 0 WHERE id = ?`,
                      [row.id],
                    );
                    console.log(
                      `[TOTP] Reset unreadable cross-device secret for ${tableName} #${row.id} (${row.username}); fresh 2FA enrollment will run on next login.`,
                    );
                  }
                }
              }
            };
            await migrateTotpTable("admin");
            await migrateTotpTable("sub_admin");

            // Purge expired lockouts and stale non-locked attempt counters on startup
            const nowMsForCleanup = Date.now();
            await runAsync(
              `DELETE FROM login_rate_limits
           WHERE (locked_until > 0 AND locked_until <= ?)
              OR (locked_until = 0 AND COALESCE(updated_at, 0) <= ?)`,
              [nowMsForCleanup, nowMsForCleanup - LOGIN_LOCKOUT_MS],
            );

            // Migrate activity_logs for Cryptographic Hash-Chained Tamper-Evident Audit Logging
            let refreshedActivityColumns = await allAsync("PRAGMA table_info(activity_logs)");
            let refreshedActivityNames = refreshedActivityColumns.map((col) => col.name);
            if (!refreshedActivityNames.includes("ip_address")) {
              await runAsync("ALTER TABLE activity_logs ADD COLUMN ip_address TEXT DEFAULT '127.0.0.1'");
            }
            if (!refreshedActivityNames.includes("prev_hash")) {
              await runAsync("ALTER TABLE activity_logs ADD COLUMN prev_hash TEXT DEFAULT 'GENESIS'");
            }
            if (!refreshedActivityNames.includes("entry_hash")) {
              await runAsync("ALTER TABLE activity_logs ADD COLUMN entry_hash TEXT");
            }

            // Remove legacy FOREIGN KEY constraints on activity_logs(admin_id, sub_admin_id)
            // so deleting an admin or sub_admin account never fails with SQLITE_CONSTRAINT_FOREIGNKEY
            // while preserving immutable historical actor IDs and SHA-256 hash-chain continuity.
            const activityLogsSchemaRow = await getAsync(
              "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'activity_logs'",
            );
            if (/FOREIGN\s+KEY/i.test(String(activityLogsSchemaRow?.sql || ""))) {
              await runAsync("DROP TRIGGER IF EXISTS prevent_activity_log_update");
              await runAsync("DROP TRIGGER IF EXISTS prevent_activity_log_delete");
              await runAsync("PRAGMA foreign_keys = OFF");
              await runAsync("ALTER TABLE activity_logs RENAME TO activity_logs_fk_migration");
              await runAsync(createActivityLogsTableSql);
              await runAsync(`
            INSERT INTO activity_logs (
              log_id, admin_id, sub_admin_id, action, affected_record, details,
              ip_address, created_at, archived_at, prev_hash, entry_hash
            )
            SELECT
              log_id, admin_id, sub_admin_id, action, affected_record, details,
              COALESCE(ip_address, '127.0.0.1'), created_at, archived_at,
              COALESCE(prev_hash, 'GENESIS'), entry_hash
            FROM activity_logs_fk_migration
            ORDER BY log_id ASC
          `);
              await runAsync("DROP TABLE activity_logs_fk_migration");
              await runAsync("PRAGMA foreign_keys = ON");
              await runAsync("CREATE INDEX IF NOT EXISTS idx_activity_logs_admin_id ON activity_logs(admin_id)");
              await runAsync("CREATE INDEX IF NOT EXISTS idx_activity_logs_sub_admin_id ON activity_logs(sub_admin_id)");
              await runAsync("CREATE INDEX IF NOT EXISTS idx_activity_logs_archived_created ON activity_logs(archived_at, created_at DESC)");
              tableColumnCache.delete("activity_logs");
            }

            // Backfill cryptographic hash chain if any row has a missing entry_hash
            const unchainedRow = await getAsync(
              "SELECT log_id FROM activity_logs WHERE entry_hash IS NULL OR TRIM(entry_hash) = '' LIMIT 1",
            );
            if (unchainedRow) {
              await runAsync("DROP TRIGGER IF EXISTS prevent_activity_log_update");
              await runAsync("DROP TRIGGER IF EXISTS prevent_activity_log_delete");
              const allLogs = await allAsync(
                "SELECT log_id, admin_id, sub_admin_id, action, affected_record, details, ip_address, created_at FROM activity_logs ORDER BY log_id ASC",
              );
              let runningPrevHash = "GENESIS";
              await runAsync("BEGIN IMMEDIATE");
              try {
                for (const logRow of allLogs) {
                  const ipAddr = logRow.ip_address || "127.0.0.1";
                  const cAt = logRow.created_at || new Date().toISOString().replace("T", " ").slice(0, 19);
                  const computedHash = computeAuditEntryHash({
                    prevHash: runningPrevHash,
                    adminId: logRow.admin_id,
                    subAdminId: logRow.sub_admin_id,
                    action: logRow.action,
                    affectedRecord: logRow.affected_record ?? "",
                    details: logRow.details ?? "",
                    ipAddress: ipAddr,
                    createdAt: cAt,
                  });
                  await runAsync(
                    "UPDATE activity_logs SET ip_address = ?, created_at = ?, prev_hash = ?, entry_hash = ? WHERE log_id = ?",
                    [ipAddr, cAt, runningPrevHash, computedHash, logRow.log_id],
                  );
                  runningPrevHash = computedHash;
                }
                await runAsync("COMMIT");
              } catch (chainErr) {
                await runAsync("ROLLBACK");
                throw chainErr;
              }
            }

            // Enforce SQLite-level immutability on cryptographic audit chain fields
            await runAsync("DROP TRIGGER IF EXISTS prevent_activity_log_update");
            await runAsync(`
          CREATE TRIGGER IF NOT EXISTS prevent_activity_log_update
          BEFORE UPDATE ON activity_logs
          FOR EACH ROW
          WHEN OLD.entry_hash IS NOT NULL AND (
            OLD.log_id IS NOT NEW.log_id OR
            OLD.admin_id IS NOT NEW.admin_id OR
            OLD.sub_admin_id IS NOT NEW.sub_admin_id OR
            OLD.action IS NOT NEW.action OR
            OLD.affected_record IS NOT NEW.affected_record OR
            OLD.details IS NOT NEW.details OR
            OLD.ip_address IS NOT NEW.ip_address OR
            OLD.created_at IS NOT NEW.created_at OR
            OLD.prev_hash IS NOT NEW.prev_hash OR
            OLD.entry_hash IS NOT NEW.entry_hash
          )
          BEGIN
            SELECT RAISE(ABORT, 'Security Violation: Activity audit logs are cryptographically hash-chained and immutable.');
          END;
        `);

            await runAsync("DROP TRIGGER IF EXISTS prevent_activity_log_delete");
            await runAsync(`
          CREATE TRIGGER IF NOT EXISTS prevent_activity_log_delete
          BEFORE DELETE ON activity_logs
          FOR EACH ROW
          BEGIN
            SELECT RAISE(ABORT, 'Security Violation: Activity audit logs are immutable and cannot be deleted.');
          END;
        `);
            await alterSubAdminIfMissing("verified_by", "TEXT");
            await alterSubAdminIfMissing("date_verified", "TEXT");
            await alterSubAdminIfMissing("signature_data", "TEXT");
            await alterSubAdminIfMissing("designation", "TEXT DEFAULT 'Registered Guidance Counselor (RGC)'");
            await alterSubAdminIfMissing("prc_license_no", "TEXT");
            await alterSubAdminIfMissing("prc_validity_date", "TEXT");
            await alterSubAdminIfMissing("office_hours", "TEXT DEFAULT 'Mon-Fri 1:00 PM - 4:00 PM'");
            await alterSubAdminIfMissing("office_venue", "TEXT DEFAULT 'Guidance Office'");

            const sessionColumnsForAlter = await allAsync("PRAGMA table_info(auth_sessions)");
            const sessionNamesForAlter = sessionColumnsForAlter.map((col) => col.name);
            if (!sessionNamesForAlter.includes("ip_address")) {
              await runAsync("ALTER TABLE auth_sessions ADD COLUMN ip_address TEXT");
            }
            if (!sessionNamesForAlter.includes("user_agent")) {
              await runAsync("ALTER TABLE auth_sessions ADD COLUMN user_agent TEXT");
            }

            const violationColumns = await allAsync("PRAGMA table_info(violations)");
            const violationNames = violationColumns.map((col) => col.name);

            if (violationNames.includes("studentName") && !violationNames.includes("full_name")) {
              await runAsync("ALTER TABLE violations RENAME COLUMN studentName TO full_name");
            }
            if (violationNames.includes("studentNumber") && !violationNames.includes("student_number")) {
              await runAsync("ALTER TABLE violations RENAME COLUMN studentNumber TO student_number");
            }

            // Ensure violations has a student_id column to reference students
            const refreshedViolationColumns = await allAsync("PRAGMA table_info(violations)");
            const refreshedNames = refreshedViolationColumns.map((col) => col.name);
            if (!refreshedNames.includes("student_id")) {
              await runAsync("ALTER TABLE violations ADD COLUMN student_id INTEGER");
              // Backfill student_id from students table when student_number matches
              await runAsync(`
            UPDATE violations
            SET student_id = (
              SELECT student_id FROM students WHERE students.student_number = violations.student_number LIMIT 1
            )
            WHERE violations.student_number IS NOT NULL
          `);
            }

            // Ensure requested columns exist on violations table
            const alterViolationsIfMissing = async (column, type) => {
              if (!refreshedNames.includes(column)) {
                await runAsync(`ALTER TABLE violations ADD COLUMN ${column} ${type}`);
              }
            };

            await alterViolationsIfMissing("student_number", "TEXT");
            await alterViolationsIfMissing("specific_violation", "TEXT");
            await alterViolationsIfMissing("sanction", "TEXT");
            await alterViolationsIfMissing("complaint_id", "INTEGER");

            // Older databases were created with violations.student_id NOT NULL.
            // Unresolved respondents do not have a student row until investigation.
            const studentIdColumn = (await allAsync("PRAGMA table_info(violations)"))
              .find((column) => column.name === "student_id");
            if (studentIdColumn?.notnull) {
              await runAsync("PRAGMA foreign_keys = OFF");
              await runAsync(`
            CREATE TABLE violations_nullable (
              violation_id INTEGER PRIMARY KEY AUTOINCREMENT,
              student_id INTEGER,
              complaint_id INTEGER,
              full_name TEXT,
              student_number TEXT,
              gender TEXT,
              year_level TEXT,
              section TEXT,
              department TEXT,
              contactNo TEXT,
              violation_type TEXT NOT NULL,
              specific_violation TEXT,
              sanction TEXT,
              status TEXT DEFAULT 'Pending',
              school_year TEXT,
              date_of_incident TEXT,
              date_resolved TEXT,
              created_at TEXT DEFAULT CURRENT_TIMESTAMP,
              FOREIGN KEY (student_id) REFERENCES students(student_id),
              FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id)
            )
          `);
              const nullableHasSchoolYear = await allAsync("PRAGMA table_info(violations)").then((cols) =>
                cols.some((c) => c.name === "school_year"),
              );
              await runAsync(`
            INSERT INTO violations_nullable (
              violation_id, student_id, complaint_id, full_name, student_number,
              gender, year_level, section, department, contactNo, violation_type,
              specific_violation, sanction, status, school_year,
              date_of_incident, date_resolved, created_at
            )
            SELECT violation_id, student_id, complaint_id, full_name, student_number,
              gender, year_level, section, department, contactNo, violation_type,
              specific_violation, sanction, status, ${nullableHasSchoolYear ? "school_year" : "NULL"},
              date_of_incident, date_resolved, created_at
            FROM violations
          `);
              await runAsync("DROP TABLE violations");
              await runAsync("ALTER TABLE violations_nullable RENAME TO violations");
              await runAsync("PRAGMA foreign_keys = ON");
            }

            // Add school_year tagging to operational incident tables for multi-year archive isolation.
            for (const tableName of ["violations", "complaints", "investigations", "student_resolutions"]) {
              const tableCols = await allAsync(`PRAGMA table_info(${tableName})`);
              if (tableCols.length > 0 && !tableCols.some((c) => c.name === "school_year")) {
                await runAsync(`ALTER TABLE ${tableName} ADD COLUMN school_year TEXT`);
              }
            }
            const activeYearSettingRow = await getAsync(
              "SELECT setting_value FROM app_settings WHERE setting_key = 'active_school_year'",
            );
            const initialActiveSchoolYear =
              String(activeYearSettingRow?.setting_value || "").trim() || "2026-2027";
            for (const tableName of ["violations", "complaints", "investigations", "student_resolutions"]) {
              await runAsync(
                `UPDATE ${tableName}
             SET school_year = ?
             WHERE NULLIF(TRIM(COALESCE(school_year, '')), '') IS NULL`,
                [initialActiveSchoolYear],
              );
            }

            // Add enrollment_status and SHS strand to students
            const studentColsForRollover = await allAsync("PRAGMA table_info(students)");
            if (studentColsForRollover.length > 0 && !studentColsForRollover.some((c) => c.name === "enrollment_status")) {
              await runAsync("ALTER TABLE students ADD COLUMN enrollment_status TEXT DEFAULT 'Active'");
            }
            if (studentColsForRollover.length > 0 && !studentColsForRollover.some((c) => c.name === "strand")) {
              await runAsync("ALTER TABLE students ADD COLUMN strand TEXT");
            }
            await runAsync(
              "UPDATE students SET enrollment_status = 'Active' WHERE NULLIF(TRIM(COALESCE(enrollment_status, '')), '') IS NULL",
            );
            const shsRowsForStrand = await allAsync(
              "SELECT student_id, section, strand FROM students WHERE lower(trim(COALESCE(department, ''))) LIKE '%senior%' AND NULLIF(TRIM(COALESCE(strand, '')), '') IS NULL",
            );
            for (const r of shsRowsForStrand) {
              const inferred = normalizeShsStrandValue("", r.section);
              if (inferred) {
                await runAsync("UPDATE students SET strand = ? WHERE student_id = ?", [inferred, r.student_id]);
              }
            }

            // Add Philippine DepEd/CHED due-process, guardian notice, impartiality & appeal columns to investigations.
            const invDueProcessColumns = [
              ["guardian_notified", "INTEGER DEFAULT 0"],
              ["guardian_notified_date", "TEXT"],
              ["guardian_name", "TEXT"],
              ["guardian_contact", "TEXT"],
              ["written_notice_issued", "INTEGER DEFAULT 0"],
              ["written_notice_issued_at", "TEXT"],
              ["hearing_schedule_json", "TEXT"],
              ["statutory_framework", "TEXT"],
              ["investigating_officer", "TEXT"],
              ["approving_authority", "TEXT"],
              ["appeal_status", "TEXT DEFAULT 'None'"],
              ["appeal_filed_at", "TEXT"],
              ["appeal_body", "TEXT"],
              ["appeal_notes", "TEXT"],
              ["appeal_decision_date", "TEXT"],
            ];
            const existingInvCols = await allAsync("PRAGMA table_info(investigations)");
            const existingInvColSet = new Set(existingInvCols.map((c) => c.name));
            for (const [colName, colDef] of invDueProcessColumns) {
              if (existingInvCols.length > 0 && !existingInvColSet.has(colName)) {
                await runAsync(`ALTER TABLE investigations ADD COLUMN ${colName} ${colDef}`);
              }
            }

            await runAsync(createGuidanceCalendarEventsTableSql);
            await runAsync(
              "CREATE INDEX IF NOT EXISTS idx_calendar_events_date_sy ON guidance_calendar_events(event_date, school_year)",
            );

            await runAsync(`
          CREATE TABLE IF NOT EXISTS document_verifications (
            verification_id INTEGER PRIMARY KEY AUTOINCREMENT,
            watermark_id TEXT NOT NULL UNIQUE,
            document_ref TEXT,
            doc_type TEXT NOT NULL,
            department TEXT,
            digest_prefix TEXT NOT NULL,
            subject_name TEXT,
            issued_by TEXT,
            issued_at TEXT NOT NULL
          )
        `);
            await runAsync("CREATE INDEX IF NOT EXISTS idx_doc_verifications_ref ON document_verifications(document_ref)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_doc_verifications_issued ON document_verifications(issued_at DESC)");

            // Keep student lookups, session checks, and violation queries fast as tables grow.
            await runAsync("CREATE INDEX IF NOT EXISTS idx_students_enrollment_status ON students(enrollment_status)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_violations_student_id ON violations(student_id)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_violations_student_number ON violations(student_number)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_violations_lower_num ON violations(LOWER(TRIM(student_number)))");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_students_department_name ON students(department, full_name)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_students_student_number ON students(student_number)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_students_lower_num ON students(LOWER(TRIM(student_number)))");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_students_full_name_nocase ON students(full_name COLLATE NOCASE)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_students_created_desc ON students(created_at DESC, student_id DESC)");
            await runAsync("DROP INDEX IF EXISTS idx_students_norm_dept_status");
            await runAsync("DROP INDEX IF EXISTS idx_students_norm_status_name");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_students_lower_coalesce_num ON students(LOWER(TRIM(COALESCE(student_number, ''))))");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_violations_dept_status ON violations(department, status)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_violations_status ON violations(status)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_violations_sy_status ON violations(school_year, status)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_violations_complaint_id ON violations(complaint_id)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_complaints_student_id ON complaints(student_id)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_complaints_dept ON complaints(complainant_department)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_complaints_sy_dept ON complaints(school_year, complainant_department)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_complaint_victims_cid ON complaint_victims(complaint_id)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_complaint_victim_details_cid ON complaint_victim_details(complaint_id)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_complaint_victim_details_sid ON complaint_victim_details(student_id)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_complaint_witnesses_cid ON complaint_witnesses(complaint_id)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_complaint_witnesses_sid ON complaint_witnesses(student_id)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_investigations_complaint_id ON investigations(complaint_id)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_investigations_student_id ON investigations(student_id)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_investigations_status ON investigations(current_status)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_investigations_cid_status ON investigations(complaint_id, current_status)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_violations_school_year ON violations(school_year)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_complaints_school_year ON complaints(school_year)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_investigations_school_year ON investigations(school_year)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_student_resolutions_school_year ON student_resolutions(school_year)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON activity_logs(created_at DESC)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions(expires_at)");
            await runAsync(`
              CREATE INDEX IF NOT EXISTS idx_students_active_created_desc
              ON students(created_at DESC, student_id DESC)
              WHERE UPPER(COALESCE(student_number, '')) NOT LIKE 'OFFICER-%'
                AND NULLIF(TRIM(COALESCE(full_name, '')), '') IS NOT NULL
                AND LOWER(COALESCE(NULLIF(TRIM(enrollment_status), ''), 'active')) = 'active'
            `);
            await runAsync(`
              CREATE INDEX IF NOT EXISTS idx_students_active_dept_created_desc
              ON students(LOWER(TRIM(COALESCE(department, ''))), created_at DESC, student_id DESC)
              WHERE UPPER(COALESCE(student_number, '')) NOT LIKE 'OFFICER-%'
                AND NULLIF(TRIM(COALESCE(full_name, '')), '') IS NOT NULL
                AND LOWER(COALESCE(NULLIF(TRIM(enrollment_status), ''), 'active')) = 'active'
            `);
            await runAsync(`
              CREATE INDEX IF NOT EXISTS idx_students_active_name_nocase
              ON students(full_name COLLATE NOCASE, student_id DESC)
              WHERE UPPER(COALESCE(student_number, '')) NOT LIKE 'OFFICER-%'
                AND NULLIF(TRIM(COALESCE(full_name, '')), '') IS NOT NULL
                AND LOWER(COALESCE(NULLIF(TRIM(enrollment_status), ''), 'active')) = 'active'
            `);
            await runAsync(`
              CREATE INDEX IF NOT EXISTS idx_students_active_dept_name_nocase
              ON students(LOWER(TRIM(COALESCE(department, ''))), full_name COLLATE NOCASE, student_id DESC)
              WHERE UPPER(COALESCE(student_number, '')) NOT LIKE 'OFFICER-%'
                AND NULLIF(TRIM(COALESCE(full_name, '')), '') IS NOT NULL
                AND LOWER(COALESCE(NULLIF(TRIM(enrollment_status), ''), 'active')) = 'active'
            `);
            await runAsync("CREATE INDEX IF NOT EXISTS idx_complaints_lower_coalesce_num ON complaints(LOWER(TRIM(COALESCE(complainant_student_number, ''))))");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_violations_lower_coalesce_num ON violations(LOWER(TRIM(COALESCE(student_number, ''))))");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_complaint_victims_sid ON complaint_victims(student_id)");
            await runAsync("CREATE INDEX IF NOT EXISTS idx_assigned_officers_sid ON assigned_officers(student_id)");

            try {
              const existingFts = await getAsync("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'students_fts'");
              await runAsync(`
                CREATE VIRTUAL TABLE IF NOT EXISTS students_fts USING fts5(
                  full_name, student_number, section, year_level, department, strand,
                  content='students', content_rowid='student_id', tokenize='trigram'
                )
              `);
              await runAsync(`
                CREATE TRIGGER IF NOT EXISTS students_fts_ai AFTER INSERT ON students BEGIN
                  INSERT INTO students_fts(rowid, full_name, student_number, section, year_level, department, strand)
                  VALUES (new.student_id, new.full_name, new.student_number, new.section, new.year_level, new.department, new.strand);
                END
              `);
              await runAsync(`
                CREATE TRIGGER IF NOT EXISTS students_fts_ad AFTER DELETE ON students BEGIN
                  INSERT INTO students_fts(students_fts, rowid, full_name, student_number, section, year_level, department, strand)
                  VALUES('delete', old.student_id, old.full_name, old.student_number, old.section, old.year_level, old.department, old.strand);
                END
              `);
              await runAsync(`
                CREATE TRIGGER IF NOT EXISTS students_fts_au AFTER UPDATE OF full_name, student_number, section, year_level, department, strand ON students BEGIN
                  INSERT INTO students_fts(students_fts, rowid, full_name, student_number, section, year_level, department, strand)
                  VALUES('delete', old.student_id, old.full_name, old.student_number, old.section, old.year_level, old.department, old.strand);
                  INSERT INTO students_fts(rowid, full_name, student_number, section, year_level, department, strand)
                  VALUES (new.student_id, new.full_name, new.student_number, new.section, new.year_level, new.department, new.strand);
                END
              `);
              if (!existingFts) {
                await runAsync("INSERT INTO students_fts(students_fts) VALUES('rebuild')");
              }
              hasStudentsFts = true;
            } catch (ftsErr) {
              hasStudentsFts = false;
              console.warn("Optional FTS5 student search index unavailable, falling back to LIKE:", ftsErr);
            }
            hasLegacyStudentDeptAliases = Boolean(
              await getAsync(
                "SELECT 1 FROM students WHERE LOWER(TRIM(COALESCE(department, ''))) NOT IN ('elementary', 'junior high school', 'senior high school', 'college', '') LIMIT 1",
              ),
            );

            // Apply SQLite engine performance optimizations (WAL, RAM cache, memory-mapped I/O)
            try {
              await runAsync("PRAGMA journal_mode = WAL");
              await runAsync("PRAGMA synchronous = NORMAL");
              await runAsync("PRAGMA temp_store = MEMORY");
              await runAsync("PRAGMA cache_size = -32000");
              await runAsync("PRAGMA mmap_size = 67108864");
            } catch (pragmaErr) {
              console.warn("Could not apply optional SQLite performance PRAGMAs:", pragmaErr);
            }

            // Backfill existing violations.student_number from students when student_id is present
            try {
              const studentNumberBackfill = await runAsync(`
            UPDATE violations
            SET student_number = (
              SELECT student_number FROM students WHERE students.student_id = violations.student_id LIMIT 1
            )
            WHERE (student_number IS NULL OR student_number = '') AND student_id IS NOT NULL
          `);

              if (studentNumberBackfill.changes) {
                console.log(`Backfilled ${studentNumberBackfill.changes} student numbers`);
              }
            } catch (e) {
              console.warn('Backfill of violations columns failed', e);
            }

            await runAsync(`
          CREATE UNIQUE INDEX IF NOT EXISTS idx_manual_department_case_once
          ON violations (
            lower(trim(student_number)),
            lower(trim(department)),
            lower(trim(violation_type)),
            lower(trim(COALESCE(specific_violation, ''))),
            date(date_of_incident)
          )
          WHERE complaint_id IS NULL
            AND student_number IS NOT NULL
            AND trim(student_number) <> ''
            AND date(date_of_incident) IS NOT NULL
            AND lower(trim(department)) IN ('senior high school', 'college')
        `);

            await runAsync(`
          CREATE TABLE IF NOT EXISTS student_infraction_acknowledgments (
            acknowledgment_id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_identifier TEXT UNIQUE NOT NULL,
            acknowledged_infraction_count INTEGER NOT NULL DEFAULT 0,
            acknowledged_at TEXT DEFAULT CURRENT_TIMESTAMP,
            acknowledged_by TEXT
          )
        `);

            await seedHandbookDatabaseTables();
            await migrateDepEdStudentNumbersToLrn();
            await canonicalizeStoredDepartmentNames();

            // Keep violation statuses and finished investigations aligned so resolved/closed
            // investigations always reflect accurately on each student's profile and KPIs.
            await runAsync(`
          UPDATE violations
          SET status = 'Resolved',
              date_resolved = COALESCE(
                NULLIF(TRIM(date_resolved), ''),
                (
                  SELECT COALESCE(NULLIF(TRIM(i.date_resolved), ''), i.date_filed, CURRENT_TIMESTAMP)
                  FROM investigations i
                  WHERE i.complaint_id = violations.complaint_id
                  ORDER BY i.investigation_id DESC
                  LIMIT 1
                )
              ),
              sanction = COALESCE(
                NULLIF(TRIM(sanction), ''),
                (
                  SELECT NULLIF(TRIM(i.recommended_action), '')
                  FROM investigations i
                  WHERE i.complaint_id = violations.complaint_id
                  ORDER BY i.investigation_id DESC
                  LIMIT 1
                )
              )
          WHERE complaint_id IS NOT NULL
            AND LOWER(TRIM(COALESCE(status, ''))) NOT IN ('resolved', 'closed', 'dismissed', 'completed')
            AND EXISTS (
              SELECT 1
              FROM investigations i
              WHERE i.investigation_id = (
                SELECT i2.investigation_id
                FROM investigations i2
                WHERE i2.complaint_id = violations.complaint_id
                ORDER BY i2.investigation_id DESC
                LIMIT 1
              )
              AND LOWER(TRIM(COALESCE(i.current_status, ''))) IN ('resolved', 'closed', 'dismissed', 'completed')
            )
        `);

            await runAsync(`
          UPDATE investigations
          SET current_status = 'Resolved',
              date_resolved = COALESCE(
                NULLIF(TRIM(date_resolved), ''),
                (
                  SELECT NULLIF(TRIM(v.date_resolved), '')
                  FROM violations v
                  WHERE v.complaint_id = investigations.complaint_id
                    AND NULLIF(TRIM(v.date_resolved), '') IS NOT NULL
                  ORDER BY v.violation_id DESC
                  LIMIT 1
                ),
                CURRENT_TIMESTAMP
              )
          WHERE complaint_id IS NOT NULL
            AND LOWER(TRIM(COALESCE(current_status, ''))) NOT IN ('resolved', 'closed', 'dismissed', 'completed')
            AND EXISTS (
              SELECT 1
              FROM violations v
              WHERE v.complaint_id = investigations.complaint_id
                AND LOWER(TRIM(COALESCE(v.status, ''))) IN ('resolved', 'closed', 'dismissed', 'completed')
            )
        `);

            // Migrate plaintext or legacy-keyed sensitive narratives & evidence/photo files to current AES-256-GCM key at rest.
            try {
              const allComplaintVaultRows = await allAsync(
                `SELECT complaint_id, complaint_details, additional_remarks
             FROM complaints
             WHERE NULLIF(TRIM(COALESCE(complaint_details, '')), '') IS NOT NULL
                OR NULLIF(TRIM(COALESCE(additional_remarks, '')), '') IS NOT NULL`,
              );
              for (const row of allComplaintVaultRows) {
                const rawDetails = String(row.complaint_details || "");
                const rawRemarks = String(row.additional_remarks || "");
                const needsDetails = Boolean(rawDetails.trim()) && !isEncryptedWithCurrentDataVaultText(rawDetails);
                const needsRemarks = Boolean(rawRemarks.trim()) && !isEncryptedWithCurrentDataVaultText(rawRemarks);
                if (!needsDetails && !needsRemarks) continue;
                await runAsync(
                  "UPDATE complaints SET complaint_details = ?, additional_remarks = ? WHERE complaint_id = ?",
                  [
                    needsDetails ? encryptVaultText(decryptVaultText(rawDetails)) : rawDetails,
                    needsRemarks ? encryptVaultText(decryptVaultText(rawRemarks)) : rawRemarks,
                    row.complaint_id,
                  ],
                );
              }

              const allInvestigationVaultRows = await allAsync(
                `SELECT investigation_id, summary_respondent, summary_complainant, summary_evidence_witness, case_note, appeal_notes
             FROM investigations`,
              );
              for (const row of allInvestigationVaultRows) {
                const cols = ["summary_respondent", "summary_complainant", "summary_evidence_witness", "case_note", "appeal_notes"];
                let changed = false;
                const nextVals = {};
                for (const col of cols) {
                  const rawVal = String(row[col] || "");
                  if (rawVal.trim() && !isEncryptedWithCurrentDataVaultText(rawVal)) {
                    nextVals[col] = encryptVaultText(decryptVaultText(rawVal));
                    changed = true;
                  } else {
                    nextVals[col] = rawVal;
                  }
                }
                if (!changed) continue;
                await runAsync(
                  `UPDATE investigations
               SET summary_respondent = ?, summary_complainant = ?, summary_evidence_witness = ?, case_note = ?, appeal_notes = ?
               WHERE investigation_id = ?`,
                  [
                    nextVals.summary_respondent,
                    nextVals.summary_complainant,
                    nextVals.summary_evidence_witness,
                    nextVals.case_note,
                    nextVals.appeal_notes,
                    row.investigation_id,
                  ],
                );
              }

              for (const dir of [EVIDENCE_STORAGE_DIR, path.join(EVIDENCE_STORAGE_DIR, "student-photos")]) {
                if (!fs.existsSync(dir)) continue;
                for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                  if (!entry.isFile() || entry.name.startsWith(".")) continue;
                  const fullFile = path.join(dir, entry.name);
                  try {
                    const raw = fs.readFileSync(fullFile);
                    if (raw.length > 0 && !isEncryptedWithCurrentDataVaultFile(raw)) {
                      const plain = decryptVaultFileBuffer(raw);
                      fs.writeFileSync(fullFile, encryptVaultFileBuffer(plain));
                    }
                  } catch (_) { }
                }
              }
            } catch (vaultMigErr) {
              console.warn("At-rest vault migration warning:", vaultMigErr?.message || vaultMigErr);
            }

            try {
              await runAsync(
                `INSERT INTO app_settings (setting_key, setting_value, updated_at)
             VALUES ('schema_migration_version', ?, CURRENT_TIMESTAMP)
             ON CONFLICT(setting_key) DO UPDATE SET
               setting_value = excluded.setting_value,
               updated_at = CURRENT_TIMESTAMP`,
                [expectedStamp],
              );
            } catch (stampErr) {
              console.warn("Could not persist schema_migration_version:", stampErr);
            }

            resolve();
          } catch (migrationError) {
            console.error("Database migration failed", migrationError);
            reject(migrationError);
          }
        });
      })
      .catch(reject);
  });

const getAcademicYear = (createdAt) => {
  if (!createdAt) {
    return "2025-2026";
  }

  const parsed = Date.parse(createdAt);
  if (Number.isNaN(parsed)) {
    return "2025-2026";
  }

  const date = new Date(parsed);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;

  return month >= 7 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
};

const getActiveSchoolYearSetting = async () => {
  const row = await getAsync(
    "SELECT setting_value FROM app_settings WHERE setting_key = 'active_school_year'",
  );
  const candidate = String(row?.setting_value || "").trim();
  return /^\d{4}-\d{4}$/.test(candidate) ? candidate : "2026-2027";
};

const resolveRequestedSchoolYear = async (req, { allowCrossYearForStudentLookup = false } = {}) => {
  const activeSchoolYear = await getActiveSchoolYearSetting();
  const rawRequested = String(req.query?.school_year || req.query?.schoolYear || "").trim();
  const lower = rawRequested.toLowerCase();
  const isSuperAdmin = req.auth?.accountType === "admin";
  const hasSpecificStudentTarget = Boolean(
    String(req.query?.student_id || req.query?.student_number || req.query?.student_key || "").trim(),
  );

  if (!isSuperAdmin) {
    if (allowCrossYearForStudentLookup && lower === "all" && hasSpecificStudentTarget) {
      return {
        activeSchoolYear,
        selectedSchoolYear: "all",
        isAllYears: true,
        isArchivedView: false,
      };
    }
    return {
      activeSchoolYear,
      selectedSchoolYear: activeSchoolYear,
      isAllYears: false,
      isArchivedView: false,
    };
  }

  if (!rawRequested || lower === "active") {
    return {
      activeSchoolYear,
      selectedSchoolYear: activeSchoolYear,
      isAllYears: false,
      isArchivedView: false,
    };
  }

  if (lower === "all") {
    return {
      activeSchoolYear,
      selectedSchoolYear: "all",
      isAllYears: true,
      isArchivedView: false,
    };
  }

  if (/^\d{4}-\d{4}$/.test(rawRequested)) {
    return {
      activeSchoolYear,
      selectedSchoolYear: rawRequested,
      isAllYears: false,
      isArchivedView: rawRequested !== activeSchoolYear,
    };
  }

  return {
    activeSchoolYear,
    selectedSchoolYear: activeSchoolYear,
    isAllYears: false,
    isArchivedView: false,
  };
};

const buildSchoolYearClause = (alias, schoolYearCtx, params) => {
  if (!schoolYearCtx || schoolYearCtx.isAllYears) return "1=1";
  const col = alias ? `${alias}.school_year` : "school_year";
  params.push(schoolYearCtx.activeSchoolYear, schoolYearCtx.selectedSchoolYear);
  return `COALESCE(NULLIF(TRIM(${col}), ''), ?) = ?`;
};

const normalizeDepartmentValue = (department) => {
  if (!department) return null;

  const normalized = department.toString().trim().toLowerCase().replace(/\s+/g, " ");
  if (
    normalized === "junior high" ||
    normalized === "junior high school" ||
    normalized === "jhs" ||
    normalized === "jhs dept" ||
    normalized === "junior high dept" ||
    normalized === "junior high department"
  ) {
    return "Junior High School";
  }

  if (
    normalized === "senior high" ||
    normalized === "senior high school" ||
    normalized === "shs" ||
    normalized === "shs dept" ||
    normalized === "senior high dept" ||
    normalized === "senior high department"
  ) {
    return "Senior High School";
  }

  if (
    normalized === "elementary" ||
    normalized === "elementary department" ||
    normalized === "elementary dept" ||
    normalized === "elem" ||
    normalized === "elem dept" ||
    normalized === "primary"
  ) {
    return "Elementary";
  }

  if (
    normalized === "college" ||
    normalized === "college department" ||
    normalized === "college dept" ||
    normalized === "tertiary" ||
    normalized === "higher education"
  ) {
    return "College";
  }

  return null;
};

const {
  isDepEdDepartment,
  isCollegeDepartment,
  isValidCollegeStudentId,
  sanitizeCollegeStudentId,
  normalizeDepEdLrnInput,
  isValidDepEdLrn,
  generateUniqueDepEdLrn,
  migrateDepEdStudentNumbersToLrn,
} = createStudentIdHelpers({
  normalizeDepartmentValue,
  runAsync,
  allAsync,
});

const normalizeShsStrandValue = (rawStrand, sectionFallback = "") => {
  const check = (val) => {
    const clean = String(val || "").trim().toUpperCase().replace(/[^A-Z0-9\s-]/g, " ");
    if (!clean) return "";
    if (/\bSTEM\b/.test(clean) || clean.startsWith("STEM")) return "STEM";
    if (/\bABM\b/.test(clean) || clean.startsWith("ABM")) return "ABM";
    if (/\bICT\b/.test(clean) || clean.startsWith("ICT") || clean.includes("TECH")) return "ICT";
    if (/\bH\.?E\.?\b/.test(clean) || clean === "HE" || clean.startsWith("HE-") || clean.startsWith("HE ") || clean.includes("HOME ECON")) return "HE";
    return "";
  };
  return check(rawStrand) || check(sectionFallback) || "";
};

const getDepartmentFilterValues = (department) => {
  const normalized = normalizeDepartmentValue(department);
  if (!normalized) return [];

  const aliases = [normalized];
  if (normalized === "Elementary") {
    aliases.push("Elementary Department", "Elementary Dept", "Elem", "Elem Dept", "Primary");
  }
  if (normalized === "Junior High School") {
    aliases.push("Junior High", "JHS", "JHS Dept", "Junior High Dept", "Junior High Department");
  }
  if (normalized === "Senior High School") {
    aliases.push("Senior High", "SHS", "SHS Dept", "Senior High Dept", "Senior High Department");
  }
  if (normalized === "College") {
    aliases.push("College Department", "College Dept", "Tertiary", "Higher Education");
  }

  return [...new Set(aliases)];
};

const getLowerDepartmentFilterValues = (department) =>
  getDepartmentFilterValues(department).map((d) => d.trim().toLowerCase());

const getStudentDeptFilterValues = (department) => {
  const normalized = normalizeDepartmentValue(department);
  if (!normalized) return [];
  return hasLegacyStudentDeptAliases
    ? getLowerDepartmentFilterValues(normalized)
    : [normalized.trim().toLowerCase()];
};

const resolveNotificationDepartmentScope = (req) => {
  if (req.auth?.accountType === "sub_admin") {
    const authDept = normalizeDepartmentValue(req.auth.department);
    if (!authDept) {
      return {
        error: "Your sub-admin account does not have a valid department assignment.",
        status: 403,
      };
    }
    return {
      isSubAdmin: true,
      normalizedDepartment: authDept,
      departmentFilterValues: getLowerDepartmentFilterValues(authDept),
    };
  }
  const requestedDept = normalizeDepartmentValue(req.query?.department?.toString());
  return {
    isSubAdmin: false,
    normalizedDepartment: requestedDept,
    departmentFilterValues: requestedDept ? getLowerDepartmentFilterValues(requestedDept) : [],
  };
};

// Strict hierarchical incident ownership for notification scoping:
// Respondent department(s) -> Victim department(s) -> Complainant department.
const buildIndexedStudentJoinSql = (
  violationAlias = "v",
  idAlias = "s_id",
  numAlias = "s_num",
  requireNullStudentIdForNum = false,
) => {
  const numGuard = requireNullStudentIdForNum
    ? `${violationAlias}.student_id IS NULL`
    : `${idAlias}.student_id IS NULL`;
  return `LEFT JOIN students ${idAlias} ON ${idAlias}.student_id = ${violationAlias}.student_id
       LEFT JOIN students ${numAlias} ON ${numGuard}
         AND NULLIF(TRIM(${violationAlias}.student_number), '') IS NOT NULL
         AND LOWER(TRIM(${numAlias}.student_number)) = LOWER(TRIM(${violationAlias}.student_number))`;
};

const buildIncidentNotificationDepartmentPredicate = (
  lowerDeptValues,
  params,
  complaintAlias = "c",
  complainantStudentAlias = "s",
) => {
  const placeholders = lowerDeptValues.map(() => "?").join(", ");
  params.push(...lowerDeptValues, ...lowerDeptValues, ...lowerDeptValues, ...lowerDeptValues);
  return `(
    EXISTS (
      SELECT 1 FROM violations v_cmp
      ${buildIndexedStudentJoinSql("v_cmp", "s_cmp_id", "s_cmp_num", true)}
      WHERE v_cmp.complaint_id = ${complaintAlias}.complaint_id
        AND LOWER(TRIM(COALESCE(NULLIF(TRIM(s_cmp_id.department), ''), NULLIF(TRIM(s_cmp_num.department), ''), NULLIF(TRIM(v_cmp.department), ''), ''))) IN (${placeholders})
    )
    OR (
      NOT EXISTS (
        SELECT 1 FROM violations v_any
        ${buildIndexedStudentJoinSql("v_any", "s_any_id", "s_any_num", true)}
        WHERE v_any.complaint_id = ${complaintAlias}.complaint_id
          AND NULLIF(TRIM(COALESCE(NULLIF(TRIM(s_any_id.department), ''), NULLIF(TRIM(s_any_num.department), ''), NULLIF(TRIM(v_any.department), ''), '')), '') IS NOT NULL
      )
      AND (
        CASE
          WHEN EXISTS (
            SELECT 1 FROM complaint_victims cv_any
            JOIN students sv_any ON sv_any.student_id = cv_any.student_id
            WHERE cv_any.complaint_id = ${complaintAlias}.complaint_id
              AND NULLIF(TRIM(COALESCE(sv_any.department, '')), '') IS NOT NULL
          ) OR EXISTS (
            SELECT 1 FROM complaint_victim_details cvd_any
            LEFT JOIN students svd_any ON svd_any.student_id = cvd_any.student_id
            WHERE cvd_any.complaint_id = ${complaintAlias}.complaint_id
              AND NULLIF(TRIM(COALESCE(NULLIF(TRIM(svd_any.department), ''), cvd_any.department, '')), '') IS NOT NULL
          )
          THEN (
            EXISTS (
              SELECT 1 FROM complaint_victims cv_cmp
              JOIN students sv_cmp ON sv_cmp.student_id = cv_cmp.student_id
              WHERE cv_cmp.complaint_id = ${complaintAlias}.complaint_id
                AND LOWER(TRIM(COALESCE(sv_cmp.department, ''))) IN (${placeholders})
            )
            OR EXISTS (
              SELECT 1 FROM complaint_victim_details cvd_cmp
              LEFT JOIN students svd_cmp ON svd_cmp.student_id = cvd_cmp.student_id
              WHERE cvd_cmp.complaint_id = ${complaintAlias}.complaint_id
                AND LOWER(TRIM(COALESCE(NULLIF(TRIM(svd_cmp.department), ''), cvd_cmp.department, ''))) IN (${placeholders})
            )
          )
          ELSE LOWER(TRIM(COALESCE(NULLIF(TRIM(${complainantStudentAlias}.department), ''), ${complaintAlias}.complainant_department, ''))) IN (${placeholders})
        END
      )
    )
  )`;
};

const buildComplaintDepartmentPredicate = (
  lowerDeptValues,
  params,
  complaintAlias = "c",
  complainantStudentAlias = "s",
) => {
  const placeholders = lowerDeptValues.map(() => "?").join(", ");
  params.push(...lowerDeptValues, ...lowerDeptValues, ...lowerDeptValues, ...lowerDeptValues);
  return `(
    LOWER(TRIM(COALESCE(NULLIF(TRIM(${complainantStudentAlias}.department), ''), ${complaintAlias}.complainant_department, ''))) IN (${placeholders})
    OR EXISTS (
      SELECT 1 FROM violations v_cmp
      ${buildIndexedStudentJoinSql("v_cmp", "s_cmp_id", "s_cmp_num")}
      WHERE v_cmp.complaint_id = ${complaintAlias}.complaint_id
        AND LOWER(TRIM(COALESCE(NULLIF(TRIM(v_cmp.department), ''), s_cmp_id.department, s_cmp_num.department, ''))) IN (${placeholders})
    )
    OR EXISTS (
      SELECT 1 FROM complaint_victims cv_cmp
      LEFT JOIN students sv_cmp ON sv_cmp.student_id = cv_cmp.student_id
      WHERE cv_cmp.complaint_id = ${complaintAlias}.complaint_id
        AND LOWER(TRIM(COALESCE(sv_cmp.department, ''))) IN (${placeholders})
    )
    OR EXISTS (
      SELECT 1 FROM complaint_victim_details cvd_cmp
      LEFT JOIN students svd_cmp ON svd_cmp.student_id = cvd_cmp.student_id
      WHERE cvd_cmp.complaint_id = ${complaintAlias}.complaint_id
        AND LOWER(TRIM(COALESCE(NULLIF(TRIM(cvd_cmp.department), ''), svd_cmp.department, ''))) IN (${placeholders})
    )
  )`;
};

const subAdminCanAccessComplaint = async (complaintId, department) => {
  const lowerDeptValues = getLowerDepartmentFilterValues(
    normalizeDepartmentValue(department) || department,
  );
  if (!lowerDeptValues.length) return false;
  const params = [complaintId];
  const deptPredicate = buildComplaintDepartmentPredicate(lowerDeptValues, params, "c", "s");
  const match = await getAsync(
    `SELECT 1 AS allowed
     FROM complaints c
     LEFT JOIN students s ON s.student_id = c.student_id
     WHERE c.complaint_id = ? AND ${deptPredicate}
     LIMIT 1`,
    params,
  );
  return Boolean(match);
};

const canonicalizeStoredDepartmentNames = async () => {
  const targets = [
    { table: "students", column: "department" },
    { table: "violations", column: "department" },
    { table: "complaints", column: "complainant_department" },
    { table: "complaint_victim_details", column: "department" },
    { table: "complaint_witnesses", column: "department" },
    { table: "assigned_officers", column: "department" },
    { table: "sub_admin", column: "department" },
  ];
  const mappings = [
    { canonical: "Elementary", aliases: ["elementary department", "elem", "primary"] },
    { canonical: "Junior High School", aliases: ["junior high", "jhs", "junior high department"] },
    { canonical: "Senior High School", aliases: ["senior high", "shs", "senior high department"] },
    { canonical: "College", aliases: ["college department", "tertiary", "higher education"] },
  ];

  for (const { table, column } of targets) {
    for (const { canonical, aliases } of mappings) {
      const lowerTargets = [canonical.toLowerCase(), ...aliases];
      const placeholders = lowerTargets.map(() => "?").join(", ");
      await runAsync(
        `UPDATE ${table}
         SET ${column} = ?
         WHERE LOWER(TRIM(COALESCE(${column}, ''))) IN (${placeholders})
           AND COALESCE(${column}, '') != ?`,
        [canonical, ...lowerTargets, canonical],
      );
    }
  }

  // Backfill empty violation.department from the linked student's canonical department
  await runAsync(`
    UPDATE violations
    SET department = (
      SELECT NULLIF(TRIM(s.department), '')
      FROM students s
      WHERE s.student_id = violations.student_id
         OR (
           NULLIF(TRIM(COALESCE(violations.student_number, '')), '') IS NOT NULL
           AND LOWER(TRIM(COALESCE(s.student_number, ''))) = LOWER(TRIM(violations.student_number))
         )
      ORDER BY CASE WHEN s.student_id = violations.student_id THEN 0 ELSE 1 END
      LIMIT 1
    )
    WHERE NULLIF(TRIM(COALESCE(department, '')), '') IS NULL
      AND EXISTS (
        SELECT 1 FROM students s2
        WHERE (
          s2.student_id = violations.student_id
          OR (
            NULLIF(TRIM(COALESCE(violations.student_number, '')), '') IS NOT NULL
            AND LOWER(TRIM(COALESCE(s2.student_number, ''))) = LOWER(TRIM(violations.student_number))
          )
        )
        AND NULLIF(TRIM(COALESCE(s2.department, '')), '') IS NOT NULL
      )
  `);

  // Remove synthetic Anonymous Informant / confidential reporter entries from `students`
  // so anonymous sources never hold a student record or appear in department rosters.
  const syntheticAnonStudents = await allAsync(
    `SELECT student_id
     FROM students
     WHERE LOWER(TRIM(COALESCE(full_name, ''))) IN ('anonymous', 'anonymous informant', 'confidential informant')
       AND COALESCE(NULLIF(TRIM(student_number), ''), '') = ''`,
  );
  const anonStudentIds = syntheticAnonStudents
    .map((row) => Number(row.student_id))
    .filter((id) => Number.isInteger(id) && id > 0);
  if (anonStudentIds.length > 0) {
    const ph = anonStudentIds.map(() => "?").join(", ");
    await runAsync(
      `UPDATE complaints
       SET student_id = NULL,
           complainant_name = 'Anonymous Informant',
           complainant_role = 'Anonymous Informant',
           relationship = 'Anonymous Informant',
           complainant_student_number = '',
           complainant_gender = '',
           complainant_contact = '',
           complainant_email = '',
           complainant_year_level = '',
           complainant_section = '',
           complainant_department = CASE
             WHEN EXISTS (SELECT 1 FROM violations v WHERE v.complaint_id = complaints.complaint_id AND COALESCE(NULLIF(TRIM(v.department), ''), '') != '')
               OR EXISTS (SELECT 1 FROM complaint_victim_details cvd WHERE cvd.complaint_id = complaints.complaint_id AND COALESCE(NULLIF(TRIM(cvd.department), ''), '') != '')
               OR EXISTS (SELECT 1 FROM complaint_victims cv WHERE cv.complaint_id = complaints.complaint_id)
             THEN ''
             ELSE complainant_department
           END
       WHERE student_id IN (${ph})`,
      anonStudentIds,
    );
    await runAsync(`UPDATE violations SET student_id = NULL WHERE student_id IN (${ph})`, anonStudentIds);
    await runAsync(`UPDATE complaint_victim_details SET student_id = NULL WHERE student_id IN (${ph})`, anonStudentIds);
    await runAsync(`UPDATE complaint_witnesses SET student_id = NULL WHERE student_id IN (${ph})`, anonStudentIds);
    await runAsync(`DELETE FROM complaint_victims WHERE student_id IN (${ph})`, anonStudentIds);
    await runAsync(`DELETE FROM assigned_officers WHERE student_id IN (${ph})`, anonStudentIds);
    await runAsync(`DELETE FROM students WHERE student_id IN (${ph})`, anonStudentIds);
  }
};

const getGradeListForDepartment = (department) => {
  const normalized = normalizeDepartmentValue(department);
  if (!normalized) return [];

  switch (normalized) {
    case "Elementary":
      return ["Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"];
    case "Junior High School":
      return ["Grade 7", "Grade 8", "Grade 9", "Grade 10"];
    case "Senior High School":
      return ["Grade 11", "Grade 12"];
    case "College":
      return ["1st Year", "2nd Year", "3rd Year", "4th Year"];
    default:
      return [];
  }
};

const normalizeDepartmentKey = (department) => {
  if (!department) return null;
  const canonical = normalizeDepartmentValue(department);
  switch (canonical) {
    case "Elementary":
      return "elem";
    case "Junior High School":
      return "jh";
    case "Senior High School":
      return "sh";
    case "College":
      return "col";
    default:
      return null;
  }
};

const departmentGroup = (value) => {
  const canonical = normalizeDepartmentValue(value);
  if (canonical) return canonical.toLowerCase();
  return String(value || "").trim().toLowerCase();
};

app.get("/api/diagnostics/self-test", async (_req, res) => {
  const startedAt = Date.now();
  const querySingle = (sql) =>
    new Promise((resolve, reject) => {
      db.get(sql, [], (err, row) => (err ? reject(err) : resolve(row)));
    });

  const checks = [];
  const runCheck = async (name, fn) => {
    const t0 = Date.now();
    try {
      const detail = await fn();
      checks.push({ name, status: "PASS", durationMs: Date.now() - t0, detail });
    } catch (err) {
      checks.push({
        name,
        status: "FAIL",
        durationMs: Date.now() - t0,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  };

  await runCheck("SQLite Database Integrity (PRAGMA quick_check)", async () => {
    const row = await querySingle("PRAGMA quick_check");
    const result = row ? Object.values(row)[0] : "unknown";
    if (result !== "ok") throw new Error(`Integrity check returned: ${result}`);
    const sizeBytes = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
    return `OK (${(sizeBytes / (1024 * 1024)).toFixed(2)} MB at ${DB_PATH})`;
  });

  const coreTables = [
    "admin",
    "sub_admin",
    "students",
    "violations",
    "complaints",
    "investigations",
    "activity_logs",
    "academic_settings",
    "app_settings",
  ];

  for (const table of coreTables) {
    await runCheck(`Table '${table}' Read & Schema Check`, async () => {
      const row = await querySingle(`SELECT COUNT(*) AS count FROM ${table}`);
      return `${row?.count ?? 0} row(s)`;
    });
  }

  await runCheck("Violations + Latest Investigation Status Join Query", async () => {
    const row = await querySingle(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN LOWER(COALESCE(NULLIF(TRIM(v.status), ''), 'active')) = 'resolved' THEN 1 ELSE 0 END) AS resolvedCount
      FROM violations v
    `);
    return `${row?.total ?? 0} total (${row?.resolvedCount ?? 0} resolved)`;
  });

  await runCheck("Evidence Storage Directory Writable", async () => {
    if (!fs.existsSync(EVIDENCE_STORAGE_DIR)) {
      fs.mkdirSync(EVIDENCE_STORAGE_DIR, { recursive: true });
    }
    fs.accessSync(EVIDENCE_STORAGE_DIR, fs.constants.R_OK | fs.constants.W_OK);
    return EVIDENCE_STORAGE_DIR;
  });

  const resolvedDistDir = process.env.SVMS_DIST_DIR
    ? path.resolve(process.env.SVMS_DIST_DIR)
    : path.join(__dirname, "dist");

  await runCheck("Production Frontend Bundle (dist/index.html)", async () => {
    const indexHtml = path.join(resolvedDistDir, "index.html");
    if (!fs.existsSync(indexHtml)) {
      throw new Error(`Missing ${indexHtml} — run 'npm run build' first.`);
    }
    return indexHtml;
  });

  await runCheck("Cryptographic Audit Log SHA-256 Chain & Immutability Triggers", async () => {
    const allLogs = await allAsync(
      "SELECT log_id, admin_id, sub_admin_id, action, affected_record, details, COALESCE(ip_address, '127.0.0.1') AS ip_address, created_at, prev_hash, entry_hash FROM activity_logs ORDER BY log_id ASC",
    );
    let expectedPrev = "GENESIS";
    for (const row of allLogs) {
      if (row.prev_hash !== expectedPrev) {
        throw new Error(`Broken prev_hash at log_id #${row.log_id}`);
      }
      const recomputed = computeAuditEntryHash({
        prevHash: row.prev_hash,
        adminId: row.admin_id,
        subAdminId: row.sub_admin_id,
        action: row.action,
        affectedRecord: row.affected_record ?? "",
        details: row.details ?? "",
        ipAddress: row.ip_address || "127.0.0.1",
        createdAt: row.created_at || "",
      });
      if (recomputed !== row.entry_hash) {
        throw new Error(`Tampered entry_hash at log_id #${row.log_id}`);
      }
      expectedPrev = row.entry_hash;
    }
    const triggers = await allAsync(
      "SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'activity_logs' AND name IN ('prevent_activity_log_update', 'prevent_activity_log_delete')",
    );
    if (triggers.length !== 2) {
      throw new Error("SQLite immutability triggers missing on activity_logs");
    }
    return `Verified ${allLogs.length} chained row(s) + 2 SQLite immutability triggers`;
  });

  await runCheck("TOTP Secret Encryption At-Rest (AES-256-GCM) & Anti-Replay Columns", async () => {
    const admins = await allAsync("SELECT id, totp_secret, last_totp_step FROM admin WHERE totp_secret IS NOT NULL AND TRIM(totp_secret) != ''");
    const subAdmins = await allAsync("SELECT id, totp_secret, last_totp_step FROM sub_admin WHERE totp_secret IS NOT NULL AND TRIM(totp_secret) != ''");
    for (const row of [...admins, ...subAdmins]) {
      if (!String(row.totp_secret).startsWith("enc:v1:")) {
        throw new Error(`Unencrypted totp_secret found on account #${row.id}`);
      }
      const decrypted = decryptTotpSecret(row.totp_secret);
      if (!decrypted) {
        throw new Error(`Failed to decrypt AES-256-GCM totp_secret on account #${row.id}`);
      }
    }
    return `${admins.length + subAdmins.length} TOTP secret(s) encrypted with AES-256-GCM`;
  });

  const failedCount = checks.filter((c) => c.status === "FAIL").length;
  res.status(failedCount === 0 ? 200 : 500).json({
    ok: failedCount === 0,
    timestamp: new Date().toISOString(),
    totalChecks: checks.length,
    passedChecks: checks.length - failedCount,
    failedChecks: failedCount,
    totalDurationMs: Date.now() - startedAt,
    environment: {
      nodeVersion: process.version,
      platform: `${process.platform} (${process.arch})`,
      pid: process.pid,
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssMb: Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1)),
      dbPath: DB_PATH,
      evidenceDir: EVIDENCE_STORAGE_DIR,
      distDir: resolvedDistDir,
      lanIp: getLocalLanIp(),
    },
    checks,
  });
});

const publicAuthPaths = new Set([
  "/auth/bootstrap-status",
  "/auth/bootstrap/start",
  "/auth/bootstrap",
  "/auth/enroll",
  "/auth/recover",
  "/auth/password-recover",
  "/auth/recovery/complete",
  "/login",
  "/login/rate-status",
  "/login/verify-2fa",
]);

const isLanP2pAllowedRoute = (req) => {
  const p = String(req.path || "");
  if (p === "/health" || p === "/diagnostics/self-test") return true;
  if (
    p.startsWith("/evidence-transfer/session/") ||
    p === "/evidence-transfer/upload" ||
    p.startsWith("/qr-upload/") ||
    p.startsWith("/public/")
  ) {
    return true;
  }
  return false;
};

const hasValidInternalControlToken = (req) => {
  const configuredToken = String(process.env.SVMS_INTERNAL_CONTROL_TOKEN || "");
  if (!configuredToken || !isLoopbackAddress(req)) return false;
  const presented = String(req.headers["x-svms-internal-token"] || "");
  if (presented.length !== configuredToken.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(presented), Buffer.from(configuredToken));
  } catch {
    return false;
  }
};

const enforceLoopbackForAdminRoutes = async (req, res, next) => {
  if (process.env.SVMS_ALLOW_LAN_ADMIN === "true" || isLoopbackAddress(req) || isLanP2pAllowedRoute(req)) {
    return next();
  }
  const clientIp = getClientIp(req);
  try {
    await insertActivityLog(
      null,
      "security",
      `NetworkIsolation:${req.method} ${req.originalUrl}`,
      `Blocked non-loopback LAN access attempt from ${clientIp} to restricted administrative/database route`,
      clientIp,
    );
  } catch (logErr) {
    console.error("Could not log blocked LAN request:", logErr);
  }
  return res.status(403).json({
    error: "Access denied: Administrative, authentication, and student database endpoints are restricted to the local workstation (loopback only). External LAN clients may only access QR evidence upload routes.",
  });
};

app.use("/api", enforceLoopbackForAdminRoutes);

app.use("/api", async (req, res, next) => {
  if (publicAuthPaths.has(req.path)) return next();
  if (req.path === "/internal/checkpoint-wal" && hasValidInternalControlToken(req)) return next();
  if (req.path.startsWith("/evidence-transfer/")) return next();
  // Allow public/informant portal to read active handbook offense categories and violation types (loopback only)
  if (
    req.method === "GET" &&
    (req.path === "/handbook/simple"
      || req.path === "/handbook/offenses"
      || req.path === "/violation-types"
      || req.path.startsWith("/assets/pdf-font/"))
  ) {
    return next();
  }
  // Allow public/informant incident reporting without requiring a session cookie
  if (req.method === "POST" && req.path === "/complaints") {
    const token = parseCookie(req.headers.cookie, "svms_session");
    if (!token) {
      req.auth = { accountType: "public", username: "Public Informant" };
      return next();
    }
  }
  try {
    const token = parseCookie(req.headers.cookie, "svms_session");
    if (!token) return res.status(401).json({ error: "Authentication is required." });
    const sessionHash = crypto.createHash("sha256").update(token).digest("hex");
    const cachedEntry = sessionLookupCache.get(sessionHash);
    const curVer = getEffectiveReadVersion();
    let session = null;
    if (cachedEntry && cachedEntry.version === curVer && cachedEntry.expiresAtMs > Date.now()) {
      session = cachedEntry.session;
    } else {
      session = await getAsync(
        `SELECT s.session_hash, s.account_type, s.account_id, s.recovery_acknowledged, s.ip_address, s.user_agent, s.expires_at,
                a.username, a.email, a.department
         FROM auth_sessions s JOIN admin a ON s.account_type = 'admin' AND a.id = s.account_id AND a.is_active = 1
         WHERE s.session_hash = ? AND datetime(s.expires_at) > datetime('now')
         UNION ALL
         SELECT s.session_hash, s.account_type, s.account_id, s.recovery_acknowledged, s.ip_address, s.user_agent, s.expires_at,
                u.username, u.email, u.department
         FROM auth_sessions s JOIN sub_admin u ON s.account_type = 'sub_admin' AND u.id = s.account_id
         WHERE s.session_hash = ? AND datetime(s.expires_at) > datetime('now')
         LIMIT 1`,
        [sessionHash, sessionHash],
      );
      if (session) {
        const dbExpMs = Date.parse(session.expires_at || "") || (Date.now() + 5000);
        if (sessionLookupCache.size >= 256) sessionLookupCache.clear();
        sessionLookupCache.set(sessionHash, {
          session,
          version: getEffectiveReadVersion(),
          expiresAtMs: Math.min(dbExpMs, Date.now() + 5000),
        });
      }
    }
    if (!session) {
      res.clearCookie("svms_session", getSessionCookieOptions(req));
      return res.status(401).json({ error: "Your session has expired. Sign in again." });
    }
    if (!session.ip_address || !session.user_agent) {
      const currentIp = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket?.remoteAddress || getLocalLanIp();
      const currentUa = req.headers["user-agent"] || "";
      await runAsync(
        "UPDATE auth_sessions SET ip_address = COALESCE(ip_address, ?), user_agent = COALESCE(user_agent, ?) WHERE session_hash = ?",
        [currentIp, currentUa, sessionHash]
      );
    }
    req.auth = {
      accountType: session.account_type,
      accountId: session.account_id,
      username: session.username,
      email: session.email,
      department: session.department,
      sessionHash: session.session_hash,
      recoveryAcknowledged: session.recovery_acknowledged === 1,
    };

    if (!req.auth.recoveryAcknowledged && req.path !== "/auth/recovery/ack" && req.path !== "/logout") {
      return res.status(403).json({ error: "Save your recovery key before continuing.", recoveryAcknowledgementRequired: true });
    }

    if (req.auth?.accountType === "sub_admin") {
      const method = req.method.toUpperCase();
      const path = req.path;
      const allowedPrefixes = [
        "/logout", "/auth/recovery", "/auth/2fa", "/auth/sessions", "/profile", "/activity-logs", "/academic-period", "/students",
        "/assigned-officers", "/violations", "/complaints", "/investigations",
        "/violation-types", "/dashboard/", "/complaint-evidence", "/handbook", "/notifications", "/calendar", "/pdf-verifications",
      ];
      const isAllowedReadSignatory = method === "GET" && path === "/super-admin/signatory";
      if (path === "/dashboard/metrics") {
        return res.status(403).json({ error: "System-wide dashboard metrics are limited to Super Admins." });
      }
      if (path === "/admin-users" || path.startsWith("/admin-users/")
        || path === "/super-admins" || path.startsWith("/super-admins/")
        || path.startsWith("/debug/")
        || (!isAllowedReadSignatory && !allowedPrefixes.some((prefix) => path === prefix || path.startsWith(prefix)))) {
        return res.status(403).json({ error: "This account is not authorized to access that resource." });
      }
      if ((path === "/handbook" || path.startsWith("/handbook/")) && method !== "GET") {
        return res.status(403).json({
          error: "Only the Super Admin and Associate Super Admin have the authority to revise the Student Handbook.",
        });
      }
      const requestedDepartment = req.query.department || req.query.complainant_department
        || req.body?.department || req.body?.complainant_department;
      if (
        !isAllowedReadSignatory &&
        requestedDepartment &&
        departmentGroup(requestedDepartment) !== departmentGroup(req.auth.department)
      ) {
        return res.status(403).json({ error: "You can only access records for your assigned department." });
      }
      if (["/students", "/violations", "/complaints", "/investigations"].includes(path)
        && method !== "GET" && req.body?.department
        && departmentGroup(req.body.department) !== departmentGroup(req.auth.department)) {
        return res.status(403).json({ error: "You can only modify records for your assigned department." });
      }
    }
    next();
  } catch (error) {
    console.error("API session authorization failed:", error);
    res.status(500).json({ error: "Could not verify the authenticated session." });
  }
});

app.get("/api/auth/bootstrap-status", async (_req, res) => {
  try {
    const [row, yearRow] = await Promise.all([
      getAsync("SELECT (SELECT COUNT(*) FROM admin) + (SELECT COUNT(*) FROM sub_admin) AS count"),
      getAsync("SELECT setting_value FROM app_settings WHERE setting_key = 'active_school_year' LIMIT 1"),
    ]);
    res.json({
      required: Number(row?.count || 0) === 0,
      activeSchoolYear: yearRow?.setting_value || "2026-2027",
      serverTimeMs: getAuthoritativeNowMs(),
      utcSynced: authoritativeUtcSynced,
    });
  } catch (error) {
    console.error("Failed to check initial administrator setup:", error);
    res.status(500).json({ error: "Could not check initial account setup." });
  }
});

app.post("/api/auth/bootstrap/start", async (req, res) => {
  if (!isBootstrapRequestAllowed(req)) {
    return res.status(403).json({ error: "Initial setup must be completed from the server itself or with SVMS_BOOTSTRAP_SECRET configured." });
  }
  try {
    const row = await getAsync("SELECT (SELECT COUNT(*) FROM admin) + (SELECT COUNT(*) FROM sub_admin) AS count");
    if (Number(row?.count || 0) !== 0) {
      return res.status(409).json({ error: "Initial setup is already complete." });
    }
    res.json({
      ...makeTotpSetup("super-admin"),
      associateSetup: makeTotpSetup("associate-super-admin"),
    });
  } catch (error) {
    console.error("Could not prepare initial authenticator enrollment:", error);
    res.status(500).json({ error: "Could not prepare initial account setup." });
  }
});

app.post("/api/auth/bootstrap", async (req, res) => {
  const { username, fullName, email, password, secret, code, associate, recoveryKeyLength } = req.body || {};
  if (!username || !fullName || !email || !password || !secret || !code) {
    return res.status(400).json({ error: "Complete the administrator details and authenticator verification." });
  }
  const primaryLenCheck = normalizeRecoveryKeyLength(recoveryKeyLength, DEFAULT_RECOVERY_KEY_LENGTH);
  if (!primaryLenCheck.valid) {
    return res.status(400).json({ error: `Recovery key length must be between ${MIN_RECOVERY_KEY_LENGTH} and ${MAX_RECOVERY_KEY_LENGTH} characters.` });
  }
  const assocLenCheck = associate
    ? normalizeRecoveryKeyLength(associate.recoveryKeyLength, primaryLenCheck.value)
    : { provided: false, valid: true, value: primaryLenCheck.value };
  if (!assocLenCheck.valid) {
    return res.status(400).json({ error: `Associate recovery key length must be between ${MIN_RECOVERY_KEY_LENGTH} and ${MAX_RECOVERY_KEY_LENGTH} characters.` });
  }
  if (!isBootstrapRequestAllowed(req)) {
    return res.status(403).json({ error: "Initial setup must be completed from the server itself or with SVMS_BOOTSTRAP_SECRET configured." });
  }
  if (!allowAuthenticationAttempt(req, res, "bootstrap")) return;
  if (String(password).length < 8) {
    return res.status(400).json({ error: "Use a password with at least 8 characters." });
  }
  if (associate !== undefined) {
    if (!associate || !associate.fullName || !associate.username || !associate.email || !associate.password || !associate.secret || !associate.code) {
      return res.status(400).json({ error: "Complete all associate Super Admin details and authenticator verification, or disable the associate option." });
    }
    if (String(associate.password).length < 8) {
      return res.status(400).json({ error: "The associate password must have at least 8 characters." });
    }
    const primaryUsername = String(username).trim().toLowerCase();
    const associateUsername = String(associate.username).trim().toLowerCase();
    const primaryEmail = String(email).trim().toLowerCase();
    const associateEmail = String(associate.email).trim().toLowerCase();
    if (primaryUsername === associateUsername || primaryEmail === associateEmail) {
      return res.status(400).json({ error: "The Super Admin and associate must use different usernames and email addresses." });
    }
  }
  let primaryMatchedStep = 0;
  let associateMatchedStep = 0;
  try {
    base32Decode(String(secret).trim().toUpperCase());
    const pStep = matchTotpStep(String(secret).trim().toUpperCase(), String(code).trim());
    if (pStep === null) {
      return res.status(401).json({ error: "The authenticator code is invalid or expired." });
    }
    primaryMatchedStep = pStep;
    if (associate) {
      const aStep = matchTotpStep(String(associate.secret).trim().toUpperCase(), String(associate.code).trim());
      if (aStep === null) {
        return res.status(401).json({ error: "The associate authenticator code is invalid or expired." });
      }
      associateMatchedStep = aStep;
    }
  } catch {
    return res.status(400).json({ error: "An authenticator setup key is invalid." });
  }

  try {
    await runAsync("BEGIN IMMEDIATE");
    const existingAccount = await getAsync("SELECT id FROM admin UNION ALL SELECT id FROM sub_admin LIMIT 1");
    if (existingAccount) {
      await runAsync("ROLLBACK");
      return res.status(409).json({ error: "Initial setup is already complete." });
    }
    const hashedPassword = await hashPassword(String(password));
    const result = await runAsync(
      `INSERT INTO admin
        (employee_id, username, full_name, role, email, password, department, two_factor_enabled, totp_secret, last_totp_step, created_at)
       VALUES (?, ?, ?, 'Super Admin', ?, ?, NULL, 1, ?, ?, CURRENT_TIMESTAMP)`,
      [`SA-${crypto.randomBytes(6).toString("hex").toUpperCase()}`, String(username).trim(), String(fullName).trim(),
      String(email).trim().toLowerCase(), hashedPassword, encryptTotpSecret(String(secret).trim().toUpperCase()), primaryMatchedStep],
    );
    const account = { id: result.lastID };
    if (primaryLenCheck.provided) {
      await saveRecoveryKeyLengthForRole("admin", primaryLenCheck.value);
    }
    const recoveryCodes = createRecoveryCodes({ keyLength: primaryLenCheck.value });
    for (const recoveryCode of recoveryCodes) {
      await runAsync(
        "INSERT INTO recovery_codes (account_type, account_id, code_hash) VALUES ('admin', ?, ?)",
        [account.id, hashRecoveryCode(recoveryCode)],
      );
    }
    let associateResult = null;
    if (associate) {
      const associatePassword = await hashPassword(String(associate.password));
      associateResult = await runAsync(
        `INSERT INTO admin
          (employee_id, username, full_name, role, email, password, department, two_factor_enabled, totp_secret, last_totp_step, created_at)
         VALUES (?, ?, ?, 'Associate Super Admin', ?, ?, NULL, 1, ?, ?, CURRENT_TIMESTAMP)`,
        [`ASSOC-SA-${crypto.randomBytes(6).toString("hex").toUpperCase()}`, String(associate.username).trim(),
        String(associate.fullName).trim(), String(associate.email).trim().toLowerCase(), associatePassword,
        encryptTotpSecret(String(associate.secret).trim().toUpperCase()), associateMatchedStep],
      );
      associate.recoveryCodes = createRecoveryCodes({ keyLength: assocLenCheck.value });
      for (const recoveryCode of associate.recoveryCodes) {
        await runAsync(
          "INSERT INTO recovery_codes (account_type, account_id, code_hash) VALUES ('admin', ?, ?)",
          [associateResult.lastID, hashRecoveryCode(recoveryCode)],
        );
      }
    }
    await runAsync("COMMIT");
    await createAuthenticatedSession(res, "admin", account, false);
    res.status(201).json({
      role: "super_admin",
      username: String(username).trim(),
      department: null,
      recoveryCodes,
      associate: associate ? {
        username: String(associate.username).trim(),
        recoveryCodes: associate.recoveryCodes,
      } : null,
      requiresRecoveryAcknowledgement: true,
    });
  } catch (error) {
    try { await runAsync("ROLLBACK"); } catch (rollbackError) {
      console.error("Could not roll back bootstrap transaction:", rollbackError);
    }
    console.error("Initial Super Admin setup failed:", error);
    res.status(500).json({ error: "Could not complete initial administrator setup." });
  }
});

app.post("/api/auth/enroll", async (req, res) => {
  const challengeToken = String(req.body?.challengeToken || "");
  const code = String(req.body?.code || "").trim();
  if (!challengeToken || !code) return res.status(400).json({ error: "Enter the authenticator code." });
  if (!allowAuthenticationAttempt(req, res, challengeToken)) return;
  try {
    const challengeHash = crypto.createHash("sha256").update(challengeToken).digest("hex");
    const challenge = await getAsync(
      "SELECT * FROM auth_challenges WHERE challenge_hash = ? AND purpose = 'enrollment' AND datetime(expires_at) > datetime('now')",
      [challengeHash],
    );
    const matchedStep = challenge ? matchTotpStep(challenge.secret, code) : null;
    if (!challenge || matchedStep === null) {
      return res.status(401).json({ error: "The setup code is invalid or this setup has expired." });
    }
    const roleLen = await getRecoveryKeyLengthForRole(challenge.account_type);
    const enrollLenCheck = normalizeRecoveryKeyLength(req.body?.recoveryKeyLength ?? req.body?.keyLength, roleLen);
    if (!enrollLenCheck.valid) {
      return res.status(400).json({ error: `Recovery key length must be between ${MIN_RECOVERY_KEY_LENGTH} and ${MAX_RECOVERY_KEY_LENGTH} characters.` });
    }
    const tableName = challenge.account_type === "admin" ? "admin" : "sub_admin";
    await runAsync(
      `UPDATE ${tableName} SET two_factor_enabled = 1, totp_secret = ?, last_totp_step = ? WHERE id = ?`,
      [encryptTotpSecret(challenge.secret), matchedStep, challenge.account_id],
    );
    await runAsync("DELETE FROM auth_challenges WHERE challenge_hash = ?", [challengeHash]);
    await runAsync("DELETE FROM recovery_codes WHERE account_type = ? AND account_id = ?", [challenge.account_type, challenge.account_id]);
    const recoveryCodes = createRecoveryCodes({ keyLength: enrollLenCheck.value });
    for (const recoveryCode of recoveryCodes) {
      await runAsync(
        "INSERT INTO recovery_codes (account_type, account_id, code_hash) VALUES (?, ?, ?)",
        [challenge.account_type, challenge.account_id, hashRecoveryCode(recoveryCode)],
      );
    }
    const account = await getAsync(`SELECT id, username, full_name, department FROM ${tableName} WHERE id = ?`, [challenge.account_id]);
    await createAuthenticatedSession(res, challenge.account_type, account, false, req);
    await insertActivityLog(
      challenge.account_type === "admin"
        ? { adminId: account.id, ipAddress: getClientIp(req) }
        : { subAdminId: account.id, ipAddress: getClientIp(req) },
      "login",
      `User: ${account.username}`,
      "Completed authenticator 2FA enrollment and signed in",
    );
    res.json({
      role: challenge.account_type === "admin" ? "super_admin" : "sub_admin",
      username: account.username,
      full_name: account.full_name || account.username || "",
      department: account.department,
      recoveryCodes,
      requiresRecoveryAcknowledgement: true,
    });
  } catch (error) {
    console.error("Authenticator enrollment failed:", error);
    res.status(500).json({ error: "Could not complete authenticator enrollment." });
  }
});

app.post("/api/auth/recovery/ack", async (req, res) => {
  try {
    await runAsync("UPDATE auth_sessions SET recovery_acknowledged = 1 WHERE session_hash = ?", [req.auth.sessionHash]);
    await insertActivityLog(
      getActor(req),
      "edit",
      `User: ${req.auth.username}`,
      "Confirmed backup recovery key storage",
    );
    res.json({ ok: true });
  } catch (error) {
    console.error("Failed to acknowledge recovery-key storage:", error);
    res.status(500).json({ error: "Could not complete recovery-key confirmation." });
  }
});

app.post("/api/auth/recover", async (req, res) => {
  const identifier = String(req.body?.email || req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const recoveryCode = String(req.body?.recoveryCode || "").trim();
  if (!identifier || !password || !recoveryCode) {
    return res.status(400).json({ error: "Enter your account credentials and one unused recovery key." });
  }
  try {
    let accountType = "admin";
    let account = await getAsync("SELECT id, username, email, department, password FROM admin WHERE is_active = 1 AND (username = ? OR LOWER(email) = LOWER(?))", [identifier, identifier]);
    if (!account) {
      accountType = "sub_admin";
      account = await getAsync("SELECT id, username, email, department, password FROM sub_admin WHERE username = ? OR LOWER(email) = LOWER(?)", [identifier, identifier]);
    }
    const rateKeys = buildLoginRateKeys(req, {
      identifier,
      accountType: account ? accountType : "",
      accountId: account?.id ?? null,
      scope: "recover",
    });
    if (!(await ensureLoginRateAllowed(res, rateKeys))) return;
    if (!account || !(await verifyPassword(password, account.password))) {
      return await sendLoginFailureResponse(res, rateKeys, "The account credentials or recovery key are invalid.");
    }
    if (!String(account.password).startsWith("scrypt$")) {
      const upgradedPassword = await hashPassword(password);
      const tableName = accountType === "admin" ? "admin" : "sub_admin";
      await runAsync(`UPDATE ${tableName} SET password = ? WHERE id = ?`, [upgradedPassword, account.id]);
    }
    const recoveryRow = await getAsync(
      "SELECT id FROM recovery_codes WHERE account_type = ? AND account_id = ? AND code_hash = ?",
      [accountType, account.id, hashRecoveryCode(recoveryCode)],
    );
    if (!recoveryRow) {
      return await sendLoginFailureResponse(res, rateKeys, "The account credentials or recovery key are invalid.");
    }
    await clearLoginFailures(rateKeys);

    const replacementLength = await getReplacementRecoveryLength(accountType, recoveryCode);
    const replacementCode = createRecoveryCodes({ count: 1, keyLength: replacementLength })[0];
    const replaced = await runAsync(
      "UPDATE recovery_codes SET code_hash = ?, created_at = CURRENT_TIMESTAMP WHERE id = ? AND code_hash = ?",
      [hashRecoveryCode(replacementCode), recoveryRow.id, hashRecoveryCode(recoveryCode)],
    );
    if (!replaced.changes) return res.status(409).json({ error: "That recovery key was just used. Try the replacement key." });
    const setup = makeTotpSetup(account.username);
    const challengeToken = await createEnrollmentChallenge(accountType, account.id, setup.secret, "recovery");
    res.json({
      ...setup,
      challengeToken,
      replacementCode,
      role: accountType === "admin" ? "super_admin" : "sub_admin",
      username: account.username,
      department: account.department || "",
    });
  } catch (error) {
    console.error("Account recovery failed:", error);
    res.status(500).json({ error: "Could not start account recovery." });
  }
});

app.post("/api/auth/password-recover", async (req, res) => {
  const identifier = String(req.body?.email || req.body?.username || "").trim();
  const recoveryCode = String(req.body?.recoveryCode || "").trim();
  const newPassword = String(req.body?.newPassword || "");
  if (!identifier || !recoveryCode || !newPassword) {
    return res.status(400).json({ error: "Enter your username or email, recovery key, and new password." });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: "Use a password with at least 8 characters." });
  }
  if (!allowAuthenticationAttempt(req, res, `password-recovery:${identifier}`)) return;

  try {
    await runAsync("BEGIN IMMEDIATE");
    let accountType = "admin";
    let account = await getAsync(
      "SELECT id, username FROM admin WHERE is_active = 1 AND (username = ? OR LOWER(email) = LOWER(?))",
      [identifier, identifier],
    );
    if (!account) {
      accountType = "sub_admin";
      account = await getAsync(
        "SELECT id, username FROM sub_admin WHERE username = ? OR LOWER(email) = LOWER(?)",
        [identifier, identifier],
      );
    }
    if (!account) {
      await runAsync("ROLLBACK");
      return res.status(401).json({ error: "The account details or recovery key are invalid." });
    }

    const recoveryHash = hashRecoveryCode(recoveryCode);
    const recoveryRow = await getAsync(
      "SELECT id FROM recovery_codes WHERE account_type = ? AND account_id = ? AND code_hash = ?",
      [accountType, account.id, recoveryHash],
    );
    if (!recoveryRow) {
      await runAsync("ROLLBACK");
      return res.status(401).json({ error: "The account details or recovery key are invalid." });
    }

    const replacementLength = await getReplacementRecoveryLength(accountType, recoveryCode);
    const replacementCode = createRecoveryCodes({ count: 1, keyLength: replacementLength })[0];
    const replacement = await runAsync(
      "UPDATE recovery_codes SET code_hash = ?, created_at = CURRENT_TIMESTAMP WHERE id = ? AND code_hash = ?",
      [hashRecoveryCode(replacementCode), recoveryRow.id, recoveryHash],
    );
    if (!replacement.changes) {
      await runAsync("ROLLBACK");
      return res.status(409).json({ error: "That recovery key was just used. Try one of your remaining keys." });
    }

    const tableName = accountType === "admin" ? "admin" : "sub_admin";
    const hashedPassword = await hashPassword(newPassword);
    await runAsync(`UPDATE ${tableName} SET password = ? WHERE id = ?`, [hashedPassword, account.id]);
    await runAsync("DELETE FROM auth_sessions WHERE account_type = ? AND account_id = ?", [accountType, account.id]);
    await runAsync("DELETE FROM auth_challenges WHERE account_type = ? AND account_id = ?", [accountType, account.id]);
    await runAsync("COMMIT");

    await insertActivityLog(
      accountType === "admin"
        ? { adminId: account.id, ipAddress: getClientIp(req) }
        : { subAdminId: account.id, ipAddress: getClientIp(req) },
      "edit",
      `User: ${account.username}`,
      "Reset account password using a backup recovery key",
    );

    res.json({
      ok: true,
      username: account.username,
      role: accountType === "admin" ? "super_admin" : "sub_admin",
      replacementCode,
    });
  } catch (error) {
    try { await runAsync("ROLLBACK"); } catch (rollbackError) {
      console.error("Could not roll back password recovery:", rollbackError);
    }
    console.error("Password recovery failed:", error);
    res.status(500).json({ error: "Could not reset the account password." });
  }
});

app.post("/api/auth/recovery/complete", async (req, res) => {
  const challengeToken = String(req.body?.challengeToken || "");
  const code = String(req.body?.code || "").trim();
  if (!challengeToken || !code) return res.status(400).json({ error: "Enter the authenticator code." });
  if (!allowAuthenticationAttempt(req, res, challengeToken)) return;
  try {
    const challengeHash = crypto.createHash("sha256").update(challengeToken).digest("hex");
    const challenge = await getAsync(
      "SELECT * FROM auth_challenges WHERE challenge_hash = ? AND purpose = 'recovery' AND datetime(expires_at) > datetime('now')",
      [challengeHash],
    );
    const matchedRecoveryStep = challenge ? matchTotpStep(challenge.secret, code) : null;
    if (!challenge || matchedRecoveryStep === null) {
      return res.status(401).json({ error: "The authenticator code is invalid or this recovery setup has expired." });
    }
    const tableName = challenge.account_type === "admin" ? "admin" : "sub_admin";
    await runAsync(
      `UPDATE ${tableName} SET two_factor_enabled = 1, totp_secret = ?, last_totp_step = ? WHERE id = ?`,
      [encryptTotpSecret(challenge.secret), matchedRecoveryStep, challenge.account_id],
    );
    await runAsync("DELETE FROM auth_challenges WHERE challenge_hash = ?", [challengeHash]);
    await runAsync("DELETE FROM auth_sessions WHERE account_type = ? AND account_id = ?", [challenge.account_type, challenge.account_id]);
    const account = await getAsync(`SELECT id, username, full_name, department FROM ${tableName} WHERE id = ?`, [challenge.account_id]);
    await createAuthenticatedSession(res, challenge.account_type, account, false, req);
    await insertActivityLog(
      challenge.account_type === "admin"
        ? { adminId: account.id, ipAddress: getClientIp(req) }
        : { subAdminId: account.id, ipAddress: getClientIp(req) },
      "login",
      `User: ${account.username}`,
      "Completed 2FA authenticator recovery and signed in",
    );
    res.json({
      role: challenge.account_type === "admin" ? "super_admin" : "sub_admin",
      username: account.username,
      full_name: account.full_name || account.username || "",
      department: account.department,
      requiresRecoveryAcknowledgement: true,
    });
  } catch (error) {
    console.error("Authenticator recovery completion failed:", error);
    res.status(500).json({ error: "Could not complete authenticator recovery." });
  }
});

app.post("/api/logout", async (req, res) => {
  try {
    if (req.auth?.sessionHash) {
      await runAsync("DELETE FROM auth_sessions WHERE session_hash = ?", [req.auth.sessionHash]);
      const tableName = req.auth.accountType === "admin" ? "admin" : "sub_admin";
      await runAsync(`UPDATE ${tableName} SET last_logout = ? WHERE id = ?`, [new Date().toISOString(), req.auth.accountId]);
      await insertActivityLog(
        getActor(req),
        "logout",
        `User: ${req.auth.username}`,
        "User logged out of the system",
      );
    }
    res.clearCookie("svms_session", getSessionCookieOptions(req));
    res.json({ ok: true });
  } catch (error) {
    console.error("Authenticated logout failed:", error);
    res.status(500).json({ error: "Failed to log out." });
  }
});

app.get("/api/login/rate-status", async (req, res) => {
  try {
    const identifier = normalizeAuthRateIdentifier(req.query?.identifier);
    const rawScope = String(req.query?.scope || "login").trim();
    const scope = ["login", "login-2fa", "recover"].includes(rawScope) ? rawScope : "login";
    if (!identifier) {
      return res.json({
        locked: false,
        failedAttempts: 0,
        maxAttempts: MAX_CONSECUTIVE_LOGIN_FAILURES,
        attemptsRemaining: MAX_CONSECUTIVE_LOGIN_FAILURES,
        retryAfterSeconds: 0,
        lockedUntil: 0,
      });
    }
    const keys = buildLoginRateKeys(req, { identifier, scope });
    const status = await getLoginRateStatus(keys);
    return res.json(status);
  } catch (error) {
    console.error("Failed to read login rate status:", error);
    return res.status(500).json({ error: "Could not check login attempt status." });
  }
});

app.post("/api/login", async (req, res) => {
  const identifier = String(req.body?.email || req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  if (!identifier || !password) return res.status(400).json({ error: "Enter your account email or username and password." });
  try {
    let accountType = "admin";
    let account = await getAsync(
      `SELECT id, username, email, department, password, last_login, two_factor_enabled, totp_secret
       FROM admin WHERE is_active = 1 AND (username = ? OR LOWER(email) = LOWER(?))`,
      [identifier, identifier],
    );
    if (!account) {
      accountType = "sub_admin";
      account = await getAsync(
        `SELECT id, username, email, department, password, last_login, two_factor_enabled, totp_secret
         FROM sub_admin WHERE username = ? OR LOWER(email) = LOWER(?)`,
        [identifier, identifier],
      );
    }
    const rateKeys = buildLoginRateKeys(req, {
      identifier,
      accountType: account ? accountType : "",
      accountId: account?.id ?? null,
      scope: "login",
    });
    if (!(await ensureLoginRateAllowed(res, rateKeys))) return;

    if (!account || !(await verifyPassword(password, account.password))) {
      return await sendLoginFailureResponse(res, rateKeys, "Invalid account credentials.");
    }
    await clearLoginFailures(rateKeys);

    if (!String(account.password).startsWith("scrypt$")) {
      const upgradedPassword = await hashPassword(password);
      const tableName = accountType === "admin" ? "admin" : "sub_admin";
      await runAsync(`UPDATE ${tableName} SET password = ? WHERE id = ?`, [upgradedPassword, account.id]);
    }

    if (account.two_factor_enabled !== 1 || !account.totp_secret || !canDecryptTotpSecret(account.totp_secret)) {
      const setup = makeTotpSetup(account.username);
      const challengeToken = await createEnrollmentChallenge(accountType, account.id, setup.secret);
      return res.json({
        requiresEnrollment: true,
        challengeToken,
        ...setup,
        role: accountType === "admin" ? "super_admin" : "sub_admin",
        username: account.username,
        department: account.department,
      });
    }
    const challengeToken = await createEnrollmentChallenge(
      accountType,
      account.id,
      "login-2fa",
      "login_2fa",
      5 * 60 * 1000,
    );
    if (!authoritativeUtcSynced) {
      await Promise.race([
        refreshAuthoritativeUtcOffset(false),
        new Promise((r) => setTimeout(r, 900)),
      ]);
    }
    res.json({
      requiresTwoFactor: true,
      challengeToken,
      serverTimeMs: getAuthoritativeNowMs(),
      utcSynced: authoritativeUtcSynced,
      role: accountType === "admin" ? "super_admin" : "sub_admin",
      username: account.username,
      department: account.department,
    });
  } catch (error) {
    console.error("Login failed:", error);
    res.status(500).json({ error: "Could not authenticate this account." });
  }
});

app.post("/api/login/verify-2fa", async (req, res) => {
  const challengeToken = String(req.body?.challengeToken || "").trim();
  const identifier = String(req.body?.email || req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const code = String(req.body?.code || "").trim();
  if (!code || (!challengeToken && (!identifier || !password))) {
    return res.status(400).json({ error: "Enter your account credentials and authenticator code." });
  }
  try {
    let accountType = "admin";
    let account = null;
    let challengeHash = null;

    if (challengeToken) {
      challengeHash = crypto.createHash("sha256").update(challengeToken).digest("hex");
      const challenge = await getAsync(
        "SELECT account_type, account_id FROM auth_challenges WHERE challenge_hash = ? AND purpose = 'login_2fa' AND datetime(expires_at) > datetime('now')",
        [challengeHash],
      );
      if (!challenge) {
        return res.status(401).json({
          error: "Your two-factor verification step expired. Please sign in again.",
          challengeExpired: true,
        });
      }
      accountType = challenge.account_type === "admin" ? "admin" : "sub_admin";
      account = accountType === "admin"
        ? await getAsync(
          `SELECT id, username, full_name, email, department, totp_secret, two_factor_enabled, last_totp_step
             FROM admin WHERE id = ? AND is_active = 1`,
          [challenge.account_id],
        )
        : await getAsync(
          `SELECT id, username, full_name, email, department, totp_secret, two_factor_enabled, last_totp_step
             FROM sub_admin WHERE id = ?`,
          [challenge.account_id],
        );
    } else {
      account = await getAsync(
        `SELECT id, username, full_name, email, department, password, totp_secret, two_factor_enabled, last_totp_step
         FROM admin WHERE is_active = 1 AND (username = ? OR LOWER(email) = LOWER(?))`,
        [identifier, identifier],
      );
      if (!account) {
        accountType = "sub_admin";
        account = await getAsync(
          `SELECT id, username, full_name, email, department, password, totp_secret, two_factor_enabled, last_totp_step
           FROM sub_admin WHERE username = ? OR LOWER(email) = LOWER(?)`,
          [identifier, identifier],
        );
      }
    }

    const twoFactorRateKeys = buildLoginRateKeys(req, {
      identifier: identifier || account?.username || challengeToken.slice(0, 16),
      accountType: account ? accountType : "",
      accountId: account?.id ?? null,
      scope: "login-2fa",
    });
    if (!(await ensureLoginRateAllowed(res, twoFactorRateKeys))) return;

    if (!challengeToken) {
      if (!account || !(await verifyPassword(password, account.password))) {
        return await sendLoginFailureResponse(res, twoFactorRateKeys, "The authenticator code or account credentials are invalid.");
      }
      if (!String(account.password).startsWith("scrypt$")) {
        const upgradedPassword = await hashPassword(password);
        const tableName = accountType === "admin" ? "admin" : "sub_admin";
        await runAsync(`UPDATE ${tableName} SET password = ? WHERE id = ?`, [upgradedPassword, account.id]);
      }
    }

    if (!account || account.two_factor_enabled !== 1 || !account.totp_secret) {
      return await sendLoginFailureResponse(res, twoFactorRateKeys, "The authenticator code or account credentials are invalid.");
    }
    if (!authoritativeUtcSynced) {
      await Promise.race([
        refreshAuthoritativeUtcOffset(false),
        new Promise((r) => setTimeout(r, 600)),
      ]);
    }
    const totpCheck = await verifyAndConsumeTotp(
      accountType,
      account.id,
      account.totp_secret,
      code,
      account.last_totp_step,
      { clockOffsetSec: req.body?.clockOffsetSec },
    );
    if (!totpCheck.valid) {
      if (totpCheck.decryptError) {
        return res.status(401).json({
          error: totpCheck.error || "Authenticator key on this device cannot be decrypted. Please sign in again to re-pair 2FA.",
          decryptError: true,
          requiresReEnrollment: true,
        });
      }
      return await sendLoginFailureResponse(
        res,
        twoFactorRateKeys,
        totpCheck.error || "The authenticator code is invalid or expired.",
      );
    }
    await clearLoginFailures(twoFactorRateKeys);
    const tableName = accountType === "admin" ? "admin" : "sub_admin";
    const now = new Date().toISOString();
    await Promise.all([
      runAsync(`UPDATE ${tableName} SET last_login = ? WHERE id = ?`, [now, account.id]),
      createAuthenticatedSession(res, accountType, account, true, req),
      challengeHash
        ? runAsync(
          "DELETE FROM auth_challenges WHERE challenge_hash = ? OR (account_type = ? AND account_id = ? AND purpose = 'login_2fa' AND datetime(expires_at) <= datetime('now'))",
          [challengeHash, accountType, account.id],
        )
        : Promise.resolve(),
    ]);
    // Queue chained audit write asynchronously so auditLogChainMutex preserves hash-chain integrity without stalling login response.
    void insertActivityLog(
      accountType === "admin" ? { adminId: account.id, ipAddress: getClientIp(req) } : { subAdminId: account.id, ipAddress: getClientIp(req) },
      "login",
      `User: ${account.username}`,
      "User signed in using authenticator-based two-factor authentication",
    ).catch((logError) => {
      console.error("Failed to record 2FA login audit entry:", logError);
    });
    res.json({
      role: accountType === "admin" ? "super_admin" : "sub_admin",
      username: account.username,
      full_name: account.full_name || account.username || "",
      department: account.department || null,
      twoFactorEnabled: true,
    });
  } catch (error) {
    console.error("Two-factor login failed:", error);
    res.status(500).json({ error: "Could not verify the authenticator code." });
  }
});

app.get("/api/super-admins", async (req, res) => {
  try {
    const associates = await allAsync(`
      SELECT id, username, full_name, email, created_at,
             CASE WHEN two_factor_enabled = 1 OR (totp_secret IS NOT NULL AND TRIM(totp_secret) != '') THEN 1 ELSE 0 END AS two_factor_enabled,
             is_active, permanently_disabled
      FROM admin
      WHERE role = 'Associate Super Admin'
      ORDER BY id DESC
    `);
    const actor = await getAsync("SELECT role FROM admin WHERE id = ?", [req.auth.accountId]);
    const primaryAccount = await getAsync(`
      SELECT id, username, full_name, email, role,
             CASE WHEN two_factor_enabled = 1 OR (totp_secret IS NOT NULL AND TRIM(totp_secret) != '') THEN 1 ELSE 0 END AS two_factor_enabled
      FROM admin
      WHERE role = 'Super Admin' AND is_active = 1
      ORDER BY id LIMIT 1
    `);
    const canManageAccess = req.auth.accountType === "admin"
      && String(actor?.role || "").trim().toLowerCase() === "super admin";
    res.json({
      accounts: associates,
      primaryAccount,
      canManageAccess,
      canTransferPrimary: canManageAccess && Boolean(primaryAccount),
    });
  } catch (error) {
    console.error("/api/super-admins failed:", error);
    res.status(500).json({ error: "Failed to load associate Super Admin accounts." });
  }
});

app.patch("/api/super-admins/:id/access", async (req, res) => {
  try {
    if (req.auth.accountType !== "admin") {
      return res.status(403).json({ error: "Only the primary Super Admin can manage associate access." });
    }
    const actor = await getAsync("SELECT role FROM admin WHERE id = ?", [req.auth.accountId]);
    if (String(actor?.role || "").trim().toLowerCase() !== "super admin") {
      return res.status(403).json({ error: "Only the primary Super Admin can manage associate access." });
    }

    if (!/^\d+$/.test(req.params.id) || typeof req.body?.active !== "boolean") {
      return res.status(400).json({ error: "Choose a valid associate account and access state." });
    }
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Choose a valid associate account and access state." });
    }
    const associate = await getAsync(
      "SELECT id, username, full_name, is_active, permanently_disabled FROM admin WHERE id = ? AND role = 'Associate Super Admin'",
      [id],
    );
    if (!associate) return res.status(404).json({ error: "Associate Super Admin account not found." });
    const wasRevoked = Boolean(associate.permanently_disabled);
    if (wasRevoked && !req.body.active) {
      return res.status(409).json({ error: "This associate account is already revoked." });
    }

    const nextActive = req.body.active ? 1 : 0;
    const nextPermanentlyDisabled = req.body.active ? 0 : Number(Boolean(associate.permanently_disabled));

    await runAsync("BEGIN IMMEDIATE");
    const updated = await runAsync(
      "UPDATE admin SET is_active = ?, permanently_disabled = ? WHERE id = ? AND role = 'Associate Super Admin'",
      [nextActive, nextPermanentlyDisabled, id],
    );
    if (!updated.changes) {
      await runAsync("ROLLBACK");
      return res.status(404).json({ error: "Associate Super Admin account not found." });
    }
    await runAsync("DELETE FROM auth_sessions WHERE account_type = 'admin' AND account_id = ?", [id]);
    await runAsync("DELETE FROM auth_challenges WHERE account_type = 'admin' AND account_id = ?", [id]);
    let recoveryCodes = [];
    if (req.body.active) {
      const existingRecovery = await getAsync(
        "SELECT COUNT(*) AS count FROM recovery_codes WHERE account_type = 'admin' AND account_id = ?",
        [id],
      );
      if (!existingRecovery?.count) {
        const roleLen = await getRecoveryKeyLengthForRole("admin");
        recoveryCodes = createRecoveryCodes({ keyLength: roleLen });
        for (const recoveryCode of recoveryCodes) {
          await runAsync(
            "INSERT INTO recovery_codes (account_type, account_id, code_hash) VALUES ('admin', ?, ?)",
            [id, hashRecoveryCode(recoveryCode)],
          );
        }
      }
    }
    await insertActivityLog(
      { adminId: req.auth.accountId },
      "update",
      `Associate Super Admin: ${associate.full_name} (${associate.username})`,
      req.body.active
        ? wasRevoked
          ? "Restored revoked associate Super Admin sign-in access"
          : "Restored associate Super Admin sign-in access"
        : "Suspended associate Super Admin sign-in access",
    );
    await runAsync("COMMIT");
    res.json({
      id,
      is_active: nextActive,
      permanently_disabled: nextPermanentlyDisabled,
      ...(recoveryCodes.length > 0 ? { recoveryCodes } : {}),
    });
  } catch (error) {
    try { await runAsync("ROLLBACK"); } catch (rollbackError) {
      console.error("Could not roll back associate access update:", rollbackError);
    }
    console.error("/api/super-admins/:id/access failed:", error);
    res.status(500).json({ error: "Could not update associate Super Admin access." });
  }
});

app.post("/api/super-admins/:id/transfer-primary", async (req, res) => {
  const idText = String(req.params.id);
  if (req.auth.accountType !== "admin" || !/^\d+$/.test(idText)) {
    return res.status(403).json({ error: "Only the primary Super Admin can transfer primary privileges." });
  }
  const successorId = Number(idText);
  if (!Number.isSafeInteger(successorId) || successorId <= 0 || successorId === req.auth.accountId) {
    return res.status(400).json({ error: "Choose a valid associate Super Admin account." });
  }
  const password = String(req.body?.password || "");
  const totpCode = String(req.body?.totpCode || "").trim();
  if (!password || !totpCode) {
    return res.status(400).json({ error: "Your current password and 6-digit authenticator code are required to transfer primary authority." });
  }

  try {
    await runAsync("BEGIN IMMEDIATE");
    const actor = await getAsync(
      "SELECT id, username, full_name, role, password, two_factor_enabled, totp_secret, last_totp_step FROM admin WHERE id = ? AND is_active = 1",
      [req.auth.accountId],
    );
    if (String(actor?.role || "").trim().toLowerCase() !== "super admin") {
      await runAsync("ROLLBACK");
      return res.status(403).json({ error: "Only the primary Super Admin can transfer primary privileges." });
    }
    if (!actor.password || !(await verifyPassword(password, actor.password))) {
      await runAsync("ROLLBACK");
      return res.status(401).json({ error: "Current password does not match." });
    }
    const totpCheck = actor.two_factor_enabled && actor.totp_secret
      ? await verifyAndConsumeTotp("admin", actor.id, actor.totp_secret, totpCode, actor.last_totp_step)
      : { valid: false };
    if (!totpCheck.valid) {
      await runAsync("ROLLBACK");
      return res.status(401).json({ error: totpCheck.error || "Invalid or expired 6-digit authenticator code." });
    }

    const successor = await getAsync(
      `SELECT id, username, full_name, email, role, is_active, permanently_disabled,
              two_factor_enabled, totp_secret
       FROM admin WHERE id = ?`,
      [successorId],
    );
    if (!successor || successor.role !== "Associate Super Admin") {
      await runAsync("ROLLBACK");
      return res.status(404).json({ error: "Associate Super Admin account not found." });
    }
    if (!successor.is_active || successor.permanently_disabled) {
      await runAsync("ROLLBACK");
      return res.status(409).json({ error: "Only an active associate account can become the primary Super Admin." });
    }
    if (!successor.two_factor_enabled || !successor.totp_secret) {
      await runAsync("ROLLBACK");
      return res.status(409).json({ error: "The successor must have an enrolled authenticator before primary privileges can be transferred." });
    }

    const actorUpdated = await runAsync(
      "UPDATE admin SET role = 'Associate Super Admin' WHERE id = ? AND role = 'Super Admin'",
      [actor.id],
    );
    const successorUpdated = await runAsync(
      "UPDATE admin SET role = 'Super Admin' WHERE id = ? AND role = 'Associate Super Admin' AND is_active = 1 AND permanently_disabled = 0 AND two_factor_enabled = 1 AND totp_secret IS NOT NULL",
      [successorId],
    );
    if (!actorUpdated.changes || !successorUpdated.changes) {
      await runAsync("ROLLBACK");
      return res.status(409).json({ error: "The primary account changed before the transfer completed. Refresh and try again." });
    }

    for (const accountId of [actor.id, successorId]) {
      await runAsync("DELETE FROM auth_sessions WHERE account_type = 'admin' AND account_id = ?", [accountId]);
      await runAsync("DELETE FROM auth_challenges WHERE account_type = 'admin' AND account_id = ?", [accountId]);
    }
    await insertActivityLog(
      { adminId: actor.id },
      "update",
      `Primary Super Admin: ${actor.full_name || actor.username}`,
      `Transferred primary Super Admin privileges to ${successor.full_name || successor.username} (${successor.username}); prior primary was demoted and both accounts' sessions were ended`,
    );
    await runAsync("COMMIT");
    res.clearCookie("svms_session", getSessionCookieOptions(req));
    res.json({ success: true, primary: { id: successor.id, username: successor.username, full_name: successor.full_name, email: successor.email } });
  } catch (error) {
    try { await runAsync("ROLLBACK"); } catch (rollbackError) {
      console.error("Could not roll back primary Super Admin transfer:", rollbackError);
    }
    console.error("/api/super-admins/:id/transfer-primary failed:", error);
    res.status(500).json({ error: "Could not transfer primary Super Admin privileges." });
  }
});

app.post("/api/super-admins/:id/permanent-disable", async (req, res) => {
  try {
    if (req.auth.accountType !== "admin") {
      return res.status(403).json({ error: "Only the primary Super Admin can permanently disable an associate." });
    }
    const actor = await getAsync("SELECT role FROM admin WHERE id = ?", [req.auth.accountId]);
    if (String(actor?.role || "").trim().toLowerCase() !== "super admin") {
      return res.status(403).json({ error: "Only the primary Super Admin can permanently disable an associate." });
    }
    if (!/^\d+$/.test(req.params.id)) {
      return res.status(400).json({ error: "Choose a valid associate account." });
    }
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0 || id === req.auth.accountId) {
      return res.status(400).json({ error: "Choose a valid associate account." });
    }

    await runAsync("BEGIN IMMEDIATE");
    const associate = await getAsync(
      "SELECT id, username, full_name, email, permanently_disabled FROM admin WHERE id = ? AND role = 'Associate Super Admin'",
      [id],
    );
    if (!associate) {
      await runAsync("ROLLBACK");
      return res.status(404).json({ error: "Associate Super Admin account not found." });
    }
    if (associate.permanently_disabled) {
      await runAsync("ROLLBACK");
      return res.status(409).json({ error: "This associate account is already permanently disabled." });
    }

    await runAsync(
      "UPDATE admin SET is_active = 0, permanently_disabled = 1 WHERE id = ? AND role = 'Associate Super Admin'",
      [id],
    );
    await runAsync("DELETE FROM auth_sessions WHERE account_type = 'admin' AND account_id = ?", [id]);
    await runAsync("DELETE FROM auth_challenges WHERE account_type = 'admin' AND account_id = ?", [id]);
    await runAsync("DELETE FROM recovery_codes WHERE account_type = 'admin' AND account_id = ?", [id]);
    await insertActivityLog(
      { adminId: req.auth.accountId },
      "delete",
      `Associate Super Admin: ${associate.full_name || associate.username} (${associate.email})`,
      "Permanently disabled associate sign-in and removed recovery credentials; account retained for audit history",
    );
    await runAsync("COMMIT");
    res.json({ id, is_active: 0, permanently_disabled: 1 });
  } catch (error) {
    try { await runAsync("ROLLBACK"); } catch (rollbackError) {
      console.error("Could not roll back permanent associate disable:", rollbackError);
    }
    console.error("/api/super-admins/:id/permanent-disable failed:", error);
    res.status(500).json({ error: "Could not permanently disable the associate account." });
  }
});

app.delete("/api/super-admins/:id", async (req, res) => {
  try {
    if (req.auth.accountType !== "admin") {
      return res.status(403).json({ error: "Only the primary Super Admin can delete a permanently disabled associate." });
    }
    const actor = await getAsync("SELECT role FROM admin WHERE id = ?", [req.auth.accountId]);
    if (String(actor?.role || "").trim().toLowerCase() !== "super admin") {
      return res.status(403).json({ error: "Only the primary Super Admin can delete a permanently disabled associate." });
    }
    if (!/^\d+$/.test(req.params.id)) {
      return res.status(400).json({ error: "Choose a valid associate account." });
    }
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0 || id === req.auth.accountId) {
      return res.status(400).json({ error: "Choose a valid associate account." });
    }

    await runAsync("BEGIN IMMEDIATE");
    const associate = await getAsync(
      "SELECT id, username, full_name, email, permanently_disabled FROM admin WHERE id = ? AND role = 'Associate Super Admin'",
      [id],
    );
    if (!associate) {
      await runAsync("ROLLBACK");
      return res.status(404).json({ error: "Associate Super Admin account not found." });
    }
    if (!associate.permanently_disabled) {
      await runAsync("ROLLBACK");
      return res.status(409).json({ error: "Permanently disable this associate before deleting the account." });
    }

    await runAsync("DELETE FROM auth_sessions WHERE account_type = 'admin' AND account_id = ?", [id]);
    await runAsync("DELETE FROM auth_challenges WHERE account_type = 'admin' AND account_id = ?", [id]);
    await runAsync("DELETE FROM recovery_codes WHERE account_type = 'admin' AND account_id = ?", [id]);
    // Historical activity_logs retain admin_id to preserve SHA-256 hash-chain continuity
    const deleted = await runAsync(
      "DELETE FROM admin WHERE id = ? AND role = 'Associate Super Admin' AND permanently_disabled = 1",
      [id],
    );
    if (!deleted.changes) {
      await runAsync("ROLLBACK");
      return res.status(409).json({ error: "The associate account changed before it could be deleted. Refresh and try again." });
    }
    await insertActivityLog(
      { adminId: req.auth.accountId },
      "delete",
      `Associate Super Admin: ${associate.full_name || associate.username} (${associate.email})`,
      "Permanently deleted a previously disabled associate account; existing audit history was retained",
    );
    await runAsync("COMMIT");
    res.json({ success: true, id });
  } catch (error) {
    try { await runAsync("ROLLBACK"); } catch (rollbackError) {
      console.error("Could not roll back associate account deletion:", rollbackError);
    }
    console.error("/api/super-admins/:id delete failed:", error);
    res.status(500).json({ error: "Could not delete the permanently disabled associate account." });
  }
});

app.post("/api/super-admins/setup", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    if (req.auth.accountType !== "admin") return res.status(403).json({ error: "Only a Super Admin can add an associate." });
    const actor = await getAsync("SELECT role FROM admin WHERE id = ?", [req.auth.accountId]);
    if (String(actor?.role || "").trim().toLowerCase() !== "super admin") {
      return res.status(403).json({ error: "Only the primary Super Admin can add an associate." });
    }
    if (!username || !email) return res.status(400).json({ error: "Enter the associate username and email." });
    if (username.length < 3 || /\s/.test(username)) {
      return res.status(400).json({ error: "Username must be at least 3 characters and cannot contain spaces." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Enter a valid institutional email address." });
    }

    const duplicate = await getAsync(
      "SELECT username, email FROM admin WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)",
      [username, email],
    );
    const duplicateSubAdmin = await getAsync(
      "SELECT username, email FROM sub_admin WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)",
      [username, email],
    );
    const conflict = duplicate || duplicateSubAdmin;
    if (conflict) {
      const sameUser = String(conflict.username || "").toLowerCase() === username.toLowerCase();
      return res.status(409).json({
        error: sameUser
          ? `Username "${username}" is already assigned to another account.`
          : `Email "${email}" is already assigned to another account.`,
      });
    }

    res.json(makeTotpSetup(username));
  } catch (error) {
    console.error("Failed to prepare associate Super Admin authenticator:", error);
    res.status(500).json({ error: "Could not prepare authenticator setup." });
  }
});

app.post("/api/super-admins", async (req, res) => {
  try {
    const fullName = String(req.body.fullName || "").trim();
    const username = String(req.body.username || "").trim();
    const email = String(req.body.email || "").trim();
    const password = String(req.body?.password || "");
    const totpSecret = String(req.body.totpSecret || "").trim().toUpperCase();
    const verificationCode = String(req.body.verificationCode || "").trim();
    const defaultAssocLen = await getRecoveryKeyLengthForRole("admin");
    const assocLenCheck = normalizeRecoveryKeyLength(req.body?.recoveryKeyLength ?? req.body?.keyLength, defaultAssocLen);
    if (!assocLenCheck.valid) {
      return res.status(400).json({ error: `Recovery key length must be between ${MIN_RECOVERY_KEY_LENGTH} and ${MAX_RECOVERY_KEY_LENGTH} characters.` });
    }

    if (req.auth.accountType !== "admin") return res.status(403).json({ error: "Only a Super Admin can add an associate." });
    const actor = await getAsync("SELECT role FROM admin WHERE id = ?", [req.auth.accountId]);
    if (String(actor?.role || "").trim().toLowerCase() !== "super admin") {
      return res.status(403).json({ error: "Only the primary Super Admin can add an associate." });
    }
    if (!fullName || !username || !email || !password || !totpSecret || !verificationCode) {
      return res.status(400).json({ error: "Complete all account fields and verify the authenticator code." });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: "The associate account password must be at least 8 characters." });
    }
    try {
      base32Decode(totpSecret);
    } catch {
      return res.status(400).json({ error: "The authenticator setup key is invalid. Restart the setup." });
    }
    const matchedAssociateStep = matchTotpStep(totpSecret, verificationCode);
    if (matchedAssociateStep === null) {
      return res.status(401).json({ error: "That authenticator code is not valid. Check the app code and try again." });
    }

    const duplicate = await getAsync(
      "SELECT id FROM admin WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)",
      [username, email],
    );
    const duplicateSubAdmin = await getAsync(
      "SELECT id FROM sub_admin WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)",
      [username, email],
    );
    if (duplicate || duplicateSubAdmin) {
      return res.status(409).json({ error: "The username or email is already assigned to an account." });
    }

    const generatedEmployeeId = `ASSOC-SA-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const hashedPassword = await hashPassword(password);
    const result = await runAsync(
      `INSERT INTO admin (
        employee_id, username, full_name, role, email, password, department,
        two_factor_enabled, totp_secret, last_totp_step, created_at
      ) VALUES (?, ?, ?, 'Associate Super Admin', ?, ?, 'Super Admin', 1, ?, ?, CURRENT_TIMESTAMP)`,
      [generatedEmployeeId, username, fullName, email.toLowerCase(), hashedPassword, encryptTotpSecret(totpSecret), matchedAssociateStep],
    );
    const recoveryCodes = createRecoveryCodes({ keyLength: assocLenCheck.value });
    for (const recoveryCode of recoveryCodes) {
      await runAsync(
        "INSERT INTO recovery_codes (account_type, account_id, code_hash) VALUES ('admin', ?, ?)",
        [result.lastID, hashRecoveryCode(recoveryCode)],
      );
    }
    await insertActivityLog(
      { adminId: req.auth.accountId },
      "add",
      `Associate Super Admin: ${fullName} (${email})`,
      `Created an associate Super Admin account for ${username} with authenticator-based 2FA (${assocLenCheck.value}-char recovery keys)`,
    );

    res.status(201).json({
      id: result.lastID,
      username,
      full_name: fullName,
      email: email.toLowerCase(),
      role: "Associate Super Admin",
      two_factor_enabled: true,
      recoveryKeyLength: assocLenCheck.value,
      recoveryCodes,
    });
  } catch (error) {
    console.error("/api/super-admins POST failed:", error);
    res.status(500).json({ error: "Failed to create associate Super Admin account." });
  }
});

const formatPublicSubAdminEmployeeId = (value) => {
  const trimmed = String(value || "").trim();
  if (!trimmed || trimmed.startsWith("INTERNAL-SUBADMIN-")) return null;
  return trimmed;
};

const sanitizeSubAdminAccountRow = (row) => (
  row
    ? { ...row, employee_id: formatPublicSubAdminEmployeeId(row.employee_id) }
    : row
);

app.get("/api/admin-users", async (req, res) => {
  try {
    const users = await allAsync(`
      SELECT
        id,
        employee_id,
        username,
        full_name,
        position,
        contact,
        address,
        profile,
        email,
        department,
        last_login,
        CASE WHEN two_factor_enabled = 1 OR (totp_secret IS NOT NULL AND TRIM(totp_secret) != '') THEN 1 ELSE 0 END AS two_factor_enabled
      FROM sub_admin
      ORDER BY department, id
    `);

    const actor = req.auth.accountType === "admin"
      ? await getAsync("SELECT role FROM admin WHERE id = ?", [req.auth.accountId])
      : null;
    res.json({
      accounts: users.map(sanitizeSubAdminAccountRow),
      canTransfer: String(actor?.role || "").trim().toLowerCase() === "super admin",
    });
  } catch (error) {
    console.error("/api/admin-users failed:", error);

    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : "Failed to load sub admin users.",
    });
  }
});

app.post("/api/admin-users/setup", async (req, res) => {
  if (req.auth.accountType !== "admin") {
    return res.status(403).json({ error: "Only a Super Admin can enroll Sub Admin accounts." });
  }
  const employeeId = String(req.body?.employee_id || "").trim();
  const username = String(req.body?.username || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const normalizedDepartment = normalizeDepartmentValue(req.body?.department);
  const departmentValues = getDepartmentFilterValues(normalizedDepartment);
  if (!username || !email || !departmentValues.length) {
    return res.status(400).json({ error: "Enter the username, email, and a supported department." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  if (!allowAuthenticationAttempt(req, res, `sub-admin-enrollment:${username}`)) return;

  try {
    const actor = await getAsync("SELECT role FROM admin WHERE id = ?", [req.auth.accountId]);
    if (!actor) return res.status(403).json({ error: "The Super Admin account is not available." });
    const occupied = await getAsync(
      `SELECT id FROM sub_admin WHERE department IN (${departmentValues.map(() => "?").join(", ")}) LIMIT 1`,
      departmentValues,
    );
    if (occupied) return res.status(409).json({ error: "There is already a Sub Admin assigned to this department." });
    const duplicate = employeeId
      ? await getAsync(
        `SELECT id FROM admin WHERE employee_id = ? OR LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)
           UNION ALL
           SELECT id FROM sub_admin WHERE employee_id = ? OR LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)
           LIMIT 1`,
        [employeeId, username, email, employeeId, username, email],
      )
      : await getAsync(
        `SELECT id FROM admin WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)
           UNION ALL
           SELECT id FROM sub_admin WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)
           LIMIT 1`,
        [username, email, username, email],
      );
    if (duplicate) return res.status(409).json({ error: "That username or email is already assigned to an account." });
    res.json(makeTotpSetup(username));
  } catch (error) {
    console.error("/api/admin-users/setup failed:", error);
    res.status(500).json({ error: "Could not prepare Sub Admin authenticator setup." });
  }
});

app.post("/api/admin-users", async (req, res) => {
  try {
    if (req.auth.accountType !== "admin") return res.status(403).json({ error: "Only a Super Admin can manage Sub Admin accounts." });
    const { employee_id, username, full_name, role, contact, address, profile, email, department } = req.body || {};
    const password = String(req.body?.password || "");
    const totpSecret = String(req.body?.totpSecret || "").trim().toUpperCase();
    const verificationCode = String(req.body?.verificationCode || "").trim();
    const defaultSubLen = await getRecoveryKeyLengthForRole("sub_admin");
    const subLenCheck = normalizeRecoveryKeyLength(req.body?.recoveryKeyLength ?? req.body?.keyLength, defaultSubLen);
    if (!subLenCheck.valid) {
      return res.status(400).json({ error: `Recovery key length must be between ${MIN_RECOVERY_KEY_LENGTH} and ${MAX_RECOVERY_KEY_LENGTH} characters.` });
    }
    const employeeId = String(employee_id || "").trim();
    const normalizedUsername = String(username || "").trim();
    const normalizedFullName = String(full_name || "").trim();
    const normalizedEmail = String(email || "").trim().toLowerCase();
    if (!normalizedUsername || !normalizedFullName || !normalizedEmail || !department || !password || !totpSecret || !verificationCode) {
      return res.status(400).json({ error: "Complete the account details, authenticator setup, and 6-digit code verification." });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: "Use a password with at least 8 characters." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    const normalizedDepartment = normalizeDepartmentValue(department);
    const departmentValues = getDepartmentFilterValues(normalizedDepartment);
    if (!departmentValues.length) return res.status(400).json({ error: "Choose one of the four supported departments." });
    if (!allowAuthenticationAttempt(req, res, `sub-admin-create:${normalizedUsername}`)) return;
    try {
      base32Decode(totpSecret);
    } catch {
      return res.status(400).json({ error: "The authenticator setup key is invalid. Restart enrollment." });
    }
    const matchedSubAdminStep = matchTotpStep(totpSecret, verificationCode);
    if (matchedSubAdminStep === null) {
      return res.status(401).json({ error: "The authenticator code is invalid or expired. Check the code and try again." });
    }

    const hashedPassword = await hashPassword(password);
    await runAsync("BEGIN IMMEDIATE");
    const occupied = await getAsync(
      `SELECT id FROM sub_admin WHERE department IN (${departmentValues.map(() => "?").join(", ")}) LIMIT 1`,
      departmentValues,
    );
    if (occupied) {
      await runAsync("ROLLBACK");
      return res.status(409).json({ error: "There is already a Sub Admin assigned to this department." });
    }
    const duplicate = employeeId
      ? await getAsync(
        `SELECT id FROM admin WHERE employee_id = ? OR LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)
           UNION ALL
           SELECT id FROM sub_admin WHERE employee_id = ? OR LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)
           LIMIT 1`,
        [employeeId, normalizedUsername, normalizedEmail, employeeId, normalizedUsername, normalizedEmail],
      )
      : await getAsync(
        `SELECT id FROM admin WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)
           UNION ALL
           SELECT id FROM sub_admin WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)
           LIMIT 1`,
        [normalizedUsername, normalizedEmail, normalizedUsername, normalizedEmail],
      );
    if (duplicate) {
      await runAsync("ROLLBACK");
      return res.status(409).json({ error: "That username or email is already assigned to an account." });
    }
    const storedEmployeeId = employeeId || `INTERNAL-SUBADMIN-${Date.now()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const { lastID } = await runAsync(
      `INSERT INTO sub_admin (
        employee_id, username, full_name, position, contact, address, profile, email, password,
        department, two_factor_enabled, totp_secret, last_totp_step
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [storedEmployeeId, normalizedUsername, normalizedFullName, String(role || "").trim(),
        String(contact || "").trim(), String(address || "").trim(), String(profile || "").trim(), normalizedEmail, hashedPassword,
        normalizedDepartment, encryptTotpSecret(totpSecret), matchedSubAdminStep],
    );
    const recoveryCodes = createRecoveryCodes({ keyLength: subLenCheck.value });
    for (const recoveryCode of recoveryCodes) {
      await runAsync(
        "INSERT INTO recovery_codes (account_type, account_id, code_hash) VALUES ('sub_admin', ?, ?)",
        [lastID, hashRecoveryCode(recoveryCode)],
      );
    }
    await insertActivityLog(
      { adminId: req.auth.accountId },
      "add",
      `Sub Admin: ${normalizedFullName} (${normalizedEmail}) — ${normalizedDepartment}`,
      `Created a Sub Admin account with authenticator-based 2FA for ${normalizedUsername} (${subLenCheck.value}-char recovery keys)`,
    );
    await runAsync("COMMIT");

    const account = sanitizeSubAdminAccountRow(await getAsync(
      `SELECT id, employee_id, username, full_name, position, contact, address, profile, email,
              department, last_login, two_factor_enabled
       FROM sub_admin WHERE id = ?`,
      [lastID],
    ));
    res.status(201).json({ ...account, recoveryKeyLength: subLenCheck.value, recoveryCodes });
  } catch (error) {
    try { await runAsync("ROLLBACK"); } catch (rollbackError) {
      console.error("Could not roll back Sub Admin account creation:", rollbackError);
    }
    console.error("/api/admin-users POST failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to create admin user." });
  }
});

app.put("/api/admin-users/:id", async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: "Invalid user ID." });
    }

    const { username, full_name, role, contact, address, profile, email } = req.body;
    const normalizedUsername = typeof username === "string" ? username.trim() : "";
    const normalizedFullName = typeof full_name === "string" ? full_name.trim() : "";
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!normalizedUsername || !normalizedFullName || !normalizedEmail || !normalizedEmail.includes("@")) {
      return res.status(400).json({ error: "Valid username, full name, and email are required." });
    }
    const normalizedContact = normalizeContactNumberInput(contact);
    if (!normalizedContact.valid) {
      return res.status(400).json({
        error: `Contact number must contain up to ${CONTACT_NUMBER_MAX_DIGITS} digits only.`,
      });
    }
    const duplicateSubAdmin = await getAsync(
      "SELECT id FROM sub_admin WHERE (username = ? OR LOWER(TRIM(email)) = ?) AND id != ? LIMIT 1",
      [normalizedUsername, normalizedEmail, id],
    );
    if (duplicateSubAdmin) {
      return res.status(409).json({ error: "Another Sub-Admin account already uses that username or email." });
    }
    const sql = `
      UPDATE sub_admin
      SET username = ?, full_name = ?, position = ?, contact = ?, address = ?, profile = ?, email = ?
      WHERE id = ?
    `;

    const { changes } = await runAsync(sql, [
      normalizedUsername,
      normalizedFullName,
      role || "",
      normalizedContact.value || "",
      address || "",
      profile || "",
      normalizedEmail,
      id,
    ]);

    if (changes === 0) {
      return res.status(404).json({ error: "Admin user not found." });
    }

    const rows = await allAsync(
      `SELECT id, employee_id, username, full_name, position, contact, address, profile, email, department, last_login, two_factor_enabled
       FROM sub_admin WHERE id = ?`,
      [id],
    );
    const updatedUser = sanitizeSubAdminAccountRow(rows[0]);
    await insertActivityLog(
      getActor(req),
      "edit",
      `Sub Admin: ${updatedUser?.full_name || updatedUser?.username || id} (${updatedUser?.department || "Unassigned"})`,
      `Updated department Sub-Admin account (${updatedUser?.username || id})`,
    );
    res.json({ ...updatedUser, account: updatedUser });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to update admin user.";
    if (/UNIQUE constraint failed/i.test(msg)) {
      return res.status(409).json({ error: "Another Sub-Admin account already uses that username or email." });
    }
    console.error("/api/admin-users PUT failed:", error);
    res.status(500).json({ error: msg });
  }
});

app.post("/api/admin-users/:id/transfer", async (req, res) => {
  const idText = String(req.params.id);
  const username = String(req.body?.username || "").trim();
  const fullName = String(req.body?.full_name || "").trim();
  const position = String(req.body?.role || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (req.auth.accountType !== "admin") {
    return res.status(403).json({ error: "Only the primary Super Admin can transfer a Sub Admin account." });
  }
  if (!/^\d+$/.test(idText) || !username || !fullName || !email || password.length < 8) {
    return res.status(400).json({ error: "Enter the successor's name, username, email, and an initial password of at least 8 characters." });
  }
  const id = Number(idText);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Choose a valid Sub Admin account." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Enter a valid successor email address." });
  }
  if (!allowAuthenticationAttempt(req, res, `account-transfer:${id}`)) return;

  try {
    const actor = await getAsync("SELECT role FROM admin WHERE id = ?", [req.auth.accountId]);
    if (String(actor?.role || "").trim().toLowerCase() !== "super admin") {
      return res.status(403).json({ error: "Only the primary Super Admin can transfer a Sub Admin account." });
    }
    const passwordHash = await hashPassword(password);
    await runAsync("BEGIN IMMEDIATE");
    const previousAccount = await getAsync(
      "SELECT id, full_name, username, department FROM sub_admin WHERE id = ?",
      [id],
    );
    if (!previousAccount) {
      await runAsync("ROLLBACK");
      return res.status(404).json({ error: "Sub Admin account not found." });
    }
    const duplicate = await getAsync(
      `SELECT id FROM admin WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)
       UNION ALL
       SELECT id FROM sub_admin WHERE id != ? AND (LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?))
       LIMIT 1`,
      [username, email, id, username, email],
    );
    if (duplicate) {
      await runAsync("ROLLBACK");
      return res.status(409).json({ error: "That username or email is already assigned to another account." });
    }

    const updated = await runAsync(
      `UPDATE sub_admin
       SET username = ?, full_name = ?, position = ?, email = ?, password = ?,
           two_factor_enabled = 0, totp_secret = NULL
       WHERE id = ?`,
      [username, fullName, position, email, passwordHash, id],
    );
    if (!updated.changes) {
      await runAsync("ROLLBACK");
      return res.status(404).json({ error: "Sub Admin account not found." });
    }
    await runAsync("DELETE FROM recovery_codes WHERE account_type = 'sub_admin' AND account_id = ?", [id]);
    await runAsync("DELETE FROM auth_sessions WHERE account_type = 'sub_admin' AND account_id = ?", [id]);
    await runAsync("DELETE FROM auth_challenges WHERE account_type = 'sub_admin' AND account_id = ?", [id]);
    await insertActivityLog(
      { adminId: req.auth.accountId },
      "update",
      `Sub Admin account: ${previousAccount.department}`,
      `Transferred department account from ${previousAccount.full_name || previousAccount.username} to ${fullName} (${username}); revoked prior sessions and reset authenticator enrollment`,
    );
    await runAsync("COMMIT");

    const successor = await getAsync(
      `SELECT id, employee_id, username, full_name, position, contact, address, profile, email,
              department, last_login, two_factor_enabled
       FROM sub_admin WHERE id = ?`,
      [id],
    );
    res.json({ account: sanitizeSubAdminAccountRow(successor), previousAccessRevoked: true, requiresAuthenticatorEnrollment: true });
  } catch (error) {
    try { await runAsync("ROLLBACK"); } catch (rollbackError) {
      console.error("Could not roll back Sub Admin account transfer:", rollbackError);
    }
    console.error("/api/admin-users/:id/transfer failed:", error);
    res.status(500).json({ error: "Could not transfer the Sub Admin account." });
  }
});

app.delete("/api/admin-users/:id", async (req, res) => {
  try {
    if (req.auth?.accountType !== "admin") {
      return res.status(403).json({ error: "Only a Super Admin can remove Sub Admin accounts." });
    }
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid user ID." });
    }

    await runAsync("BEGIN IMMEDIATE");
    const existingUser = await getAsync(
      `SELECT id, username, full_name, department FROM sub_admin WHERE id = ?`,
      [id],
    );
    if (!existingUser) {
      await runAsync("ROLLBACK");
      return res.status(404).json({ error: "Admin user not found." });
    }

    await runAsync("DELETE FROM auth_sessions WHERE account_type = 'sub_admin' AND account_id = ?", [id]);
    await runAsync("DELETE FROM auth_challenges WHERE account_type = 'sub_admin' AND account_id = ?", [id]);
    await runAsync("DELETE FROM recovery_codes WHERE account_type = 'sub_admin' AND account_id = ?", [id]);

    const { changes } = await runAsync(`DELETE FROM sub_admin WHERE id = ?`, [id]);
    if (changes === 0) {
      await runAsync("ROLLBACK");
      return res.status(404).json({ error: "Admin user not found." });
    }

    await insertActivityLog(
      getActor(req),
      "delete",
      `Sub Admin: ${existingUser.full_name || existingUser.username} (${existingUser.department || "Unassigned"})`,
      `Removed department Sub-Admin account (${existingUser.username}); revoked sessions and retained audit history`,
    );
    await runAsync("COMMIT");

    res.json({ success: true, id });
  } catch (error) {
    try {
      await runAsync("ROLLBACK");
    } catch {
      // Ignore rollback error if transaction was not active
    }
    console.error("/api/admin-users DELETE failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to delete admin user." });
  }
});

// Debug endpoint to see all sub_admin records (disabled unless SVMS_ENABLE_DEBUG_ROUTES=1)
app.get("/api/debug/sub-admin-all", async (req, res) => {
  if (process.env.SVMS_ENABLE_DEBUG_ROUTES !== "1") {
    return res.status(404).json({ error: "Not found" });
  }
  if (req.auth?.accountType !== "admin") {
    return res.status(403).json({ error: "Super Admin privileges required." });
  }
  try {
    const users = await allAsync(`
      SELECT id, employee_id, username, full_name, position, department FROM sub_admin ORDER BY id
    `);
    res.json({ count: users.length, records: users });
  } catch (error) {
    console.error("/api/debug/sub-admin-all failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load debug data." });
  }
});

const buildActiveUnresolvedViolationClause = (alias = "v") => `(
  LOWER(TRIM(COALESCE(${alias}.status, ''))) NOT IN ('resolved', 'closed', 'dismissed', 'completed')
  AND NULLIF(TRIM(COALESCE(${alias}.date_resolved, '')), '') IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM investigations i_res
    WHERE i_res.complaint_id = ${alias}.complaint_id
      AND (
        LOWER(TRIM(COALESCE(i_res.current_status, ''))) IN ('resolved', 'closed', 'dismissed', 'completed')
        OR NULLIF(TRIM(COALESCE(i_res.date_resolved, '')), '') IS NOT NULL
      )
  )
)`;

const appendStudentSearchConditions = (whereConditions, params, searchRaw, alias = "s") => {
  const tokens = String(searchRaw || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4);
  const ftsTokens = hasStudentsFts ? tokens.filter((token) => [...token].length >= 3) : [];
  const likeTokens = hasStudentsFts ? tokens.filter((token) => [...token].length < 3) : tokens;
  if (ftsTokens.length > 0) {
    const ftsQuery = ftsTokens.map((token) => `"${token.replace(/"/g, '""')}"`).join(" ");
    whereConditions.push(
      `${alias}.student_id IN (SELECT rowid FROM students_fts WHERE students_fts MATCH ?)`,
    );
    params.push(ftsQuery);
  }
  for (const token of likeTokens) {
    const likePattern = `%${token}%`;
    whereConditions.push(`(
      LOWER(COALESCE(${alias}.full_name, '')) LIKE ?
      OR LOWER(COALESCE(${alias}.student_number, '')) LIKE ?
      OR LOWER(COALESCE(${alias}.section, '')) LIKE ?
      OR LOWER(COALESCE(${alias}.year_level, '')) LIKE ?
      OR LOWER(COALESCE(${alias}.department, '')) LIKE ?
      OR LOWER(COALESCE(${alias}.strand, '')) LIKE ?
    )`);
    params.push(likePattern, likePattern, likePattern, likePattern, likePattern, likePattern);
  }
};

app.get("/api/students/search", async (req, res) => {
  try {
    return await sendCachedOrComputeJson(
      "students_search",
      req,
      res,
      async () => {
        const departmentParam = req.auth.accountType === "sub_admin"
          ? req.auth.department
          : req.query.department?.toString();
        const departmentFiltersLower = getStudentDeptFilterValues(departmentParam);
        const enrollmentStatusParam = String(req.query.enrollment_status || "").trim().toLowerCase();
        const includeInactive = req.query.include_inactive === "true" || enrollmentStatusParam === "all";
        const q = String(req.query.q ?? req.query.search ?? "").trim();
        const parsedLimit = Number.parseInt(String(req.query.limit || "25"), 10);
        const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 50) : 25;

        const whereConditions = [
          "UPPER(COALESCE(s.student_number, '')) NOT LIKE 'OFFICER-%'",
          "NULLIF(TRIM(COALESCE(s.full_name, '')), '') IS NOT NULL",
        ];
        const params = [];
        if (departmentFiltersLower.length === 1) {
          whereConditions.push("LOWER(TRIM(COALESCE(s.department, ''))) = ?");
          params.push(departmentFiltersLower[0]);
        } else if (departmentFiltersLower.length > 1) {
          whereConditions.push(`LOWER(TRIM(COALESCE(s.department, ''))) IN (${departmentFiltersLower.map(() => "?").join(", ")})`);
          params.push(...departmentFiltersLower);
        }
        if (!includeInactive) {
          const targetStatus =
            enrollmentStatusParam === "graduated"
              ? "'graduated'"
              : enrollmentStatusParam === "inactive"
                ? "'inactive'"
                : "'active'";
          whereConditions.push(`LOWER(COALESCE(NULLIF(TRIM(s.enrollment_status), ''), 'active')) = ${targetStatus}`);
        }
        const searchSelectCols = `
          SELECT
            s.student_id,
            s.student_number,
            s.full_name,
            s.gender,
            s.department,
            s.year_level,
            s.strand,
            s.section,
            s.contactNo,
            s.email,
            s.guardian_name,
            s.address,
            COALESCE(NULLIF(TRIM(s.enrollment_status), ''), 'Active') AS enrollment_status`;
        const qLower = q.toLowerCase();

        if (q && !qLower.includes("%") && !qLower.includes("_")) {
          const collected = [];
          const seenIds = new Set();
          const appendUniqueRows = (rows) => {
            for (const row of rows) {
              const sid = Number(row.student_id);
              if (!seenIds.has(sid)) {
                seenIds.add(sid);
                collected.push(row);
              }
            }
          };

          // Tier 0: Exact student number lookup (indexed)
          const tier0Rows = await allAsync(
            `${searchSelectCols}
             FROM students AS s
             WHERE ${[...whereConditions, "LOWER(TRIM(COALESCE(s.student_number, ''))) = ?"].join(" AND ")}
             ORDER BY s.full_name COLLATE NOCASE ASC, s.student_id DESC
             LIMIT ?`,
            [...params, qLower, limit],
          );
          appendUniqueRows(tier0Rows);

          // Tier 1: Prefix full_name lookup using COLLATE NOCASE index range (stops at LIMIT without scanning 20k rows)
          if (collected.length < limit) {
            const tier1Conditions = [
              ...whereConditions,
              "s.full_name COLLATE NOCASE >= ?",
              "s.full_name COLLATE NOCASE < ?",
            ];
            if (seenIds.size > 0) {
              tier1Conditions.push(`s.student_id NOT IN (${[...seenIds].map(() => "?").join(", ")})`);
            }
            const tier1Rows = await allAsync(
              `${searchSelectCols}
               FROM students AS s
               WHERE ${tier1Conditions.join(" AND ")}
               ORDER BY s.full_name COLLATE NOCASE ASC, s.student_id DESC
               LIMIT ?`,
              [...params, qLower, `${qLower}\uffff`, ...seenIds, limit - collected.length],
            );
            appendUniqueRows(tier1Rows);
          }

          // Tier 2: Substring/multi-field FTS5 + fallback search for remaining slots
          if (collected.length < limit) {
            const tier2Conditions = [...whereConditions];
            const tier2Params = [...params];
            appendStudentSearchConditions(tier2Conditions, tier2Params, q, "s");
            if (seenIds.size > 0) {
              tier2Conditions.push(`s.student_id NOT IN (${[...seenIds].map(() => "?").join(", ")})`);
              tier2Params.push(...seenIds);
            }
            const tier2Rows = await allAsync(
              `${searchSelectCols}
               FROM students AS s
               WHERE ${tier2Conditions.join(" AND ")}
               ORDER BY s.full_name COLLATE NOCASE ASC, s.student_id DESC
               LIMIT ?`,
              [...tier2Params, limit - collected.length],
            );
            appendUniqueRows(tier2Rows);
          }

          return collected;
        }

        if (q) {
          appendStudentSearchConditions(whereConditions, params, q, "s");
        }
        const whereClause = `WHERE ${whereConditions.join(" AND ")}`;
        const orderClause = qLower
          ? `ORDER BY
               CASE
                 WHEN LOWER(TRIM(COALESCE(s.student_number, ''))) = ? THEN 0
                 WHEN LOWER(COALESCE(s.full_name, '')) LIKE ? THEN 1
                 ELSE 2
               END,
               s.full_name COLLATE NOCASE ASC,
               s.student_id DESC`
          : `ORDER BY s.created_at DESC, s.student_id DESC`;
        if (qLower) {
          params.push(qLower, `${qLower}%`);
        }
        params.push(limit);

        return await allAsync(
          `${searchSelectCols}
           FROM students AS s
           ${whereClause}
           ${orderClause}
           LIMIT ?`,
          params,
        );
      },
      ["students"],
    );
  } catch (error) {
    console.error("/api/students/search failed:", error);
    res.status(500).json({ error: "Failed to search student records." });
  }
});

app.get("/api/students", async (req, res) => {
  try {
    const departmentParam = req.auth.accountType === "sub_admin"
      ? req.auth.department
      : req.query.department?.toString();
    const departmentFilters = getDepartmentFilterValues(departmentParam);
    const departmentFiltersLower = departmentFilters.map((d) => d.trim().toLowerCase());
    const violationsOnly = req.query.violations_only === "true";
    if (violationsOnly && !departmentFiltersLower.length) {
      return res.status(400).json({ error: "A valid department is required when filtering students by violations." });
    }

    return await sendCachedOrComputeJson("students", req, res, async () => {
      const activeSchoolYear = await getActiveSchoolYearSetting();
      const activeYearCtx = {
        activeSchoolYear,
        selectedSchoolYear: activeSchoolYear,
        isAllYears: false,
        isArchivedView: false,
      };
      const includeResolved = req.query.include_resolved === "true";
      const enrollmentStatusParam = String(req.query.enrollment_status || "").trim().toLowerCase();
      const includeInactive = req.query.include_inactive === "true" || enrollmentStatusParam === "all";
      const searchParam = String(req.query.search || "").trim();
      const yearLevelParam = String(req.query.year_level || "").trim().toLowerCase();
      const strandParam = String(req.query.strand || "").trim().toLowerCase();
      const rawLimit = req.query.limit !== undefined ? Number.parseInt(String(req.query.limit), 10) : NaN;
      const isPaginated = Number.isFinite(rawLimit) && rawLimit > 0;
      const limit = isPaginated ? Math.min(Math.max(rawLimit, 1), 250) : 0;
      const requestedPage = Math.max(Number.parseInt(String(req.query.page || "1"), 10) || 1, 1);

      const departmentPlaceholders = departmentFiltersLower.map(() => "?").join(", ");
      const whereConditions = [
        "UPPER(COALESCE(s.student_number, '')) NOT LIKE 'OFFICER-%'",
        "NULLIF(TRIM(COALESCE(s.full_name, '')), '') IS NOT NULL",
      ];
      const studentDeptFiltersLower = getStudentDeptFilterValues(departmentParam);
      const studentQueryParams = [];
      if (studentDeptFiltersLower.length === 1) {
        whereConditions.push("LOWER(TRIM(COALESCE(s.department, ''))) = ?");
        studentQueryParams.push(studentDeptFiltersLower[0]);
      } else if (studentDeptFiltersLower.length > 1) {
        whereConditions.push(`LOWER(TRIM(COALESCE(s.department, ''))) IN (${studentDeptFiltersLower.map(() => "?").join(", ")})`);
        studentQueryParams.push(...studentDeptFiltersLower);
      }
      if (!violationsOnly && !includeInactive) {
        const targetEnrollmentStatus =
          enrollmentStatusParam === "graduated"
            ? "'graduated'"
            : enrollmentStatusParam === "inactive"
              ? "'inactive'"
              : "'active'";
        whereConditions.push(`LOWER(COALESCE(NULLIF(TRIM(s.enrollment_status), ''), 'active')) = ${targetEnrollmentStatus}`);
      }
      if (yearLevelParam && yearLevelParam !== "all") {
        whereConditions.push("LOWER(TRIM(COALESCE(s.year_level, ''))) = ?");
        studentQueryParams.push(yearLevelParam);
      }
      if (strandParam && strandParam !== "all") {
        whereConditions.push("LOWER(TRIM(COALESCE(s.strand, ''))) = ?");
        studentQueryParams.push(strandParam);
      }
      if (searchParam) {
        appendStudentSearchConditions(whereConditions, studentQueryParams, searchParam, "s");
      }
      const whereClause = whereConditions.length ? `WHERE ${whereConditions.join(" AND ")}` : "";

      const vCountSyParams = [];
      const vCountSyClause = buildSchoolYearClause("v", activeYearCtx, vCountSyParams);
      const cCountSyParams = [];
      const cCountSyClause = buildSchoolYearClause("c", activeYearCtx, cCountSyParams);
      const iCountSyParams = [];
      const iCountSyClause = buildSchoolYearClause("i", activeYearCtx, iCountSyParams);

      const baseSelectSql = `
      SELECT
        s.student_id,
        s.student_number,
        s.full_name,
        s.gender,
        s.department,
        s.year_level,
        s.strand,
        s.section,
        s.contactNo,
        s.email,
        s.guardian_name,
        s.address,
        s.profile_photo,
        COALESCE(NULLIF(TRIM(s.enrollment_status), ''), 'Active') AS enrollment_status,
        s.created_at
      FROM students AS s
      ${whereClause}
      ORDER BY s.created_at DESC, s.student_id DESC
    `;

      let rows;
      let totalCount = 0;
      let totalPages = 1;
      let page = requestedPage;
      let scopedIds = null;
      let scopedNums = null;

      if (isPaginated && !violationsOnly) {
        const countRow = await getAsync(
          `SELECT COUNT(*) AS count FROM students AS s ${whereClause}`,
          studentQueryParams,
        );
        totalCount = Number(countRow?.count || 0);
        totalPages = Math.max(1, Math.ceil(totalCount / limit));
        page = Math.min(requestedPage, totalPages);
        const offset = (page - 1) * limit;
        rows = await allAsync(`${baseSelectSql} LIMIT ? OFFSET ?`, [...studentQueryParams, limit, offset]);
        if (rows.length === 0) {
          return { records: [], totalCount, page, limit, totalPages };
        }
        scopedIds = [...new Set(rows.map((r) => Number(r.student_id)).filter((id) => Number.isInteger(id) && id > 0))];
        scopedNums = [...new Set(rows.map((r) => String(r.student_number || "").trim().toLowerCase()).filter(Boolean))];
      } else {
        rows = await allAsync(baseSelectSql, studentQueryParams);
      }

      const buildScopeFilter = (aliasIdCol, aliasNumCol, paramsArr) => {
        if (!scopedIds) return "";
        const sub = [];
        if (scopedIds.length > 0) {
          sub.push(`${aliasIdCol} IN (${scopedIds.map(() => "?").join(", ")})`);
          paramsArr.push(...scopedIds);
        }
        if (scopedNums && scopedNums.length > 0 && aliasNumCol) {
          sub.push(`LOWER(TRIM(${aliasNumCol})) IN (${scopedNums.map(() => "?").join(", ")})`);
          paramsArr.push(...scopedNums);
        }
        return sub.length > 0 ? ` AND (${sub.join(" OR ")})` : " AND 1=0";
      };

      const scopedViolParams = [...vCountSyParams];
      const scopedViolFilter = buildScopeFilter("v.student_id", "v.student_number", scopedViolParams);
      const scopedLinkedParams = [];
      const scopedLinkedFilter = buildScopeFilter("student_id", "student_number", scopedLinkedParams);

      const [yearViolations, allLinkedViolations] = await Promise.all([
        allAsync(
          `SELECT v.violation_id, v.student_id, LOWER(TRIM(COALESCE(v.student_number, ''))) AS norm_num,
                  LOWER(TRIM(COALESCE(v.department, ''))) AS norm_dept, v.complaint_id,
                  LOWER(TRIM(COALESCE(v.status, ''))) AS norm_status, NULLIF(TRIM(COALESCE(v.date_resolved, '')), '') AS trimmed_resolved
           FROM violations AS v
           WHERE (${vCountSyClause})${scopedViolFilter}`,
          scopedViolParams,
        ),
        allAsync(
          `SELECT violation_id, complaint_id, student_id, LOWER(TRIM(COALESCE(student_number, ''))) AS norm_num
           FROM violations
           WHERE complaint_id IS NOT NULL${scopedLinkedFilter}`,
          scopedLinkedParams,
        ),
      ]);

      const linkedCids = scopedIds
        ? [...new Set(allLinkedViolations.map((lv) => Number(lv.complaint_id)).filter((cid) => Number.isInteger(cid) && cid > 0))]
        : [];
      const scopedCompParams = [...cCountSyParams];
      const scopedCompFilter = scopedIds
        ? ` AND (${[
            ...(scopedIds.length > 0 ? [`c.student_id IN (${scopedIds.map(() => "?").join(", ")})`] : []),
            ...(scopedNums.length > 0
              ? [`LOWER(TRIM(COALESCE(c.complainant_student_number, ''))) IN (${scopedNums.map(() => "?").join(", ")})`]
              : []),
            ...(linkedCids.length > 0 ? [`c.complaint_id IN (${linkedCids.map(() => "?").join(", ")})`] : []),
          ].join(" OR ") || "1=0"})`
        : "";
      if (scopedIds && scopedIds.length > 0) scopedCompParams.push(...scopedIds);
      if (scopedNums && scopedNums.length > 0) scopedCompParams.push(...scopedNums);
      if (scopedIds && linkedCids.length > 0) scopedCompParams.push(...linkedCids);

      const scopedInvParams = [...iCountSyParams];
      const scopedInvFilter = scopedIds
        ? ` AND (${[
            ...(scopedIds.length > 0 ? [`i.student_id IN (${scopedIds.map(() => "?").join(", ")})`] : []),
            ...(linkedCids.length > 0 ? [`i.complaint_id IN (${linkedCids.map(() => "?").join(", ")})`] : []),
          ].join(" OR ") || "1=0"})`
        : "";
      if (scopedIds && scopedIds.length > 0) scopedInvParams.push(...scopedIds);
      if (scopedIds && linkedCids.length > 0) scopedInvParams.push(...linkedCids);

      const violComplaintIds = [
        ...new Set(yearViolations.map((v) => Number(v.complaint_id)).filter((cid) => Number.isInteger(cid) && cid > 0)),
      ];

      const [yearComplaints, yearInvestigations, resolvedInvRows] = await Promise.all([
        allAsync(
          `SELECT c.complaint_id, c.student_id, LOWER(TRIM(COALESCE(c.complainant_student_number, ''))) AS norm_num
           FROM complaints AS c
           WHERE (${cCountSyClause})${scopedCompFilter}`,
          scopedCompParams,
        ),
        allAsync(
          `SELECT i.investigation_id, i.student_id, i.complaint_id
           FROM investigations AS i
           WHERE (${iCountSyClause})${scopedInvFilter}`,
          scopedInvParams,
        ),
        violComplaintIds.length > 0
          ? allAsync(
              `SELECT DISTINCT complaint_id FROM investigations
               WHERE complaint_id IN (${violComplaintIds.map(() => "?").join(", ")})
                 AND (LOWER(TRIM(COALESCE(current_status, ''))) IN ('resolved', 'closed', 'dismissed', 'completed')
                      OR NULLIF(TRIM(COALESCE(date_resolved, '')), '') IS NOT NULL)`,
              violComplaintIds,
            )
          : Promise.resolve([]),
      ]);

      const resolvedInvComplaints = new Set(resolvedInvRows.map((r) => Number(r.complaint_id)));
      const deptFilterSet = new Set(departmentFiltersLower);
      const closedStatuses = new Set(["resolved", "closed", "dismissed", "completed"]);
      const addMapSet = (map, key, val) => {
        if (!key && key !== 0) return;
        let set = map.get(key);
        if (!set) {
          set = new Set();
          map.set(key, set);
        }
        set.add(val);
      };
      const mergeSetCount = (setA, setB) => {
        if (!setA && !setB) return 0;
        if (!setA) return setB.size;
        if (!setB) return setA.size;
        let count = setA.size;
        for (const v of setB) {
          if (!setA.has(v)) count += 1;
        }
        return count;
      };

      const activeVBySid = new Map();
      const activeVByNum = new Map();
      const resolvedVBySid = new Map();
      const resolvedVByNum = new Map();
      for (const v of yearViolations) {
        if (violationsOnly && v.norm_dept && !deptFilterSet.has(v.norm_dept)) continue;
        const isActive =
          !closedStatuses.has(v.norm_status) &&
          !v.trimmed_resolved &&
          !(v.complaint_id && resolvedInvComplaints.has(Number(v.complaint_id)));
        const vid = Number(v.violation_id);
        if (isActive) {
          if (v.student_id) addMapSet(activeVBySid, Number(v.student_id), vid);
          if (v.norm_num) addMapSet(activeVByNum, v.norm_num, vid);
        } else {
          if (v.student_id) addMapSet(resolvedVBySid, Number(v.student_id), vid);
          if (v.norm_num) addMapSet(resolvedVByNum, v.norm_num, vid);
        }
      }

      const linksByComplaint = new Map();
      for (const lv of allLinkedViolations) {
        const cid = Number(lv.complaint_id);
        let list = linksByComplaint.get(cid);
        if (!list) {
          list = [];
          linksByComplaint.set(cid, list);
        }
        list.push(lv);
      }

      const compBySid = new Map();
      const compByNum = new Map();
      for (const c of yearComplaints) {
        const cid = Number(c.complaint_id);
        if (c.student_id) addMapSet(compBySid, Number(c.student_id), cid);
        if (c.norm_num) addMapSet(compByNum, c.norm_num, cid);
        for (const lv of linksByComplaint.get(cid) || []) {
          if (lv.student_id) addMapSet(compBySid, Number(lv.student_id), cid);
          if (lv.norm_num) addMapSet(compByNum, lv.norm_num, cid);
        }
      }

      const invBySid = new Map();
      const invByNum = new Map();
      for (const inv of yearInvestigations) {
        const iid = Number(inv.investigation_id);
        if (inv.student_id) addMapSet(invBySid, Number(inv.student_id), iid);
        if (inv.complaint_id) {
          for (const lv of linksByComplaint.get(Number(inv.complaint_id)) || []) {
            if (lv.student_id) addMapSet(invBySid, Number(lv.student_id), iid);
            if (lv.norm_num) addMapSet(invByNum, lv.norm_num, iid);
          }
        }
      }

      const enrichedAll = rows.map((row) => {
        const sid = Number(row.student_id);
        const normNum = String(row.student_number || "").trim().toLowerCase();
        const vActive = mergeSetCount(activeVBySid.get(sid), normNum ? activeVByNum.get(normNum) : null);
        const vResolved = mergeSetCount(resolvedVBySid.get(sid), normNum ? resolvedVByNum.get(normNum) : null);
        return {
          ...row,
          violations_count: vActive,
          resolved_violations_count: vResolved,
          complaints_count: mergeSetCount(compBySid.get(sid), normNum ? compByNum.get(normNum) : null),
          investigations_count: mergeSetCount(invBySid.get(sid), normNum ? invByNum.get(normNum) : null),
          photo_url: row.profile_photo
            ? `/api/students/${row.student_id}/photo?v=${encodeURIComponent(row.profile_photo)}`
            : null,
        };
      });
      const enriched = violationsOnly
        ? enrichedAll.filter((r) => (includeResolved ? r.violations_count + r.resolved_violations_count > 0 : r.violations_count > 0))
        : enrichedAll;
      if (isPaginated) {
        if (violationsOnly) {
          const vTotal = enriched.length;
          const vPages = Math.max(1, Math.ceil(vTotal / limit));
          const vPage = Math.min(requestedPage, vPages);
          const vOffset = (vPage - 1) * limit;
          return {
            records: enriched.slice(vOffset, vOffset + limit),
            totalCount: vTotal,
            page: vPage,
            limit,
            totalPages: vPages,
          };
        }
        return {
          records: enriched,
          totalCount,
          page,
          limit,
          totalPages,
        };
      }
      return enriched;
    });
  } catch (error) {
    console.error("/api/students failed:", error);
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to load student records.",
    });
  }
});

const sqliteImportUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 1 },
});

app.post("/api/students/parse-sqlite", sqliteImportUpload.single("file"), async (req, res) => {
  if (req.auth?.accountType !== "admin") {
    return res.status(403).json({ error: "Only the Super Admin can import student databases." });
  }
  if (!req.file || !req.file.buffer) {
    return res.status(400).json({ error: "No SQLite database file uploaded." });
  }
  const header = req.file.buffer.subarray(0, 16).toString("utf8");
  if (header !== "SQLite format 3\0") {
    return res.status(400).json({ error: "Uploaded file is not a valid SQLite 3 database." });
  }

  const tmpFile = path.join(
    os.tmpdir(),
    `svms-import-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.sqlite`,
  );
  try {
    fs.writeFileSync(tmpFile, req.file.buffer);
    const parsedData = await new Promise((resolve, reject) => {
      const tempDb = openPlaintextReadonlySqlite(tmpFile, (openErr) => {
        if (openErr) return reject(openErr);
        tempDb.all(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY CASE WHEN LOWER(name) LIKE '%student%' THEN 0 ELSE 1 END, name",
          [],
          (tblErr, tables) => {
            if (tblErr) {
              tempDb.close();
              return reject(tblErr);
            }
            if (!tables || tables.length === 0) {
              tempDb.close();
              return reject(new Error("No tables found in the uploaded SQLite database."));
            }
            const targetTable = String(tables[0].name).replace(/"/g, '""');
            tempDb.all(`SELECT * FROM "${targetTable}" LIMIT 10000`, [], (rowErr, rows) => {
              tempDb.close();
              if (rowErr) return reject(rowErr);
              resolve({ tableName: tables[0].name, rows: rows || [] });
            });
          },
        );
      });
    });
    res.json(parsedData);
  } catch (err) {
    console.error("/api/students/parse-sqlite failed:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to parse SQLite database file.",
    });
  } finally {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch { }
  }
});

app.post("/api/students/bulk-import", async (req, res) => {
  if (req.auth?.accountType !== "admin") {
    return res.status(403).json({ error: "Only the Super Admin can upload and import student database lists." });
  }

  const rawList = Array.isArray(req.body?.students) ? req.body.students : [];
  const mode = req.body?.mode === "insert_only" ? "insert_only" : "upsert";
  const rolloverActionRaw = String(req.body?.rolloverAction || "none").trim().toLowerCase();
  const rolloverAction =
    rolloverActionRaw === "mark_graduated_seniors" || rolloverActionRaw === "mark_missing_inactive"
      ? rolloverActionRaw
      : "none";
  const deferRollover = Boolean(req.body?.deferRollover);
  const skipActivityLog = Boolean(req.body?.skipActivityLog);
  const returnTouchedIds = Boolean(req.body?.returnTouchedIds || deferRollover);
  const fallbackDepartment = normalizeDepartmentValue(req.body?.defaultDepartment) || "";

  if (rawList.length === 0) {
    return res.status(400).json({ error: "No valid student records found to import." });
  }
  if (rawList.length > 15000) {
    return res.status(400).json({ error: "Maximum of 15,000 student rows per import batch." });
  }

  let insertedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let archivedCount = 0;
  const touchedStudentIds = new Set();
  const importedDepartments = new Set();
  const nowIso = new Date().toISOString().slice(0, 10);

  const normalizeImportRow = (item) => {
    const fullName = String(item?.full_name || item?.name || "")
      .trim()
      .replace(/\s+/g, " ");
    const studentNumberRaw = String(item?.student_number || item?.studentNumber || "").trim();
    const studentNumber = studentNumberRaw || null;
    if (!fullName) return null;

    const rawGender = String(item?.gender || item?.sex || "").trim().toLowerCase();
    const gender =
      rawGender === "m" || rawGender === "male" || rawGender === "boy" || rawGender === "lalaki"
        ? "Male"
        : rawGender === "f" || rawGender === "female" || rawGender === "girl" || rawGender === "babae"
          ? "Female"
          : String(item?.gender || item?.sex || "").trim();

    const yearLevel = String(item?.year_level || item?.yearLevel || "").trim();
    let department = normalizeDepartmentValue(item?.department) || fallbackDepartment;
    if (!department && yearLevel) {
      const ylLower = yearLevel.toLowerCase();
      if (/grade\s*[1-6]\b/.test(ylLower)) department = "Elementary";
      else if (/grade\s*(7|8|9|10)\b/.test(ylLower)) department = "Junior High School";
      else if (/grade\s*(11|12)\b/.test(ylLower)) department = "Senior High School";
      else if (/(1st|2nd|3rd|4th|year|college)/i.test(ylLower)) department = "College";
    }

    const section = String(item?.section || "").trim();
    const strand = normalizeDepartmentValue(department || "") === "Senior High School"
      ? normalizeShsStrandValue(item?.strand || item?.track || item?.shs_strand || "", section)
      : "";
    const contactNo = String(item?.contactNo || item?.contact_no || item?.contactNumber || "")
      .replace(/\D/g, "")
      .slice(0, CONTACT_NUMBER_MAX_DIGITS);
    const email = String(item?.email || "").trim();
    const guardianName = String(item?.guardian_name || item?.guardianName || "").trim();
    const address = String(item?.address || "").trim();

    let normalizedStudentNumber = studentNumber;
    if (normalizedStudentNumber) {
      if (isDepEdDepartment(department || "College")) {
        const rawDigits = String(normalizedStudentNumber).replace(/\D/g, "");
        if (!isValidDepEdLrn(rawDigits)) return null;
        normalizedStudentNumber = rawDigits;
      } else if (isCollegeDepartment(department || "College")) {
        const sanitizedCol = sanitizeCollegeStudentId(normalizedStudentNumber);
        if (!isValidCollegeStudentId(sanitizedCol)) return null;
        normalizedStudentNumber = sanitizedCol;
      }
    }

    const rawStatus = String(item?.enrollment_status || item?.enrollmentStatus || "").trim().toLowerCase();
    const enrollmentStatus =
      rawStatus === "graduated"
        ? "Graduated"
        : rawStatus === "inactive"
          ? "Inactive"
          : "Active";

    return {
      fullName,
      normalizedStudentNumber,
      gender,
      department,
      yearLevel,
      strand,
      section,
      contactNo,
      email,
      guardianName,
      address,
      enrollmentStatus,
    };
  };

  try {
    const nativeDb = db?.nativeDb;
    if (nativeDb && typeof nativeDb.transaction === "function") {
      const executeBatchNative = nativeDb.transaction(() => {
        const existingStudents = nativeDb
          .prepare(
            "SELECT student_id, student_number, full_name, department, year_level, COALESCE(NULLIF(TRIM(enrollment_status), ''), 'Active') AS enrollment_status FROM students",
          )
          .all();
        const byStudentNumber = new Map();
        const byNameAndDept = new Map();
        const byNameOnly = new Map();
        const indexStudentInMemory = (row) => {
          if (!row) return;
          const numKey = String(row.student_number || "").trim().toLowerCase();
          if (numKey) byStudentNumber.set(numKey, row);
          const nameKey = String(row.full_name || "").trim().toLowerCase();
          const deptKey = String(row.department || "").trim().toLowerCase();
          if (nameKey) {
            byNameAndDept.set(`${nameKey}||${deptKey}`, row);
            if (!byNameOnly.has(nameKey)) byNameOnly.set(nameKey, row);
          }
        };
        for (const s of existingStudents) indexStudentInMemory(s);

        const stmtUpdate = nativeDb.prepare(
          `UPDATE students
           SET student_number = COALESCE(NULLIF(?, ''), student_number),
               full_name = COALESCE(NULLIF(?, ''), full_name),
               gender = COALESCE(NULLIF(?, ''), gender),
               department = COALESCE(NULLIF(?, ''), department),
               year_level = COALESCE(NULLIF(?, ''), year_level),
               strand = COALESCE(NULLIF(?, ''), strand),
               section = COALESCE(NULLIF(?, ''), section),
               contactNo = COALESCE(NULLIF(?, ''), contactNo),
               email = COALESCE(NULLIF(?, ''), email),
               guardian_name = COALESCE(NULLIF(?, ''), guardian_name),
               address = COALESCE(NULLIF(?, ''), address),
               enrollment_status = ?
           WHERE student_id = ?`,
        );
        const stmtInsert = nativeDb.prepare(
          `INSERT INTO students (
             student_number, full_name, gender, department, year_level, strand,
             section, contactNo, email, guardian_name, address, enrollment_status, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );

        for (const rawItem of rawList) {
          const parsed = normalizeImportRow(rawItem);
          if (!parsed) {
            skippedCount += 1;
            continue;
          }
          const {
            fullName,
            normalizedStudentNumber,
            gender,
            department,
            yearLevel,
            strand,
            section,
            contactNo,
            email,
            guardianName,
            address,
            enrollmentStatus,
          } = parsed;

          const normNum = normalizedStudentNumber ? normalizedStudentNumber.toLowerCase() : "";
          const normName = fullName.toLowerCase();
          const normDept = (department || "").trim().toLowerCase();

          let existing = normNum ? byStudentNumber.get(normNum) || null : null;
          if (!existing && normName) {
            existing = normDept
              ? byNameAndDept.get(`${normName}||${normDept}`) || null
              : byNameOnly.get(normName) || null;
          }

          if (department) importedDepartments.add(department.toLowerCase());

          if (existing) {
            touchedStudentIds.add(Number(existing.student_id));
            if (mode === "insert_only") {
              skippedCount += 1;
              continue;
            }
            stmtUpdate.run(
              normalizedStudentNumber || "",
              fullName,
              gender,
              department || "",
              yearLevel,
              strand,
              section,
              contactNo,
              email,
              guardianName,
              address,
              enrollmentStatus,
              existing.student_id,
            );
            indexStudentInMemory({
              student_id: existing.student_id,
              student_number: normalizedStudentNumber || existing.student_number,
              full_name: fullName || existing.full_name,
              department: department || existing.department,
            });
            updatedCount += 1;
          } else {
            const insertRes = stmtInsert.run(
              normalizedStudentNumber,
              fullName,
              gender || "",
              department || "College",
              yearLevel || "",
              strand || "",
              section || "",
              contactNo || "",
              email || "",
              guardianName || "",
              address || "",
              enrollmentStatus,
              nowIso,
            );
            const newId = Number(insertRes.lastInsertRowid);
            touchedStudentIds.add(newId);
            indexStudentInMemory({
              student_id: newId,
              student_number: normalizedStudentNumber,
              full_name: fullName,
              department: department || "College",
            });
            insertedCount += 1;
          }
        }

        if (rolloverAction !== "none" && !deferRollover) {
          const targetDepts = fallbackDepartment
            ? new Set([fallbackDepartment.toLowerCase()])
            : importedDepartments;
          const terminalLevelRegex = /^(grade\s*(6|10|12)\b|4th\s*year\b|fourth\s*year\b)/i;
          const stmtGraduated = nativeDb.prepare("UPDATE students SET enrollment_status = 'Graduated' WHERE student_id = ?");
          const stmtInactive = nativeDb.prepare("UPDATE students SET enrollment_status = 'Inactive' WHERE student_id = ?");
          for (const existingRow of existingStudents) {
            if (touchedStudentIds.has(Number(existingRow.student_id))) continue;
            if (String(existingRow.student_number || "").toUpperCase().startsWith("OFFICER-")) continue;
            const rowDept = String(existingRow.department || "").trim().toLowerCase();
            if (targetDepts.size > 0 && !targetDepts.has(rowDept)) continue;
            if (String(existingRow.enrollment_status || "Active").toLowerCase() !== "active") continue;

            if (rolloverAction === "mark_graduated_seniors") {
              if (terminalLevelRegex.test(String(existingRow.year_level || "").trim())) {
                stmtGraduated.run(existingRow.student_id);
                archivedCount += 1;
              }
            } else if (rolloverAction === "mark_missing_inactive") {
              stmtInactive.run(existingRow.student_id);
              archivedCount += 1;
            }
          }
        }
      });

      executeBatchNative();
      invalidateCacheBySql("UPDATE students");
    } else {
      await runAsync("BEGIN IMMEDIATE");
      try {
        const existingStudents = await allAsync(
          "SELECT student_id, student_number, full_name, department, year_level, COALESCE(NULLIF(TRIM(enrollment_status), ''), 'Active') AS enrollment_status FROM students",
        );
        const byStudentNumber = new Map();
        const byNameAndDept = new Map();
        const byNameOnly = new Map();
        const indexStudentInMemory = (row) => {
          if (!row) return;
          const numKey = String(row.student_number || "").trim().toLowerCase();
          if (numKey) byStudentNumber.set(numKey, row);
          const nameKey = String(row.full_name || "").trim().toLowerCase();
          const deptKey = String(row.department || "").trim().toLowerCase();
          if (nameKey) {
            byNameAndDept.set(`${nameKey}||${deptKey}`, row);
            if (!byNameOnly.has(nameKey)) byNameOnly.set(nameKey, row);
          }
        };
        for (const s of existingStudents) indexStudentInMemory(s);

        for (const rawItem of rawList) {
          const parsed = normalizeImportRow(rawItem);
          if (!parsed) {
            skippedCount += 1;
            continue;
          }
          const {
            fullName,
            normalizedStudentNumber,
            gender,
            department,
            yearLevel,
            strand,
            section,
            contactNo,
            email,
            guardianName,
            address,
            enrollmentStatus,
          } = parsed;

          const normNum = normalizedStudentNumber ? normalizedStudentNumber.toLowerCase() : "";
          const normName = fullName.toLowerCase();
          const normDept = (department || "").trim().toLowerCase();
          let existing = normNum ? byStudentNumber.get(normNum) || null : null;
          if (!existing && normName) {
            existing = normDept
              ? byNameAndDept.get(`${normName}||${normDept}`) || null
              : byNameOnly.get(normName) || null;
          }
          if (department) importedDepartments.add(department.toLowerCase());
          if (existing) {
            touchedStudentIds.add(Number(existing.student_id));
            if (mode === "insert_only") {
              skippedCount += 1;
              continue;
            }
            await runAsync(
              `UPDATE students
               SET student_number = COALESCE(NULLIF(?, ''), student_number),
                   full_name = COALESCE(NULLIF(?, ''), full_name),
                   gender = COALESCE(NULLIF(?, ''), gender),
                   department = COALESCE(NULLIF(?, ''), department),
                   year_level = COALESCE(NULLIF(?, ''), year_level),
                   strand = COALESCE(NULLIF(?, ''), strand),
                   section = COALESCE(NULLIF(?, ''), section),
                   contactNo = COALESCE(NULLIF(?, ''), contactNo),
                   email = COALESCE(NULLIF(?, ''), email),
                   guardian_name = COALESCE(NULLIF(?, ''), guardian_name),
                   address = COALESCE(NULLIF(?, ''), address),
                   enrollment_status = ?
               WHERE student_id = ?`,
              [
                normalizedStudentNumber || "",
                fullName,
                gender,
                department || "",
                yearLevel,
                strand,
                section,
                contactNo,
                email,
                guardianName,
                address,
                enrollmentStatus,
                existing.student_id,
              ],
            );
            updatedCount += 1;
          } else {
            const insertRes = await runAsync(
              `INSERT INTO students (
                 student_number, full_name, gender, department, year_level, strand,
                 section, contactNo, email, guardian_name, address, enrollment_status, created_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                normalizedStudentNumber,
                fullName,
                gender || "",
                department || "College",
                yearLevel || "",
                strand || "",
                section || "",
                contactNo || "",
                email || "",
                guardianName || "",
                address || "",
                enrollmentStatus,
                nowIso,
              ],
            );
            touchedStudentIds.add(Number(insertRes.lastID));
            insertedCount += 1;
          }
        }
        await runAsync("COMMIT");
      } catch (innerErr) {
        try { await runAsync("ROLLBACK"); } catch {}
        throw innerErr;
      }
    }

    if (!skipActivityLog) {
      await insertActivityLog(
        { adminId: req.auth.accountId },
        "add",
        "Student Database Masterlist Import",
        `Imported student database (${insertedCount} added, ${updatedCount} updated, ${skippedCount} skipped${archivedCount > 0 ? `, ${archivedCount} transitioned via ${rolloverAction}` : ""} out of ${rawList.length} records)`,
      );
    }

    res.status(200).json({
      success: true,
      insertedCount,
      updatedCount,
      skippedCount,
      archivedCount,
      rolloverAction,
      totalProcessed: rawList.length,
      importedDepartments: [...importedDepartments],
      ...(returnTouchedIds ? { touchedIds: [...touchedStudentIds] } : {}),
    });
  } catch (error) {
    console.error("/api/students/bulk-import failed:", error);
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to import student database records.",
    });
  }
});

app.post("/api/students/bulk-import/finalize-rollover", async (req, res) => {
  if (req.auth?.accountType !== "admin") {
    return res.status(403).json({ error: "Only the Super Admin can finalize student database rollover transitions." });
  }
  const rolloverActionRaw = String(req.body?.rolloverAction || "none").trim().toLowerCase();
  const rolloverAction =
    rolloverActionRaw === "mark_graduated_seniors" || rolloverActionRaw === "mark_missing_inactive"
      ? rolloverActionRaw
      : "none";
  const touchedStudentIds = new Set(
    Array.isArray(req.body?.touchedIds)
      ? req.body.touchedIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
      : [],
  );
  const importedDepartments = new Set(
    Array.isArray(req.body?.importedDepartments)
      ? req.body.importedDepartments.map((d) => String(d || "").trim().toLowerCase()).filter(Boolean)
      : [],
  );
  const fallbackDepartment = normalizeDepartmentValue(req.body?.defaultDepartment) || "";
  const summaryStats = req.body?.summaryStats || {};

  try {
    let archivedCount = 0;
    if (rolloverAction !== "none") {
      const targetDepts = fallbackDepartment
        ? new Set([fallbackDepartment.toLowerCase()])
        : importedDepartments;
      const terminalLevelRegex = /^(grade\s*(6|10|12)\b|4th\s*year\b|fourth\s*year\b)/i;
      const nativeDb = db?.nativeDb;
      if (nativeDb && typeof nativeDb.transaction === "function") {
        nativeDb.transaction(() => {
          const existingStudents = nativeDb
            .prepare(
              "SELECT student_id, student_number, department, year_level, COALESCE(NULLIF(TRIM(enrollment_status), ''), 'Active') AS enrollment_status FROM students",
            )
            .all();
          const stmtGraduated = nativeDb.prepare("UPDATE students SET enrollment_status = 'Graduated' WHERE student_id = ?");
          const stmtInactive = nativeDb.prepare("UPDATE students SET enrollment_status = 'Inactive' WHERE student_id = ?");
          for (const existingRow of existingStudents) {
            if (touchedStudentIds.has(Number(existingRow.student_id))) continue;
            if (String(existingRow.student_number || "").toUpperCase().startsWith("OFFICER-")) continue;
            const rowDept = String(existingRow.department || "").trim().toLowerCase();
            if (targetDepts.size > 0 && !targetDepts.has(rowDept)) continue;
            if (String(existingRow.enrollment_status || "Active").toLowerCase() !== "active") continue;
            if (rolloverAction === "mark_graduated_seniors") {
              if (terminalLevelRegex.test(String(existingRow.year_level || "").trim())) {
                stmtGraduated.run(existingRow.student_id);
                archivedCount += 1;
              }
            } else if (rolloverAction === "mark_missing_inactive") {
              stmtInactive.run(existingRow.student_id);
              archivedCount += 1;
            }
          }
        })();
        invalidateCacheBySql("UPDATE students");
      }
    }

    const insCount = Number(summaryStats.insertedCount || 0);
    const updCount = Number(summaryStats.updatedCount || 0);
    const skpCount = Number(summaryStats.skippedCount || 0);
    const totCount = Number(summaryStats.totalProcessed || 0);
    await insertActivityLog(
      { adminId: req.auth.accountId },
      "add",
      "Student Database Masterlist Import",
      `Imported student database (${insCount} added, ${updCount} updated, ${skpCount} skipped${archivedCount > 0 ? `, ${archivedCount} transitioned via ${rolloverAction}` : ""} out of ${totCount} records)`,
    );

    res.json({ success: true, archivedCount });
  } catch (error) {
    console.error("/api/students/bulk-import/finalize-rollover failed:", error);
    res.status(500).json({ error: "Failed to finalize bulk import rollover." });
  }
});

app.get("/api/assigned-officers", async (req, res) => {
  try {
    const departmentParam = req.auth.accountType === "sub_admin"
      ? req.auth.department
      : req.query.department?.toString();
    const departmentFilters = getDepartmentFilterValues(departmentParam);
    const whereClause = departmentFilters.length
      ? `WHERE s.department IN (${departmentFilters.map(() => "?").join(", ")})`
      : "";

    const officers = await allAsync(
      `SELECT ao.officer_id, ao.student_id, ao.date_assigned,
              COALESCE(s.full_name, ao.officer_name) AS officer_name,
              COALESCE(s.department, ao.department, '') AS department
       FROM assigned_officers AS ao
       LEFT JOIN students AS s ON s.student_id = ao.student_id
       ${whereClause}
       ORDER BY officer_name COLLATE NOCASE`,
      departmentFilters,
    );
    res.json(officers);
  } catch (error) {
    console.error("/api/assigned-officers failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load assigned officers." });
  }
});

app.post("/api/assigned-officers", async (req, res) => {
  try {
    const studentId = Number(req.body?.student_id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: "A valid student_id is required." });
    }

    const student = (await allAsync(
      `SELECT student_id, full_name, department FROM students WHERE student_id = ? LIMIT 1`,
      [studentId],
    ))[0];
    if (!student) {
      return res.status(404).json({ error: "Student not found." });
    }
    if (req.auth.accountType === "sub_admin"
      && departmentGroup(student.department) !== departmentGroup(req.auth.department)) {
      return res.status(403).json({ error: "You can only assign officers in your department." });
    }

    await runAsync(
      `INSERT INTO assigned_officers (student_id, officer_name, department, date_assigned)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(student_id) DO UPDATE SET
         officer_name = excluded.officer_name,
         department = excluded.department`,
      [student.student_id, student.full_name, student.department || "", new Date().toISOString()],
    );

    const officer = (await allAsync(
      `SELECT officer_id, student_id, officer_name, department, date_assigned
       FROM assigned_officers WHERE student_id = ?`,
      [student.student_id],
    ))[0];
    await insertActivityLog(
      getActor(req),
      "add",
      `Officer: ${officer?.officer_name || student.full_name}`,
      `Assigned officer — ${officer?.officer_name || student.full_name} (${officer?.department || student.department || "Unassigned"})`,
    );
    res.status(201).json(officer);
  } catch (error) {
    console.error("/api/assigned-officers POST failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to save assigned officer." });
  }
});

app.post("/api/students", async (req, res) => {
  try {
    const {
      student_number,
      full_name,
      gender,
      department,
      year_level,
      section,
      created_at,
      violation_type,
      specific_violation,
      contactNo,
      sanction,
      status,
      evidence,
      complaint_id,
    } = req.body;

    if (
      !student_number ||
      !full_name ||
      !gender ||
      !department ||
      !year_level ||
      !section ||
      !created_at ||
      !violation_type
    ) {
      return res.status(400).json({ error: "Missing required fields." });
    }

    const normalizedDepartment = normalizeDepartmentValue(department);
    if (!normalizedDepartment) {
      return res.status(400).json({ error: "Invalid department value." });
    }

    const normalizedContact = normalizeContactNumberInput(contactNo);
    if (!normalizedContact.valid) {
      return res.status(400).json({
        error: `Contact number must contain up to ${CONTACT_NUMBER_MAX_DIGITS} digits only.`,
      });
    }
    const sanitizedContactNo = normalizedContact.value || "";

    const sanitizedId = isDepEdDepartment(normalizedDepartment)
      ? String(student_number).replace(/\D/g, "")
      : sanitizeCollegeStudentId(student_number);
    if (isDepEdDepartment(normalizedDepartment) && !isValidDepEdLrn(sanitizedId)) {
      return res.status(400).json({
        error:
          "DepEd Learner Reference Number (LRN) for Elementary to Senior High School must be exactly 12 digits.",
      });
    }
    if (isCollegeDepartment(normalizedDepartment) && !isValidCollegeStudentId(sanitizedId)) {
      return res.status(400).json({
        error:
          "College Student ID No. must be 5–20 alphanumeric/hyphen characters (e.g., 2026-00101 or 2026001001).",
      });
    }
    const resolvedStrand = normalizedDepartment === "Senior High School"
      ? normalizeShsStrandValue(req.body?.strand || "", section)
      : "";

    if (["Senior High School", "College"].includes(normalizedDepartment)) {
      const duplicateCase = await getAsync(
        `SELECT violation_id
         FROM violations
         WHERE complaint_id IS NULL
           AND lower(trim(COALESCE(student_number, ''))) = lower(trim(?))
           AND lower(trim(COALESCE(department, ''))) = lower(trim(?))
           AND lower(trim(COALESCE(violation_type, ''))) = lower(trim(?))
           AND lower(trim(COALESCE(specific_violation, ''))) = lower(trim(?))
           AND date(date_of_incident) = date(?)
         LIMIT 1`,
        [sanitizedId, normalizedDepartment, violation_type, specific_violation || "", created_at],
      );
      if (duplicateCase) {
        return res.status(409).json({
          error: "This student already has the same violation recorded for that date.",
        });
      }
    }

    const existingStudentWithNumber = await getAsync(
      "SELECT full_name, department FROM students WHERE LOWER(TRIM(student_number)) = LOWER(TRIM(?)) LIMIT 1",
      [sanitizedId],
    );
    if (req.auth.accountType === "sub_admin" && existingStudentWithNumber
      && departmentGroup(existingStudentWithNumber.department) !== departmentGroup(req.auth.department)) {
      return res.status(403).json({ error: "You can only update students in your assigned department." });
    }
    if (
      existingStudentWithNumber &&
      String(existingStudentWithNumber.full_name || "").trim().replace(/\s+/g, " ").toLowerCase() !==
      String(full_name || "").trim().replace(/\s+/g, " ").toLowerCase()
    ) {
      return res.status(409).json({
        error: "That student number already belongs to a different student name.",
      });
    }

    let studentId;
    let insertedStudent;
    try {
      await runAsync(
        `INSERT OR IGNORE INTO students (student_number, full_name, gender, department, year_level, strand, section, contactNo, enrollment_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?)`,
        [sanitizedId, full_name, gender, normalizedDepartment, year_level, resolvedStrand, section, sanitizedContactNo, created_at]
      );

      const rows = await allAsync(`SELECT * FROM students WHERE LOWER(TRIM(student_number)) = LOWER(TRIM(?))`, [sanitizedId]);
      if (!rows || rows.length === 0) {
        return res.status(500).json({ error: "Failed to retrieve saved student record." });
      }

      studentId = rows[0].student_id;
      insertedStudent = rows[0];

      await runAsync(
        `UPDATE students SET full_name = ?, gender = ?, department = ?, year_level = ?, strand = COALESCE(NULLIF(?, ''), strand), section = ?, contactNo = COALESCE(NULLIF(?, ''), contactNo), enrollment_status = 'Active', created_at = ? WHERE student_id = ?`,
        [full_name, gender, normalizedDepartment, year_level, resolvedStrand, section, sanitizedContactNo, created_at, studentId]
      );

      const refreshed = await allAsync(`SELECT * FROM students WHERE student_id = ?`, [studentId]);
      insertedStudent = refreshed[0];
    } catch (e) {
      console.error("Error resolving student record", e);
      return res.status(500).json({ error: "Failed to save or find student record." });
    }

    const activeSchoolYear = await getActiveSchoolYearSetting();
    const violationInsertSql = `
      INSERT INTO violations (
        student_id,
        complaint_id,
        full_name,
        student_number,
        gender,
        year_level,
        section,
        department,
        contactNo,
        violation_type,
        specific_violation,
        sanction,
        status,
        date_of_incident,
        created_at,
        school_year
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const result = await runAsync(violationInsertSql, [
      studentId,
      complaint_id || null,
      full_name,
      sanitizedId,
      gender,
      year_level,
      section,
      normalizedDepartment,
      sanitizedContactNo,
      violation_type,
      specific_violation || "",
      sanction || "",
      status || "Pending",
      created_at,
      created_at,
      activeSchoolYear,
    ]);

    const insertedViolationRows = await allAsync(`SELECT * FROM violations WHERE violation_id = ?`, [result.lastID]);
    const insertedViolation = insertedViolationRows[0];

    await insertActivityLog(
      getActor(req),
      "add",
      `Student: ${insertedStudent.full_name} (${insertedStudent.student_number}) — ${normalizedDepartment}`,
      `Recorded student violation #${result.lastID} — ${normalizedDepartment} | ${violation_type}${specific_violation ? ` (${specific_violation})` : ""}`,
    );

    return res.status(201).json({ student: insertedStudent, violation: insertedViolation });
  } catch (error) {
    console.error("/api/students POST failed:", error && error.stack ? error.stack : error);

    if (error && error.message && error.message.includes('UNIQUE constraint failed')) {
      if (error.message.includes("idx_manual_department_case_once")) {
        return res.status(409).json({
          error: "This student already has the same violation recorded for that date.",
        });
      }

      try {
        const tableInfo = await allAsync("PRAGMA table_info(students)");
        const indexes = await allAsync("PRAGMA index_list(students)");
        const indexDetails = [];
        for (const idx of indexes) {
          const info = await allAsync(`PRAGMA index_info(${idx.name})`);
          indexDetails.push({ name: idx.name, unique: idx.unique, origin: idx.origin, info });
        }

        console.error("Students table schema:", tableInfo);
        console.error("Students indexes:", indexDetails);

        return res.status(409).json({
          error: "UNIQUE constraint failed when saving student.",
          message: error.message,
          diagnostics: { tableInfo, indexDetails },
        });
      } catch (diagErr) {
        console.error("Failed to gather diagnostics:", diagErr);
      }
    }

    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to save student record.",
    });
  }
});

app.get("/api/students/:studentId/details", async (req, res) => {
  try {
    const studentId = parseInt(req.params.studentId, 10);
    if (Number.isNaN(studentId)) {
      return res.status(400).json({ error: "Invalid student ID." });
    }

    const studentRows = await allAsync(`SELECT * FROM students WHERE student_id = ?`, [studentId]);
    if (!studentRows.length) {
      return res.status(404).json({ error: "Student not found." });
    }

    const student = studentRows[0];
    if (req.auth.accountType === "sub_admin"
      && departmentGroup(student.department) !== departmentGroup(req.auth.department)) {
      return res.status(403).json({ error: "You can only access students in your assigned department." });
    }
    const violationColumns = await getTableColumnsCached("violations");
    const hasViolationStudentId = violationColumns.some((col) => col.name === "student_id");
    const violationStudentNumberColumn = violationColumns.some((col) => col.name === "student_number")
      ? "student_number"
      : violationColumns.some((col) => col.name === "studentNumber")
        ? "studentNumber"
        : null;
    const hasViolationDateIncident = violationColumns.some((col) => col.name === "date_incident");
    const hasViolationDateOfIncident = violationColumns.some((col) => col.name === "dateOfIncident") || violationColumns.some((col) => col.name === "date_of_incident");

    const violationDateColumn = hasViolationDateIncident
      ? "date_incident"
      : hasViolationDateOfIncident
        ? violationColumns.some((col) => col.name === "date_of_incident") ? "date_of_incident" : "dateOfIncident"
        : null;

    const trimmedStudentNumber = String(student.student_number || "").trim();
    const violationConditions = [];
    const violationParams = [];
    if (hasViolationStudentId) {
      violationConditions.push("student_id = ?");
      violationParams.push(studentId);
    }
    if (violationStudentNumberColumn && trimmedStudentNumber) {
      violationConditions.push(`LOWER(TRIM(COALESCE(${violationStudentNumberColumn}, ''))) = LOWER(TRIM(?))`);
      violationParams.push(trimmedStudentNumber);
    }

    const violationQuery = violationConditions.length > 0
      ? `SELECT * FROM violations WHERE (${violationConditions.join(" OR ")})${violationDateColumn ? ` ORDER BY datetime(${violationDateColumn}) DESC` : ""
      }`
      : null;

    const violations = violationQuery
      ? await allAsync(violationQuery, violationParams)
      : [];

    const normalizedViolations = violations.map((violation) => ({
      ...violation,
      date_incident: violation.date_incident || violation.dateOfIncident || violation.date_of_incident || null,
      place_incident: violation.place_incident || violation.placeOfIncident || null,
      violation_type: violation.violation_type || violation.violation || null,
      violation_attempt: violation.violation_attempt || violation.violationAttempt || null,
      encoded_by: violation.encoded_by || violation.encodedBy || null,
    }));

    const complaintNumberCond = trimmedStudentNumber
      ? `OR LOWER(TRIM(COALESCE(c.complainant_student_number, ''))) = LOWER(TRIM(?))`
      : "";
    const violationNumberCond = violationStudentNumberColumn && trimmedStudentNumber
      ? ` OR LOWER(TRIM(COALESCE(v.${violationStudentNumberColumn}, ''))) = LOWER(TRIM(?))`
      : "";

    const complaintParams = [studentId];
    if (trimmedStudentNumber) complaintParams.push(trimmedStudentNumber);
    complaintParams.push(studentId, studentId);
    if (violationStudentNumberColumn && trimmedStudentNumber) complaintParams.push(trimmedStudentNumber);

    const complaintRows = await allAsync(
      `SELECT c.complaint_id, c.student_id, c.assigned_officer_student_id,
            assigned_officer.full_name AS assigned_officer,
            assigned_officer.full_name AS assigned_officer_name,
            assigned_officer.student_number AS assigned_officer_student_number,
            assigned_officer.department AS assigned_officer_department,
            c.complainant_name, c.complainant_gender,
            c.complainant_student_number, c.relationship, c.complainant_role,
            c.complainant_contact, c.complainant_email, c.complainant_year_level,
            c.complainant_section, c.complainant_department, c.is_affected_person,
            c.violation_type, c.complaint_details, c.date_of_incident,
            c.incident_time, c.incident_location, c.additional_remarks,
            c.encoded_by, c.date_filed
       FROM complaints c
       LEFT JOIN students assigned_officer
         ON assigned_officer.student_id = c.assigned_officer_student_id
       WHERE c.student_id = ?
          ${complaintNumberCond}
          OR EXISTS (
               SELECT 1 FROM complaint_victims cv
               WHERE cv.complaint_id = c.complaint_id AND cv.student_id = ?
             )
          OR EXISTS (
               SELECT 1 FROM violations v
               WHERE v.complaint_id = c.complaint_id
                 AND (v.student_id = ?${violationNumberCond})
             )
       ORDER BY datetime(c.date_filed) DESC`,
      complaintParams,
    );

    const invParams = [studentId];
    if (trimmedStudentNumber) invParams.push(trimmedStudentNumber);
    invParams.push(studentId, studentId);
    if (violationStudentNumberColumn && trimmedStudentNumber) invParams.push(trimmedStudentNumber);
    invParams.push(studentId);

    const investigationRows = await allAsync(
      `SELECT i.investigation_id, i.complaint_id, i.student_id, i.email,
              i.personinvolved_name, i.personinvolved_role, i.personinvolved_contact,
              i.summary_respondent, i.summary_complainant, i.summary_evidence_witness,
              i.current_status, i.recommended_action, i.action_matrix, i.case_note,
              i.date_filed, i.date_resolved
       FROM investigations i
       JOIN complaints c ON c.complaint_id = i.complaint_id
       WHERE c.student_id = ?
          ${complaintNumberCond}
          OR i.student_id = ?
          OR EXISTS (
               SELECT 1 FROM violations v
               WHERE v.complaint_id = i.complaint_id
                 AND (v.student_id = ?${violationNumberCond})
             )
          OR EXISTS (
               SELECT 1 FROM complaint_victims cv
               WHERE cv.complaint_id = i.complaint_id AND cv.student_id = ?
             )
       ORDER BY datetime(i.date_filed) DESC, i.investigation_id DESC`,
      invParams,
    );

    const detailComplaintIds = [
      ...new Set(
        [
          ...complaintRows.map((c) => c.complaint_id),
          ...investigationRows.map((i) => i.complaint_id),
        ].filter(Boolean),
      ),
    ];
    const victimsByComplaint = new Map();
    const witnessesByComplaint = new Map();
    const respondentsByComplaint = new Map();
    const evidenceByComplaint = new Map();

    if (detailComplaintIds.length > 0) {
      const inPlaceholders = detailComplaintIds.map(() => "?").join(", ");
      const [allVictims, allWitnesses, allRespondents, allEvidence] = await Promise.all([
        allAsync(
          `SELECT cv.complaint_id, s.full_name AS name, s.student_number, s.gender, s.department,
                  s.year_level, s.section, s.contactNo AS contact_number
           FROM complaint_victims cv
           JOIN students s ON s.student_id = cv.student_id
           WHERE cv.complaint_id IN (${inPlaceholders})`,
          detailComplaintIds,
        ),
        allAsync(
          `SELECT cw.complaint_id, cw.witness_role, cw.student_id, cw.contact_info,
                  COALESCE(NULLIF(TRIM(cw.department), ''), s.department) AS department,
                  CASE
                    WHEN cw.witness_role = 'Students' AND s.student_id IS NOT NULL THEN s.full_name
                    ELSE cw.witness_name
                  END AS name,
                  CASE
                    WHEN cw.witness_role = 'Students' AND s.student_id IS NOT NULL THEN s.student_number
                    ELSE ''
                  END AS student_number,
                  CASE
                    WHEN cw.witness_role = 'Students' AND s.student_id IS NOT NULL THEN s.section
                    ELSE cw.contact_info
                  END AS contact
           FROM complaint_witnesses cw
           LEFT JOIN students s ON s.student_id = cw.student_id
           WHERE cw.complaint_id IN (${inPlaceholders})
           ORDER BY cw.witness_id`,
          detailComplaintIds,
        ),
        allAsync(
          `SELECT v.complaint_id, v.violation_id, v.student_id,
                  COALESCE(NULLIF(s.full_name, ''), v.full_name, '') AS name,
                  COALESCE(s.gender, v.gender, '') AS gender,
                  COALESCE(s.year_level, v.year_level, '') AS year_level,
                  COALESCE(s.section, v.section, '') AS section,
                  COALESCE(s.department, v.department, '') AS department,
                  COALESCE(s.student_number, v.student_number, '') AS student_number,
                  COALESCE(s.contactNo, v.contactNo, '') AS contact_number
           FROM violations v
           LEFT JOIN students s ON s.student_id = v.student_id
           WHERE v.complaint_id IN (${inPlaceholders})
           ORDER BY v.created_at DESC`,
          detailComplaintIds,
        ),
        allAsync(
          `SELECT complaint_id, evidence_id, file_name, mime_type, file_size, created_at
           FROM complaint_evidence
           WHERE complaint_id IN (${inPlaceholders})
           ORDER BY evidence_id`,
          detailComplaintIds,
        ),
      ]);

      for (const { complaint_id, ...vic } of allVictims) {
        if (!victimsByComplaint.has(complaint_id)) victimsByComplaint.set(complaint_id, []);
        victimsByComplaint.get(complaint_id).push(vic);
      }
      for (const { complaint_id, ...wit } of allWitnesses) {
        if (!witnessesByComplaint.has(complaint_id)) witnessesByComplaint.set(complaint_id, []);
        witnessesByComplaint.get(complaint_id).push(wit);
      }
      for (const { complaint_id, ...resp } of allRespondents) {
        if (!respondentsByComplaint.has(complaint_id)) respondentsByComplaint.set(complaint_id, []);
        const list = respondentsByComplaint.get(complaint_id);
        if (list.length < 25) list.push(resp);
      }
      for (const { complaint_id, ...ev } of allEvidence) {
        if (!evidenceByComplaint.has(complaint_id)) evidenceByComplaint.set(complaint_id, []);
        evidenceByComplaint.get(complaint_id).push(ev);
      }
    }

    const complaints = complaintRows.map((complaint) => {
      const normalizedComplaint = normalizeComplaintRecord(complaint);
      const victims = victimsByComplaint.get(complaint.complaint_id) || [];
      const witnesses = witnessesByComplaint.get(complaint.complaint_id) || [];
      const complaintRespondents = respondentsByComplaint.get(complaint.complaint_id) || [];
      const evidenceFiles = evidenceByComplaint.get(complaint.complaint_id) || [];

      return {
        ...normalizedComplaint,
        case_reference_no: formatCaseReferenceNo(
          complaint.complaint_id,
          complaint.violation_type,
          normalizedComplaint.complaint_details,
        ),
        victims: victims.length > 0 ? victims : parseJsonArray(normalizedComplaint.victims),
        respondents: complaintRespondents.length > 0
          ? complaintRespondents.map((r) => ({
            name: r.name || r.full_name || r.fullName || "",
            gender: r.gender || "",
            year_level: r.year_level || "",
            section: r.section || "",
            department: r.department || "",
            investigation_status: "Under Investigation",
            hearing_dates: [],
            student_id: r.student_id,
            student_number: r.student_number || "",
          }))
          : parseJsonArray(normalizedComplaint.respondents),
        witnesses: witnesses.length > 0 ? witnesses : parseJsonArray(normalizedComplaint.witnesses),
        evidence_files: evidenceFiles,
      };
    });

    const investigations = investigationRows.map((investigation) => ({
      ...decryptInvestigationRecord(investigation),
      evidence_files: evidenceByComplaint.get(investigation.complaint_id) || [],
    }));

    const hasCases =
      normalizedViolations.length > 0 || complaints.length > 0 || investigations.length > 0;
    const studentWithPhoto = {
      ...student,
      contact_number: student.contact_number || student.contactNo || "",
      enrollment_status: String(student.enrollment_status || "").trim() || "Active",
      photo_url: student.profile_photo
        ? `/api/students/${studentId}/photo?v=${encodeURIComponent(student.profile_photo)}`
        : null,
      has_cases: hasCases,
    };

    res.json({
      student: studentWithPhoto,
      has_cases: hasCases,
      violations: normalizedViolations,
      complaints,
      investigations,
    });
  } catch (error) {
    console.error("/api/students/:studentId/details failed:", error);
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to load student profile details.",
    });
  }
});

const STUDENT_ENROLLMENT_STATUS_MAP = new Map([
  ["active", "Active"],
  ["inactive", "Inactive"],
  ["graduated", "Graduated"],
]);

const normalizeStudentEnrollmentStatus = (rawStatus, fallback = "Active") => {
  const cleaned = String(rawStatus ?? "").trim().toLowerCase();
  if (!cleaned) return fallback;
  return STUDENT_ENROLLMENT_STATUS_MAP.get(cleaned) || null;
};

const syncStudentIdentitySnapshots = async (studentId, nextStudent, changedFieldNames = null) => {
  const changedSet = Array.isArray(changedFieldNames) ? new Set(changedFieldNames) : null;
  const syncSpecs = [
    {
      table: "violations",
      pairs: [
        ["full_name", nextStudent.full_name, "full_name"],
        ["student_number", nextStudent.student_number, "student_number"],
        ["gender", nextStudent.gender, "gender"],
        ["department", nextStudent.department, "department"],
        ["year_level", nextStudent.year_level, "year_level"],
        ["section", nextStudent.section, "section"],
        ["contactNo", nextStudent.contactNo, "contactNo"],
      ],
    },
    {
      table: "assigned_officers",
      pairs: [
        ["officer_name", nextStudent.full_name, "full_name"],
        ["department", nextStudent.department, "department"],
      ],
    },
    {
      table: "complaint_victim_details",
      pairs: [
        ["full_name", nextStudent.full_name, "full_name"],
        ["student_number", nextStudent.student_number, "student_number"],
        ["gender", nextStudent.gender, "gender"],
        ["department", nextStudent.department, "department"],
        ["year_level", nextStudent.year_level, "year_level"],
        ["section", nextStudent.section, "section"],
        ["contact_number", nextStudent.contactNo, "contactNo"],
      ],
    },
    {
      table: "complaint_witnesses",
      pairs: [
        ["witness_name", nextStudent.full_name, "full_name"],
        ["department", nextStudent.department, "department"],
      ],
    },
  ];

  for (const spec of syncSpecs) {
    if (changedSet && !spec.pairs.some(([, , srcField]) => changedSet.has(srcField))) {
      continue;
    }
    const cols = await getTableColumnsCached(spec.table);
    if (!cols.length) continue;
    const colSet = new Set(cols.map((c) => c.name));
    if (!colSet.has("student_id")) continue;
    const applicable = spec.pairs.filter(([col, , srcField]) => colSet.has(col) && (!changedSet || changedSet.has(srcField)));
    if (!applicable.length) continue;
    const setSql = applicable.map(([col]) => `${col} = ?`).join(", ");
    await runAsync(
      `UPDATE ${spec.table} SET ${setSql} WHERE student_id = ?`,
      [...applicable.map(([, val]) => val), studentId],
    );
  }
};

app.put("/api/students/:studentId", async (req, res) => {
  try {
    const studentId = parseInt(req.params.studentId, 10);
    if (Number.isNaN(studentId) || studentId < 1) {
      return res.status(400).json({ error: "Invalid student ID." });
    }
    if (!["admin", "sub_admin"].includes(String(req.auth?.accountType || ""))) {
      return res.status(403).json({ error: "Only Super Admins and Department Sub-Admins can edit student profiles." });
    }

    const existing = await getAsync("SELECT * FROM students WHERE student_id = ?", [studentId]);
    if (!existing) {
      return res.status(404).json({ error: "Student not found." });
    }

    const isSubAdmin = req.auth.accountType === "sub_admin";
    if (isSubAdmin && departmentGroup(existing.department) !== departmentGroup(req.auth.department)) {
      return res.status(403).json({ error: "You can only edit student profiles in your assigned department." });
    }

    const body = req.body || {};
    const requestedDepartmentRaw = Object.hasOwn(body, "department") ? body.department : existing.department;
    const normalizedDepartment = normalizeDepartmentValue(requestedDepartmentRaw);
    if (!normalizedDepartment) {
      return res.status(400).json({ error: "Please select a valid academic department." });
    }
    if (isSubAdmin && departmentGroup(normalizedDepartment) !== departmentGroup(req.auth.department)) {
      return res.status(403).json({ error: "Department Sub-Admins cannot transfer students to another department." });
    }

    const rawName = Object.hasOwn(body, "full_name") ? body.full_name : existing.full_name;
    const normalizedName = String(rawName || "").trim().replace(/\s+/g, " ");
    if (!normalizedName) {
      return res.status(400).json({ error: "Student full name is required." });
    }

    const rawStudentNumber = Object.hasOwn(body, "student_number")
      ? body.student_number
      : existing.student_number;
    const trimmedNumberInput = String(rawStudentNumber || "").trim();
    let sanitizedStudentNumber = null;
    if (trimmedNumberInput) {
      sanitizedStudentNumber = isDepEdDepartment(normalizedDepartment)
        ? trimmedNumberInput.replace(/\D/g, "")
        : sanitizeCollegeStudentId(trimmedNumberInput);
      if (isDepEdDepartment(normalizedDepartment) && !isValidDepEdLrn(sanitizedStudentNumber)) {
        return res.status(400).json({
          error: "DepEd Learner Reference Number (LRN) for Elementary to Senior High School must be exactly 12 digits.",
        });
      }
      if (isCollegeDepartment(normalizedDepartment) && !isValidCollegeStudentId(sanitizedStudentNumber)) {
        return res.status(400).json({
          error: "College Student ID No. must be 5–20 alphanumeric/hyphen characters (e.g., 2026-00101).",
        });
      }
      const duplicateOwner = await getAsync(
        `SELECT student_id, full_name
         FROM students
         WHERE LOWER(TRIM(COALESCE(student_number, ''))) = LOWER(TRIM(?))
           AND student_id != ?
         LIMIT 1`,
        [sanitizedStudentNumber, studentId],
      );
      if (duplicateOwner) {
        return res.status(409).json({
          error: `Student ID / LRN ${sanitizedStudentNumber} is already assigned to ${duplicateOwner.full_name}.`,
        });
      }
    } else {
      return res.status(400).json({
        error: isDepEdDepartment(normalizedDepartment)
          ? "DepEd Learner Reference Number (LRN) is required."
          : "College Student ID No. is required.",
      });
    }

    const rawContactInput = Object.hasOwn(body, "contactNo")
      ? body.contactNo
      : Object.hasOwn(body, "contact_number")
        ? body.contact_number
        : existing.contactNo;
    const normalizedContact = normalizeContactNumberInput(rawContactInput);
    if (!normalizedContact.valid) {
      return res.status(400).json({
        error: `Contact number must contain up to ${CONTACT_NUMBER_MAX_DIGITS} digits only.`,
      });
    }
    const nextContactNo = normalizedContact.provided ? (normalizedContact.value || "") : String(existing.contactNo || "");

    const rawEmail = Object.hasOwn(body, "email") ? body.email : existing.email;
    const nextEmail = String(rawEmail || "").trim();
    if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      return res.status(400).json({ error: "Please enter a valid student email address." });
    }

    const rawEnrollment = Object.hasOwn(body, "enrollment_status")
      ? body.enrollment_status
      : existing.enrollment_status || "Active";
    const nextEnrollmentStatus = normalizeStudentEnrollmentStatus(rawEnrollment, "");
    if (!nextEnrollmentStatus) {
      return res.status(400).json({ error: "Enrollment status must be Active, Inactive, or Graduated." });
    }

    const nextGender = String(Object.hasOwn(body, "gender") ? body.gender : (existing.gender || "")).trim();
    const nextYearLevel = String(Object.hasOwn(body, "year_level") ? body.year_level : (existing.year_level || "")).trim();
    const nextSection = String(Object.hasOwn(body, "section") ? body.section : (existing.section || "")).trim();
    const nextStrand = normalizedDepartment === "Senior High School"
      ? normalizeShsStrandValue(
        Object.hasOwn(body, "strand") ? body.strand : (existing.strand || ""),
        nextSection,
      )
      : "";
    const nextGuardian = String(
      Object.hasOwn(body, "guardian_name") ? body.guardian_name : (existing.guardian_name || ""),
    ).trim();
    const nextAddress = String(
      Object.hasOwn(body, "address") ? body.address : (existing.address || ""),
    ).trim();

    const nextValues = {
      student_number: sanitizedStudentNumber,
      full_name: normalizedName,
      gender: nextGender,
      department: normalizedDepartment,
      year_level: nextYearLevel,
      strand: nextStrand,
      section: nextSection,
      contactNo: nextContactNo,
      email: nextEmail,
      guardian_name: nextGuardian,
      address: nextAddress,
      enrollment_status: nextEnrollmentStatus,
    };

    const trackFields = [
      ["full_name", existing.full_name, nextValues.full_name],
      ["student_number", existing.student_number, nextValues.student_number],
      ["gender", existing.gender, nextValues.gender],
      ["department", existing.department, nextValues.department],
      ["year_level", existing.year_level, nextValues.year_level],
      ["strand", existing.strand, nextValues.strand],
      ["section", existing.section, nextValues.section],
      ["contactNo", existing.contactNo, nextValues.contactNo],
      ["email", existing.email, nextValues.email],
      ["guardian_name", existing.guardian_name, nextValues.guardian_name],
      ["address", existing.address, nextValues.address],
      ["enrollment_status", existing.enrollment_status || "Active", nextValues.enrollment_status],
    ];
    const changedFieldNames = trackFields
      .filter(([, prevVal, nextVal]) => String(prevVal || "").trim() !== String(nextVal || "").trim())
      .map(([field]) => field);
    const needsSnapshotSync = changedFieldNames.some((f) =>
      ["full_name", "student_number", "gender", "department", "year_level", "section", "contactNo"].includes(f),
    );

    await runAsync("BEGIN IMMEDIATE");
    try {
      await runAsync(
        `UPDATE students
         SET student_number = ?,
             full_name = ?,
             gender = ?,
             department = ?,
             year_level = ?,
             strand = ?,
             section = ?,
             contactNo = ?,
             email = ?,
             guardian_name = ?,
             address = ?,
             enrollment_status = ?
         WHERE student_id = ?`,
        [
          nextValues.student_number,
          nextValues.full_name,
          nextValues.gender,
          nextValues.department,
          nextValues.year_level,
          nextValues.strand,
          nextValues.section,
          nextValues.contactNo,
          nextValues.email,
          nextValues.guardian_name,
          nextValues.address,
          nextValues.enrollment_status,
          studentId,
        ],
      );

      if (needsSnapshotSync) {
        await syncStudentIdentitySnapshots(studentId, nextValues, changedFieldNames);
      }
      await runAsync("COMMIT");
    } catch (txErr) {
      await runAsync("ROLLBACK").catch(() => {});
      throw txErr;
    }

    if (changedFieldNames.length > 0) {
      const invalidateDomains = needsSnapshotSync
        ? ["students", "analytics", "violations", "complaints"]
        : ["students", "analytics"];
      for (const domain of invalidateDomains) {
        domainEpochs[domain] += 1;
      }
    }

    const updated = await getAsync("SELECT * FROM students WHERE student_id = ?", [studentId]);
    const hasCases = updated ? await checkStudentHasCases(updated) : false;

    if (changedFieldNames.length > 0 && updated) {
      await insertActivityLog(
        getActor(req),
        "edit",
        `Student: ${updated.full_name} (${updated.student_number || updated.student_id}) — ${updated.department}`,
        `Updated student profile fields: ${changedFieldNames.join(", ")}`,
      );
    }

    return res.json({
      success: true,
      message: "Student profile updated successfully.",
      changedFields: changedFieldNames,
      student: updated
        ? {
          ...updated,
          contact_number: updated.contactNo || "",
          enrollment_status: String(updated.enrollment_status || "").trim() || "Active",
          photo_url: updated.profile_photo
            ? `/api/students/${studentId}/photo?v=${encodeURIComponent(updated.profile_photo)}`
            : null,
          has_cases: hasCases,
        }
        : null,
    });
  } catch (error) {
    console.error("PUT /api/students/:studentId failed:", error);
    if (error?.message?.includes("UNIQUE constraint failed")) {
      return res.status(409).json({ error: "That Student ID / LRN is already in use by another student." });
    }
    return res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to update student profile.",
    });
  }
});

const STUDENT_PHOTOS_DIR = path.join(EVIDENCE_STORAGE_DIR, "student-photos");

const detectStudentPhotoType = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  // GIF: GIF87a / GIF89a
  const header6 = buffer.subarray(0, 6).toString("ascii");
  if (header6 === "GIF87a" || header6 === "GIF89a") {
    return { mime: "image/gif", ext: "gif" };
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
};

const resolveStudentPhotoFilePath = (storedName) => {
  const safeBase = path.basename(String(storedName || "").trim());
  if (!safeBase || safeBase === "." || safeBase === "..") return null;
  return path.join(STUDENT_PHOTOS_DIR, safeBase);
};

const checkStudentHasCases = async (student) => {
  const studentId = Number(student?.student_id);
  const studentNumber = String(student?.student_number || "").trim();
  const vioRow = await getAsync(
    `SELECT 1 AS found FROM violations
     WHERE student_id = ?${studentNumber ? " OR LOWER(TRIM(COALESCE(student_number, ''))) = LOWER(TRIM(?))" : ""}
     LIMIT 1`,
    studentNumber ? [studentId, studentNumber] : [studentId],
  );
  if (vioRow) return true;

  const compDirectRow = await getAsync(
    `SELECT 1 AS found FROM complaints c
     WHERE c.student_id = ?${studentNumber ? " OR LOWER(TRIM(COALESCE(c.complainant_student_number, ''))) = LOWER(TRIM(?))" : ""}
     LIMIT 1`,
    studentNumber ? [studentId, studentNumber] : [studentId],
  );
  if (compDirectRow) return true;

  const compVictimRow = await getAsync(
    `SELECT 1 AS found FROM complaint_victims cv
     JOIN complaints c ON c.complaint_id = cv.complaint_id
     WHERE cv.student_id = ?
     LIMIT 1`,
    [studentId],
  );
  if (compVictimRow) return true;

  const invDirectRow = await getAsync(
    `SELECT 1 AS found FROM investigations WHERE student_id = ? LIMIT 1`,
    [studentId],
  );
  if (invDirectRow) return true;

  const invCompRow = await getAsync(
    `SELECT 1 AS found FROM complaints c
     JOIN investigations i ON i.complaint_id = c.complaint_id
     WHERE c.student_id = ?
     LIMIT 1`,
    [studentId],
  );
  if (invCompRow) return true;

  const invVictimRow = await getAsync(
    `SELECT 1 AS found FROM complaint_victims cv
     JOIN investigations i ON i.complaint_id = cv.complaint_id
     WHERE cv.student_id = ?
     LIMIT 1`,
    [studentId],
  );
  return Boolean(invVictimRow);
};

const studentPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const allowedExt = [".jpg", ".jpeg", ".png", ".webp", ".gif"];
    const allowedMime = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "application/octet-stream"];
    if (!allowedExt.includes(ext) && !allowedMime.includes(String(file.mimetype || "").toLowerCase())) {
      callback(new Error("Student profile photo must be a JPG, PNG, WEBP, or GIF image."));
      return;
    }
    callback(null, true);
  },
});

app.get("/api/students/:studentId/photo", async (req, res) => {
  try {
    const studentId = parseInt(req.params.studentId, 10);
    if (Number.isNaN(studentId)) {
      return res.status(400).json({ error: "Invalid student ID." });
    }
    const student = await getAsync(
      "SELECT student_id, department, profile_photo FROM students WHERE student_id = ?",
      [studentId],
    );
    if (!student) {
      return res.status(404).json({ error: "Student not found." });
    }
    if (
      req.auth?.accountType === "sub_admin" &&
      departmentGroup(student.department) !== departmentGroup(req.auth.department)
    ) {
      return res.status(403).json({ error: "You can only access students in your assigned department." });
    }
    const filePath = resolveStudentPhotoFilePath(student.profile_photo);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ error: "No profile photo found." });
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType =
      ext === ".png"
        ? "image/png"
        : ext === ".webp"
          ? "image/webp"
          : ext === ".gif"
            ? "image/gif"
            : "image/jpeg";
    const photoBuffer = decryptVaultFileBuffer(fs.readFileSync(filePath));
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "private, max-age=300");
    return res.send(photoBuffer);
  } catch (error) {
    console.error("GET /api/students/:studentId/photo failed:", error);
    return res.status(500).json({ error: "Failed to load student profile photo." });
  }
});

app.post(
  "/api/students/:studentId/photo",
  (req, res, next) => {
    studentPhotoUpload.single("photo")(req, res, (uploadErr) => {
      if (uploadErr) {
        const status = uploadErr instanceof multer.MulterError && uploadErr.code === "LIMIT_FILE_SIZE" ? 413 : 400;
        return res.status(status).json({
          error:
            uploadErr instanceof multer.MulterError && uploadErr.code === "LIMIT_FILE_SIZE"
              ? "Student profile photo must be 5 MB or smaller."
              : uploadErr.message || "Invalid photo file.",
        });
      }
      return next();
    });
  },
  async (req, res) => {
    try {
      const studentId = parseInt(req.params.studentId, 10);
      if (Number.isNaN(studentId)) {
        return res.status(400).json({ error: "Invalid student ID." });
      }
      if (!["admin", "sub_admin"].includes(String(req.auth?.accountType || ""))) {
        return res.status(403).json({ error: "Only administrators can upload student profile photos." });
      }
      const student = await getAsync("SELECT * FROM students WHERE student_id = ?", [studentId]);
      if (!student) {
        return res.status(404).json({ error: "Student not found." });
      }
      if (
        req.auth.accountType === "sub_admin" &&
        departmentGroup(student.department) !== departmentGroup(req.auth.department)
      ) {
        return res.status(403).json({ error: "You can only update student photos in your assigned department." });
      }

      const hasCases = await checkStudentHasCases(student);
      if (!hasCases) {
        return res.status(400).json({
          error: "Student profile photos can only be uploaded for students with recorded cases.",
        });
      }

      const file = req.file;
      if (!file || !Buffer.isBuffer(file.buffer)) {
        return res.status(400).json({ error: "Select an image file to upload." });
      }
      const detected = detectStudentPhotoType(file.buffer);
      if (!detected) {
        return res.status(400).json({ error: "File must be a valid JPG, PNG, WEBP, or GIF image." });
      }

      fs.mkdirSync(STUDENT_PHOTOS_DIR, { recursive: true });
      const fileName = `student-${studentId}-${crypto.randomBytes(8).toString("hex")}.${detected.ext}`;
      const destPath = path.join(STUDENT_PHOTOS_DIR, fileName);
      fs.writeFileSync(destPath, encryptVaultFileBuffer(file.buffer));

      const previousPath = resolveStudentPhotoFilePath(student.profile_photo);
      await runAsync("UPDATE students SET profile_photo = ? WHERE student_id = ?", [fileName, studentId]);
      if (previousPath && previousPath !== destPath) {
        try {
          if (fs.existsSync(previousPath)) fs.unlinkSync(previousPath);
        } catch (_) { }
      }

      const logActor =
        req.auth.accountType === "sub_admin"
          ? { subAdminId: req.auth.accountId }
          : { adminId: req.auth.accountId };
      insertActivityLog(
        logActor,
        "edit",
        `Student Photo: ${student.full_name} (${student.student_number || studentId})`,
        `Uploaded profile photo for student with active/recorded case in ${student.department || "General"}`,
      ).catch(() => { });

      const photoUrl = `/api/students/${studentId}/photo?v=${encodeURIComponent(fileName)}`;
      return res.json({ success: true, profile_photo: fileName, photo_url: photoUrl });
    } catch (error) {
      console.error("POST /api/students/:studentId/photo failed:", error);
      return res.status(500).json({ error: "Failed to upload student profile photo." });
    }
  },
);

app.delete("/api/students/:studentId/photo", async (req, res) => {
  try {
    const studentId = parseInt(req.params.studentId, 10);
    if (Number.isNaN(studentId)) {
      return res.status(400).json({ error: "Invalid student ID." });
    }
    if (!["admin", "sub_admin"].includes(String(req.auth?.accountType || ""))) {
      return res.status(403).json({ error: "Only administrators can remove student profile photos." });
    }
    const student = await getAsync("SELECT * FROM students WHERE student_id = ?", [studentId]);
    if (!student) {
      return res.status(404).json({ error: "Student not found." });
    }
    if (
      req.auth.accountType === "sub_admin" &&
      departmentGroup(student.department) !== departmentGroup(req.auth.department)
    ) {
      return res.status(403).json({ error: "You can only update student photos in your assigned department." });
    }

    const previousPath = resolveStudentPhotoFilePath(student.profile_photo);
    await runAsync("UPDATE students SET profile_photo = NULL WHERE student_id = ?", [studentId]);
    if (previousPath) {
      try {
        if (fs.existsSync(previousPath)) fs.unlinkSync(previousPath);
      } catch (_) { }
    }

    const logActor =
      req.auth.accountType === "sub_admin"
        ? { subAdminId: req.auth.accountId }
        : { adminId: req.auth.accountId };
    insertActivityLog(
      logActor,
      "delete",
      `Student Photo: ${student.full_name} (${student.student_number || studentId})`,
      `Removed profile photo for student in ${student.department || "General"}`,
    ).catch(() => { });

    return res.json({ success: true, profile_photo: null, photo_url: null });
  } catch (error) {
    console.error("DELETE /api/students/:studentId/photo failed:", error);
    return res.status(500).json({ error: "Failed to remove student profile photo." });
  }
});

const SERVER_GRAVE_KEYWORDS = [
  "grave", "severe", "bullying", "cyberbull", "cyber bull", "online harassment",
  "harassment", "physical assault", "assault", "verbal abuse", "theft",
  "pilferage", "extort", "robbery", "gambl", "weapon", "explosive", "knife",
  "brawl", "fighting", "stabbing", "defamatory", "libel", "forging", "forgery",
  "falsif", "narcotic", "shabu", "marijuana", "substance use", "drug", "lewd",
  "immoral", "elopement", "discourtesy", "expulsion", "dismissal", "malicious",
];

const SERVER_MAJOR_KEYWORDS = [
  "major", "academic dishonesty", "cheating", "plagiar", "codigo",
  "property damage", "vandal", "misconduct", "disrespect", "truancy",
  "cutting class", "smok", "liquor", "intoxic", "drunk", "fraternity",
  "sorority", "pornograph", "obscene", "abusive use",
  "public display of affection", "pda", "suspension", "community service",
  "probation", "average", "moderate",
];

const classifyViolationTierServer = (violationType = "", specificViolation = "") => {
  const combined = `${violationType || ""},${specificViolation || ""}`.toLowerCase();
  const segments = combined.split(",").map((s) => s.trim()).filter(Boolean);
  let best = "Minor";
  for (const seg of segments) {
    if (SERVER_GRAVE_KEYWORDS.some((kw) => seg.includes(kw))) return "Grave";
    if (SERVER_MAJOR_KEYWORDS.some((kw) => seg.includes(kw))) best = "Major";
  }
  return best;
};

const resolveAnalyticsStatusScope = (req, alias = "v") => {
  const raw = String(req.query.status_scope || req.query.statusScope || "")
    .trim()
    .toLowerCase();
  if (raw === "active" || req.query.include_resolved === "false") {
    return { scope: "active", clause: buildActiveUnresolvedViolationClause(alias) };
  }
  if (raw === "resolved") {
    return { scope: "resolved", clause: `NOT (${buildActiveUnresolvedViolationClause(alias)})` };
  }
  return { scope: "all", clause: "1=1" };
};

/**
 * Matches a violation/incident timestamp against a UI academic term/semester/quarter label.
 */
const matchesDashboardPeriodDateServer = (dateStr, selectedPeriod) => {
  const period = String(selectedPeriod || "").trim();
  if (!period || period.toLowerCase() === "all" || period.toLowerCase() === "all terms") return true;
  if (!dateStr) return true;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return true;
  const month = parsed.getMonth() + 1;
  const day = parsed.getDate();

  if (/term/i.test(period)) {
    if (period.startsWith("1st")) return (month >= 6 && month <= 8) || (month === 9 && day <= 15);
    if (period.startsWith("2nd")) return (month === 9 && day >= 16) || (month >= 10 && month <= 12);
    if (period.startsWith("3rd")) return month >= 1 && month <= 5;
  }
  if (/semester/i.test(period)) {
    if (period.startsWith("1st")) return month >= 6 && month <= 11;
    if (period.startsWith("2nd")) return month === 12 || (month >= 1 && month <= 5);
  }
  if (/quarter/i.test(period)) {
    if (period.startsWith("1st")) return month >= 6 && month <= 8;
    if (period.startsWith("2nd")) return month >= 9 && month <= 10;
    if (period.startsWith("3rd")) return month >= 11 && month <= 12;
    if (period.startsWith("4th")) return month >= 1 && month <= 5;
  }
  return true;
};

app.get("/api/dashboard/grade-counts", async (req, res) => {
  try {
    const schoolYearCtx = await resolveRequestedSchoolYear(req);
    const departmentParam = req.query.department?.toString();
    const normalizedDepartment = normalizeDepartmentValue(departmentParam);

    if (!normalizedDepartment) {
      return res.status(400).json({ error: "Invalid department value." });
    }

    const grades = getGradeListForDepartment(normalizedDepartment);
    if (!grades.length) {
      return res.status(400).json({ error: "Unsupported department." });
    }

    const departmentFilterValues = getLowerDepartmentFilterValues(normalizedDepartment);
    if (!departmentFilterValues.length) {
      return res.status(400).json({ error: "Unsupported department." });
    }

    const departmentPlaceholders = departmentFilterValues.map(() => "?").join(", ");
    return await sendCachedOrComputeJson(
      "dashboard_grade_counts",
      req,
      res,
      async () => {
        const result = grades.reduce((acc, grade) => ({ ...acc, [grade]: 0 }), {});
        result.Unassigned = 0;

        const gradeAliasMap = new Map();
        grades.forEach((grade) => {
          const lower = grade.toLowerCase();
          gradeAliasMap.set(lower, grade);
          const numOnly = lower.replace(/^(grade\s+|year\s+)/i, "").trim();
          if (numOnly) gradeAliasMap.set(numOnly, grade);
          gradeAliasMap.set(`${lower} level`, grade);
          gradeAliasMap.set(`${lower} college`, grade);
        });

        const syParams = [];
        const syClause = buildSchoolYearClause("v", schoolYearCtx, syParams);
        const { clause: violationStateClause } = resolveAnalyticsStatusScope(req, "v");
        const rows = await allAsync(
          `
            SELECT LOWER(TRIM(COALESCE(NULLIF(TRIM(v.year_level), ''), NULLIF(TRIM(s.year_level), ''), ''))) AS grade,
                   COUNT(*) AS count
            FROM violations AS v
            LEFT JOIN students AS s ON (
              s.student_id = v.student_id
              OR (NULLIF(TRIM(v.student_number), '') IS NOT NULL AND LOWER(TRIM(s.student_number)) = LOWER(TRIM(v.student_number)))
            )
            WHERE LOWER(TRIM(COALESCE(NULLIF(TRIM(v.department), ''), s.department, ''))) IN (${departmentPlaceholders})
              AND ${violationStateClause}
              AND ${syClause}
            GROUP BY grade
          `,
          [...departmentFilterValues, ...syParams],
        );

        rows.forEach(({ grade, count }) => {
          const nCount = Number(count) || 0;
          const canonicalGrade = grade ? gradeAliasMap.get(grade) : null;
          if (canonicalGrade) {
            result[canonicalGrade] = (result[canonicalGrade] || 0) + nCount;
          } else {
            result.Unassigned += nCount;
          }
        });

        return result;
      },
      ["violations", "students", "analytics"],
    );
  } catch (error) {
    console.error("/api/dashboard/grade-counts failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load grade counts." });
  }
});

app.get("/api/dashboard/department-record-counts", async (req, res) => {
  try {
    const schoolYearCtx = await resolveRequestedSchoolYear(req);
    const department = normalizeDepartmentValue(req.query.department?.toString());
    const departmentValues = department ? getLowerDepartmentFilterValues(department) : [];
    if (!departmentValues.length) {
      return res.status(400).json({ error: "Invalid department value." });
    }

    return await sendCachedOrComputeJson(
      "dashboard_dept_counts",
      req,
      res,
      async () => {
        const placeholders = departmentValues.map(() => "?").join(", ");
        const vActiveSyParams = [];
        const vActiveSyClause = buildSchoolYearClause("v", schoolYearCtx, vActiveSyParams);
        const vResSyParams = [];
        const vResSyClause = buildSchoolYearClause("v", schoolYearCtx, vResSyParams);
        const vtorSyParams = [];
        const vtorSyClause = buildSchoolYearClause("v", schoolYearCtx, vtorSyParams);
        const cmpParams = [];
        const cmpSyClause = buildSchoolYearClause("c", schoolYearCtx, cmpParams);
        const cmpDeptClause = buildComplaintDepartmentPredicate(departmentValues, cmpParams, "c", "s");
        const vicSyParams = [];
        const vicSyClause = buildSchoolYearClause("c", schoolYearCtx, vicSyParams);
        const witSyParams = [];
        const witSyClause = buildSchoolYearClause("c", schoolYearCtx, witSyParams);
        const invSyParams = [];
        const invSyClause = buildSchoolYearClause("i", schoolYearCtx, invSyParams);

        const violationDeptClause = `LOWER(TRIM(COALESCE(NULLIF(TRIM(v.department), ''), s_id.department, s_num.department, ''))) IN (${placeholders})`;
        const activeClause = buildActiveUnresolvedViolationClause("v");
        const { clause: scopedViolationClause } = resolveAnalyticsStatusScope(req, "v");
        const activeInvExclusion = "LOWER(TRIM(COALESCE(i.current_status, ''))) NOT IN ('resolved', 'closed', 'dismissed', 'completed', 'cleared')";

        const [victims, complaints, witnesses, violations, activeViolations, resolvedViolations, investigations, violators, enrolledStudents] = await Promise.all([
          getAsync(
            `SELECT COUNT(*) AS count
         FROM (
           SELECT COALESCE(CAST(cv.student_id AS TEXT), 'num:' || LOWER(TRIM(COALESCE(s.student_number, ''))), 'name:' || LOWER(TRIM(COALESCE(s.full_name, '')))) AS victim_key
           FROM complaint_victims cv
           JOIN complaints c ON c.complaint_id = cv.complaint_id
           LEFT JOIN students s ON s.student_id = cv.student_id
           WHERE LOWER(TRIM(COALESCE(NULLIF(TRIM(s.department), ''), c.complainant_department, ''))) IN (${placeholders})
             AND ${vicSyClause}
           UNION
           SELECT COALESCE(CAST(cvd.student_id AS TEXT), 'num:' || LOWER(TRIM(COALESCE(cvd.student_number, ''))), 'name:' || LOWER(TRIM(COALESCE(cvd.full_name, '')))) AS victim_key
           FROM complaint_victim_details cvd
           JOIN complaints c ON c.complaint_id = cvd.complaint_id
           LEFT JOIN students s ON s.student_id = cvd.student_id
           WHERE LOWER(TRIM(COALESCE(NULLIF(TRIM(cvd.department), ''), s.department, c.complainant_department, ''))) IN (${placeholders})
             AND ${vicSyClause}
         ) v_union
         WHERE NULLIF(TRIM(v_union.victim_key), '') IS NOT NULL`,
            [...departmentValues, ...vicSyParams, ...departmentValues, ...vicSyParams],
          ),
          getAsync(
            `SELECT COUNT(DISTINCT c.complaint_id) AS count
           FROM complaints c
           LEFT JOIN students s ON s.student_id = c.student_id
           WHERE ${cmpSyClause}
             AND ${cmpDeptClause}`,
            cmpParams,
          ),
          getAsync(
            `SELECT COUNT(*) AS count
         FROM complaint_witnesses cw
         LEFT JOIN complaints c ON c.complaint_id = cw.complaint_id
         LEFT JOIN students s ON s.student_id = cw.student_id
         WHERE LOWER(TRIM(COALESCE(NULLIF(TRIM(cw.department), ''), s.department, c.complainant_department, ''))) IN(${placeholders})
           AND(${witSyClause})`,
            [...departmentValues, ...witSyParams],
          ),
          getAsync(
            `SELECT COUNT(*) AS count
         FROM violations v
         ${buildIndexedStudentJoinSql("v", "s_id", "s_num")}
         WHERE ${violationDeptClause} AND ${scopedViolationClause} AND ${vActiveSyClause}`,
            [...departmentValues, ...vActiveSyParams],
          ),
          getAsync(
            `SELECT COUNT(*) AS count
         FROM violations v
         ${buildIndexedStudentJoinSql("v", "s_id", "s_num")}
         WHERE ${violationDeptClause} AND ${activeClause} AND ${vResSyClause}`,
            [...departmentValues, ...vResSyParams],
          ),
          getAsync(
            `SELECT COUNT(*) AS count
         FROM violations v
         ${buildIndexedStudentJoinSql("v", "s_id", "s_num")}
         WHERE ${violationDeptClause} AND NOT(${activeClause}) AND ${vResSyClause}`,
            [...departmentValues, ...vResSyParams],
          ),
          getAsync(
            `SELECT COUNT(DISTINCT i.investigation_id) AS count
         FROM investigations i
         LEFT JOIN complaints c ON c.complaint_id = i.complaint_id
         LEFT JOIN students s ON s.student_id = i.student_id
         WHERE ${activeInvExclusion}
           AND(${invSyClause})
           AND(
             LOWER(TRIM(COALESCE(s.department, ''))) IN(${placeholders})
             OR LOWER(TRIM(COALESCE(c.complainant_department, ''))) IN(${placeholders})
             OR EXISTS(
               SELECT 1 FROM violations v2
               LEFT JOIN students s2 ON s2.student_id = v2.student_id
               WHERE v2.complaint_id = i.complaint_id
                 AND LOWER(TRIM(COALESCE(NULLIF(TRIM(v2.department), ''), s2.department, ''))) IN(${placeholders})
            )
          )`,
            [...invSyParams, ...departmentValues, ...departmentValues, ...departmentValues],
          ),
          getAsync(
            `SELECT COUNT(DISTINCT CASE
            WHEN COALESCE(s_id.student_id, s_num.student_id, v.student_id) IS NOT NULL
              THEN 'student:' || COALESCE(s_id.student_id, s_num.student_id, v.student_id)
            WHEN NULLIF(TRIM(v.student_number), '') IS NOT NULL
              THEN 'number:' || LOWER(TRIM(v.student_number))
            WHEN NULLIF(TRIM(v.full_name), '') IS NOT NULL
              THEN 'name:' || LOWER(TRIM(v.full_name))
          END) AS count
         FROM violations v
         ${buildIndexedStudentJoinSql("v", "s_id", "s_num")}
         WHERE ${violationDeptClause}
           AND ${scopedViolationClause}
           AND ${vtorSyClause}`,
            [...departmentValues, ...vtorSyParams],
          ),
          getAsync(
            `SELECT COUNT(*) AS count
         FROM students s
         WHERE UPPER(COALESCE(s.student_number, '')) NOT LIKE 'OFFICER-%'
           AND NULLIF(TRIM(COALESCE(s.full_name, '')), '') IS NOT NULL
           AND LOWER(TRIM(COALESCE(s.department, ''))) IN(${placeholders})
           AND LOWER(COALESCE(NULLIF(TRIM(s.enrollment_status), ''), 'active')) = 'active'`,
            departmentValues,
          ),
        ]);

        return {
          victims: victims?.count || 0,
          complaints: complaints?.count || 0,
          witnesses: witnesses?.count || 0,
          violations: violations?.count || 0,
          activeViolations: activeViolations?.count || 0,
          resolvedViolations: resolvedViolations?.count || 0,
          investigations: investigations?.count || 0,
          violators: violators?.count || 0,
          enrolledStudents: enrolledStudents?.count || 0,
        };
      },
      ["violations", "complaints", "students", "analytics"],
    );
  } catch (error) {
    console.error("/api/dashboard/department-record-counts failed:", error);
    res.status(500).json({ error: "Failed to load department record counts." });
  }
});

app.get("/api/dashboard/violation-severity-counts", async (req, res) => {
  try {
    const schoolYearCtx = await resolveRequestedSchoolYear(req);
    const department = normalizeDepartmentValue(req.query.department?.toString());
    const departmentValues = department ? getLowerDepartmentFilterValues(department) : [];
    if (!departmentValues.length) {
      return res.status(400).json({ error: "Invalid department value." });
    }

    return await sendCachedOrComputeJson(
      "dashboard_severity_counts",
      req,
      res,
      async () => {
        const placeholders = departmentValues.map(() => "?").join(", ");
        const syParams = [];
        const syClause = buildSchoolYearClause("v", schoolYearCtx, syParams);
        const { clause: violationStateClause } = resolveAnalyticsStatusScope(req, "v");
        const rows = await allAsync(
          `SELECT v.violation_type, v.specific_violation
           FROM violations v
           LEFT JOIN students s
             ON s.student_id = v.student_id
             OR(
                NULLIF(TRIM(v.student_number), '') IS NOT NULL
               AND LOWER(TRIM(s.student_number)) = LOWER(TRIM(v.student_number))
              )
           WHERE LOWER(TRIM(COALESCE(NULLIF(TRIM(v.department), ''), s.department, ''))) IN(${placeholders})
             AND ${violationStateClause}
             AND ${syClause}`,
          [...departmentValues, ...syParams],
        );

        const counts = { Minor: 0, Major: 0, Grave: 0 };
        rows.forEach((row) => {
          const cat = classifyViolationTierServer(row.violation_type, row.specific_violation);
          counts[cat] = (counts[cat] || 0) + 1;
        });
        return counts;
      },
      ["violations", "students", "analytics"],
    );
  } catch (error) {
    console.error("/api/dashboard/violation-severity-counts failed:", error);
    res.status(500).json({ error: "Failed to load violation severity counts." });
  }
});

const computeStudentViolationCountLookup = async (whereClause, params = []) => {
  const rows = await allAsync(
    `SELECT violation_id, student_id, LOWER(TRIM(COALESCE(student_number, ''))) AS norm_num
     FROM violations vcnt
     WHERE ${whereClause}`,
    params,
  );
  const byId = new Map();
  const byNum = new Map();
  for (const r of rows) {
    if (r.student_id != null) {
      let set = byId.get(r.student_id);
      if (!set) {
        set = new Set();
        byId.set(r.student_id, set);
      }
      set.add(r.violation_id);
    }
    if (r.norm_num) {
      let set = byNum.get(r.norm_num);
      if (!set) {
        set = new Set();
        byNum.set(r.norm_num, set);
      }
      set.add(r.violation_id);
    }
  }
  return (studentId, studentNumber) => {
    const idSet = studentId != null ? byId.get(studentId) : undefined;
    const normNum = String(studentNumber || "").trim().toLowerCase();
    const numSet = normNum && normNum !== "n/a" ? byNum.get(normNum) : undefined;
    if (!idSet && !numSet) return 0;
    if (idSet && !numSet) return idSet.size;
    if (!idSet && numSet) return numSet.size;
    const merged = new Set(idSet);
    for (const vid of numSet) merged.add(vid);
    return merged.size;
  };
};

const applyDrilldownPaginationAndSearch = (result, req) => {
  if (!result || !Array.isArray(result.records)) return result;
  if (result.page !== undefined && result.limit !== undefined) return result;
  const searchParam = String(req.query.search || "").trim().toLowerCase();
  const rawLimit = req.query.limit !== undefined ? Number.parseInt(String(req.query.limit), 10) : NaN;
  const isPaginated = Number.isFinite(rawLimit) && rawLimit > 0;
  let records = result.records;
  if (searchParam) {
    const tokens = searchParam.split(/\s+/).filter(Boolean).slice(0, 4);
    records = records.filter((r) => {
      const hay = `${r.full_name || ""} ${r.student_number || ""} ${r.department || ""} ${r.year_level || ""} ${r.strand || ""} ${r.section || ""} ${r.violation_type || ""} ${r.specific_violation || ""} ${r.sanction || ""} ${r.status || ""} ${r.details || ""}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }
  const totalCount = records.length;
  if (!isPaginated) {
    return searchParam ? { ...result, totalCount, records } : result;
  }
  const limit = Math.min(Math.max(rawLimit, 1), 250);
  const totalPages = Math.max(1, Math.ceil(totalCount / limit));
  const page = Math.min(Math.max(Number.parseInt(String(req.query.page || "1"), 10) || 1, 1), totalPages);
  const offset = (page - 1) * limit;
  return {
    ...result,
    totalCount,
    page,
    limit,
    totalPages,
    records: records.slice(offset, offset + limit),
  };
};

app.get("/api/dashboard/drilldown", async (req, res) => {
  try {
    return await sendCachedOrComputeJson(
      "dashboard_drilldown",
      req,
      res,
      async () => applyDrilldownPaginationAndSearch(await (async () => {
        const scope = String(req.query.scope || "").toLowerCase().trim();
        const value = String(req.query.value || "").trim();
        const schoolYearCtx = await resolveRequestedSchoolYear(req);
        const effectiveYearCtx =
          scope === "year" && /^\d{4}-\d{4}$/.test(value) && req.auth?.accountType === "admin"
            ? {
              activeSchoolYear: schoolYearCtx.activeSchoolYear,
              selectedSchoolYear: value,
              isAllYears: false,
              isArchivedView: value !== schoolYearCtx.activeSchoolYear,
            }
            : schoolYearCtx;
        const rawDepartment = req.auth?.accountType === "sub_admin"
          ? req.auth.department
          : (req.query.department?.toString() || "");
        const normalizedDept = normalizeDepartmentValue(rawDepartment);
        const deptFilterValues = normalizedDept ? getLowerDepartmentFilterValues(normalizedDept) : [];
        const deptPlaceholders = deptFilterValues.map(() => "?").join(", ");

        // ── Drill down into Enrolled Students (by department) ──
        if (scope === "enrolled" || (scope === "category" && value.toLowerCase().includes("enrolled"))) {
          const searchParam = String(req.query.search || "").trim();
          const rawLimit = req.query.limit !== undefined ? Number.parseInt(String(req.query.limit), 10) : NaN;
          const isPaginated = Number.isFinite(rawLimit) && rawLimit > 0;
          const enrolledConditions = [
            "UPPER(COALESCE(s.student_number, '')) NOT LIKE 'OFFICER-%'",
            "NULLIF(TRIM(COALESCE(s.full_name, '')), '') IS NOT NULL",
            "LOWER(COALESCE(NULLIF(TRIM(s.enrollment_status), ''), 'active')) = 'active'",
          ];
          const studentDeptValues = normalizedDept ? getStudentDeptFilterValues(normalizedDept) : [];
          const params = [];
          if (studentDeptValues.length === 1) {
            enrolledConditions.push("LOWER(TRIM(COALESCE(s.department, ''))) = ?");
            params.push(studentDeptValues[0]);
          } else if (studentDeptValues.length > 1) {
            enrolledConditions.push(`LOWER(TRIM(COALESCE(s.department, ''))) IN (${studentDeptValues.map(() => "?").join(", ")})`);
            params.push(...studentDeptValues);
          }
          if (searchParam) {
            appendStudentSearchConditions(enrolledConditions, params, searchParam, "s");
          }
          const enrolledWhere = `WHERE ${enrolledConditions.join(" AND ")}`;
          const baseSql = `
        SELECT
          s.student_id AS id,
        s.student_id,
        COALESCE(s.student_number, 'N/A') AS student_number,
        COALESCE(s.full_name, 'Unknown Student') AS full_name,
        COALESCE(s.gender, 'Unspecified') AS gender,
        COALESCE(s.department, 'Unassigned') AS department,
        COALESCE(s.year_level, 'N/A') AS year_level,
        COALESCE(NULLIF(TRIM(s.strand), ''), '') AS strand,
        COALESCE(s.section, 'N/A') AS section,
        COALESCE(s.contactNo, 'N/A') AS contact_no,
        COALESCE(s.enrollment_status, 'Active') AS status,
        s.created_at,
        0 AS violation_count,
      'Enrolled Student' AS violation_type,
        'Student' AS record_type
        FROM students s
        ${enrolledWhere}
        ORDER BY s.created_at DESC, s.student_id DESC`;

          if (isPaginated) {
            const limit = Math.min(Math.max(rawLimit, 1), 250);
            const countRow = await getAsync(`SELECT COUNT(*) AS count FROM students s ${enrolledWhere}`, params);
            const totalCount = Number(countRow?.count || 0);
            const totalPages = Math.max(1, Math.ceil(totalCount / limit));
            const page = Math.min(Math.max(Number.parseInt(String(req.query.page || "1"), 10) || 1, 1), totalPages);
            const offset = (page - 1) * limit;
            const rawRows = await allAsync(`${baseSql} LIMIT ? OFFSET ?`, [...params, limit, offset]);
            let countForStudent = () => 0;
            if (rawRows.length > 0) {
              const pIds = [...new Set(rawRows.map((r) => Number(r.student_id)).filter((id) => Number.isInteger(id) && id > 0))];
              const pNums = [...new Set(rawRows.map((r) => String(r.student_number || "").trim().toLowerCase()).filter((n) => n && n !== "n/a"))];
              const subClauses = [];
              const subParams = [];
              if (pIds.length > 0) {
                subClauses.push(`vcnt.student_id IN (${pIds.map(() => "?").join(", ")})`);
                subParams.push(...pIds);
              }
              if (pNums.length > 0) {
                subClauses.push(`LOWER(TRIM(vcnt.student_number)) IN (${pNums.map(() => "?").join(", ")})`);
                subParams.push(...pNums);
              }
              if (subClauses.length > 0) {
                countForStudent = await computeStudentViolationCountLookup(
                  `(${buildActiveUnresolvedViolationClause("vcnt")}) AND (${subClauses.join(" OR ")})`,
                  subParams,
                );
              }
            }
            const rows = rawRows.map((row) => ({
              ...row,
              violation_count: countForStudent(row.student_id, row.student_number),
            }));
            return {
              scope: "enrolled",
              department: normalizedDept || "All Departments",
              title: `${normalizedDept || "Institutional"} — Enrolled Students`,
              recordType: "student",
              totalCount,
              page,
              limit,
              totalPages,
              records: rows,
            };
          }

          const [rawRows, countForStudent] = await Promise.all([
            allAsync(baseSql, params),
            computeStudentViolationCountLookup(buildActiveUnresolvedViolationClause("vcnt")),
          ]);
          const rows = rawRows.map((row) => ({
            ...row,
            violation_count: countForStudent(row.student_id, row.student_number),
          }));
          return {
            scope: "enrolled",
            department: normalizedDept || "All Departments",
            title: `${normalizedDept || "Institutional"} — Enrolled Students`,
            recordType: "student",
            totalCount: rows.length,
            records: rows,
          };
        }

        // ── Drill down into Categories: Victims, Witnesses, Complaints, Violators ──
        if (scope === "category") {
          const cat = value.toLowerCase().trim();
          if (cat.includes("victim")) {
            const params = [];
            const syClause = buildSchoolYearClause("c", effectiveYearCtx, params);
            const paramsDetail = [];
            const syClauseDetail = buildSchoolYearClause("c", effectiveYearCtx, paramsDetail);
            let deptFilter1 = "";
            let deptFilter2 = "";
            const execParams = [...params];
            if (deptFilterValues.length > 0) {
              deptFilter1 = ` AND LOWER(TRIM(COALESCE(NULLIF(TRIM(s.department), ''), c.complainant_department, ''))) IN(${deptPlaceholders})`;
              execParams.push(...deptFilterValues);
            }
            execParams.push(...paramsDetail);
            if (deptFilterValues.length > 0) {
              deptFilter2 = ` AND LOWER(TRIM(COALESCE(NULLIF(TRIM(cvd.department), ''), s.department, c.complainant_department, ''))) IN(${deptPlaceholders})`;
              execParams.push(...deptFilterValues);
            }
            const sql = `
      SELECT * FROM(
        SELECT
              cv.victim_id AS id,
        COALESCE(s.student_number, 'N/A') AS student_number,
        COALESCE(s.full_name, 'Unknown Victim') AS full_name,
        COALESCE(s.gender, 'Unspecified') AS gender,
        COALESCE(NULLIF(TRIM(s.department), ''), c.complainant_department, 'N/A') AS department,
        COALESCE(s.year_level, 'N/A') AS year_level,
        COALESCE(s.section, 'N/A') AS section,
        COALESCE(s.contactNo, 'N/A') AS contact_no,
        c.complaint_id,
        COALESCE(c.violation_type, 'Complaint Incident') AS violation_type,
        COALESCE(c.complaint_details, '') AS details,
        c.date_of_incident,
        COALESCE(c.date_filed, c.date_of_incident) AS record_date,
        'Victim' AS record_type,
        'Logged' AS status
            FROM complaint_victims cv
            LEFT JOIN students s ON s.student_id = cv.student_id
            JOIN complaints c ON c.complaint_id = cv.complaint_id
            WHERE ${syClause}
              AND NOT EXISTS(
          SELECT 1 FROM complaint_victim_details cvd_x
                WHERE cvd_x.complaint_id = cv.complaint_id AND cvd_x.student_id = cv.student_id
        )
              ${deptFilter1}
            UNION ALL
            SELECT
              cvd.victim_detail_id AS id,
        COALESCE(NULLIF(TRIM(cvd.student_number), ''), s.student_number, 'N/A') AS student_number,
        COALESCE(NULLIF(TRIM(cvd.full_name), ''), s.full_name, 'Unknown Victim') AS full_name,
        COALESCE(NULLIF(TRIM(cvd.gender), ''), s.gender, 'Unspecified') AS gender,
        COALESCE(NULLIF(TRIM(cvd.department), ''), s.department, c.complainant_department, 'N/A') AS department,
        COALESCE(NULLIF(TRIM(cvd.year_level), ''), s.year_level, 'N/A') AS year_level,
        COALESCE(NULLIF(TRIM(cvd.section), ''), s.section, 'N/A') AS section,
        COALESCE(NULLIF(TRIM(cvd.contact_number), ''), s.contactNo, 'N/A') AS contact_no,
        c.complaint_id,
        COALESCE(c.violation_type, 'Complaint Incident') AS violation_type,
        COALESCE(c.complaint_details, '') AS details,
        c.date_of_incident,
        COALESCE(c.date_filed, c.date_of_incident) AS record_date,
        'Victim' AS record_type,
        'Logged' AS status
            FROM complaint_victim_details cvd
            LEFT JOIN students s ON s.student_id = cvd.student_id
            JOIN complaints c ON c.complaint_id = cvd.complaint_id
            WHERE ${syClauseDetail}
              ${deptFilter2}
      ) victims_all
          ORDER BY datetime(COALESCE(date_of_incident, record_date)) DESC
        `;
            const rows = (await allAsync(sql, execParams)).map((r) => ({ ...r, details: decryptVaultText(r.details) }));
            return {
              scope: "category",
              category: "victims",
              title: "Total Recorded Victims",
              recordType: "victim",
              totalCount: rows.length,
              records: rows,
            };
          }

          if (cat.includes("witness")) {
            const params = [];
            const syClause = buildSchoolYearClause("c", effectiveYearCtx, params);
            let sql = `
      SELECT
      cw.witness_id AS id,
        COALESCE(cw.witness_name, 'Unknown Witness') AS full_name,
          COALESCE(cw.witness_role, 'Witness') AS role,
            COALESCE(cw.contact_info, 'N/A') AS contact_no,
                COALESCE(NULLIF(TRIM(cw.department), ''), s.department, c.complainant_department, 'N/A') AS department,
                  cw.complaint_id,
                  COALESCE(c.violation_type, 'Complaint Incident') AS violation_type,
                    COALESCE(c.complaint_details, '') AS details,
                      c.date_of_incident,
                      COALESCE(c.date_filed, c.date_of_incident) AS record_date,
                        'Witness' AS record_type,
                          'Logged' AS status
          FROM complaint_witnesses cw
          LEFT JOIN complaints c ON c.complaint_id = cw.complaint_id
          LEFT JOIN students s ON s.student_id = cw.student_id
          WHERE ${syClause}
      `;
            if (deptFilterValues.length > 0) {
              sql += ` AND LOWER(TRIM(COALESCE(NULLIF(TRIM(cw.department), ''), s.department, c.complainant_department, ''))) IN(${deptPlaceholders})`;
              params.push(...deptFilterValues);
            }
            sql += ` ORDER BY datetime(COALESCE(c.date_of_incident, c.date_filed)) DESC`;
            const rows = (await allAsync(sql, params)).map((r) => ({ ...r, details: decryptVaultText(r.details) }));
            return {
              scope: "category",
              category: "witnesses",
              title: "Total Recorded Witnesses",
              recordType: "witness",
              totalCount: rows.length,
              records: rows,
            };
          }

          if (cat.includes("investigation")) {
            const params = [];
            const syClause = buildSchoolYearClause("i", effectiveYearCtx, params);
            const activeInvExclusion = "LOWER(TRIM(COALESCE(i.current_status, ''))) NOT IN ('resolved', 'closed', 'dismissed', 'completed', 'cleared')";
            let deptFilter = "";
            if (deptFilterValues.length > 0) {
              deptFilter = ` AND (
            LOWER(TRIM(COALESCE(s.department, ''))) IN(${deptPlaceholders})
            OR LOWER(TRIM(COALESCE(c.complainant_department, ''))) IN(${deptPlaceholders})
            OR EXISTS(
              SELECT 1 FROM violations v2
              LEFT JOIN students s2 ON s2.student_id = v2.student_id
              WHERE v2.complaint_id = i.complaint_id
                AND LOWER(TRIM(COALESCE(NULLIF(TRIM(v2.department), ''), s2.department, ''))) IN(${deptPlaceholders})
            )
          )`;
              params.push(...deptFilterValues, ...deptFilterValues, ...deptFilterValues);
            }
            const rows = (await allAsync(`
          SELECT DISTINCT
            i.investigation_id AS id,
            COALESCE(NULLIF(TRIM(i.personinvolved_name), ''), s.full_name, 'Respondent') AS full_name,
            COALESCE(s.student_number, 'N/A') AS student_number,
            COALESCE(NULLIF(TRIM(i.personinvolved_role), ''), 'Respondent') AS role,
            COALESCE(NULLIF(TRIM(s.department), ''), NULLIF(TRIM(c.complainant_department), ''), 'N/A') AS department,
            COALESCE(s.year_level, c.complainant_year_level, '') AS year_level,
            COALESCE(s.section, c.complainant_section, '') AS section,
            COALESCE(NULLIF(TRIM(i.personinvolved_contact), ''), c.complainant_contact, s.contactNo, 'N/A') AS contact_no,
            COALESCE(c.violation_type, 'Disciplinary Investigation') AS violation_type,
            COALESCE(NULLIF(TRIM(c.complaint_details), ''), NULLIF(TRIM(i.summary_respondent), ''), i.case_note, '') AS details,
            c.date_of_incident,
            COALESCE(i.date_filed, c.date_filed, c.date_of_incident) AS record_date,
            COALESCE(i.current_status, 'Under Investigation') AS status,
            COALESCE(i.personinvolved_name, s.full_name, '') AS respondent_name,
            c.complaint_id,
            'Complaint' AS record_type
          FROM investigations i
          LEFT JOIN complaints c ON c.complaint_id = i.complaint_id
          LEFT JOIN students s ON s.student_id = i.student_id
          WHERE ${activeInvExclusion} AND (${syClause}) ${deptFilter}
          ORDER BY datetime(COALESCE(i.date_filed, c.date_filed, c.date_of_incident)) DESC
        `, params)).map((r) => ({ ...r, details: decryptVaultText(r.details) }));
            return {
              scope: "category",
              category: "investigations",
              title: `${normalizedDept || "Institutional"} — Ongoing Investigations`,
              recordType: "complaint",
              totalCount: rows.length,
              records: rows,
            };
          }

          if (cat.includes("complaint")) {
            const params = [];
            const syClause = buildSchoolYearClause("c", effectiveYearCtx, params);
            let sql = `
      SELECT DISTINCT
      c.complaint_id AS id,
        COALESCE(c.complainant_name, 'Anonymous / Informant') AS full_name,
          COALESCE(c.complainant_student_number, 'N/A') AS student_number,
            COALESCE(c.complainant_role, 'Complainant') AS role,
                COALESCE(NULLIF(TRIM(c.complainant_department), ''), s.department, 'N/A') AS department,
                  COALESCE(c.complainant_year_level, '') AS year_level,
                    COALESCE(c.complainant_section, '') AS section,
                      COALESCE(c.complainant_contact, 'N/A') AS contact_no,
                        COALESCE(c.violation_type, 'Disciplinary Complaint') AS violation_type,
                          COALESCE(c.complaint_details, '') AS details,
                            c.date_of_incident,
                            c.date_filed AS record_date,
                              COALESCE(i.current_status, 'Under Review') AS status,
                                COALESCE(i.personinvolved_name, '') AS respondent_name,
                                  'Complaint' AS record_type
          FROM complaints c
          LEFT JOIN students s ON s.student_id = c.student_id
          LEFT JOIN investigations i ON i.investigation_id = (
        SELECT i2.investigation_id FROM investigations i2
            WHERE i2.complaint_id = c.complaint_id
            ORDER BY i2.investigation_id DESC LIMIT 1
          )
          WHERE ${syClause}
  `;
            if (deptFilterValues.length > 0) {
              sql += ` AND ${buildComplaintDepartmentPredicate(deptFilterValues, params, "c", "s")} `;
            }
            sql += ` ORDER BY datetime(COALESCE(c.date_filed, c.date_of_incident)) DESC`;
            const rows = (await allAsync(sql, params)).map((r) => ({ ...r, details: decryptVaultText(r.details) }));
            return {
              scope: "category",
              category: "complaints",
              title: "Total Complaint Records",
              recordType: "complaint",
              totalCount: rows.length,
              records: rows,
            };
          }

          if (cat.includes("violator")) {
            const params = [];
            const syClause = buildSchoolYearClause("v", effectiveYearCtx, params);
            const { clause: violatorScopeClause } = resolveAnalyticsStatusScope(req, "v");
            let sql = `
  SELECT
  COALESCE(s_id.student_id, s_num.student_id, v.student_id) AS id,
    COALESCE(s_id.student_number, s_num.student_number, v.student_number, 'N/A') AS student_number,
      COALESCE(s_id.full_name, s_num.full_name, v.full_name, 'Unknown Student') AS full_name,
        COALESCE(s_id.gender, s_num.gender, v.gender, 'Unspecified') AS gender,
            COALESCE(NULLIF(TRIM(v.department), ''), s_id.department, s_num.department, 'Unassigned') AS department,
              COALESCE(s_id.year_level, s_num.year_level, v.year_level, 'N/A') AS year_level,
                COALESCE(s_id.section, s_num.section, v.section, 'N/A') AS section,
                  COALESCE(s_id.contactNo, s_num.contactNo, v.contactNo, 'N/A') AS contact_no,
                    COUNT(DISTINCT v.violation_id) AS violation_count,
                      MAX(v.date_of_incident) AS latest_incident_date,
                        GROUP_CONCAT(DISTINCT v.violation_type) AS violation_types,
                          MAX(v.status) AS status,
                            CASE WHEN COUNT(DISTINCT v.violation_id) >= 3 THEN 'High Risk' ELSE 'Moderate' END AS risk_level,
                              'Violator' AS record_type
          FROM violations v
          ${buildIndexedStudentJoinSql("v", "s_id", "s_num")}
          WHERE ${violatorScopeClause} AND ${syClause}
  `;
            if (deptFilterValues.length > 0) {
              sql += ` AND LOWER(TRIM(COALESCE(NULLIF(TRIM(v.department), ''), s_id.department, s_num.department, ''))) IN(${deptPlaceholders})`;
              params.push(...deptFilterValues);
            }
            sql += `
          GROUP BY COALESCE(s_id.student_id, s_num.student_id, v.student_number, v.full_name)
          ORDER BY violation_count DESC, full_name ASC
    `;
            const rows = await allAsync(sql, params);
            return {
              scope: "category",
              category: "violators",
              title: "Total Violating Students (Aggregated Roster)",
              recordType: "violator",
              totalCount: rows.length,
              records: rows,
            };
          }
        }

        const { scope: drillStatusScope, clause: drillStatusClause } = resolveAnalyticsStatusScope(req, "v");
        const { clause: drillCountScopeClause } = resolveAnalyticsStatusScope(req, "vcnt");

        // ── Drill down into Violations: Department, Total, Gender, Grade, Severity, Academic Year, Quarter ──
        const params = [];
        const syClause = buildSchoolYearClause("v", effectiveYearCtx, params);
        const activeDrillCountClause = drillStatusScope === "all" ? "1=1" : drillCountScopeClause;
        let sql = `
  SELECT
  v.violation_id AS id,
    COALESCE(s_id.student_id, s_num.student_id, v.student_id) AS student_id,
      COALESCE(v.student_number, s_id.student_number, s_num.student_number, 'N/A') AS student_number,
        COALESCE(s_id.student_number, s_num.student_number, v.student_number, '') AS _raw_student_number,
        COALESCE(v.full_name, s_id.full_name, s_num.full_name, 'Unknown Student') AS full_name,
          COALESCE(v.gender, s_id.gender, s_num.gender, 'Unspecified') AS gender,
              COALESCE(NULLIF(TRIM(v.department), ''), s_id.department, s_num.department, 'Unassigned') AS department,
                COALESCE(v.year_level, s_id.year_level, s_num.year_level, 'N/A') AS year_level,
                  COALESCE(NULLIF(TRIM(COALESCE(s_id.strand, s_num.strand)), ''), '') AS strand,
                    COALESCE(v.section, s_id.section, s_num.section, 'N/A') AS section,
                      COALESCE(v.contactNo, s_id.contactNo, s_num.contactNo, 'N/A') AS contact_no,
                        COALESCE(v.violation_type, 'General Violation') AS violation_type,
                          COALESCE(v.specific_violation, '') AS specific_violation,
                            COALESCE(v.sanction, 'None assigned') AS sanction,
                              COALESCE(NULLIF(TRIM(v.school_year), ''), ?) AS school_year,
                                0 AS violation_count,
  CASE
          WHEN LOWER(TRIM(COALESCE(v.status, ''))) IN('resolved', 'closed', 'dismissed')
            OR LOWER(TRIM(COALESCE(inv.current_status, ''))) IN('resolved', 'closed', 'dismissed')
            THEN 'Resolved'
          ELSE COALESCE(NULLIF(TRIM(v.status), ''), inv.current_status, 'Pending')
        END AS status,
  v.date_of_incident,
  v.created_at,
  v.complaint_id,
  'Violation' AS record_type
      FROM violations v
      ${buildIndexedStudentJoinSql("v", "s_id", "s_num")}
      LEFT JOIN investigations inv ON inv.investigation_id = (
  SELECT i2.investigation_id
        FROM investigations i2
        WHERE i2.complaint_id = v.complaint_id
        ORDER BY i2.investigation_id DESC
        LIMIT 1
      )
      WHERE ${drillStatusClause} AND ${syClause}
`;
        params.unshift(effectiveYearCtx.activeSchoolYear);

        // Department filter
        if (scope === "department" || (deptFilterValues.length > 0 && scope !== "total_violations")) {
          if (deptFilterValues.length > 0) {
            sql += ` AND LOWER(TRIM(COALESCE(NULLIF(TRIM(v.department), ''), s_id.department, s_num.department, ''))) IN(${deptPlaceholders})`;
            params.push(...deptFilterValues);
          }
        }

        // Gender filter
        if (scope === "gender" && value) {
          sql += ` AND LOWER(TRIM(COALESCE(v.gender, s_id.gender, s_num.gender))) = LOWER(TRIM(?))`;
          params.push(value);
        }

        // Grade level filter (falls back to student's year_level when v.year_level is empty)
        if (scope === "grade" && value) {
          if (value.toLowerCase() === "unassigned") {
            sql += ` AND NULLIF(TRIM(COALESCE(NULLIF(TRIM(v.year_level), ''), s_id.year_level, s_num.year_level, '')), '') IS NULL`;
          } else {
            sql += ` AND LOWER(TRIM(COALESCE(NULLIF(TRIM(v.year_level), ''), s_id.year_level, s_num.year_level, ''))) = LOWER(TRIM(?))`;
            params.push(value);
          }
        }

        // Severity / Offense-Tier filter (LO=Minor, MO=Major, GO=Grave)
        if (scope === "severity" && value) {
          const sev = value.toLowerCase();
          const targetTier = sev === "grave" || sev === "go"
            ? "Grave"
            : sev === "major" || sev === "mo"
              ? "Major"
              : sev === "minor" || sev === "light" || sev === "lo"
                ? "Minor"
                : null;
          sql += ` ORDER BY datetime(COALESCE(v.date_of_incident, v.created_at)) DESC`;
          const [allCandidateRows, countForStudent] = await Promise.all([
            allAsync(sql, params),
            computeStudentViolationCountLookup(activeDrillCountClause),
          ]);
          const matchedSeverityRows = (
            targetTier
              ? allCandidateRows.filter(
                (r) => classifyViolationTierServer(r.violation_type, r.specific_violation) === targetTier,
              )
              : allCandidateRows
          ).map(({ _raw_student_number, ...rest }) => ({
            ...rest,
            violation_count: countForStudent(rest.student_id, _raw_student_number),
          }));
          return {
            scope,
            value,
            department: rawDepartment || "All Departments",
            recordType: "violation",
            totalCount: matchedSeverityRows.length,
            records: matchedSeverityRows,
          };
        }

        // Academic year drill-down already applies effectiveYearCtx via syClause above.
        sql += ` ORDER BY datetime(COALESCE(v.date_of_incident, v.created_at)) DESC`;

        const [allRows, countForStudent] = await Promise.all([
          allAsync(sql, params),
          computeStudentViolationCountLookup(activeDrillCountClause),
        ]);
        const filteredRows =
          scope === "quarter" && value
            ? allRows.filter((r) => matchesDashboardPeriodDateServer(r.date_of_incident || r.created_at, value))
            : allRows;
        const rows = filteredRows.map(({ _raw_student_number, ...rest }) => ({
          ...rest,
          violation_count: countForStudent(rest.student_id, _raw_student_number),
        }));
        return {
          scope,
          value,
          department: rawDepartment || "All Departments",
          recordType: "violation",
          totalCount: rows.length,
          records: rows,
        };
      })(), req),
      ["violations", "students", "complaints", "investigations", "analytics"],
    );
  } catch (error) {
    console.error("/api/dashboard/drilldown failed:", error);
    res.status(500).json({ error: "Failed to load drill-down records." });
  }
});

app.get("/api/dashboard/metrics", async (req, res) => {
  try {
    return await sendCachedOrComputeJson("dashboard_metrics", req, res, async () => {
      const schoolYearCtx = await resolveRequestedSchoolYear(req);
      const studentGroups = await allAsync(`
      SELECT department, gender, substr(COALESCE(created_at, ''), 1, 10) AS created_day, COUNT(*) AS cnt
      FROM students
      WHERE UPPER(COALESCE(student_number, '')) NOT LIKE 'OFFICER-%'
        AND NULLIF(TRIM(COALESCE(full_name, '')), '') IS NOT NULL
        AND LOWER(COALESCE(NULLIF(TRIM(enrollment_status), ''), 'active')) = 'active'
      GROUP BY department, gender, substr(COALESCE(created_at, ''), 1, 10)
    `);
      const departmentEnrolledCounts = {
        Elementary: 0,
        "Junior High": 0,
        "Senior High": 0,
        College: 0,
      };
      const violatingStudentCounts = {
        Elementary: 0,
        "Junior High": 0,
        "Senior High": 0,
        College: 0,
      };
      const recordedViolationCounts = {
        Elementary: 0,
        "Junior High": 0,
        "Senior High": 0,
        College: 0,
      };

      const victimParams = [];
      const victimSyClause = buildSchoolYearClause("c", schoolYearCtx, victimParams);
      const victimDetailParams = [];
      const victimDetailSyClause = buildSchoolYearClause("c", schoolYearCtx, victimDetailParams);
      const witnessParams = [];
      const witnessSyClause = buildSchoolYearClause("c", schoolYearCtx, witnessParams);
      const complaintParams = [];
      const complaintSyClause = buildSchoolYearClause("c", schoolYearCtx, complaintParams);
      const deptCountParams = [];
      const deptCountSyClause = buildSchoolYearClause("v", schoolYearCtx, deptCountParams);
      const peopleParams = [];
      const peopleSyClause = buildSchoolYearClause("v", schoolYearCtx, peopleParams);
      const datesParams = [];
      const datesSyClause = buildSchoolYearClause("v", schoolYearCtx, datesParams);

      const { clause: violationStateClause } = resolveAnalyticsStatusScope(req, "v");
      const activeViolationClause = buildActiveUnresolvedViolationClause("v");
      const statusSplitParams = [];
      const statusSplitSyClause = buildSchoolYearClause("v", schoolYearCtx, statusSplitParams);

      const [
        victimCount,
        witnessCount,
        complaintCount,
        violationCountsByDepartment,
        violatingPeople,
        violationCountRow,
        allYearViolationRows,
        statusSplitRows,
      ] = await Promise.all([
        getAsync(
          `SELECT COUNT(*) AS count
FROM(
  SELECT COALESCE(CAST(cv.student_id AS TEXT), 'num:' || LOWER(TRIM(COALESCE(s.student_number, ''))), 'name:' || LOWER(TRIM(COALESCE(s.full_name, '')))) AS victim_key
           FROM complaint_victims cv
           LEFT JOIN complaints c ON c.complaint_id = cv.complaint_id
           LEFT JOIN students s ON s.student_id = cv.student_id
           WHERE ${victimSyClause}
           UNION
           SELECT COALESCE(CAST(cvd.student_id AS TEXT), 'num:' || LOWER(TRIM(COALESCE(cvd.student_number, ''))), 'name:' || LOWER(TRIM(COALESCE(cvd.full_name, '')))) AS victim_key
           FROM complaint_victim_details cvd
           LEFT JOIN complaints c ON c.complaint_id = cvd.complaint_id
           WHERE ${victimDetailSyClause}
) v_union
         WHERE NULLIF(TRIM(v_union.victim_key), '') IS NOT NULL`,
          [...victimParams, ...victimDetailParams],
        ),
        getAsync(
          `SELECT COUNT(*) AS count
         FROM complaint_witnesses cw
         LEFT JOIN complaints c ON c.complaint_id = cw.complaint_id
         WHERE ${witnessSyClause} `,
          witnessParams,
        ),
        getAsync(
          `SELECT COUNT(*) AS count
         FROM complaints c
         WHERE ${complaintSyClause} `,
          complaintParams,
        ),
        allAsync(
          `SELECT COALESCE(NULLIF(TRIM(v.department), ''), NULLIF(TRIM(s_id.department), ''), NULLIF(TRIM(s_num.department), ''), '') AS department,
                COUNT(*) AS count
         FROM violations AS v
         LEFT JOIN students AS s_id ON s_id.student_id = v.student_id
         LEFT JOIN students AS s_num ON s_id.student_id IS NULL
           AND NULLIF(TRIM(v.student_number), '') IS NOT NULL
           AND LOWER(TRIM(s_num.student_number)) = LOWER(TRIM(v.student_number))
         WHERE ${violationStateClause} AND ${deptCountSyClause}
         GROUP BY LOWER(TRIM(COALESCE(NULLIF(TRIM(v.department), ''), NULLIF(TRIM(s_id.department), ''), NULLIF(TRIM(s_num.department), ''), '')))`,
          deptCountParams,
        ),
        allAsync(
          `SELECT
           COALESCE(NULLIF(TRIM(v.department), ''), NULLIF(TRIM(s_id.department), ''), NULLIF(TRIM(s_num.department), ''), '') AS department,
           COALESCE(NULLIF(TRIM(s_id.gender), ''), NULLIF(TRIM(s_num.gender), ''), v.gender) AS gender,
           COALESCE(
             CASE
               WHEN NULLIF(TRIM(COALESCE(s_id.student_number, s_num.student_number, '')), '') IS NOT NULL
                 THEN 'student_number:' || LOWER(TRIM(COALESCE(s_id.student_number, s_num.student_number)))
               WHEN COALESCE(s_id.student_id, s_num.student_id) IS NOT NULL
                 THEN 'student_id:' || CAST(COALESCE(s_id.student_id, s_num.student_id) AS TEXT)
             END,
             CASE WHEN NULLIF(TRIM(v.student_number), '') IS NOT NULL THEN 'student_number:' || LOWER(TRIM(v.student_number)) END,
             CASE WHEN v.student_id IS NOT NULL THEN 'student_id:' || CAST(v.student_id AS TEXT) END,
             CASE WHEN NULLIF(TRIM(v.full_name), '') IS NOT NULL THEN 'name:' || LOWER(TRIM(v.full_name)) END
           ) AS identifier
         FROM violations AS v
         LEFT JOIN students AS s_id ON s_id.student_id = v.student_id
         LEFT JOIN students AS s_num ON s_id.student_id IS NULL
           AND NULLIF(TRIM(v.student_number), '') IS NOT NULL
           AND LOWER(TRIM(s_num.student_number)) = LOWER(TRIM(v.student_number))
         WHERE ${violationStateClause} AND ${peopleSyClause}`,
          peopleParams,
        ),
        getAsync(
          `SELECT COUNT(*) AS count
         FROM violations AS v
         WHERE ${violationStateClause} AND ${datesSyClause} `,
          datesParams,
        ),
        allAsync(
          `SELECT COALESCE(NULLIF(TRIM(v.school_year), ''), ?) AS school_year, COUNT(*) AS total
         FROM violations AS v
         WHERE ${violationStateClause}
         GROUP BY COALESCE(NULLIF(TRIM(v.school_year), ''), ?)`,
          [schoolYearCtx.activeSchoolYear, schoolYearCtx.activeSchoolYear],
        ),
        allAsync(
          `SELECT COALESCE(NULLIF(TRIM(v.department), ''), NULLIF(TRIM(s_id.department), ''), NULLIF(TRIM(s_num.department), ''), '') AS department,
                SUM(CASE WHEN ${activeViolationClause} THEN 1 ELSE 0 END) AS active_count,
                SUM(CASE WHEN NOT (${activeViolationClause}) THEN 1 ELSE 0 END) AS resolved_count
         FROM violations AS v
         LEFT JOIN students AS s_id ON s_id.student_id = v.student_id
         LEFT JOIN students AS s_num ON s_id.student_id IS NULL
           AND NULLIF(TRIM(v.student_number), '') IS NOT NULL
           AND LOWER(TRIM(s_num.student_number)) = LOWER(TRIM(v.student_number))
         WHERE ${statusSplitSyClause}
         GROUP BY LOWER(TRIM(COALESCE(NULLIF(TRIM(v.department), ''), NULLIF(TRIM(s_id.department), ''), NULLIF(TRIM(s_num.department), ''), '')))`,
          statusSplitParams,
        ),
      ]);
      const studentsByDepartment = new Map();
      const uniqueViolatorIdentifiers = new Set();
      const maleViolatorIdentifiers = new Set();
      const femaleViolatorIdentifiers = new Set();
      const unspecifiedGenderViolatorIdentifiers = new Set();
      violatingPeople.forEach(({ department, gender, identifier }) => {
        if (identifier) uniqueViolatorIdentifiers.add(identifier);
        const departmentKey = normalizeDepartmentKey(department);
        if (departmentKey && identifier) {
          const departmentName = departmentKey === "elem"
            ? "Elementary"
            : departmentKey === "jh"
              ? "Junior High"
              : departmentKey === "sh"
                ? "Senior High"
                : "College";
          if (!studentsByDepartment.has(departmentName)) {
            studentsByDepartment.set(departmentName, new Set());
          }
          studentsByDepartment.get(departmentName).add(identifier);
        }

        const normalizedGender = String(gender || "").trim().toLowerCase();
        if (normalizedGender === "male") {
          maleViolatorIdentifiers.add(identifier);
        } else if (normalizedGender === "female") {
          femaleViolatorIdentifiers.add(identifier);
        } else if (identifier) {
          unspecifiedGenderViolatorIdentifiers.add(identifier);
        }
      });
      violationCountsByDepartment.forEach(({ department, count }) => {
        const departmentKey = normalizeDepartmentKey(department);
        if (!departmentKey) return;
        const departmentName = departmentKey === "elem"
          ? "Elementary"
          : departmentKey === "jh"
            ? "Junior High"
            : departmentKey === "sh"
              ? "Senior High"
              : "College";
        recordedViolationCounts[departmentName] += Number(count) || 0;
      });
      studentsByDepartment.forEach((identifiers, department) => {
        violatingStudentCounts[department] = identifiers.size;
      });
      const violatingGenderCounts = {
        Male: maleViolatorIdentifiers.size,
        Female: femaleViolatorIdentifiers.size,
        Unspecified: Array.from(unspecifiedGenderViolatorIdentifiers).filter(
          (id) => !maleViolatorIdentifiers.has(id) && !femaleViolatorIdentifiers.has(id),
        ).length,
      };
      const yearKeySet = new Set(["2025-2026", "2026-2027", schoolYearCtx.activeSchoolYear]);
      allYearViolationRows.forEach((row) => {
        const sy = String(row.school_year || "").trim();
        if (sy) yearKeySet.add(sy);
      });
      const yearKeys = Array.from(yearKeySet).sort((a, b) => a.localeCompare(b));
      const byYear = yearKeys.reduce((acc, year) => {
        acc[year] = { elem: 0, jh: 0, sh: 0, col: 0, male: 0, female: 0, total: 0 };
        return acc;
      }, {});

      const incrementMetrics = (year, department, gender, count = 1) => {
        if (!byYear[year]) {
          byYear[year] = { elem: 0, jh: 0, sh: 0, col: 0, male: 0, female: 0, total: 0 };
        }
        const deptKey = normalizeDepartmentKey(department);
        if (deptKey) {
          byYear[year][deptKey] += count;
        }
        if (gender === "Male" || gender === "Female") {
          byYear[year][gender.toLowerCase()] += count;
        }
        byYear[year].total += count;
      };

      let totalStudentsCount = 0;
      studentGroups.forEach((grp) => {
        const cnt = Number(grp.cnt || 0);
        totalStudentsCount += cnt;
        const year = getAcademicYear(grp.created_day);
        incrementMetrics(year, grp.department, grp.gender, cnt);
        const deptKey = normalizeDepartmentKey(grp.department);
        if (deptKey) {
          const deptName = deptKey === "elem"
            ? "Elementary"
            : deptKey === "jh"
              ? "Junior High"
              : deptKey === "sh"
                ? "Senior High"
                : "College";
          departmentEnrolledCounts[deptName] += cnt;
        }
      });

      const activeViolationCountsByDept = {
        Elementary: 0,
        "Junior High": 0,
        "Senior High": 0,
        College: 0,
      };
      const resolvedViolationCountsByDept = {
        Elementary: 0,
        "Junior High": 0,
        "Senior High": 0,
        College: 0,
      };
      let activeViolationsCount = 0;
      let resolvedViolationsCount = 0;
      statusSplitRows.forEach(({ department, active_count, resolved_count }) => {
        const a = Number(active_count) || 0;
        const r = Number(resolved_count) || 0;
        activeViolationsCount += a;
        resolvedViolationsCount += r;
        const departmentKey = normalizeDepartmentKey(department);
        if (!departmentKey) return;
        const departmentName = departmentKey === "elem"
          ? "Elementary"
          : departmentKey === "jh"
            ? "Junior High"
            : departmentKey === "sh"
              ? "Senior High"
              : "College";
        activeViolationCountsByDept[departmentName] += a;
        resolvedViolationCountsByDept[departmentName] += r;
      });

      const years = yearKeys;
      const trendCounts = new Map(yearKeys.map((year) => [year, 0]));
      allYearViolationRows.forEach((row) => {
        const sy = String(row.school_year || "").trim();
        if (!sy) return;
        trendCounts.set(sy, (trendCounts.get(sy) || 0) + Number(row.total || 0));
      });
      const trend = yearKeys.map((year) => ({ year, total: trendCounts.get(year) || 0 }));

      return {
        activeSchoolYear: schoolYearCtx.activeSchoolYear,
        selectedSchoolYear: schoolYearCtx.selectedSchoolYear,
        isArchivedView: schoolYearCtx.isArchivedView,
        years,
        byYear,
        trend,
        totalStudents: totalStudentsCount,
        departmentEnrolledCounts,
        violatingStudentCounts,
        recordedViolationCounts,
        activeViolationsCount,
        resolvedViolationsCount,
        activeViolationCountsByDept,
        resolvedViolationCountsByDept,
        genderCounts: violatingGenderCounts,
        recordCounts: {
          victims: victimCount?.count || 0,
          witnesses: witnessCount?.count || 0,
          complaints: complaintCount?.count || 0,
          violations: Number(violationCountRow?.count || 0),
          violators: uniqueViolatorIdentifiers.size,
        },
      };
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to load dashboard metrics." });
  }
});

const VALID_ACADEMIC_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const normalizeAcademicMonth = (rawMonth) => {
  if (!rawMonth) return null;
  const cleaned = String(rawMonth).trim().toLowerCase();
  return (
    VALID_ACADEMIC_MONTHS.find(
      (m) => m.toLowerCase() === cleaned || m.slice(0, 3).toLowerCase() === cleaned,
    ) || null
  );
};

app.get("/api/academic-period", async (req, res) => {
  try {
    const rawDepartment = (req.auth.accountType === "sub_admin"
      ? req.auth.department
      : req.query.department)?.toString().trim();
    const department = rawDepartment ? normalizeDepartmentValue(rawDepartment) : null;
    if (rawDepartment && !department) {
      return res.status(400).json({ error: "A valid department is required." });
    }
    return await sendCachedOrComputeJson(
      "academic_period",
      req,
      res,
      async () => {
        const settingsRows = await allAsync(
          "SELECT setting_key, setting_value, updated_at FROM app_settings WHERE setting_key IN ('active_school_year', 'academic_start_month', 'academic_end_month')",
        );
        const settingsByKey = new Map(settingsRows.map((row) => [row.setting_key, row]));
        const yearRow = settingsByKey.get("active_school_year");
        const schoolYear = yearRow?.setting_value || "2026-2027";
        const startMonth = normalizeAcademicMonth(settingsByKey.get("academic_start_month")?.setting_value) || "August";
        const endMonth = normalizeAcademicMonth(settingsByKey.get("academic_end_month")?.setting_value) || "June";
        const period = department
          ? await getAsync(
            `SELECT id, department, school_year, period_type, period_number, "begin", "ends", is_active
               FROM academic_settings
               WHERE department = ? AND school_year = ?
      AND(is_active = 1 OR ? = 'Elementary')
               ORDER BY is_active DESC, id DESC
               LIMIT 1`,
            [department, schoolYear, department],
          )
          : null;
        let activeUnresolvedCasesCount = 0;
        if (req.auth?.accountType === "admin" && !department) {
          const unresolvedParams = [schoolYear, schoolYear];
          const unresolvedRow = await getAsync(
            `SELECT COUNT(*) AS count
             FROM violations v
             WHERE ${buildActiveUnresolvedViolationClause("v")}
               AND COALESCE(NULLIF(TRIM(v.school_year), ''), ?) = ? `,
            unresolvedParams,
          );
          activeUnresolvedCasesCount = Number(unresolvedRow?.count || 0);
        }
        return {
          schoolYear,
          startMonth,
          endMonth,
          updatedAt: yearRow?.updated_at || null,
          period: period || null,
          activeUnresolvedCasesCount,
        };
      },
      ["analytics", "violations"],
    );
  } catch (error) {
    console.error("Failed to load academic period", error);
    res.status(500).json({ error: "Failed to load academic period." });
  }
});

app.put("/api/academic-period", async (req, res) => {
  try {
    const role = req.auth.accountType === "admin" ? "super_admin" : "sub_admin";
    const username = req.auth.username;
    const schoolYear = req.body.schoolYear?.toString().trim();
    const rawDepartment = (req.auth.accountType === "sub_admin"
      ? req.auth.department
      : req.body.department)?.toString().trim();
    const department = rawDepartment ? normalizeDepartmentValue(rawDepartment) : null;
    const periodType = req.body.periodType?.toString().trim();
    const periodNumber = Number(req.body.periodNumber);
    const isSuperAdmin = ["admin", "administrator", "super_admin", "superadmin"].includes(role);
    if (!username) return res.status(400).json({ error: "A signed-in username is required." });

    if (rawDepartment) {
      if (!department) return res.status(400).json({ error: "A valid department is required." });
      const expectedPeriodType = ["Elementary", "Junior High School", "Senior High School"].includes(department)
        ? "Trimester"
        : "Semester";
      const periodLimit = expectedPeriodType === "Trimester" ? 3 : 2;
      if (periodType !== expectedPeriodType || !Number.isInteger(periodNumber) || periodNumber < 1 || periodNumber > periodLimit) {
        return res.status(400).json({ error: `A valid ${expectedPeriodType.toLowerCase()} number is required for ${department}.` });
      }

      let authorized = false;
      if (isSuperAdmin) {
        const adminAccount = await getAsync(
          "SELECT id FROM admin WHERE username = ? OR email = ?",
          [username, username],
        );
        authorized = Boolean(adminAccount);
      }
      if (!authorized && ["admin", "sub_admin", "subadmin", "sub_administrator"].includes(role)) {
        const subAdminAccount = await getAsync(
          "SELECT department FROM sub_admin WHERE username = ? OR email = ?",
          [username, username],
        );
        authorized = Boolean(
          subAdminAccount &&
          normalizeDepartmentValue(subAdminAccount.department) === department,
        );
      }
      if (!authorized) return res.status(403).json({ error: "You are not authorized to set this department's academic period." });

      const activeYear = await getAsync(
        "SELECT setting_value FROM app_settings WHERE setting_key = 'active_school_year'",
      );
      const currentSchoolYear = activeYear?.setting_value || "2026-2027";
      await runAsync("BEGIN IMMEDIATE");
      try {
        if (department === "Elementary") {
          const existingPeriod = await getAsync(
            `SELECT id
             FROM academic_settings
             WHERE department = ? AND school_year = ?
  ORDER BY is_active DESC, id DESC
             LIMIT 1`,
            [department, currentSchoolYear],
          );
          if (existingPeriod) {
            await runAsync(
              `UPDATE academic_settings
               SET is_active = 0, "ends" = CURRENT_TIMESTAMP
               WHERE department = ? AND is_active = 1 AND id <> ? `,
              [department, existingPeriod.id],
            );
            await runAsync(
              `UPDATE academic_settings
               SET period_type = ?, period_number = ?, is_active = 1, "ends" = NULL
               WHERE id = ? `,
              [expectedPeriodType, periodNumber, existingPeriod.id],
            );
            const saved = await getAsync(
              `SELECT id, department, school_year, period_type, period_number, "begin", "ends", is_active
               FROM academic_settings WHERE id = ? `,
              [existingPeriod.id],
            );
            await runAsync("COMMIT");
            await insertActivityLog(
              getActor(req),
              "edit",
              `${department} Academic Period`,
              `Updated active ${expectedPeriodType.toLowerCase()} to ${expectedPeriodType} ${periodNumber} for ${currentSchoolYear}`,
            );
            res.json({ schoolYear: currentSchoolYear, period: saved });
            return;
          }
        }

        await runAsync(
          `UPDATE academic_settings
           SET is_active = 0, "ends" = CURRENT_TIMESTAMP
           WHERE department = ? AND is_active = 1`,
          [department],
        );
        const result = await runAsync(
          `INSERT INTO academic_settings
  (department, school_year, period_type, period_number, "begin", "ends", is_active)
VALUES(?, ?, ?, ?, CURRENT_TIMESTAMP, NULL, 1)`,
          [department, currentSchoolYear, expectedPeriodType, periodNumber],
        );
        const saved = await getAsync(
          `SELECT id, department, school_year, period_type, period_number, "begin", "ends", is_active
           FROM academic_settings WHERE id = ? `,
          [result.lastID],
        );
        await runAsync("COMMIT");
        await insertActivityLog(
          getActor(req),
          "edit",
          `${department} Academic Period`,
          `Set active ${expectedPeriodType.toLowerCase()} to ${expectedPeriodType} ${periodNumber} for ${currentSchoolYear}`,
        );
        res.status(201).json({ schoolYear: currentSchoolYear, period: saved });
      } catch (error) {
        await runAsync("ROLLBACK");
        throw error;
      }
      return;
    }

    if (!isSuperAdmin || !/^\d{4}-\d{4}$/.test(schoolYear || "")) {
      return res.status(400).json({ error: "Only Super Admin can set a valid school year." });
    }
    const hasStartMonthInput = req.body?.startMonth !== undefined && req.body?.startMonth !== null && String(req.body.startMonth).trim() !== "";
    const hasEndMonthInput = req.body?.endMonth !== undefined && req.body?.endMonth !== null && String(req.body.endMonth).trim() !== "";
    const normalizedStartMonth = hasStartMonthInput ? normalizeAcademicMonth(req.body.startMonth) : null;
    const normalizedEndMonth = hasEndMonthInput ? normalizeAcademicMonth(req.body.endMonth) : null;
    if ((hasStartMonthInput && !normalizedStartMonth) || (hasEndMonthInput && !normalizedEndMonth)) {
      return res.status(400).json({ error: "Please select valid calendar months (January through December)." });
    }

    const adminAccount = await getAsync(
      "SELECT id, password FROM admin WHERE username = ? OR email = ?",
      [username, username],
    );
    if (!adminAccount) return res.status(403).json({ error: "Super Admin account not found." });

    const existingRows = await allAsync(
      "SELECT setting_key, setting_value FROM app_settings WHERE setting_key IN ('active_school_year', 'academic_start_month', 'academic_end_month')",
    );
    const existingMap = new Map(existingRows.map((r) => [r.setting_key, r.setting_value]));
    const previousSchoolYear = existingMap.get("active_school_year");
    if (previousSchoolYear && previousSchoolYear !== schoolYear) {
      const confirmPassword = String(req.body?.confirmPassword || "");
      if (!confirmPassword) {
        return res.status(400).json({
          error: "Super Admin password confirmation is required to switch the active school year.",
        });
      }
      const passwordOk = await verifyPassword(confirmPassword, adminAccount.password);
      if (!passwordOk) {
        return res.status(401).json({
          error: "Incorrect Super Admin password. Active school year was not changed.",
        });
      }
    }
    const nextStartMonth = normalizedStartMonth || normalizeAcademicMonth(existingMap.get("academic_start_month")) || "August";
    const nextEndMonth = normalizedEndMonth || normalizeAcademicMonth(existingMap.get("academic_end_month")) || "June";

    await runAsync("BEGIN IMMEDIATE");
    try {
      for (const [key, val] of [
        ["active_school_year", schoolYear],
        ["academic_start_month", nextStartMonth],
        ["academic_end_month", nextEndMonth],
      ]) {
        await runAsync(
          `INSERT INTO app_settings(setting_key, setting_value, updated_at)
VALUES(?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(setting_key) DO UPDATE
           SET setting_value = excluded.setting_value, updated_at = CURRENT_TIMESTAMP`,
          [key, val],
        );
      }
      let updatedPeriods = { changes: 0 };
      if (previousSchoolYear !== schoolYear) {
        // Preserve historical academic_settings rows intact for Super Admin audit & archive browsing;
        // only deactivate currently active prior-year department periods.
        updatedPeriods = await runAsync(
          `UPDATE academic_settings
           SET is_active = 0, "ends" = COALESCE("ends", CURRENT_TIMESTAMP)
           WHERE is_active = 1 AND school_year <> ? `,
          [schoolYear],
        );
      }
      await runAsync("COMMIT");
      await insertActivityLog(
        getActor(req),
        "edit",
        "Academic Period Settings",
        `Updated academic calendar to ${schoolYear} (${nextStartMonth} – ${nextEndMonth})`,
      );
      res.json({
        schoolYear,
        previousSchoolYear: previousSchoolYear || schoolYear,
        startMonth: nextStartMonth,
        endMonth: nextEndMonth,
        updatedAcademicPeriodRows: updatedPeriods.changes,
      });
    } catch (error) {
      await runAsync("ROLLBACK");
      throw error;
    }
  } catch (error) {
    console.error("Failed to save academic period", error);
    res.status(500).json({ error: "Failed to save academic period." });
  }
});

app.get("/api/academic-years/archive-summary", async (req, res) => {
  try {
    if (req.auth?.accountType !== "admin") {
      return res.status(403).json({
        error: "Only the Super Admin can view the historical academic years directory.",
      });
    }
    const activeSchoolYear = await getActiveSchoolYearSetting();
    const settingsRows = await allAsync(
      "SELECT setting_key, setting_value FROM app_settings WHERE setting_key IN ('academic_start_month', 'academic_end_month')",
    );
    const settingsMap = new Map(settingsRows.map((row) => [row.setting_key, row.setting_value]));
    const defaultStartMonth = normalizeAcademicMonth(settingsMap.get("academic_start_month")) || "August";
    const defaultEndMonth = normalizeAcademicMonth(settingsMap.get("academic_end_month")) || "June";

    const [violationStats, complaintStats, investigationStats, resolutionStats, academicSettingYears] =
      await Promise.all([
        allAsync(
          `SELECT COALESCE(NULLIF(TRIM(v.school_year), ''), ?) AS school_year,
  COUNT(*) AS violations_count,
    SUM(CASE
                    WHEN LOWER(TRIM(COALESCE(v.status, ''))) IN('resolved', 'closed', 'dismissed')
                      OR LOWER(TRIM(COALESCE(inv.current_status, ''))) IN('resolved', 'closed', 'dismissed')
                      THEN 1 ELSE 0
                  END) AS resolved_violations_count,
  SUM(CASE WHEN LOWER(TRIM(COALESCE(v.violation_type, ''))) LIKE '%grave%' THEN 1 ELSE 0 END) AS grave_violations_count,
    MIN(COALESCE(NULLIF(TRIM(v.date_of_incident), ''), v.created_at)) AS first_recorded_at,
      MAX(COALESCE(NULLIF(TRIM(v.date_of_incident), ''), v.created_at)) AS last_recorded_at
           FROM violations v
           LEFT JOIN investigations inv ON inv.investigation_id = (
  SELECT i2.investigation_id FROM investigations i2
             WHERE i2.complaint_id = v.complaint_id
             ORDER BY i2.investigation_id DESC LIMIT 1
           )
           GROUP BY COALESCE(NULLIF(TRIM(v.school_year), ''), ?)`,
          [activeSchoolYear, activeSchoolYear],
        ),
        allAsync(
          `SELECT COALESCE(NULLIF(TRIM(school_year), ''), ?) AS school_year,
  COUNT(*) AS complaints_count,
    MIN(COALESCE(NULLIF(TRIM(date_filed), ''), date_of_incident)) AS first_recorded_at,
      MAX(COALESCE(NULLIF(TRIM(date_filed), ''), date_of_incident)) AS last_recorded_at
           FROM complaints
           GROUP BY COALESCE(NULLIF(TRIM(school_year), ''), ?)`,
          [activeSchoolYear, activeSchoolYear],
        ),
        allAsync(
          `SELECT COALESCE(NULLIF(TRIM(school_year), ''), ?) AS school_year,
  COUNT(*) AS investigations_count
           FROM investigations
           GROUP BY COALESCE(NULLIF(TRIM(school_year), ''), ?)`,
          [activeSchoolYear, activeSchoolYear],
        ),
        allAsync(
          `SELECT COALESCE(NULLIF(TRIM(school_year), ''), ?) AS school_year,
  COUNT(*) AS resolutions_count
           FROM student_resolutions
           GROUP BY COALESCE(NULLIF(TRIM(school_year), ''), ?)`,
          [activeSchoolYear, activeSchoolYear],
        ),
        allAsync(
          `SELECT DISTINCT school_year, MIN("begin") AS started_at, MAX("ends") AS ended_at
           FROM academic_settings
           WHERE NULLIF(TRIM(COALESCE(school_year, '')), '') IS NOT NULL
           GROUP BY school_year`,
        ),
      ]);

    const yearMap = new Map();
    const ensureYearEntry = (sy) => {
      const normalized = String(sy || "").trim();
      if (!normalized) return null;
      if (!yearMap.has(normalized)) {
        yearMap.set(normalized, {
          schoolYear: normalized,
          isActive: normalized === activeSchoolYear,
          startMonth: defaultStartMonth,
          endMonth: defaultEndMonth,
          startedAt: null,
          endedAt: null,
          firstRecordedAt: null,
          lastRecordedAt: null,
          violationsCount: 0,
          resolvedViolationsCount: 0,
          activeViolationsCount: 0,
          graveViolationsCount: 0,
          complaintsCount: 0,
          investigationsCount: 0,
          resolutionsCount: 0,
          resolutionRate: 0,
        });
      }
      return yearMap.get(normalized);
    };

    ensureYearEntry(activeSchoolYear);

    const mergeTimestampMin = (prev, next) => {
      if (!next) return prev;
      if (!prev) return next;
      return String(next) < String(prev) ? next : prev;
    };
    const mergeTimestampMax = (prev, next) => {
      if (!next) return prev;
      if (!prev) return next;
      return String(next) > String(prev) ? next : prev;
    };

    for (const row of violationStats) {
      const entry = ensureYearEntry(row.school_year);
      if (!entry) continue;
      entry.violationsCount = Number(row.violations_count || 0);
      entry.resolvedViolationsCount = Number(row.resolved_violations_count || 0);
      entry.activeViolationsCount = Math.max(0, entry.violationsCount - entry.resolvedViolationsCount);
      entry.graveViolationsCount = Number(row.grave_violations_count || 0);
      entry.firstRecordedAt = mergeTimestampMin(entry.firstRecordedAt, row.first_recorded_at);
      entry.lastRecordedAt = mergeTimestampMax(entry.lastRecordedAt, row.last_recorded_at);
    }
    for (const row of complaintStats) {
      const entry = ensureYearEntry(row.school_year);
      if (!entry) continue;
      entry.complaintsCount = Number(row.complaints_count || 0);
      entry.firstRecordedAt = mergeTimestampMin(entry.firstRecordedAt, row.first_recorded_at);
      entry.lastRecordedAt = mergeTimestampMax(entry.lastRecordedAt, row.last_recorded_at);
    }
    for (const row of investigationStats) {
      const entry = ensureYearEntry(row.school_year);
      if (entry) entry.investigationsCount = Number(row.investigations_count || 0);
    }
    for (const row of resolutionStats) {
      const entry = ensureYearEntry(row.school_year);
      if (entry) entry.resolutionsCount = Number(row.resolutions_count || 0);
    }
    for (const row of academicSettingYears) {
      const entry = ensureYearEntry(row.school_year);
      if (!entry) continue;
      entry.startedAt = row.started_at || entry.startedAt;
      entry.endedAt = row.ended_at || entry.endedAt;
    }

    const years = Array.from(yearMap.values())
      .map((entry) => ({
        ...entry,
        resolutionRate:
          entry.violationsCount > 0
            ? Math.round((entry.resolvedViolationsCount / entry.violationsCount) * 100)
            : 0,
      }))
      .sort((a, b) => {
        if (a.isActive && !b.isActive) return -1;
        if (!a.isActive && b.isActive) return 1;
        return b.schoolYear.localeCompare(a.schoolYear);
      });

    res.json({ activeSchoolYear, years });
  } catch (error) {
    console.error("Failed to load academic year archive summary", error);
    res.status(500).json({ error: "Failed to load academic years archive directory." });
  }
});

app.get("/api/activity-logs", async (req, res) => {
  try {
    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      Pragma: "no-cache",
      Expires: "0",
    });
    void archiveExpiredActivityLogs().catch((archiveErr) => {
      console.warn("Background activity log archival check failed:", archiveErr);
    });
    const tableName = req.auth.accountType === "admin" ? "admin" : "sub_admin";
    const username = req.auth.username;
    const scope = req.auth.accountType === "admin"
      ? req.query.scope?.toString().trim().toLowerCase() || "mine"
      : "mine";
    const requestedArchivedView = req.auth.accountType === "admin"
      && req.query.archived?.toString().trim().toLowerCase() === "only";
    const accountId = req.auth.accountId;
    if (scope !== "mine" && scope !== "all") {
      return res.status(400).json({ error: "Unknown activity scope." });
    }
    if (scope === "all" && tableName !== "admin") {
      return res.status(403).json({ error: "Only admins can view all sub-admin activity." });
    }
    const archivedView = tableName === "admin" && requestedArchivedView;
    const requestedLimit = Number.parseInt(String(req.query.limit || ""), 10);
    const limitVal = Number.isFinite(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 2500) : 2500;
    const requestedOffset = Number.parseInt(String(req.query.offset || ""), 10);
    const offsetVal = Number.isFinite(requestedOffset) && requestedOffset >= 0 ? requestedOffset : 0;

    return await sendCachedOrComputeJson(
      "activity_logs",
      req,
      res,
      async () => {
        const account = await getAsync(
          `SELECT id FROM ${tableName} WHERE id = ? `,
          [accountId],
        );
        if (!account) return [];

        const actorColumn = tableName === "admin" ? "admin_id" : "sub_admin_id";
        const archiveFilter = archivedView ? 'al.archived_at IS NOT NULL' : 'al.archived_at IS NULL';
        const filterSql = scope === "all"
          ? `WHERE ${archiveFilter} `
          : `WHERE ${archiveFilter} AND al.${actorColumn} = ?`;
        const filterParams = scope === "all"
          ? []
          : [account.id];

        const logs = await allAsync(`
SELECT
al.log_id AS id,
  CASE
          WHEN al.admin_id IS NOT NULL THEN 'Admin ' || al.admin_id
          WHEN al.sub_admin_id IS NOT NULL THEN 'Sub_Admin ' || al.sub_admin_id
          ELSE NULL
        END AS user,
  al.created_at,
  al.action,
  al.affected_record,
  al.details,
  al.archived_at,
  COALESCE(al.ip_address, '127.0.0.1') AS ip_address,
    al.prev_hash,
    al.entry_hash,
    CASE
          WHEN al.admin_id IS NOT NULL THEN 'Admin'
          WHEN al.sub_admin_id IS NOT NULL THEN 'Sub_Admin'
          ELSE 'System'
        END AS performer_type,
  CASE
          WHEN al.admin_id IS NOT NULL THEN COALESCE(
    COALESCE(NULLIF(TRIM(a.full_name), ''), a.username),
    'Admin ' || al.admin_id
  )
          WHEN al.sub_admin_id IS NOT NULL THEN COALESCE(
    COALESCE(NULLIF(TRIM(sa.full_name), ''), sa.username),
    'Sub_Admin ' || al.sub_admin_id
  )
          ELSE 'System'
        END AS performer_name,
  CASE
          WHEN al.admin_id IS NOT NULL THEN COALESCE(
    NULLIF(TRIM(a.department), ''),
    'Super Admin'
  )
          WHEN al.sub_admin_id IS NOT NULL THEN sa.department
          ELSE NULL
        END AS performer_department
      FROM activity_logs al
      LEFT JOIN admin a ON a.id = al.admin_id
      LEFT JOIN sub_admin sa ON sa.id = al.sub_admin_id
      ${filterSql}
      ORDER BY datetime(al.created_at) DESC, al.log_id DESC
      LIMIT ? OFFSET ?
    `, [...filterParams, limitVal, offsetVal]);

        return logs;
      },
      ["logs"],
    );
  } catch (error) {
    console.error("Failed to load activity logs", error);
    res.status(500).json({ error: "Failed to load activity logs." });
  }
});

app.get("/api/admin/audit-logs/verify-chain", async (req, res) => {
  if (req.auth?.accountType !== "admin") {
    return res.status(403).json({ error: "Only Super Admins can verify the cryptographic audit log chain." });
  }
  try {
    const allLogs = await allAsync(
      `SELECT log_id, admin_id, sub_admin_id, action, affected_record, details,
  COALESCE(ip_address, '127.0.0.1') AS ip_address, created_at, prev_hash, entry_hash
       FROM activity_logs
       ORDER BY log_id ASC`,
    );

    let expectedPrevHash = "GENESIS";
    let totalVerifiedRows = 0;

    for (const row of allLogs) {
      if (!row.entry_hash || !row.prev_hash) {
        return res.json({
          valid: false,
          totalVerifiedRows,
          totalRows: allLogs.length,
          tamperedRowId: row.log_id,
          reason: `Row #${row.log_id} is missing cryptographic hash metadata(prev_hash or entry_hash).`,
          verifiedAt: new Date().toISOString(),
        });
      }
      if (row.prev_hash !== expectedPrevHash) {
        return res.json({
          valid: false,
          totalVerifiedRows,
          totalRows: allLogs.length,
          tamperedRowId: row.log_id,
          reason: `Chain continuity broken at Row #${row.log_id}: expected prev_hash ${expectedPrevHash.slice(0, 16)}…, found ${String(row.prev_hash).slice(0, 16)}…`,
          verifiedAt: new Date().toISOString(),
        });
      }
      const recomputedHash = computeAuditEntryHash({
        prevHash: row.prev_hash,
        adminId: row.admin_id,
        subAdminId: row.sub_admin_id,
        action: row.action,
        affectedRecord: row.affected_record ?? "",
        details: row.details ?? "",
        ipAddress: row.ip_address || "127.0.0.1",
        createdAt: row.created_at || "",
      });
      if (recomputedHash !== row.entry_hash) {
        return res.json({
          valid: false,
          totalVerifiedRows,
          totalRows: allLogs.length,
          tamperedRowId: row.log_id,
          reason: `Payload hash mismatch at Row #${row.log_id}: stored entry_hash(${String(row.entry_hash).slice(0, 16)}…) does not match recomputed SHA - 256(${recomputedHash.slice(0, 16)}…).`,
          verifiedAt: new Date().toISOString(),
        });
      }
      expectedPrevHash = row.entry_hash;
      totalVerifiedRows += 1;
    }

    const triggers = await allAsync(
      "SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'activity_logs' AND name IN ('prevent_activity_log_update', 'prevent_activity_log_delete')",
    );

    res.json({
      valid: true,
      totalVerifiedRows,
      totalRows: allLogs.length,
      headHash: expectedPrevHash,
      genesisHash: allLogs.length > 0 ? allLogs[0].entry_hash : "GENESIS",
      immutabilityTriggersActive: triggers.length === 2,
      verifiedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Failed to verify audit log hash chain:", error);
    res.status(500).json({ error: "Failed to verify the cryptographic audit log hash chain." });
  }
});

app.delete("/api/activity-logs/archived", async (req, res) => {
  try {
    const isSuperAdmin = req.auth.accountType === "admin";
    const tableName = isSuperAdmin ? "admin" : "sub_admin";
    const account = await getAsync(`SELECT id FROM ${tableName} WHERE id = ? `, [req.auth.accountId]);
    if (!account) return res.status(403).json({ error: "Admin account not found." });

    return res.status(403).json({
      error: "Audit logs are protected by a cryptographic SHA-256 hash chain and SQLite immutability triggers. Archived records cannot be deleted.",
      immutable: true,
    });
  } catch (error) {
    console.error("Failed to process archived activity logs request", error);
    res.status(500).json({ error: "Failed to process archived activity logs request." });
  }
});

app.post("/api/activity-logs", async (req, res) => {
  try {
    const action = req.body.action?.toString().trim().toLowerCase();
    const affectedRecord = req.body.affectedRecord?.toString().trim() || null;
    const details = req.body.details?.toString().trim() || null;
    if (!action) return res.status(400).json({ error: "An activity action is required." });
    await insertActivityLog(getActor(req), action, affectedRecord, details);
    res.status(201).json({ ok: true });
  } catch (error) {
    console.error("Failed to record activity", error);
    res.status(500).json({ error: "Failed to record activity" });
  }
});

app.get("/api/profile", async (req, res) => {
  const role = req.auth.accountType;

  if (role === "admin") {
    try {
      const row = await getAsync(
        `SELECT id, employee_id, username, full_name, role, contact, address, profile, email, department, last_login, last_logout, two_factor_enabled, signature_data, designation FROM admin WHERE id = ? `,
        [req.auth.accountId],
      );

      if (!row) {
        return res.status(404).json({ error: "Admin profile not found" });
      }

      const recoveryCountRow = await getAsync(
        "SELECT COUNT(*) AS count FROM recovery_codes WHERE account_type = 'admin' AND account_id = ?",
        [req.auth.accountId],
      );
      const recoveryKeyLength = await getRecoveryKeyLengthForRole("admin");

      return res.json({
        id: row.id,
        employee_id: row.employee_id,
        teacher_id: row.employee_id,
        username: row.username,
        full_name: row.full_name,
        position: row.designation || row.role || "Chief Disciplinary Administrator",
        role: row.role || "Administrator",
        designation: row.designation || "Chief Disciplinary Administrator",
        contact: row.contact,
        email: row.email,
        address: row.address,
        profile: row.profile,
        department: row.department,
        signature_data: row.signature_data || null,
        remaining_recovery_keys: recoveryCountRow?.count ?? 0,
        recovery_key_length: recoveryKeyLength,
        verified_by: null,
        date_verified: null,
        last_login: row.last_login,
        last_logout: row.last_logout,
        two_factor_enabled: row.two_factor_enabled === 1,
      });
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: "Database error" });
    }
  }

  if (role === "sub_admin") {
    try {
      const row = await getAsync(
        `SELECT id, employee_id, username, full_name, position, contact, address, profile, email, department, verified_by, date_verified, last_login, last_logout, two_factor_enabled, signature_data, designation, office_hours, office_venue FROM sub_admin WHERE id = ? `,
        [req.auth.accountId],
      );

      if (!row) {
        return res.status(404).json({ error: "Sub-admin profile not found" });
      }

      const recoveryCountRow = await getAsync(
        "SELECT COUNT(*) AS count FROM recovery_codes WHERE account_type = 'sub_admin' AND account_id = ?",
        [req.auth.accountId],
      );
      const recoveryKeyLength = await getRecoveryKeyLengthForRole("sub_admin");

      return res.json({
        id: row.id,
        employee_id: row.employee_id,
        username: row.username,
        full_name: row.full_name,
        position: row.designation || row.position || "Registered Guidance Counselor",
        role: row.position || "Sub-Admin",
        designation: row.designation || "Registered Guidance Counselor (RGC)",
        contact: row.contact,
        email: row.email,
        address: row.address,
        profile: row.profile,
        department: row.department,
        signature_data: row.signature_data || null,
        office_hours: row.office_hours || "Mon-Fri 1:00 PM - 4:00 PM",
        office_venue: row.office_venue || "Guidance Office",
        remaining_recovery_keys: recoveryCountRow?.count ?? 0,
        recovery_key_length: recoveryKeyLength,
        verified_by: row.verified_by,
        date_verified: row.date_verified,
        last_login: row.last_login,
        last_logout: row.last_logout,
        two_factor_enabled: row.two_factor_enabled === 1,
      });
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: "Database error" });
    }
  }

  return res.status(404).json({ error: "Unknown role" });
});

const buildSubAdminSignatoryPayload = (subRow) => {
  if (!subRow) return null;
  const dept = normalizeDepartmentValue(subRow.department) || subRow.department || "";
  const venueRaw = String(subRow.office_venue || "").trim();
  return {
    accountType: "sub_admin",
    department: dept || null,
    signatoryName: subRow.full_name || subRow.username || (dept ? `${dept} Sub - Admin` : "Department Sub-Admin"),
    designation: subRow.designation || subRow.position || "Registered Guidance Counselor (RGC)",
    signatureDataUrl: subRow.signature_data || null,
    venue: venueRaw || (dept ? `${dept} Guidance Office` : "Guidance Office"),
  };
};

app.get("/api/super-admin/signatory", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const activeAdminId = req.auth?.accountType === "admin" ? req.auth.accountId : -1;
    // Prefer the signed-in active admin so their latest edited name/seal always appears on PDFs they generate;
    // otherwise resolve to the active primary Super Admin.
    const row = await getAsync(
      `SELECT full_name, username, role, designation, signature_data
       FROM admin
       WHERE is_active = 1
       ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END,
  CASE WHEN LOWER(COALESCE(role, '')) = 'super admin' THEN 0 ELSE 1 END,
    CASE WHEN signature_data IS NOT NULL AND TRIM(signature_data) != '' THEN 0 ELSE 1 END,
      id ASC
       LIMIT 1`,
      [activeAdminId],
    );

    const superAdminPayload = !row
      ? {
        signatoryName: "Super Admin",
        designation: "Super Administrator",
        signatureDataUrl: null,
      }
      : {
        signatoryName: row.full_name || row.username || "Super Admin",
        designation: row.designation || row.role || "Super Administrator",
        signatureDataUrl: row.signature_data || null,
      };

    let actorSignatory = null;
    if (req.auth?.accountType === "sub_admin" && req.auth?.accountId) {
      const subRow = await getAsync(
        `SELECT id, username, full_name, department, position, designation, office_venue, signature_data
         FROM sub_admin
         WHERE id = ?
  LIMIT 1`,
        [req.auth.accountId],
      );
      actorSignatory = buildSubAdminSignatoryPayload(subRow);
    } else if (req.auth?.accountType === "admin") {
      actorSignatory = {
        accountType: "admin",
        ...superAdminPayload,
      };
    }

    let departmentSignatory = null;
    const requestedDepartment = normalizeDepartmentValue(req.query?.department?.toString());
    if (req.auth?.accountType === "sub_admin") {
      departmentSignatory = actorSignatory;
    } else if (requestedDepartment) {
      const deptValues = getDepartmentFilterValues(requestedDepartment);
      if (deptValues.length > 0) {
        const placeholders = deptValues.map(() => "?").join(", ");
        const deptSubRow = await getAsync(
          `SELECT id, username, full_name, department, position, designation, office_venue, signature_data
           FROM sub_admin
           WHERE department IN(${placeholders})
           ORDER BY CASE WHEN signature_data IS NOT NULL AND TRIM(signature_data) != '' THEN 0 ELSE 1 END,
  id DESC
           LIMIT 1`,
          deptValues,
        );
        departmentSignatory = buildSubAdminSignatoryPayload(deptSubRow);
      }
    }

    return res.json({
      ...superAdminPayload,
      actorAccountType: req.auth?.accountType || null,
      actorSignatory,
      departmentSignatory,
    });
  } catch (err) {
    console.error("Failed to fetch Super Admin signatory:", err);
    return res.status(500).json({ error: "Failed to load signatory information." });
  }
});

app.post("/api/profile/security", async (req, res) => {
  const currentPassword = String(req.body?.currentPassword || "");
  const newPassword = String(req.body?.newPassword || "");
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: "Enter your current password and a new password." });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: "Use a new password with at least 8 characters." });
  }
  try {
    const tableName = req.auth.accountType === "admin" ? "admin" : "sub_admin";
    const account = await getAsync(`SELECT password FROM ${tableName} WHERE id = ? `, [req.auth.accountId]);
    if (!account || !(await verifyPassword(currentPassword, account.password))) {
      return res.status(401).json({ error: "Current password does not match." });
    }
    const hashedPassword = await hashPassword(newPassword);
    await runAsync(`UPDATE ${tableName} SET password = ? WHERE id = ? `, [hashedPassword, req.auth.accountId]);
    await runAsync(
      "DELETE FROM auth_sessions WHERE account_type = ? AND account_id = ? AND session_hash != ?",
      [req.auth.accountType, req.auth.accountId, req.auth.sessionHash],
    );
    await insertActivityLog(
      getActor(req),
      "edit",
      `Profile:${req.auth.username} `,
      "Updated administrator security password and revoked secondary sessions",
    );
    res.json({ success: true });
  } catch (error) {
    console.error("Failed to update authenticated account password:", error);
    res.status(500).json({ error: "Could not update the password." });
  }
});

const validateImageDataUrl = (rawValue, { maxBytes, label = "image" }) => {
  const raw = String(rawValue || "").trim();
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(raw);
  if (!match) {
    return { ok: false, error: `Invalid ${label} format. Only PNG, JPEG, or WEBP data URLs are allowed.` };
  }
  const mime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const buf = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  if (!buf.length || buf.length > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "");
    return { ok: false, error: `${label} exceeds the ${maxMb} MB maximum size limit.` };
  }
  const isPng = buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp = buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP";
  const validMagic =
    (mime === "image/png" && isPng) ||
    (mime === "image/jpeg" && isJpeg) ||
    (mime === "image/webp" && isWebp);
  if (!validMagic) {
    return { ok: false, error: `${label} binary header does not match ${mime}.` };
  }
  return { ok: true, dataUrl: `data:${mime};base64,${buf.toString("base64")}` };
};

app.post("/api/profile/signature", async (req, res) => {
  try {
    const rawSig = req.body?.signatureData ? String(req.body.signatureData).trim() : null;
    let signatureData = null;
    if (rawSig) {
      const checked = validateImageDataUrl(rawSig, { maxBytes: 2 * 1024 * 1024, label: "digital signature" });
      if (!checked.ok) {
        return res.status(400).json({ error: checked.error });
      }
      signatureData = checked.dataUrl;
    }
    const tableName = req.auth.accountType === "admin" ? "admin" : "sub_admin";
    await runAsync(`UPDATE ${tableName} SET signature_data = ? WHERE id = ? `, [signatureData, req.auth.accountId]);

    await insertActivityLog(
      getActor(req),
      signatureData ? "edit" : "delete",
      `Signature:${req.auth.username} `,
      signatureData ? "Updated official authorized digital signatory seal" : "Cleared digital signature seal",
    );
    res.json({ success: true, signatureData });
  } catch (error) {
    console.error("Failed to save digital signature:", error);
    res.status(500).json({ error: "Failed to update digital signature." });
  }
});

const formatFormalNameValue = (value) =>
  String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/(^|\s+)(\p{Ll})/gu, (_match, prefix, letter) => `${prefix}${letter.toUpperCase()} `);

app.put("/api/profile/credentials", async (req, res) => {
  try {
    const { fullName, username, designation, officeHours, officeVenue, contact, address } = req.body || {};
    const normalizedContact = normalizeContactNumberInput(contact);
    if (!normalizedContact.valid) {
      return res.status(400).json({
        error: `Contact number must contain up to ${CONTACT_NUMBER_MAX_DIGITS} digits only.`,
      });
    }
    const persistedContact = normalizedContact.provided ? normalizedContact.value : null;
    let nextFullName = null;
    if (fullName !== undefined) {
      nextFullName = formatFormalNameValue(fullName);
      if (!nextFullName) {
        return res.status(400).json({ error: "Full name cannot be empty." });
      }
    }

    let nextUsername = null;
    if (username !== undefined) {
      const trimmedUsername = String(username).trim();
      if (req.auth.accountType !== "admin") {
        if (trimmedUsername !== String(req.auth.username || "")) {
          return res.status(403).json({ error: "Only Super Admin accounts can update their own username." });
        }
      } else {
        if (!trimmedUsername) {
          return res.status(400).json({ error: "Username cannot be empty." });
        }
        if (/\s/.test(trimmedUsername)) {
          return res.status(400).json({ error: "Username cannot contain spaces." });
        }
        if (trimmedUsername.length > 64) {
          return res.status(400).json({ error: "Username must be 64 characters or fewer." });
        }
        const conflictingAccount = await getAsync(
          `SELECT id FROM admin WHERE id != ? AND LOWER(username) = LOWER(?)
           UNION ALL
           SELECT id FROM sub_admin WHERE LOWER(username) = LOWER(?)
           LIMIT 1`,
          [req.auth.accountId, trimmedUsername, trimmedUsername],
        );
        if (conflictingAccount) {
          return res.status(409).json({ error: "That username is already assigned to another account." });
        }
        // Preserve exact capitalization chosen by the Super Admin.
        nextUsername = trimmedUsername;
      }
    }

    if (req.auth.accountType === "admin") {
      await runAsync(
        `UPDATE admin SET
username = COALESCE(?, username),
  full_name = COALESCE(?, full_name),
  designation = COALESCE(?, designation),
  contact = COALESCE(?, contact),
  address = COALESCE(?, address)
         WHERE id = ? `,
        [nextUsername, nextFullName, designation ?? null, persistedContact, address ?? null, req.auth.accountId],
      );
    } else {
      await runAsync(
        `UPDATE sub_admin SET
full_name = COALESCE(?, full_name),
  designation = COALESCE(?, designation),
  office_hours = COALESCE(?, office_hours),
  office_venue = COALESCE(?, office_venue),
  contact = COALESCE(?, contact),
  address = COALESCE(?, address)
         WHERE id = ? `,
        [
          nextFullName,
          designation ?? null,
          officeHours ?? null,
          officeVenue ?? null,
          persistedContact,
          address ?? null,
          req.auth.accountId,
        ],
      );
    }

    const updatedFields = [];
    if (nextUsername && nextUsername !== req.auth.username) updatedFields.push("username");
    if (nextFullName) updatedFields.push("display name");
    updatedFields.push("professional credentials");

    await insertActivityLog(
      getActor(req),
      "edit",
      `Credentials:${nextUsername || req.auth.username} `,
      `Updated administrator ${updatedFields.join(", ")}, and office consultation parameters`,
    );
    res.json({
      success: true,
      ...(nextFullName ? { fullName: nextFullName } : {}),
      ...(nextUsername ? { username: nextUsername } : {}),
    });
  } catch (error) {
    console.error("Failed to update credentials:", error);
    if (String(error?.message || "").includes("UNIQUE constraint failed")) {
      return res.status(409).json({ error: "That username is already assigned to another account." });
    }
    res.status(500).json({ error: "Failed to update professional credentials." });
  }
});

app.get("/api/profile/caseload-summary", async (req, res) => {
  try {
    const department = req.auth.accountType === "sub_admin"
      ? req.auth.department
      : (req.query.department?.toString() || "Elementary");

    const activeInvestigationsRow = await getAsync(
      `SELECT COUNT(DISTINCT c.complaint_id) AS count
       FROM complaints c
       LEFT JOIN investigations inv ON inv.complaint_id = c.complaint_id
       WHERE c.complainant_department = ? AND(inv.current_status IS NULL OR inv.current_status != 'Resolved')`,
      [department],
    );

    const pendingSanctionsRow = await getAsync(
      `SELECT COUNT(*) AS count
       FROM violations
       WHERE department = ? AND(status IS NULL OR status NOT IN('Resolved', 'Closed'))`,
      [department],
    );

    const scheduledConferencesRow = await getAsync(
      `SELECT COUNT(*) AS count
       FROM violations
       WHERE department = ? AND(
    sanction LIKE '%parent%' OR sanction LIKE '%conference%' OR sanction LIKE '%summons%'
         OR status = 'Pending'
  )`,
      [department],
    );

    res.json({
      department,
      activeInvestigations: activeInvestigationsRow?.count || 0,
      pendingSanctions: pendingSanctionsRow?.count || 0,
      scheduledConferences: scheduledConferencesRow?.count || 0,
    });
  } catch (error) {
    console.error("Failed to fetch caseload summary:", error);
    res.status(500).json({ error: "Failed to fetch caseload summary." });
  }
});

app.get("/api/auth/sessions/current", async (req, res) => {
  try {
    const userAgent = req.headers["user-agent"] || "";
    const clientIp = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket?.remoteAddress || getLocalLanIp();
    const { os, browser } = parseUserAgent(userAgent);

    const session = await getAsync(
      "SELECT created_at FROM auth_sessions WHERE session_hash = ?",
      [req.auth.sessionHash],
    );

    const othersRow = await getAsync(
      "SELECT COUNT(*) AS count FROM auth_sessions WHERE account_type = ? AND account_id = ? AND session_hash != ?",
      [req.auth.accountType, req.auth.accountId, req.auth.sessionHash],
    );

    res.json({
      localIp: clientIp === "::1" || clientIp === "127.0.0.1" ? getLocalLanIp() : clientIp,
      os,
      browser,
      loginTimestamp: session?.created_at || new Date().toISOString(),
      otherSessionsCount: othersRow?.count || 0,
    });
  } catch (error) {
    console.error("Failed to get workstation session:", error);
    res.status(500).json({ error: "Failed to retrieve workstation session info." });
  }
});

app.delete("/api/auth/sessions/other", async (req, res) => {
  try {
    const result = await runAsync(
      "DELETE FROM auth_sessions WHERE account_type = ? AND account_id = ? AND session_hash != ?",
      [req.auth.accountType, req.auth.accountId, req.auth.sessionHash],
    );

    await insertActivityLog(
      getActor(req),
      "revoke",
      `Workstation:${req.auth.username} `,
      `Terminated ${result.changes} other active workstation session(s)`,
    );

    res.json({ success: true, terminatedCount: result.changes });
  } catch (error) {
    console.error("Failed to terminate other sessions:", error);
    res.status(500).json({ error: "Failed to terminate other sessions." });
  }
});

app.get("/api/auth/recovery/settings", async (req, res) => {
  try {
    const isSuperAdmin = req.auth.accountType === "admin";
    const [superAdminKeyLength, subAdminKeyLength] = await Promise.all([
      getRecoveryKeyLengthForRole("admin"),
      getRecoveryKeyLengthForRole("sub_admin"),
    ]);
    return res.json({
      role: req.auth.accountType,
      recoveryKeyLength: isSuperAdmin ? superAdminKeyLength : subAdminKeyLength,
      ...(isSuperAdmin ? { superAdminKeyLength, subAdminKeyLength } : {}),
      minLength: MIN_RECOVERY_KEY_LENGTH,
      maxLength: MAX_RECOVERY_KEY_LENGTH,
      presets: RECOVERY_KEY_PRESET_LENGTHS,
    });
  } catch (error) {
    console.error("Failed to load recovery key settings:", error);
    return res.status(500).json({ error: "Failed to load recovery key settings." });
  }
});

app.put("/api/auth/recovery/settings", async (req, res) => {
  try {
    const isSuperAdmin = req.auth.accountType === "admin";
    const rawOwn = req.body?.recoveryKeyLength ?? req.body?.keyLength;
    const rawSuper = req.body?.superAdminKeyLength;
    const rawSub = req.body?.subAdminKeyLength;

    if (!isSuperAdmin && rawSuper !== undefined) {
      return res.status(403).json({ error: "Only Super Admin accounts can change Super Admin recovery key settings." });
    }

    if (rawOwn !== undefined) {
      const check = normalizeRecoveryKeyLength(rawOwn);
      if (!check.valid) {
        return res.status(400).json({
          error: `Recovery key length must be between ${MIN_RECOVERY_KEY_LENGTH} and ${MAX_RECOVERY_KEY_LENGTH} characters.`,
        });
      }
      await saveRecoveryKeyLengthForRole(req.auth.accountType, check.value);
    }

    if (isSuperAdmin && rawSuper !== undefined) {
      const check = normalizeRecoveryKeyLength(rawSuper);
      if (!check.valid) {
        return res.status(400).json({
          error: `Super Admin recovery key length must be between ${MIN_RECOVERY_KEY_LENGTH} and ${MAX_RECOVERY_KEY_LENGTH} characters.`,
        });
      }
      await saveRecoveryKeyLengthForRole("admin", check.value);
    }

    if (rawSub !== undefined) {
      const check = normalizeRecoveryKeyLength(rawSub);
      if (!check.valid) {
        return res.status(400).json({
          error: `Sub Admin recovery key length must be between ${MIN_RECOVERY_KEY_LENGTH} and ${MAX_RECOVERY_KEY_LENGTH} characters.`,
        });
      }
      await saveRecoveryKeyLengthForRole("sub_admin", check.value);
    }

    const [superAdminKeyLength, subAdminKeyLength] = await Promise.all([
      getRecoveryKeyLengthForRole("admin"),
      getRecoveryKeyLengthForRole("sub_admin"),
    ]);

    await insertActivityLog(
      getActor(req),
      "security",
      `RecoveryPolicy:${req.auth.username} `,
      isSuperAdmin
        ? `Updated recovery key length policy(Super Admin: ${superAdminKeyLength} chars, Sub Admin: ${subAdminKeyLength} chars)`
        : `Updated Sub Admin recovery key length preference to ${subAdminKeyLength} chars`,
    );

    return res.json({
      success: true,
      role: req.auth.accountType,
      recoveryKeyLength: isSuperAdmin ? superAdminKeyLength : subAdminKeyLength,
      ...(isSuperAdmin ? { superAdminKeyLength, subAdminKeyLength } : {}),
    });
  } catch (error) {
    console.error("Failed to save recovery key settings:", error);
    return res.status(500).json({ error: "Failed to save recovery key settings." });
  }
});

app.post("/api/auth/recovery/regenerate", async (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || "");
    const totpCode = String(req.body?.totpCode || "");

    if (!currentPassword || !totpCode) {
      return res.status(400).json({ error: "Password confirmation and 6-digit authenticator code are required." });
    }

    const roleDefaultLen = await getRecoveryKeyLengthForRole(req.auth.accountType);
    const lenCheck = normalizeRecoveryKeyLength(req.body?.recoveryKeyLength ?? req.body?.keyLength, roleDefaultLen);
    if (!lenCheck.valid) {
      return res.status(400).json({
        error: `Recovery key length must be between ${MIN_RECOVERY_KEY_LENGTH} and ${MAX_RECOVERY_KEY_LENGTH} characters.`,
      });
    }

    const tableName = req.auth.accountType === "admin" ? "admin" : "sub_admin";
    const account = await getAsync(
      `SELECT password, totp_secret, two_factor_enabled, last_totp_step FROM ${tableName} WHERE id = ? `,
      [req.auth.accountId],
    );

    if (!account || !(await verifyPassword(currentPassword, account.password))) {
      return res.status(401).json({ error: "Current password does not match." });
    }

    const totpCheck = account.totp_secret
      ? await verifyAndConsumeTotp(req.auth.accountType, req.auth.accountId, account.totp_secret, totpCode, account.last_totp_step)
      : { valid: false };
    if (!totpCheck.valid) {
      return res.status(401).json({ error: totpCheck.error || "Invalid or expired authenticator code." });
    }

    if (lenCheck.provided) {
      await saveRecoveryKeyLengthForRole(req.auth.accountType, lenCheck.value);
    }

    await runAsync("DELETE FROM recovery_codes WHERE account_type = ? AND account_id = ?", [req.auth.accountType, req.auth.accountId]);

    const freshCodes = createRecoveryCodes({ keyLength: lenCheck.value });
    for (const code of freshCodes) {
      await runAsync(
        "INSERT INTO recovery_codes (account_type, account_id, code_hash) VALUES (?, ?, ?)",
        [req.auth.accountType, req.auth.accountId, hashRecoveryCode(code)],
      );
    }

    await insertActivityLog(
      getActor(req),
      "security",
      `RecoveryVault:${req.auth.username} `,
      `Regenerated ${freshCodes.length} single - use emergency recovery keys(${lenCheck.value} chars each) after dual - factor re - authentication`,
    );

    res.json({ success: true, recoveryCodes: freshCodes, recoveryKeyLength: lenCheck.value });
  } catch (error) {
    console.error("Failed to regenerate recovery keys:", error);
    res.status(500).json({ error: "Failed to regenerate recovery keys." });
  }
});

app.post("/api/auth/2fa/migrate-init", async (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || "");
    const totpCode = String(req.body?.totpCode || "");

    if (!currentPassword || !totpCode) {
      return res.status(400).json({ error: "Current password and authenticator code are required." });
    }

    const tableName = req.auth.accountType === "admin" ? "admin" : "sub_admin";
    const account = await getAsync(
      `SELECT password, totp_secret, last_totp_step FROM ${tableName} WHERE id = ? `,
      [req.auth.accountId],
    );

    if (!account || !(await verifyPassword(currentPassword, account.password))) {
      return res.status(401).json({ error: "Current password does not match." });
    }

    const totpCheck = account.totp_secret
      ? await verifyAndConsumeTotp(req.auth.accountType, req.auth.accountId, account.totp_secret, totpCode, account.last_totp_step)
      : { valid: false };
    if (!totpCheck.valid) {
      return res.status(401).json({ error: totpCheck.error || "Current authenticator code is invalid or expired." });
    }

    const newSecret = base32Encode(crypto.randomBytes(20));
    const challengeToken = await createEnrollmentChallenge(req.auth.accountType, req.auth.accountId, newSecret, "migration");

    const appTitle = "SVMS MFMC";
    const otpauthUrl = `otpauth://totp/${encodeURIComponent(appTitle)}:${encodeURIComponent(req.auth.username)}?secret=${newSecret}&issuer=${encodeURIComponent(appTitle)}&algorithm=SHA1&digits=6&period=30`;
    const QRCode = await getQrCode();
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl, { width: 220, margin: 1 });

    await insertActivityLog(
      getActor(req),
      "security",
      `2FA:${req.auth.username}`,
      "Initiated authenticator 2FA device migration",
    );

    res.json({
      success: true,
      challengeToken,
      secret: newSecret,
      qrCode: qrCodeDataUrl,
      serverTimeMs: getAuthoritativeNowMs(),
      utcSynced: authoritativeUtcSynced,
    });
  } catch (error) {
    console.error("Failed to initialize 2FA migration:", error);
    res.status(500).json({ error: "Failed to initialize 2FA migration." });
  }
});

app.post("/api/auth/2fa/migrate-confirm", async (req, res) => {
  try {
    const challengeToken = String(req.body?.challengeToken || "");
    const newTotpCode = String(req.body?.newTotpCode || "");

    if (!challengeToken || !newTotpCode) {
      return res.status(400).json({ error: "Challenge token and 6-digit code from the new device are required." });
    }

    const challengeHash = crypto.createHash("sha256").update(challengeToken).digest("hex");
    const challenge = await getAsync(
      "SELECT * FROM auth_challenges WHERE challenge_hash = ? AND purpose = 'migration' AND datetime(expires_at) > datetime('now')",
      [challengeHash],
    );

    if (!challenge || challenge.account_type !== req.auth.accountType || challenge.account_id !== req.auth.accountId) {
      return res.status(401).json({ error: "Migration session expired or invalid. Please restart the migration wizard." });
    }

    const matchedNewStep = matchTotpStep(challenge.secret, newTotpCode);
    if (matchedNewStep === null) {
      return res.status(401).json({ error: "The code from the new device is invalid. Please try again." });
    }

    const tableName = req.auth.accountType === "admin" ? "admin" : "sub_admin";
    await runAsync(
      `UPDATE ${tableName} SET totp_secret = ?, two_factor_enabled = 1, last_totp_step = ? WHERE id = ?`,
      [encryptTotpSecret(challenge.secret), matchedNewStep, req.auth.accountId],
    );
    await runAsync("DELETE FROM auth_challenges WHERE challenge_hash = ?", [challengeHash]);

    await runAsync(
      "DELETE FROM auth_sessions WHERE account_type = ? AND account_id = ? AND session_hash != ?",
      [req.auth.accountType, req.auth.accountId, req.auth.sessionHash],
    );

    await insertActivityLog(
      getActor(req),
      "security",
      `2FA:${req.auth.username}`,
      "Successfully migrated Two-Factor Authentication to a new device and rotated secret",
    );

    res.json({ success: true });
  } catch (error) {
    console.error("Failed to confirm 2FA migration:", error);
    res.status(500).json({ error: "Failed to complete 2FA device migration." });
  }
});

app.get("/api/admin/counselor-roster", async (req, res) => {
  if (req.auth.accountType !== "admin") {
    return res.status(403).json({ error: "Super Admin privileges required." });
  }
  try {
    const departments = ["Elementary", "Junior High School", "Senior High School", "College"];
    const counselors = await allAsync(
      `SELECT id, employee_id, username, full_name, department, email, contact, two_factor_enabled, last_login, designation
       FROM sub_admin`,
    );

    const activeSessions = await allAsync(
      `SELECT DISTINCT account_id FROM auth_sessions WHERE account_type = 'sub_admin' AND datetime(expires_at) > datetime('now')`,
    );
    const activeIds = new Set(activeSessions.map((s) => s.account_id));

    const caseCounts = await allAsync(
      `SELECT department, COUNT(*) AS count FROM violations WHERE status NOT IN ('Resolved', 'Closed') GROUP BY department`,
    );
    const caseMap = new Map(caseCounts.map((c) => [c.department, c.count]));

    const roster = departments.map((dept) => {
      const counselor = counselors.find((c) => departmentGroup(c.department) === departmentGroup(dept));
      const openCases = caseMap.get(dept) || 0;
      if (!counselor) {
        return {
          department: dept,
          assigned: false,
          counselorId: null,
          fullName: "Unassigned Counselor",
          employeeId: "—",
          email: "—",
          isOnline: false,
          twoFactorEnabled: false,
          openCases,
          designation: "Vacant",
          lastLogin: null,
        };
      }
      return {
        department: dept,
        assigned: true,
        counselorId: counselor.id,
        fullName: counselor.full_name || counselor.username,
        employeeId: counselor.employee_id,
        email: counselor.email,
        isOnline: activeIds.has(counselor.id),
        twoFactorEnabled: counselor.two_factor_enabled === 1,
        openCases,
        designation: counselor.designation || "Registered Guidance Counselor (RGC)",
        lastLogin: counselor.last_login,
      };
    });

    res.json({ roster });
  } catch (error) {
    console.error("Failed to load counselor roster:", error);
    res.status(500).json({ error: "Failed to load institutional counselor roster." });
  }
});

app.get("/api/admin/database-info", async (req, res) => {
  if (req.auth.accountType !== "admin") {
    return res.status(403).json({ error: "Super Admin privileges required." });
  }
  try {
    const stats = fs.statSync(DB_PATH);
    const studentCountRow = await getAsync(
      `SELECT
         COUNT(*) AS totalCount,
         SUM(
           CASE
             WHEN UPPER(COALESCE(student_number, '')) NOT LIKE 'OFFICER-%'
               AND NULLIF(TRIM(COALESCE(full_name, '')), '') IS NOT NULL
               AND LOWER(COALESCE(NULLIF(TRIM(enrollment_status), ''), 'active')) = 'active'
             THEN 1 ELSE 0
           END
         ) AS activeCount
       FROM students`,
    );
    res.json({
      sizeBytes: stats.size,
      sizeFormatted: `${(stats.size / (1024 * 1024)).toFixed(2)} MB`,
      lastModified: stats.mtime.toISOString(),
      filename: path.basename(DB_PATH),
      activeStudentCount: Number(studentCountRow?.activeCount || 0),
      totalStudentCount: Number(studentCountRow?.totalCount || 0),
    });
  } catch (error) {
    console.error("Failed to get database info:", error);
    res.status(500).json({ error: "Failed to retrieve database information." });
  }
});

const BACKUP_MAGIC_HEADER = Buffer.from("SVMSENC1", "ascii"); // 8 bytes

app.post("/api/admin/database-backup", async (req, res) => {
  if (req.auth.accountType !== "admin") {
    return res.status(403).json({ error: "Super Admin privileges required." });
  }
  try {
    const password = String(req.body?.password || "");
    const totpCode = String(req.body?.totpCode || "").trim();
    if (!password) {
      return res.status(400).json({ error: "Password confirmation is required for encrypted database export." });
    }

    const admin = await getAsync(
      "SELECT id, password, totp_secret, two_factor_enabled, last_totp_step FROM admin WHERE id = ?",
      [req.auth.accountId],
    );
    if (!admin || !(await verifyPassword(password, admin.password))) {
      return res.status(401).json({ error: "Password verification failed." });
    }

    // If TOTP code is provided (or required by UI), verify with anti-replay step protection
    if (totpCode) {
      const totpCheck = admin.totp_secret
        ? await verifyAndConsumeTotp("admin", admin.id, admin.totp_secret, totpCode, admin.last_totp_step)
        : { valid: false };
      if (!totpCheck.valid) {
        return res.status(401).json({ error: totpCheck.error || "Invalid or expired 6-digit authenticator code." });
      }
    }

    await insertActivityLog(
      getActor(req),
      "export",
      "Encrypted Database Backup (.svms-enc)",
      "Exported AES-256-GCM encrypted & gzip-compressed SQLite database snapshot (SVMSENC1 envelope)",
    );

    // Checkpoint the WAL journal so db/sqlite.db contains all committed frames
    try {
      await runAsync("PRAGMA wal_checkpoint(TRUNCATE)");
    } catch (walErr) {
      console.warn("WAL checkpoint warning before backup:", walErr?.message || walErr);
    }

    const rawDbBuffer = fs.readFileSync(DB_PATH);
    const compressedPayload = zlib.gzipSync(rawDbBuffer, { level: zlib.constants.Z_BEST_COMPRESSION });

    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const derivedKey = crypto.scryptSync(password, salt, 32);
    const cipher = crypto.createCipheriv("aes-256-gcm", derivedKey, iv);
    const ciphertext = Buffer.concat([cipher.update(compressedPayload), cipher.final()]);
    const authTag = cipher.getAuthTag(); // 16 bytes

    // Binary Envelope: MagicHeader("SVMSENC1" 8B) + Salt(16B) + IV(12B) + AuthTag(16B) + Ciphertext
    const encryptedEnvelope = Buffer.concat([
      BACKUP_MAGIC_HEADER,
      salt,
      iv,
      authTag,
      ciphertext,
    ]);

    const dateStr = new Date().toISOString().split("T")[0];
    const backupFileName = `svms-mfmc-backup-${dateStr}.svms-enc`;

    res.setHeader("Content-Disposition", `attachment; filename="${backupFileName}"`);
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Length", String(encryptedEnvelope.length));
    res.send(encryptedEnvelope);
  } catch (error) {
    console.error("Encrypted database backup failed:", error);
    res.status(500).json({ error: "Failed to generate encrypted database backup." });
  }
});

app.post("/api/admin/backup/restore-encrypted", async (req, res) => {
  if (req.auth.accountType !== "admin") {
    return res.status(403).json({ error: "Super Admin privileges required." });
  }
  try {
    const password = String(req.body?.password || "");
    const fileBase64 = String(req.body?.fileBase64 || "");
    const mode = String(req.body?.mode || "verify").toLowerCase(); // "verify" | "restore"
    const totpCode = String(req.body?.totpCode || "").trim();

    if (!password || !fileBase64) {
      return res.status(400).json({ error: "Super Admin password and an encrypted .svms-enc backup file are required." });
    }

    const admin = await getAsync(
      "SELECT id, password, totp_secret, two_factor_enabled, last_totp_step FROM admin WHERE id = ?",
      [req.auth.accountId],
    );
    if (!admin || !(await verifyPassword(password, admin.password))) {
      return res.status(401).json({ error: "Super Admin password verification failed." });
    }

    if (mode === "restore" && admin.two_factor_enabled && admin.totp_secret) {
      if (!totpCode) {
        return res.status(400).json({ error: "A 6-digit authenticator code is required to restore an encrypted database snapshot." });
      }
      const totpCheck = await verifyAndConsumeTotp("admin", admin.id, admin.totp_secret, totpCode, admin.last_totp_step);
      if (!totpCheck.valid) {
        return res.status(401).json({ error: totpCheck.error || "Invalid or expired 6-digit authenticator code." });
      }
    }

    const envelope = Buffer.from(fileBase64, "base64");
    // Minimum length: 8 (magic) + 16 (salt) + 12 (iv) + 16 (authTag) + 1 = 53 bytes
    if (envelope.length < 53) {
      return res.status(400).json({ error: "Invalid backup file: binary envelope is truncated or smaller than 53 bytes." });
    }

    const magic = envelope.subarray(0, 8).toString("ascii");
    if (magic !== "SVMSENC1") {
      return res.status(400).json({ error: "Invalid backup header: file is not a valid SVMSENC1 encrypted archive." });
    }

    const salt = envelope.subarray(8, 24);
    const iv = envelope.subarray(24, 36);
    const authTag = envelope.subarray(36, 52);
    const ciphertext = envelope.subarray(52);

    let decompressedDb;
    try {
      const derivedKey = crypto.scryptSync(password, salt, 32);
      const decipher = crypto.createDecipheriv("aes-256-gcm", derivedKey, iv);
      decipher.setAuthTag(authTag);
      const compressedPayload = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      decompressedDb = zlib.gunzipSync(compressedPayload);
    } catch {
      return res.status(401).json({
        error: "AES-256-GCM authentication tag verification failed. The encryption password does not match or the .svms-enc archive was tampered with.",
      });
    }

    // Verify restored payload can be opened as either legacy plaintext SQLite 3 or encrypted SQLCipher DB
    const verifyStagingPath = `${DB_PATH}.verify-staging-${Date.now()}.db`;
    let isLegacyPlaintextSnapshot = false;
    try {
      fs.writeFileSync(verifyStagingPath, decompressedDb);
      isLegacyPlaintextSnapshot = isPlaintextSqliteFile(verifyStagingPath);
      const inspectDb = openAnyValidReadonlySnapshot(verifyStagingPath);
      await new Promise((resolve, reject) => {
        inspectDb.get("PRAGMA quick_check", (err, row) => {
          inspectDb.close(() => {
            if (err) return reject(err);
            if (row?.quick_check !== "ok") {
              return reject(new Error(`SQLite quick_check failed: ${row?.quick_check}`));
            }
            resolve(true);
          });
        });
      });
    } catch (verifyErr) {
      return res.status(400).json({
        error: verifyErr instanceof Error
          ? `Decrypted payload is not a valid SQLite database image: ${verifyErr.message}`
          : "Decrypted payload is not a valid SQLite 3 database image.",
      });
    } finally {
      if (fs.existsSync(verifyStagingPath)) {
        try { fs.unlinkSync(verifyStagingPath); } catch { /* ignore */ }
      }
    }

    const sha256Checksum = crypto.createHash("sha256").update(decompressedDb).digest("hex");

    if (mode !== "restore") {
      await insertActivityLog(
        getActor(req),
        "security",
        "Encrypted Backup Verification (.svms-enc)",
        `Verified SVMSENC1 AES-256-GCM backup archive (${(decompressedDb.length / 1024).toFixed(1)} KB uncompressed, SHA-256 ${sha256Checksum.slice(0, 16)}…)`,
      );
      return res.json({
        valid: true,
        mode: "verify",
        magicHeader: "SVMSENC1",
        cipher: "AES-256-GCM",
        kdf: "scrypt",
        encryptedBytes: envelope.length,
        uncompressedBytes: decompressedDb.length,
        sha256Checksum,
        verifiedAt: new Date().toISOString(),
      });
    }

    // Write verified snapshot to a staging file, validate & encrypt with SQLCipher if needed, then copy into DB_PATH
    const stagingPath = `${DB_PATH}.restore-staging-${Date.now()}.db`;
    fs.writeFileSync(stagingPath, decompressedDb);

    try {
      if (isLegacyPlaintextSnapshot) {
        await new Promise((resolve, reject) => {
          const encryptedStagingDb = openSvmsDatabase(stagingPath, (openErr) => {
            if (openErr) return reject(openErr);
            encryptedStagingDb.get("PRAGMA quick_check", (err, row) => {
              encryptedStagingDb.close(() => {
                if (err) return reject(err);
                if (row?.quick_check !== "ok") return reject(new Error(`SQLite quick_check failed: ${row?.quick_check}`));
                resolve(true);
              });
            });
          });
        });
      }

      const safetyCopyPath = `${DB_PATH}.pre-restore-safety.bak`;
      try {
        await runAsync("PRAGMA wal_checkpoint(TRUNCATE)");
      } catch {
        // Ignore checkpoint warning
      }
      await closeActiveDatabase();
      fs.copyFileSync(DB_PATH, safetyCopyPath);
      fs.copyFileSync(stagingPath, DB_PATH);
      for (const suffix of ["-wal", "-shm"]) {
        const walFile = `${DB_PATH}${suffix}`;
        if (fs.existsSync(walFile)) {
          try { fs.unlinkSync(walFile); } catch { /* ignore */ }
        }
      }
      try {
        await reopenActiveDatabase();
        tableColumnCache.clear();
        await initializeDatabase();
      } catch (reopenError) {
        if (fs.existsSync(safetyCopyPath)) {
          try {
            fs.copyFileSync(safetyCopyPath, DB_PATH);
            for (const suffix of ["-wal", "-shm"]) {
              const walFile = `${DB_PATH}${suffix}`;
              if (fs.existsSync(walFile)) fs.unlinkSync(walFile);
            }
            await reopenActiveDatabase();
          } catch { /* preserve original error */ }
        }
        throw reopenError;
      }
      bumpDbReadEpoch();
    } finally {
      if (fs.existsSync(stagingPath)) {
        try { fs.unlinkSync(stagingPath); } catch { /* ignore */ }
      }
    }

    await insertActivityLog(
      getActor(req),
      "security",
      "Encrypted Backup Restore (.svms-enc)",
      `Restored verified SVMSENC1 AES-256-GCM database snapshot (${(decompressedDb.length / 1024).toFixed(1)} KB, SHA-256 ${sha256Checksum.slice(0, 16)}…)`,
    );

    res.json({
      valid: true,
      restored: true,
      mode: "restore",
      magicHeader: "SVMSENC1",
      uncompressedBytes: decompressedDb.length,
      sha256Checksum,
      restoredAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Encrypted database restore/verify failed:", error);
    res.status(500).json({ error: "Failed to process encrypted database backup." });
  }
});

app.get("/api/admin/institutional-settings", async (req, res) => {
  try {
    const settings = await allAsync(
      "SELECT setting_key, setting_value FROM app_settings WHERE setting_key IN ('institution_name', 'institution_subhead', 'institution_president', 'institution_seal_text')",
    );
    const map = new Map(settings.map((s) => [s.setting_key, s.setting_value]));
    res.json({
      institutionName: map.get("institution_name") || "Marcelino Fule Memorial College",
      institutionSubhead: map.get("institution_subhead") || "Student Disciplinary Board & Guidance Office",
      institutionPresident: map.get("institution_president") || "Dr. Marcelino Fule",
      institutionSealText: map.get("institution_seal_text") || "Official MFMC Institutional Seal",
    });
  } catch (error) {
    console.error("Failed to load institutional settings:", error);
    res.status(500).json({ error: "Failed to load institutional settings." });
  }
});

app.put("/api/admin/institutional-settings", async (req, res) => {
  if (req.auth.accountType !== "admin") {
    return res.status(403).json({ error: "Super Admin privileges required." });
  }
  try {
    const { institutionName, institutionSubhead, institutionPresident, institutionSealText } = req.body || {};
    const updates = [
      ["institution_name", institutionName],
      ["institution_subhead", institutionSubhead],
      ["institution_president", institutionPresident],
      ["institution_seal_text", institutionSealText],
    ];

    for (const [key, val] of updates) {
      if (val !== undefined && val !== null) {
        await runAsync(
          `INSERT INTO app_settings (setting_key, setting_value, updated_at)
           VALUES (?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(setting_key) DO UPDATE
           SET setting_value = excluded.setting_value, updated_at = CURRENT_TIMESTAMP`,
          [key, String(val)],
        );
      }
    }

    await insertActivityLog(
      getActor(req),
      "edit",
      "Institutional Settings",
      "Updated institutional letterhead and President signatory details",
    );

    res.json({ success: true });
  } catch (error) {
    console.error("Failed to update institutional settings:", error);
    res.status(500).json({ error: "Failed to save institutional settings." });
  }
});

app.post("/api/profile/photo", (req, res) => {
  const role = req.auth.accountType;
  const username = req.auth.username;
  const rawPhoto = req.body.photo?.toString();

  if (!rawPhoto) {
    return res.status(400).json({ error: "Missing profile photo data" });
  }
  const checked = validateImageDataUrl(rawPhoto, { maxBytes: 5 * 1024 * 1024, label: "profile photo" });
  if (!checked.ok) {
    return res.status(400).json({ error: checked.error });
  }
  const photo = checked.dataUrl;

  const tableName = role === "admin" ? "admin" : "sub_admin";
  db.run(`UPDATE ${tableName} SET profile = ? WHERE id = ?`, [photo, req.auth.accountId], function (err) {
    if (err) {
      console.error("Failed to save profile photo", err);
      return res.status(500).json({ error: "Database error" });
    }

    if (this.changes === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    void insertActivityLog(
      getActor(req),
      "edit",
      `Profile: ${username}`,
      "Updated account profile photo",
    ).catch((logErr) => {
      console.error("Failed to record profile photo activity log:", logErr);
    });

    return res.json({ success: true, profile: photo });
  });
});

app.get("/api/violations", async (req, res) => {
  try {
    return await sendCachedOrComputeJson("violations", req, res, async () => {
      const department = req.auth.accountType === "sub_admin"
        ? req.auth.department
        : req.query.department?.toString();
      const normalizedDepartment = normalizeDepartmentValue(department);
      const departmentFilterValues = normalizedDepartment ? getLowerDepartmentFilterValues(normalizedDepartment) : [];
      const includeComplaintViolations = req.query.include_complaints === "true";
      const activeSchoolYear = await getActiveSchoolYearSetting();
      const schoolYearCtx =
        req.auth?.accountType === "admin" && includeComplaintViolations
          ? await resolveRequestedSchoolYear(req)
          : {
            activeSchoolYear,
            selectedSchoolYear: activeSchoolYear,
            isAllYears: false,
            isArchivedView: false,
          };
      const syParams = [];
      const syClause = buildSchoolYearClause("v", schoolYearCtx, syParams);
      const filterStudentId = String(req.query.student_id || "").trim();
      const filterStudentNumber = String(req.query.student_number || "").trim();

      const departmentMatches = departmentFilterValues.map(() => "?").join(", ");
      const investigatedComplaintFilter = `(
      v.complaint_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM investigations i
        WHERE i.complaint_id = v.complaint_id
      )
    )`;
      const latestInvJoin = `
      LEFT JOIN students st_id ON st_id.student_id = v.student_id
      LEFT JOIN students st_num ON st_id.student_id IS NULL
        AND NULLIF(TRIM(COALESCE(v.student_number, '')), '') IS NOT NULL
        AND LOWER(TRIM(st_num.student_number)) = LOWER(TRIM(v.student_number))
      LEFT JOIN (
        SELECT complaint_id, MAX(investigation_id) AS max_inv_id
        FROM investigations
        WHERE complaint_id IS NOT NULL
        GROUP BY complaint_id
      ) inv_idx ON inv_idx.complaint_id = v.complaint_id
      LEFT JOIN investigations inv ON inv.investigation_id = inv_idx.max_inv_id
    `;
      const violationSelect = `
      SELECT v.*,
             COALESCE(v.student_id, st_id.student_id, st_num.student_id) AS resolved_student_id,
             COALESCE(NULLIF(TRIM(v.department), ''), st_id.department, st_num.department, '') AS department,
             COALESCE(st_id.strand, st_num.strand) AS strand,
             COALESCE(NULLIF(TRIM(v.school_year), ''), ?) AS school_year,
             inv.current_status AS investigation_status,
             inv.date_resolved AS investigation_date_resolved
      FROM violations v
      ${latestInvJoin}
    `;

      const whereParts = [syClause];
      const params = [schoolYearCtx.activeSchoolYear, ...syParams];
      const deptMatchClause = `LOWER(TRIM(COALESCE(NULLIF(TRIM(v.department), ''), st_id.department, st_num.department, ''))) IN (${departmentMatches})`;

      if (normalizedDepartment) {
        if (includeComplaintViolations) {
          whereParts.push(deptMatchClause);
          params.push(...departmentFilterValues);
        } else {
          whereParts.push(`${investigatedComplaintFilter} AND ${deptMatchClause}`);
          params.push(...departmentFilterValues);
        }
      } else if (!includeComplaintViolations) {
        whereParts.push(investigatedComplaintFilter);
      }

      if (filterStudentId && filterStudentNumber) {
        whereParts.push(
          `(v.student_id = ? OR LOWER(TRIM(COALESCE(v.student_number, ''))) = LOWER(TRIM(?)))`,
        );
        params.push(filterStudentId, filterStudentNumber);
      } else if (filterStudentId) {
        whereParts.push(`v.student_id = ?`);
        params.push(filterStudentId);
      } else if (filterStudentNumber) {
        whereParts.push(`LOWER(TRIM(COALESCE(v.student_number, ''))) = LOWER(TRIM(?))`);
        params.push(filterStudentNumber);
      }

      const sql = `${violationSelect}
      WHERE ${whereParts.join(" AND ")}
      ORDER BY datetime(COALESCE(NULLIF(TRIM(v.date_of_incident), ''), v.created_at)) DESC, v.violation_id DESC`;

      const rows = await allAsync(sql, params);
      return rows;
    });
  } catch (error) {
    console.error("/api/violations failed:", error);
    res.status(500).json({ error: "Failed to load violation records." });
  }
});

const parseResolutionOffensesSnapshot = (rawSnapshot) => {
  if (Array.isArray(rawSnapshot)) return rawSnapshot;
  if (typeof rawSnapshot !== "string" || !rawSnapshot.trim()) return [];
  try {
    const parsed = JSON.parse(rawSnapshot);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const formatResolutionRecordRow = (row) => {
  if (!row) return null;
  return {
    ...row,
    offenses_snapshot: parseResolutionOffensesSnapshot(row.offenses_snapshot),
    violations_marked_resolved: Boolean(row.violations_marked_resolved),
  };
};

const isClosedViolationStatus = (statusValue, investigationStatus) => {
  const normalized = String(investigationStatus || statusValue || "").trim().toLowerCase();
  return normalized === "resolved" || normalized === "closed" || normalized === "dismissed";
};

const buildStudentMatchKey = (row) => {
  if (row.resolved_student_id) return `id:${row.resolved_student_id}`;
  const trimmedNum = String(row.resolved_student_number || "").trim().toLowerCase();
  if (trimmedNum) return `num:${trimmedNum}`;
  const trimmedName = String(row.resolved_student_name || "").trim().toLowerCase();
  return trimmedName ? `name:${trimmedName}` : `vid:${row.violation_id}`;
};

const loadRepeatOffendersWithOffenses = async ({
  department = "",
  minOffenses = 3,
  schoolYearCtx = null,
} = {}) => {
  const normalizedFilterDept = normalizeDepartmentValue(department);
  const vParams = [];
  const vSyClause = schoolYearCtx
    ? `WHERE ${buildSchoolYearClause("v", schoolYearCtx, vParams)}`
    : "";
  const rParams = [];
  const rSyClause = schoolYearCtx
    ? `WHERE ${buildSchoolYearClause("student_resolutions", schoolYearCtx, rParams)}`
    : "";

  const rows = await allAsync(
    `SELECT v.violation_id,
           v.student_id,
           v.complaint_id,
           v.full_name,
           v.student_number,
           v.year_level,
           v.section,
           v.department,
           v.violation_type,
           v.specific_violation,
           v.sanction,
           v.status,
           v.school_year,
           v.date_of_incident,
           v.date_resolved,
           v.created_at,
           s.student_id AS matched_student_id,
           s.full_name AS student_full_name,
           s.student_number AS student_master_number,
           s.department AS student_department,
           s.year_level AS student_year_level,
           s.section AS student_section,
           inv.current_status AS investigation_status,
           inv.date_resolved AS investigation_date_resolved,
           COALESCE(s.student_id, v.student_id) AS resolved_student_id,
           COALESCE(NULLIF(TRIM(s.student_number), ''), NULLIF(TRIM(v.student_number), '')) AS resolved_student_number,
           COALESCE(NULLIF(TRIM(s.full_name), ''), NULLIF(TRIM(v.full_name), ''), 'Unnamed Student') AS resolved_student_name
    FROM violations v
    LEFT JOIN students s ON (
      s.student_id = v.student_id
      OR (
        NULLIF(TRIM(v.student_number), '') IS NOT NULL
        AND LOWER(TRIM(s.student_number)) = LOWER(TRIM(v.student_number))
      )
    )
    LEFT JOIN investigations inv ON inv.investigation_id = (
      SELECT i2.investigation_id
      FROM investigations i2
      WHERE i2.complaint_id = v.complaint_id
      ORDER BY i2.investigation_id DESC
      LIMIT 1
    )
    ${vSyClause}
    ORDER BY datetime(COALESCE(NULLIF(TRIM(v.date_of_incident), ''), v.created_at)) ASC, v.violation_id ASC`,
    vParams,
  );

  const resolutionRows = await allAsync(
    `SELECT *
     FROM student_resolutions
     ${rSyClause}
     ORDER BY datetime(created_at) DESC, resolution_id DESC`,
    rParams,
  );

  const resolutionsByStudentKey = new Map();
  for (const resRow of resolutionRows) {
    const formatted = formatResolutionRecordRow(resRow);
    const idKey = resRow.student_id ? `id:${resRow.student_id}` : null;
    const numKey = resRow.student_number
      ? `num:${String(resRow.student_number).trim().toLowerCase()}`
      : null;
    const nameKey = resRow.student_name
      ? `name:${String(resRow.student_name).trim().toLowerCase()}`
      : null;
    for (const key of [idKey, numKey, nameKey]) {
      if (!key) continue;
      const list = resolutionsByStudentKey.get(key) || [];
      list.push(formatted);
      resolutionsByStudentKey.set(key, list);
    }
  }

  const grouped = new Map();
  for (const row of rows) {
    const key = buildStudentMatchKey(row);
    const resolvedDept =
      normalizeDepartmentValue(row.student_department || row.department) ||
      row.student_department ||
      row.department ||
      "College";
    if (!grouped.has(key)) {
      grouped.set(key, {
        key,
        student_id: row.resolved_student_id || null,
        student_number: row.resolved_student_number || "N/A",
        student_name: row.resolved_student_name || "Unnamed Student",
        department: resolvedDept,
        year_level: row.student_year_level || row.year_level || "N/A",
        section: row.student_section || row.section || "N/A",
        offenses: [],
        violation_ids: [],
      });
    }
    const group = grouped.get(key);
    const isResolved = isClosedViolationStatus(row.status, row.investigation_status);
    group.offenses.push({
      offense_number: group.offenses.length + 1,
      violation_id: row.violation_id,
      complaint_id: row.complaint_id || null,
      violation_type: row.violation_type || "Unspecified Violation",
      specific_violation: row.specific_violation || row.violation_type || "",
      sanction: row.sanction || "",
      status: isResolved ? "Resolved" : row.investigation_status || row.status || "Pending",
      date_of_incident: row.date_of_incident || row.created_at || "",
      date_resolved: row.investigation_date_resolved || row.date_resolved || "",
    });
    group.violation_ids.push(row.violation_id);
  }

  const result = [];
  for (const group of grouped.values()) {
    if (group.offenses.length < minOffenses) continue;
    if (normalizedFilterDept) {
      const groupDept = normalizeDepartmentValue(group.department);
      if (groupDept !== normalizedFilterDept) continue;
    }

    const activeOffenses = group.offenses.filter(
      (item) => !isClosedViolationStatus(item.status),
    ).length;

    let trailingActiveStreak = 0;
    let maxConsecutiveStreak = 0;
    for (const item of group.offenses) {
      if (!isClosedViolationStatus(item.status)) {
        trailingActiveStreak += 1;
        if (trailingActiveStreak > maxConsecutiveStreak) {
          maxConsecutiveStreak = trailingActiveStreak;
        }
      } else {
        trailingActiveStreak = 0;
      }
    }
    const consecutiveOffenseCount = Math.max(trailingActiveStreak, maxConsecutiveStreak);

    const candidateKeys = [
      group.key,
      group.student_id ? `id:${group.student_id}` : null,
      group.student_number && group.student_number !== "N/A"
        ? `num:${group.student_number.trim().toLowerCase()}`
        : null,
      `name:${group.student_name.trim().toLowerCase()}`,
    ].filter(Boolean);

    const seenResIds = new Set();
    const studentResolutions = [];
    for (const cKey of candidateKeys) {
      const matches = resolutionsByStudentKey.get(cKey) || [];
      for (const item of matches) {
        if (!seenResIds.has(item.resolution_id)) {
          seenResIds.add(item.resolution_id);
          studentResolutions.push(item);
        }
      }
    }
    studentResolutions.sort((a, b) => Number(b.resolution_id) - Number(a.resolution_id));

    result.push({
      ...group,
      offense_count: group.offenses.length,
      active_offense_count: activeOffenses,
      resolved_offense_count: group.offenses.length - activeOffenses,
      consecutive_offense_count: consecutiveOffenseCount,
      consecutive_active_streak: trailingActiveStreak,
      max_consecutive_streak: maxConsecutiveStreak,
      is_consecutive_flagged: consecutiveOffenseCount >= 3,
      latest_offense_date:
        group.offenses[group.offenses.length - 1]?.date_of_incident || "",
      resolution_count: studentResolutions.length,
      latest_resolution: studentResolutions[0] || null,
    });
  }

  result.sort((a, b) => {
    if (b.offense_count !== a.offense_count) return b.offense_count - a.offense_count;
    return String(b.latest_offense_date).localeCompare(String(a.latest_offense_date));
  });
  return result;
};

app.get("/api/resolutions/repeat-offenders", async (req, res) => {
  try {
    if (req.auth?.accountType !== "admin") {
      return res.status(403).json({
        error: "Only the Super Admin can view and manage 3+ offense disciplinary resolutions.",
      });
    }
    return await sendCachedOrComputeJson(
      "resolutions_repeat_offenders",
      req,
      res,
      async () => {
        const activeSchoolYear = await getActiveSchoolYearSetting();
        const schoolYearCtx = {
          activeSchoolYear,
          selectedSchoolYear: activeSchoolYear,
          isAllYears: false,
          isArchivedView: false,
        };
        const department = req.query.department?.toString() || "";
        const parsedMin = Number.parseInt(String(req.query.min_offenses || "3"), 10);
        const minOffenses = Number.isFinite(parsedMin) && parsedMin >= 1 ? parsedMin : 3;
        const students = await loadRepeatOffendersWithOffenses({
          department,
          minOffenses,
          schoolYearCtx,
        });
        return {
          students,
          activeSchoolYear: schoolYearCtx.activeSchoolYear,
          selectedSchoolYear: schoolYearCtx.selectedSchoolYear,
        };
      },
      ["violations", "students", "analytics"],
    );
  } catch (error) {
    console.error("/api/resolutions/repeat-offenders failed:", error);
    res.status(500).json({ error: "Failed to load repeat offender records." });
  }
});

app.get("/api/resolutions", async (req, res) => {
  try {
    if (req.auth?.accountType !== "admin") {
      return res.status(403).json({
        error: "Only the Super Admin can access disciplinary resolutions.",
      });
    }
    const activeSchoolYear = await getActiveSchoolYearSetting();
    const schoolYearCtx = {
      activeSchoolYear,
      selectedSchoolYear: activeSchoolYear,
      isAllYears: false,
      isArchivedView: false,
    };
    const rParams = [];
    const rSyClause = buildSchoolYearClause("student_resolutions", schoolYearCtx, rParams);
    const department = normalizeDepartmentValue(req.query.department?.toString() || "");
    const rows = await allAsync(
      `SELECT *
       FROM student_resolutions
       WHERE ${rSyClause}
       ORDER BY datetime(created_at) DESC, resolution_id DESC`,
      rParams,
    );
    const formatted = rows
      .map(formatResolutionRecordRow)
      .filter((item) => !department || normalizeDepartmentValue(item.department) === department);
    res.json({
      resolutions: formatted,
      activeSchoolYear: schoolYearCtx.activeSchoolYear,
      selectedSchoolYear: schoolYearCtx.selectedSchoolYear,
    });
  } catch (error) {
    console.error("/api/resolutions failed:", error);
    res.status(500).json({ error: "Failed to load disciplinary resolutions." });
  }
});

const generateUniqueResolutionNumber = async () => {
  const year = new Date().getFullYear();
  const maxRow = await getAsync("SELECT COALESCE(MAX(resolution_id), 0) AS maxId FROM student_resolutions");
  let seq = Number(maxRow?.maxId || 0) + 1;
  while (true) {
    const candidate = `RES-${year}-${String(seq).padStart(4, "0")}`;
    const existing = await getAsync(
      "SELECT resolution_id FROM student_resolutions WHERE resolution_number = ?",
      [candidate],
    );
    if (!existing) return candidate;
    seq += 1;
  }
};

app.post("/api/resolutions", async (req, res) => {
  try {
    if (req.auth?.accountType !== "admin") {
      return res.status(403).json({
        error: "Only the Super Admin can issue formal disciplinary resolutions.",
      });
    }
    const {
      student_id,
      student_number,
      student_name,
      resolution_title,
      disciplinary_action,
      resolution_summary,
      sanction_terms,
      effective_date,
      mark_violations_resolved,
    } = req.body || {};

    const sanitizeResolutionNarrative = (raw) =>
      String(raw || "")
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
        .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, "")
        .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
        .replace(/javascript:/gi, "")
        .replace(/\s+$/, "");

    const trimmedAction = String(disciplinary_action || "").trim();
    const sanitizedSummary = sanitizeResolutionNarrative(resolution_summary);
    const trimmedTitle =
      String(resolution_title || "").trim() ||
      "Formal Disciplinary Resolution for Repeated Offenses";
    const sanitizedTerms = sanitizeResolutionNarrative(sanction_terms);
    const resolvedEffectiveDate =
      String(effective_date || "").trim() || new Date().toISOString().slice(0, 10);
    const shouldMarkResolved = mark_violations_resolved !== false;

    const summaryPlainText = sanitizedSummary
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .trim();

    if (!trimmedAction) {
      return res.status(400).json({ error: "Please select or specify a disciplinary action." });
    }
    if (!summaryPlainText) {
      return res.status(400).json({ error: "Please provide the formal resolution narrative." });
    }

    const repeatOffenders = await loadRepeatOffendersWithOffenses({ minOffenses: 3 });
    const targetId = student_id != null && student_id !== "" ? Number(student_id) : null;
    const targetNum = String(student_number || "").trim().toLowerCase();
    const targetName = String(student_name || "").trim().toLowerCase();

    const matchedStudent = repeatOffenders.find((item) => {
      if (targetId && Number(item.student_id) === targetId) return true;
      if (targetNum && targetNum !== "n/a" && item.student_number.trim().toLowerCase() === targetNum) {
        return true;
      }
      if (targetName && item.student_name.trim().toLowerCase() === targetName) return true;
      return false;
    });

    if (!matchedStudent) {
      return res.status(400).json({
        error: "Student must have at least 3 recorded offenses before a repeat-offense resolution can be issued.",
      });
    }

    const adminRow = await getAsync(
      "SELECT id, full_name, username FROM admin WHERE id = ?",
      [req.auth.accountId],
    );
    const issuedByName =
      String(adminRow?.full_name || "").trim() || req.auth.fullName || "Super Admin";
    const issuedByUsername =
      String(adminRow?.username || "").trim() || req.auth.username || "superadmin";

    const resolutionNumber = await generateUniqueResolutionNumber();
    const snapshotJson = JSON.stringify(matchedStudent.offenses);
    const activeSchoolYear = await getActiveSchoolYearSetting();

    const insertResult = await runAsync(
      `INSERT INTO student_resolutions (
         resolution_number, student_id, student_number, student_name,
         department, year_level, section, offense_count, offenses_snapshot,
         resolution_title, disciplinary_action, resolution_summary, sanction_terms,
         effective_date, violations_marked_resolved, issued_by_admin_id,
         issued_by_name, issued_by_username, school_year
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        resolutionNumber,
        matchedStudent.student_id || null,
        matchedStudent.student_number !== "N/A" ? matchedStudent.student_number : null,
        matchedStudent.student_name,
        matchedStudent.department,
        matchedStudent.year_level,
        matchedStudent.section,
        matchedStudent.offense_count,
        snapshotJson,
        trimmedTitle,
        trimmedAction,
        sanitizedSummary,
        sanitizedTerms,
        resolvedEffectiveDate,
        shouldMarkResolved ? 1 : 0,
        adminRow?.id || req.auth.accountId || null,
        issuedByName,
        issuedByUsername,
        activeSchoolYear,
      ],
    );

    let updatedViolationsCount = 0;
    if (shouldMarkResolved && matchedStudent.violation_ids.length > 0) {
      const openViolationIds = matchedStudent.offenses
        .filter((o) => !isClosedViolationStatus(o.status))
        .map((o) => o.violation_id);
      if (openViolationIds.length > 0) {
        const placeholders = openViolationIds.map(() => "?").join(", ");
        const sanctionNote = `${trimmedAction} (${resolutionNumber})`;
        const updateRes = await runAsync(
          `UPDATE violations
           SET status = 'Resolved',
               sanction = COALESCE(NULLIF(TRIM(?), ''), sanction),
               date_resolved = COALESCE(NULLIF(TRIM(date_resolved), ''), ?)
           WHERE violation_id IN (${placeholders})`,
          [sanctionNote, resolvedEffectiveDate, ...openViolationIds],
        );
        updatedViolationsCount = updateRes?.changes || openViolationIds.length;

        const linkedComplaints = await allAsync(
          `SELECT DISTINCT complaint_id FROM violations WHERE violation_id IN (${placeholders}) AND complaint_id IS NOT NULL`,
          openViolationIds,
        );
        for (const row of linkedComplaints) {
          const cid = Number(row?.complaint_id) || 0;
          if (!cid) continue;
          const openSibling = await getAsync(
            `SELECT COUNT(*) AS openCount FROM violations WHERE complaint_id = ? AND ${buildActiveUnresolvedViolationClause("violations")}`,
            [cid],
          );
          if (Number(openSibling?.openCount || 0) === 0) {
            const existingInv = await getAsync(
              "SELECT investigation_id FROM investigations WHERE complaint_id = ? ORDER BY investigation_id DESC LIMIT 1",
              [cid],
            );
            if (existingInv) {
              await runAsync(
                `UPDATE investigations
                 SET current_status = 'Resolved',
                     recommended_action = COALESCE(NULLIF(TRIM(?), ''), recommended_action),
                     date_resolved = COALESCE(NULLIF(TRIM(date_resolved), ''), ?)
                 WHERE investigation_id = ?`,
                [sanctionNote, resolvedEffectiveDate, existingInv.investigation_id],
              );
            } else {
              await runAsync(
                `INSERT INTO investigations (complaint_id, current_status, recommended_action, school_year, date_filed, date_resolved)
                 VALUES (?, 'Resolved', ?, ?, CURRENT_TIMESTAMP, ?)`,
                [cid, sanctionNote, activeSchoolYear, resolvedEffectiveDate],
              );
            }
          }
        }
      }
    }

    const createdRow = await getAsync(
      "SELECT * FROM student_resolutions WHERE resolution_id = ?",
      [insertResult.lastID],
    );

    await insertActivityLog(
      getActor(req),
      "Issued 3+ Offenses Resolution",
      `${resolutionNumber} - ${matchedStudent.student_name}`,
      `${trimmedAction} (${matchedStudent.offense_count} recorded offenses)${updatedViolationsCount > 0 ? `; marked ${updatedViolationsCount} open violation(s) resolved` : ""
      }`,
    );

    res.status(201).json({
      resolution: formatResolutionRecordRow(createdRow),
      updated_violations_count: updatedViolationsCount,
    });
  } catch (error) {
    console.error("POST /api/resolutions failed:", error);
    res.status(500).json({ error: "Failed to generate and save disciplinary resolution." });
  }
});

// Provide known violation types dynamically from simple_handbook_rules
app.get("/api/violation-types", async (_req, res) => {
  try {
    const rows = await allAsync(
      "SELECT title FROM simple_handbook_rules ORDER BY id ASC",
    );
    const dynamicTitles = rows
      .map((r) => String(r.title || "").trim())
      .filter(Boolean);
    if (!dynamicTitles.some((t) => t.toLowerCase() === "other")) {
      dynamicTitles.push("Other");
    }
    res.json(dynamicTitles);
  } catch (error) {
    console.error("Failed to load dynamic violation types:", error);
    res.json([
      "Misconduct",
      "Tardiness / Absences",
      "Dress Code Violation",
      "Academic Dishonesty",
      "Disrespect to Authority",
      "Vandalism",
      "Substance Use",
      "Other",
    ]);
  }
});

// Debug endpoint: return schema and recent rows for students and violations (gated behind SVMS_ENABLE_DEBUG_ROUTES=1)
app.get("/debug/db-info", async (req, res) => {
  if (process.env.SVMS_ENABLE_DEBUG_ROUTES !== "1") {
    return res.status(404).json({ error: "Not found" });
  }
  try {
    const token = parseCookie(req.headers.cookie, "svms_session");
    const sessionHash = token ? crypto.createHash("sha256").update(token).digest("hex") : "";
    const administratorSession = sessionHash
      ? await getAsync(
        `SELECT s.account_id FROM auth_sessions s
           JOIN admin a ON s.account_type = 'admin' AND a.id = s.account_id
           WHERE s.session_hash = ? AND datetime(s.expires_at) > datetime('now')`,
        [sessionHash],
      )
      : null;
    if (!administratorSession) return res.status(403).json({ error: "An authenticated Super Admin session is required." });
    const studentsInfo = await allAsync("PRAGMA table_info(students)");
    const violationsInfo = await allAsync("PRAGMA table_info(violations)");
    const studentsRows = await allAsync("SELECT * FROM students ORDER BY created_at DESC LIMIT 20");
    const violationsRows = await allAsync("SELECT * FROM violations ORDER BY created_at DESC LIMIT 20");

    res.json({ studentsInfo, violationsInfo, studentsRows, violationsRows });
  } catch (err) {
    console.error("/debug/db-info failed:", err);
    res.status(500).json({ error: "Failed to gather DB diagnostics." });
  }
});

app.post("/api/violations", async (req, res) => {
  try {
    const {
      studentName,
      studentNumber,
      full_name,
      student_number,
      student_id,
      gender,
      yearLevel,
      year_level,
      section,
      department,
      contactNo,
      dateOfIncident,
      date_of_incident,
      violation,
      violation_type,
      specific_violation,
      complaint_id,
      sanction,
      status,
    } = req.body;

    const resolvedFullName = full_name || studentName;
    let resolvedStudentNumber = student_number || studentNumber || null;
    const resolvedYearLevel = year_level || yearLevel;
    const resolvedViolationType = violation_type || violation;
    const resolvedDateOfIncident = date_of_incident || dateOfIncident;
    const resolvedSpecificViolation = specific_violation || req.body.specificViolation || "";
    const resolvedSanction = sanction || null;
    const resolvedComplaintId = complaint_id || req.body.complaint_id || null;

    // Require basic fields; student identifier can be student_number or student_id
    if (
      !resolvedFullName ||
      !gender ||
      !resolvedYearLevel ||
      !section ||
      !department ||
      !resolvedDateOfIncident ||
      !resolvedViolationType
    ) {
      return res.status(400).json({ error: "Missing required fields." });
    }

    const normalizedContact = normalizeContactNumberInput(contactNo);
    if (!normalizedContact.valid) {
      return res.status(400).json({
        error: `Contact number must contain up to ${CONTACT_NUMBER_MAX_DIGITS} digits only.`,
      });
    }

    const suppliedStudentId = student_id || req.body.student_id || null;

    // Try to resolve a student record by student_number first, then by student_id
    let studentRecord = null;
    if (resolvedStudentNumber) {
      const rows = await allAsync(`SELECT * FROM students WHERE student_number = ? LIMIT 1`, [resolvedStudentNumber]);
      if (rows.length) studentRecord = rows[0];
    }

    if (!studentRecord && suppliedStudentId) {
      const rows = await allAsync(`SELECT * FROM students WHERE student_id = ? LIMIT 1`, [Number(suppliedStudentId)]);
      if (rows.length) studentRecord = rows[0];
    }

    if (!studentRecord) {
      return res.status(400).json({ error: "Student not found. Provide a valid student_number or student_id." });
    }
    if (req.auth.accountType === "sub_admin"
      && departmentGroup(studentRecord.department) !== departmentGroup(req.auth.department)) {
      return res.status(403).json({ error: "You can only record violations for students in your assigned department." });
    }
    if (req.auth.accountType === "sub_admin" && resolvedComplaintId) {
      const complaint = await getAsync(
        `SELECT COALESCE(s.department, c.complainant_department) AS department
         FROM complaints c LEFT JOIN students s ON s.student_id = c.student_id
         WHERE c.complaint_id = ?`,
        [resolvedComplaintId],
      );
      if (!complaint || departmentGroup(complaint.department) !== departmentGroup(req.auth.department)) {
        return res.status(403).json({ error: "You can only link violations to complaints in your assigned department." });
      }
    }

    // Ensure resolvedStudentNumber is populated from the authoritative students table
    resolvedStudentNumber = studentRecord.student_number || resolvedStudentNumber;
    const normalizedDept = normalizeDepartmentValue(department || studentRecord.department);
    if (!normalizedDept) {
      return res.status(400).json({ error: "Invalid department value." });
    }
    const activeSchoolYear = await getActiveSchoolYearSetting();

    const insertSql = `
      INSERT INTO violations (
        student_id,
        complaint_id,
        full_name,
        student_number,
        gender,
        year_level,
        section,
        department,
        contactNo,
        date_of_incident,
        violation_type,
        specific_violation,
        sanction,
        status,
        school_year
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    const { lastID } = await runAsync(insertSql, [
      studentRecord.student_id,
      resolvedComplaintId,
      resolvedFullName,
      resolvedStudentNumber,
      gender,
      resolvedYearLevel,
      section,
      normalizedDept,
      normalizedContact.value || "",
      resolvedDateOfIncident,
      resolvedViolationType,
      resolvedSpecificViolation,
      resolvedSanction,
      status || "Pending",
      activeSchoolYear,
    ]);

    const violationColumns = await getTableColumnsCached("violations");
    const idColumn = violationColumns.some((col) => col.name === "violation_id") ? "violation_id" : "id";
    const inserted = await allAsync(`SELECT * FROM violations WHERE ${idColumn} = ?`, [lastID]);
    await insertActivityLog(
      getActor(req),
      "add",
      `Student: ${resolvedFullName} (${resolvedStudentNumber || "N/A"}) — ${normalizedDept}`,
      `Added violation record #${lastID} — ${resolvedViolationType}${resolvedSpecificViolation ? ` | ${resolvedSpecificViolation}` : ""}`,
    );
    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to save violation record." });
  }
});

app.put("/api/violations/:violationId", async (req, res) => {
  try {
    const violationId = Number(req.params.violationId);
    if (!Number.isInteger(violationId) || violationId < 1) {
      return res.status(400).json({ error: "A valid violation ID is required." });
    }
    if (req.auth?.accountType === "sub_admin") {
      const record = await getAsync("SELECT department FROM violations WHERE violation_id = ?", [violationId]);
      if (!record) return res.status(404).json({ error: "Violation record not found." });
      if (departmentGroup(record.department) !== departmentGroup(req.auth.department)) {
        return res.status(403).json({ error: "You can only modify violations in your assigned department." });
      }
    }

    const fields = ["violation_type", "specific_violation", "sanction", "status", "date_of_incident", "date_resolved"];
    const updates = fields.filter((field) => Object.hasOwn(req.body || {}, field));
    if (!updates.length) {
      return res.status(400).json({ error: "At least one violation field must be provided." });
    }
    for (const field of updates) {
      const value = req.body[field];
      if (value !== null && typeof value !== "string") {
        return res.status(400).json({ error: `${field} must be a string.` });
      }
      if (["violation_type", "status"].includes(field) && !String(value || "").trim()) {
        return res.status(400).json({ error: `${field} cannot be empty.` });
      }
    }

    const result = await runAsync(
      `UPDATE violations SET ${updates.map((field) => `${field} = ?`).join(", ")} WHERE violation_id = ?`,
      [...updates.map((field) => req.body[field]), violationId],
    );
    if (!result.changes) return res.status(404).json({ error: "Violation record not found." });

    const saved = await getAsync("SELECT * FROM violations WHERE violation_id = ?", [violationId]);
    if (updates.includes("status") || updates.includes("date_resolved") || updates.includes("sanction")) {
      if (saved?.complaint_id) {
        const isResolved = ["resolved", "closed", "dismissed", "completed"].includes(
          String(saved.status || "").trim().toLowerCase(),
        );
        const resolvedTimestamp = isResolved
          ? saved.date_resolved || new Date().toISOString().slice(0, 10)
          : null;
        if (isResolved && !saved.date_resolved) {
          await runAsync("UPDATE violations SET date_resolved = ? WHERE violation_id = ?", [
            resolvedTimestamp,
            violationId,
          ]);
          saved.date_resolved = resolvedTimestamp;
        }
        const openSibling = isResolved
          ? await getAsync(
            `SELECT COUNT(*) AS openCount FROM violations WHERE complaint_id = ? AND ${buildActiveUnresolvedViolationClause("violations")}`,
            [saved.complaint_id],
          )
          : { openCount: 1 };
        const shouldCloseInvestigation = isResolved && Number(openSibling?.openCount || 0) === 0;
        const existingInv = await getAsync(
          "SELECT investigation_id FROM investigations WHERE complaint_id = ? ORDER BY investigation_id DESC LIMIT 1",
          [saved.complaint_id],
        );
        if (existingInv) {
          await runAsync(
            `UPDATE investigations
             SET current_status = CASE
                   WHEN ? = 1 THEN 'Resolved'
                   WHEN LOWER(TRIM(COALESCE(current_status, ''))) IN ('resolved', 'closed', 'dismissed', 'completed')
                     THEN 'Under Investigation'
                   ELSE current_status
                 END,
                 recommended_action = COALESCE(NULLIF(TRIM(?), ''), recommended_action),
                 date_resolved = CASE WHEN ? = 1 THEN COALESCE(NULLIF(TRIM(date_resolved), ''), ?) ELSE NULL END
             WHERE investigation_id = ?`,
            [
              shouldCloseInvestigation ? 1 : 0,
              saved.sanction || "",
              shouldCloseInvestigation ? 1 : 0,
              resolvedTimestamp,
              existingInv.investigation_id,
            ],
          );
        } else if (shouldCloseInvestigation) {
          const fallbackSy = String(saved.school_year || "").trim() || (await getActiveSchoolYearSetting());
          await runAsync(
            `INSERT INTO investigations (complaint_id, student_id, current_status, recommended_action, school_year, date_filed, date_resolved)
             VALUES (?, ?, 'Resolved', ?, ?, CURRENT_TIMESTAMP, ?)`,
            [
              saved.complaint_id,
              saved.student_id || null,
              saved.sanction || "Resolved",
              fallbackSy,
              resolvedTimestamp,
            ],
          );
        }
      }
    }
    await insertActivityLog(
      getActor(req),
      "edit",
      `Violation #${violationId}: ${saved?.full_name || "Student"}`,
      `Updated violation record (${updates.join(", ")}) — Status: ${saved?.status || "Pending"}`,
    );
    res.json(saved);
  } catch (error) {
    console.error("/api/violations/:violationId PUT failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to update violation record." });
  }
});

app.post("/api/complaints", (req, res, next) => {
  complaintEvidenceUpload.array("evidence", 10)(req, res, (error) => {
    if (error) {
      const status = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      res.status(status).json({
        error: error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE"
          ? "Each evidence file must be 10 MB or smaller."
          : error instanceof multer.MulterError && error.code === "LIMIT_FILE_COUNT"
            ? "A complaint can include up to 10 evidence files."
            : error.message || "Could not process complaint evidence.",
      });
      return;
    }
    next();
  });
}, async (req, res) => {
  try {
    let payload = req.body;
    if (req.body?.data && typeof req.body.data === "string") {
      try {
        payload = JSON.parse(req.body.data);
      } catch {
        return res.status(400).json({ error: "Invalid complaint JSON payload." });
      }
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return res.status(400).json({ error: "Complaint data is required." });
    }
    const respondents = Array.isArray(payload.respondents) ? payload.respondents : [];
    const victims = Array.isArray(payload.victims) ? payload.victims : [];
    const witnesses = Array.isArray(payload.witnesses) ? payload.witnesses : [];
    const rawComplainantNameInput = typeof payload.complainant_name === "string" ? payload.complainant_name.trim() : "";
    const rawComplainantRoleInput = typeof payload.complainant_role === "string"
      ? payload.complainant_role.trim()
      : typeof payload.complainant_relationship === "string"
        ? payload.complainant_relationship.trim()
        : "";
    const isAnonymousInformant = Boolean(
      payload.is_anonymous === true
      || payload.is_anonymous === "true"
      || /^(anonymous(\s+informant)?|confidential\s+informant|unnamed\s+informant)$/i.test(rawComplainantNameInput)
      || /^(anonymous|confidential)\s*informant$/i.test(rawComplainantRoleInput),
    );
    const isNonStudentComplainant = /^(faculty(\s*(\/|&|and)\s*staff|\s+member)?|teacher|staff|guard|parent(\s*\/\s*guardian)?|guardian|external(\s*(\/|&|and)\s*(witness|informant))?|visitor|non[-\s]?student|witness(\s*\/\s*informant)?|other)$/i.test(rawComplainantRoleInput);
    if (isAnonymousInformant) {
      payload.complainant_student_number = "";
      payload.complainant_department = "";
      payload.complainant_contact = "";
      payload.complainant_email = "";
      payload.complainant_gender = "";
      payload.complainant_year_level = "";
      payload.complainant_section = "";
      payload.student_id = null;
    }
    const normalizeComplaintStudentNumber = (value, departmentHint = "") => {
      if (value === undefined || value === null || value === "") return "";
      if (typeof value !== "string" && typeof value !== "number") return null;
      const normalized = String(value).trim();
      if (normalized === "") return "";
      if (isDepEdDepartment(departmentHint)) {
        return /^\d{1,12}$/.test(normalized) ? normalized : null;
      }
      return /^[A-Za-z0-9-]{1,20}$/.test(normalized) ? normalized.toUpperCase() : null;
    };
    for (const key of ["complainant_student_number", "assigned_officer_student_number"]) {
      if (key === "complainant_student_number" && isAnonymousInformant) continue;
      const deptHint = key === "complainant_student_number" ? payload.complainant_department : payload.assigned_officer_department;
      const studentNumber = normalizeComplaintStudentNumber(payload[key], deptHint);
      if (studentNumber === null) {
        return res.status(400).json({
          error: isDepEdDepartment(deptHint)
            ? "DepEd LRN must contain up to 12 numeric digits."
            : "Student ID numbers must be alphanumeric (with optional hyphens), up to 20 characters.",
        });
      }
      payload[key] = studentNumber;
    }
    for (const participants of [respondents, victims, witnesses]) {
      for (const participant of participants) {
        if (!participant || typeof participant !== "object" || Array.isArray(participant)) {
          return res.status(400).json({ error: "Complaint participant data is invalid." });
        }
        const studentNumber = normalizeComplaintStudentNumber(participant.student_number, participant.department);
        if (studentNumber === null) {
          return res.status(400).json({
            error: isDepEdDepartment(participant.department)
              ? "DepEd LRN must contain up to 12 numeric digits."
              : "Student ID numbers must be alphanumeric (with optional hyphens), up to 20 characters.",
          });
        }
        participant.student_number = studentNumber;
      }
    }
    if (req.auth?.accountType === "sub_admin") {
      const assignedDepartment = req.auth.department;
      const departmentValues = getDepartmentFilterValues(assignedDepartment);
      if (!isAnonymousInformant
        && payload.complainant_department
        && departmentGroup(payload.complainant_department) !== departmentGroup(assignedDepartment)) {
        return res.status(403).json({ error: "You can only file complaints for your assigned department." });
      }
      const linkedStudents = [
        ...(!isAnonymousInformant ? [{
          studentId: payload.student_id,
          studentNumber: payload.complainant_student_number,
        }] : []),
        {
          studentId: payload.assigned_officer_student_id,
          studentNumber: payload.assigned_officer_student_number,
        },
      ];
      for (const people of [payload.respondents, payload.victims, payload.witnesses]) {
        if (!Array.isArray(people)) continue;
        for (const person of people) {
          if (person.department && departmentGroup(person.department) !== departmentGroup(assignedDepartment)) {
            return res.status(403).json({ error: "Complaint participants must belong to your assigned department." });
          }
          linkedStudents.push({ studentId: person.student_id, studentNumber: person.student_number });
          person.department = assignedDepartment;
        }
      }
      for (const { studentId, studentNumber } of linkedStudents) {
        const linkedStudent = studentId
          ? await getAsync("SELECT department FROM students WHERE student_id = ?", [studentId])
          : studentNumber
            ? await getAsync("SELECT department FROM students WHERE student_number = ?", [studentNumber])
            : null;
        if (linkedStudent && !departmentValues.includes(linkedStudent.department)) {
          return res.status(403).json({ error: "Complaint participants must belong to your assigned department." });
        }
      }
      payload.complainant_department = (isAnonymousInformant || isNonStudentComplainant) ? "" : assignedDepartment;
    }
    const evidenceFiles = Array.isArray(req.files) ? req.files : [];
    if (evidenceFiles.some((file) => !hasValidEvidenceSignature(file))) {
      return res.status(400).json({ error: "An evidence file does not match its file type." });
    }
    for (const witness of witnesses) {
      if (witness.witness_role !== "Students" || !witness.contact) continue;
      const contactOrSection = String(witness.contact).trim();
      if (/^\d/.test(contactOrSection) && !/^09\d{9}$/.test(contactOrSection)) {
        return res.status(400).json({
          error: "Student witness contact must be 11 digits starting with 09.",
        });
      }
      if (!/^\d/.test(contactOrSection) && contactOrSection.length > 15) {
        return res.status(400).json({
          error: "Student witness section must be 15 characters or fewer.",
        });
      }
    }

    const complaintDetails = payload.complaint_details || payload.incident_narrative;
    const incidentDate = payload.date_of_incident || payload.incident_date;

    const complainantName = typeof payload.complainant_name === "string"
      ? payload.complainant_name.trim()
      : "";
    const complainantStudentNumber = typeof payload.complainant_student_number === "string"
      ? payload.complainant_student_number.trim()
      : "";
    const complainantContact = typeof payload.complainant_contact === "string"
      ? payload.complainant_contact.trim()
      : "";
    const complainantEmail = typeof payload.complainant_email === "string"
      ? payload.complainant_email.trim()
      : "";

    const findOrCreateComplaintStudent = async ({
      studentId,
      studentNumber,
      fullName,
      gender,
      department,
      yearLevel,
      strand,
      section,
      contactNumber,
      replaceDepartment = false,
    }) => {
      const name = String(fullName || "").trim();
      if (!name) return null;

      let number = String(studentNumber || "").trim();
      if (number && isDepEdDepartment(department)) {
        const cleanedDigits = number.replace(/\D/g, "");
        if (!isValidDepEdLrn(cleanedDigits)) {
          const error = new Error(
            "DepEd Learner Reference Number (LRN) for Elementary to Senior High School must be exactly 12 digits.",
          );
          error.statusCode = 400;
          throw error;
        }
        number = cleanedDigits;
      } else if (number && isCollegeDepartment(department)) {
        const cleanedCol = sanitizeCollegeStudentId(number);
        if (!isValidCollegeStudentId(cleanedCol)) {
          const error = new Error(
            "College Student ID No. must be 5–20 alphanumeric/hyphen characters (e.g., 2026-00101).",
          );
          error.statusCode = 400;
          throw error;
        }
        number = cleanedCol;
      }
      const canonicalDept = normalizeDepartmentValue(department) || String(department || "").trim() || null;
      const normalizedStrand = canonicalDept === "Senior High School"
        ? normalizeShsStrandValue(strand || "", section)
        : "";
      const id = Number(studentId);
      let student = Number.isInteger(id) && id > 0
        ? await getAsync("SELECT * FROM students WHERE student_id = ? LIMIT 1", [id])
        : null;

      if (student && String(student.full_name || "").trim().toLowerCase() !== name.toLowerCase()) {
        student = null;
      }

      if (!student && number) {
        const studentByNumber = await getAsync(
          "SELECT * FROM students WHERE LOWER(TRIM(student_number)) = LOWER(TRIM(?)) LIMIT 1",
          [number],
        );
        if (studentByNumber) {
          if (String(studentByNumber.full_name || "").trim().toLowerCase() !== name.toLowerCase()) {
            const error = new Error(`Student number ${number} is already assigned to another student.`);
            error.statusCode = 409;
            throw error;
          }
          student = studentByNumber;
        }
      }

      if (!student) {
        student = await getAsync(
          "SELECT * FROM students WHERE full_name = ? COLLATE NOCASE LIMIT 1",
          [name],
        );
        if (student && number && student.student_number && student.student_number !== number) {
          student = null;
        }
      }

      if (student) {
        if (req.auth?.accountType === "sub_admin"
          && departmentGroup(student.department) !== departmentGroup(req.auth.department)) {
          const error = new Error("Complaint participants must belong to your assigned department.");
          error.statusCode = 403;
          throw error;
        }
        if (number && student.student_number && student.student_number !== number) {
          const error = new Error(`Student number does not match ${name}'s student record.`);
          error.statusCode = 409;
          throw error;
        }
        await runAsync(
          `UPDATE students
           SET student_number = COALESCE(NULLIF(student_number, ''), ?),
               gender = COALESCE(NULLIF(gender, ''), ?),
               department = ${replaceDepartment ? "COALESCE(NULLIF(?, ''), department)" : "COALESCE(NULLIF(department, ''), ?)"},
               year_level = COALESCE(NULLIF(year_level, ''), ?),
               strand = COALESCE(NULLIF(strand, ''), ?),
               section = COALESCE(NULLIF(section, ''), ?),
               contactNo = COALESCE(NULLIF(contactNo, ''), ?),
               enrollment_status = COALESCE(NULLIF(TRIM(enrollment_status), ''), 'Active')
           WHERE student_id = ?`,
          [
            number || null,
            String(gender || "").trim() || null,
            canonicalDept,
            String(yearLevel || "").trim() || null,
            normalizedStrand || null,
            String(section || "").trim() || null,
            String(contactNumber || "").trim() || null,
            student.student_id,
          ],
        );
        return await getAsync("SELECT * FROM students WHERE student_id = ? LIMIT 1", [student.student_id]);
      }

      const nowCreatedAt = new Date().toISOString().slice(0, 10);
      const { lastID } = await runAsync(
        `INSERT INTO students
          (student_number, full_name, gender, department, year_level, strand, section, contactNo, enrollment_status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?)`,
        [
          number || null,
          name,
          String(gender || "").trim() || null,
          canonicalDept,
          String(yearLevel || "").trim() || null,
          normalizedStrand || null,
          String(section || "").trim() || null,
          String(contactNumber || "").trim() || null,
          nowCreatedAt,
        ],
      );
      return await getAsync("SELECT * FROM students WHERE student_id = ? LIMIT 1", [lastID]);
    };

    if ((!isAnonymousInformant && !complainantName) || !complaintDetails || !incidentDate) {
      return res.status(400).json({ error: "Missing required complaint fields." });
    }
    if (isAnonymousInformant
      && respondents.filter((r) => r && typeof r.name === "string" && r.name.trim()).length === 0
      && victims.filter((v) => v && typeof v.name === "string" && v.name.trim()).length === 0) {
      return res.status(400).json({
        error: "Anonymous complaints must name at least one respondent or affected student.",
      });
    }
    if (!isAnonymousInformant && complainantContact && !/^09\d{9}$/.test(complainantContact)) {
      return res.status(400).json({
        error: "Complainant contact number must be 11 digits starting with 09.",
      });
    }
    if (!isAnonymousInformant && complainantEmail && !/^[^\s@]+@gmail\.com$/.test(complainantEmail)) {
      return res.status(400).json({
        error: "Complainant email must be a valid @gmail.com address.",
      });
    }

    const shouldLinkComplainantStudent = !isAnonymousInformant
      && (!isNonStudentComplainant || Boolean(complainantStudentNumber));
    const complainantStudent = shouldLinkComplainantStudent
      ? await findOrCreateComplaintStudent({
        studentId: payload.student_id,
        studentNumber: complainantStudentNumber,
        fullName: complainantName,
        gender: payload.complainant_gender,
        department: payload.complainant_department,
        yearLevel: payload.complainant_year_level,
        section: payload.complainant_section,
        contactNumber: complainantContact,
      })
      : null;

    const complaintComplainantName = isAnonymousInformant
      ? "Anonymous Informant"
      : (complainantStudent?.full_name || complainantName || "");
    const complaintComplainantStudentNumber = isAnonymousInformant
      ? ""
      : (complainantStudent?.student_number || complainantStudentNumber || "");
    const complaintComplainantGender = isAnonymousInformant
      ? ""
      : (complainantStudent?.gender || payload.complainant_gender || "");
    const complaintComplainantContact = isAnonymousInformant
      ? ""
      : (complainantStudent?.contactNo || complainantContact);
    const complaintComplainantEmail = isAnonymousInformant ? "" : complainantEmail;
    const complaintComplainantYearLevel = isAnonymousInformant
      ? ""
      : (complainantStudent?.year_level || payload.complainant_year_level || "");
    const complaintComplainantSection = isAnonymousInformant
      ? ""
      : (complainantStudent?.section || payload.complainant_section || "");
    const rawComplaintDept = isAnonymousInformant
      ? ""
      : (complainantStudent?.department || payload.complainant_department || "");
    const complaintComplainantDepartment = isAnonymousInformant
      ? ""
      : (normalizeDepartmentValue(rawComplaintDept) || rawComplaintDept);
    const complaintComplainantRole = isAnonymousInformant
      ? "Anonymous Informant"
      : (String(payload.complainant_role || payload.complainant_relationship || payload.relationship || "Unknown").trim() || "Unknown");
    const complaintRelationship = isAnonymousInformant
      ? "Anonymous Informant"
      : (String(payload.complainant_relationship || payload.relationship || payload.complainant_role || "Unknown").trim() || "Unknown");
    const assignedOfficerName = typeof payload.assigned_officer === "string"
      ? payload.assigned_officer.trim()
      : "";
    const assignedOfficerStudentNumber = typeof payload.assigned_officer_student_number === "string"
      ? payload.assigned_officer_student_number.trim()
      : "";
    const assignedOfficerStudent = assignedOfficerName
      ? await findOrCreateComplaintStudent({
        studentId: payload.assigned_officer_student_id,
        studentNumber: assignedOfficerStudentNumber,
        fullName: assignedOfficerName,
        department: payload.assigned_officer_department,
      })
      : null;

    const normalizedRespondents = [];
    for (const [index, respondent] of respondents.entries()) {
      if (!respondent.name) continue;
      normalizedRespondents.push({
        ...respondent,
        student_id: respondent.student_id ? Number(respondent.student_id) : null,
        student_number: typeof respondent.student_number === "string" ? respondent.student_number.trim() : "",
        name: respondent.name,
        gender: respondent.gender || "",
        department: respondent.department || "",
        year_level: respondent.year_level || "",
        section: respondent.section || "",
      });
    }

    const firstRespondent = normalizedRespondents[0] || {};

    const complaintRespondents = normalizedRespondents.map((respondent) => ({
      name: respondent.name || "",
      gender: respondent.gender || "",
      year_level: respondent.year_level || "",
      section: respondent.section || "",
      department: respondent.department || "",
      investigation_status: respondent.investigation_status || "Under Investigation",
      hearing_dates: Array.isArray(respondent.hearing_dates)
        ? respondent.hearing_dates.filter(Boolean)
        : [],
    }));

    const activeSchoolYear = await getActiveSchoolYearSetting();
    const complaintResult = await runAsync(
      `INSERT INTO complaints(
          student_id, assigned_officer_student_id,
          complainant_name, complainant_student_number, complainant_gender,
          complainant_role, relationship, complainant_contact, complainant_email,
          complainant_year_level, complainant_section, complainant_department,
          is_affected_person, violation_type, complaint_details,
          date_of_incident, incident_time, incident_location, additional_remarks,
          date_filed, encoded_by, school_year
        ) VALUES(${Array(22).fill("?").join(", ")})`,
      [
        isAnonymousInformant ? null : (complainantStudent?.student_id || null),
        assignedOfficerStudent?.student_id || null,
        complaintComplainantName,
        complaintComplainantStudentNumber,
        complaintComplainantGender,
        complaintComplainantRole,
        complaintRelationship,
        complaintComplainantContact,
        complaintComplainantEmail,
        complaintComplainantYearLevel,
        complaintComplainantSection,
        complaintComplainantDepartment,
        victims.length,
        payload.violation_type || payload.complaint_category || "Unspecified",
        encryptVaultText(complaintDetails),
        incidentDate,
        payload.incident_time || "",
        payload.incident_location || "",
        encryptVaultText(payload.additional_remarks || payload.complainant_remarks || ""),
        payload.date_filed || new Date().toISOString(),
        payload.encoded_by || "Unknown",
        activeSchoolYear,
      ],
    );

    const encodedBy = typeof payload.encoded_by === "string" ? payload.encoded_by.trim() : "";
    const actorUsername = encodedBy.split(" (")[0].trim();
    const actorRole = encodedBy.match(/\(([^,)]+)/)?.[1]?.trim().toLowerCase() || "";
    const actorTable = ["sub_admin", "sub-admin", "sub admin", "subadmin", "sub_administrator", "subadministrator"].includes(actorRole)
      ? "sub_admin"
      : ["admin", "administrator"].includes(actorRole)
        ? "admin"
        : null;
    let activityActor = req.auth ? getActor(req) : null;

    if (!activityActor && actorUsername && actorUsername !== "Unknown") {
      const accountTables = actorTable ? [actorTable] : ["admin", "sub_admin"];
      for (const tableName of accountTables) {
        const account = await getAsync(
          `SELECT id FROM ${tableName} WHERE username = ? OR email = ? `,
          [actorUsername, actorUsername],
        );
        if (account) {
          activityActor = tableName === "admin" ? { adminId: account.id } : { subAdminId: account.id };
          break;
        }
      }
    }

    await insertActivityLog(
      activityActor,
      "add",
      `Complaint #${complaintResult.lastID}`,
      `Added new complaint for ${complaintComplainantName}`,
    );

    if (assignedOfficerStudent) {
      await runAsync(
        `INSERT INTO assigned_officers(student_id, officer_name, department, date_assigned)
      VALUES(?, ?, ?, ?)
         ON CONFLICT(student_id) DO UPDATE SET
      officer_name = excluded.officer_name,
        department = excluded.department`,
        [
          assignedOfficerStudent.student_id,
          assignedOfficerStudent.full_name,
          assignedOfficerStudent.department || payload.assigned_officer_department || "",
          new Date().toISOString(),
        ],
      );

      await insertActivityLog(
        activityActor,
        "add",
        `Officer: ${assignedOfficerName} `,
        `Added officer to Complaint #${complaintResult.lastID} — ${assignedOfficerStudent.full_name} | ${assignedOfficerStudent.department || "Unspecified"} `,
      );
    }

    for (const respondent of normalizedRespondents) {
      const respDeptInput = normalizeDepartmentValue(respondent.department) || respondent.department;
      const respondentStudent = await findOrCreateComplaintStudent({
        studentId: respondent.student_id,
        studentNumber: respondent.student_number,
        fullName: respondent.name,
        gender: respondent.gender,
        department: respDeptInput,
        yearLevel: respondent.year_level,
        strand: respondent.strand,
        section: respondent.section,
      });
      const respondentStudentId = respondentStudent?.student_id || null;
      const respondentStudentNumber = respondentStudent?.student_number ?? null;
      const respondentName = respondentStudent?.full_name || respondent.name;
      const respondentDepartment =
        normalizeDepartmentValue(respondentStudent?.department || respDeptInput) ||
        respondentStudent?.department ||
        respDeptInput;

      await runAsync(
        `INSERT INTO violations
        (student_id, complaint_id, student_number, full_name, gender, department, year_level,
          section, contactNo, violation_type, specific_violation, status, date_of_incident, school_year)
      VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          respondentStudentId,
          complaintResult.lastID,
          respondentStudentNumber,
          respondentName,
          respondentStudent?.gender || respondent.gender,
          respondentDepartment,
          respondentStudent?.year_level || respondent.year_level,
          respondentStudent?.section || respondent.section,
          respondentStudent?.contactNo || "",
          payload.violation_type || payload.complaint_category || "Complaint",
          buildComplaintSpecificViolation(complaintDetails),
          "Active",
          incidentDate,
          activeSchoolYear,
        ],
      );

      await insertActivityLog(
        activityActor,
        "add",
        `Respondent: ${respondentName}${respondentStudentNumber ? ` (${respondentStudentNumber})` : ""} `,
        `Added Respondent — ${respondentName} | ${respondentDepartment || "Unspecified"} `,
      );
    }

    for (const victim of victims) {
      const victimDeptInput = normalizeDepartmentValue(victim.department) || victim.department;
      const victimStudent = await findOrCreateComplaintStudent({
        studentId: victim.student_id,
        studentNumber: victim.student_number,
        fullName: victim.name,
        gender: victim.gender,
        department: victimDeptInput,
        yearLevel: victim.year_level,
        section: victim.section,
        contactNumber: victim.contact_number,
      });

      const savedVictimDeptRaw = victimStudent?.department || victimDeptInput || "";
      const savedVictim = {
        student_id: victimStudent?.student_id || null,
        full_name: victimStudent?.full_name || victim.name || "Unknown victim",
        student_number: victimStudent?.student_number || victim.student_number || "",
        gender: victimStudent?.gender || victim.gender || "",
        department: normalizeDepartmentValue(savedVictimDeptRaw) || savedVictimDeptRaw,
        year_level: victimStudent?.year_level || victim.year_level || "",
        section: victimStudent?.section || victim.section || "",
        contact_number: victimStudent?.contactNo || victim.contact_number || "",
      };
      await runAsync(
        `INSERT INTO complaint_victim_details
        (complaint_id, student_id, full_name, student_number, gender, department,
          year_level, section, contact_number)
      VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          complaintResult.lastID,
          savedVictim.student_id,
          savedVictim.full_name,
          savedVictim.student_number,
          savedVictim.gender,
          savedVictim.department,
          savedVictim.year_level,
          savedVictim.section,
          savedVictim.contact_number,
        ],
      );
      if (savedVictim.student_id) {
        await runAsync(
          `INSERT INTO complaint_victims(complaint_id, student_id) VALUES(?, ?)`,
          [complaintResult.lastID, savedVictim.student_id],
        );
      }

      await insertActivityLog(
        activityActor,
        "add",
        `Victim: ${savedVictim.full_name}${savedVictim.student_number ? ` (${savedVictim.student_number})` : ""} `,
        `Added victim to Complaint #${complaintResult.lastID} — ${savedVictim.full_name} | ${savedVictim.department || "Unspecified"} `,
      );
    }

    for (const witness of witnesses) {
      let studentId = null;
      let witnessName = witness.name || "";
      const witnessContactInfo = String(witness.contact || "").trim();
      const witnessDeptInput = normalizeDepartmentValue(witness.department) || witness.department;

      let witnessStudent = null;
      if (witness.witness_role === "Students") {
        const isPhoneNumber = /^09\d{9}$/.test(witnessContactInfo);
        witnessStudent = await findOrCreateComplaintStudent({
          studentId: witness.student_id,
          studentNumber: witness.student_number,
          fullName: witness.name,
          department: witnessDeptInput,
          contactNumber: isPhoneNumber ? witnessContactInfo : "",
          section: isPhoneNumber ? "" : witnessContactInfo,
          replaceDepartment: true,
        });
        studentId = witnessStudent?.student_id || null;
        witnessName = witnessStudent?.full_name || witnessName;
      }
      const savedWitnessDeptRaw = witnessDeptInput || witnessStudent?.department || null;
      const savedWitnessDept = savedWitnessDeptRaw
        ? normalizeDepartmentValue(savedWitnessDeptRaw) || savedWitnessDeptRaw
        : null;
      await runAsync(
        `INSERT INTO complaint_witnesses
        (complaint_id, student_id, witness_role, witness_name, contact_info, department)
      VALUES(?, ?, ?, ?, ?, ?)`,
        [
          complaintResult.lastID,
          studentId,
          witness.witness_role || "Outsiders",
          witnessName,
          witnessStudent?.contactNo || witnessContactInfo,
          savedWitnessDept,
        ],
      );

      await insertActivityLog(
        activityActor,
        "add",
        `Witness: ${witnessName || "Unknown witness"} `,
        `Added witness to Complaint #${complaintResult.lastID} — ${witnessName || "Unknown witness"} | ${witness.witness_role || "Outsiders"} `,
      );
    }

    const savedEvidenceFiles = [];
    for (const file of evidenceFiles) {
      const extension = path.extname(file.originalname).toLowerCase();
      const fileName = (file.originalname.split(/[\\/]/).pop() || "evidence")
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .slice(0, 255) || "evidence";
      const fileSha256 = crypto.createHash("sha256").update(file.buffer).digest("hex");
      const diskFileName = `complaint-${complaintResult.lastID}-ev-${crypto.randomUUID()}${extension}`;
      if (!fs.existsSync(EVIDENCE_STORAGE_DIR)) {
        fs.mkdirSync(EVIDENCE_STORAGE_DIR, { recursive: true });
      }
      fs.writeFileSync(path.join(EVIDENCE_STORAGE_DIR, diskFileName), encryptVaultFileBuffer(file.buffer));
      const evidenceResult = await runAsync(
        `INSERT INTO complaint_evidence
        (complaint_id, file_name, mime_type, file_size, file_data, file_path, uploaded_by, sha256_hash)
      VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          complaintResult.lastID,
          fileName,
          EVIDENCE_MIME_TYPES[extension],
          file.size,
          Buffer.alloc(0),
          diskFileName,
          actorUsername || null,
          fileSha256,
        ],
      );
      await insertActivityLog(
        activityActor,
        "add",
        `Evidence #${evidenceResult.lastID} `,
        `Uploaded evidence to Complaint #${complaintResult.lastID} — ${fileName} (SHA - 256: ${fileSha256.substring(0, 10)}…)`,
      );
      savedEvidenceFiles.push({
        evidence_id: evidenceResult.lastID,
        file_name: fileName,
        mime_type: EVIDENCE_MIME_TYPES[extension],
        file_size: file.size,
        sha256_hash: fileSha256,
      });
    }

    const saved = await allAsync(
      `SELECT c.complaint_id, c.student_id, c.assigned_officer_student_id,
  c.complainant_name, c.complainant_gender,
  s_officer.full_name AS assigned_officer,
    s_officer.full_name AS assigned_officer_name,
      s_officer.student_number AS assigned_officer_student_number,
        s_officer.department AS assigned_officer_department,
          complainant_student_number, relationship, complainant_role,
          complainant_contact, complainant_email, complainant_year_level,
          complainant_section, complainant_department,
          is_affected_person,
          violation_type, complaint_details, date_of_incident, incident_time,
          incident_location, additional_remarks, encoded_by, date_filed
       FROM complaints c
       LEFT JOIN students s_officer ON s_officer.student_id = c.assigned_officer_student_id
       WHERE c.complaint_id = ? `,
      [complaintResult.lastID],
    );
    res.status(201).json({ ...normalizeComplaintRecord(saved[0]), evidence_files: savedEvidenceFiles });
  } catch (error) {
    console.error("/api/complaints POST failed:", error);
    res.status(error?.statusCode || 500).json({
      error: error instanceof Error ? error.message : "Failed to save complaint.",
    });
  }
});

app.post("/api/complaints/:complaintId/evidence", (req, res, next) => {
  complaintEvidenceUpload.array("evidence", 10)(req, res, (error) => {
    if (error) {
      const status = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      res.status(status).json({
        error: error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE"
          ? "Each evidence file must be 10 MB or smaller."
          : error instanceof multer.MulterError && error.code === "LIMIT_FILE_COUNT"
            ? "An investigation can include up to 10 evidence files per upload."
            : error.message || "Could not process investigation evidence.",
      });
      return;
    }
    next();
  });
}, async (req, res) => {
  try {
    const complaintId = Number(req.params.complaintId);
    if (!Number.isInteger(complaintId) || complaintId < 1) {
      return res.status(400).json({ error: "A valid complaint ID is required." });
    }
    const complaint = await getAsync(
      `SELECT complaint_id FROM complaints WHERE complaint_id = ?`,
      [complaintId],
    );
    if (!complaint) return res.status(404).json({ error: "Complaint not found." });
    if (req.auth.accountType === "sub_admin"
      && !(await subAdminCanAccessComplaint(complaintId, req.auth.department))) {
      return res.status(403).json({ error: "You can only add evidence to complaints in your assigned department." });
    }

  const evidenceFiles = Array.isArray(req.files) ? req.files : [];
  if (evidenceFiles.some((file) => !hasValidEvidenceSignature(file))) {
    return res.status(400).json({ error: "An evidence file does not match its file type." });
  }
  const actor = req.auth.accountType === "admin"
    ? { adminId: req.auth.accountId }
    : { subAdminId: req.auth.accountId };
  const savedEvidenceFiles = [];
  for (const file of evidenceFiles) {
    const extension = path.extname(file.originalname).toLowerCase();
    const fileName = (file.originalname.split(/[\\/]/).pop() || "evidence")
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .slice(0, 255) || "evidence";
    const fileSha256 = crypto.createHash("sha256").update(file.buffer).digest("hex");
    const diskFileName = `complaint-${complaintId}-ev-${crypto.randomUUID()}${extension}`;
    if (!fs.existsSync(EVIDENCE_STORAGE_DIR)) {
      fs.mkdirSync(EVIDENCE_STORAGE_DIR, { recursive: true });
    }
    fs.writeFileSync(path.join(EVIDENCE_STORAGE_DIR, diskFileName), encryptVaultFileBuffer(file.buffer));
    const saved = await runAsync(
      `INSERT INTO complaint_evidence
  (complaint_id, file_name, mime_type, file_size, file_data, file_path, uploaded_by, sha256_hash)
VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
      [complaintId, fileName, EVIDENCE_MIME_TYPES[extension], file.size, Buffer.alloc(0), diskFileName, req.auth.username || null, fileSha256],
    );
    await insertActivityLog(
      actor,
      "add",
      `Evidence #${saved.lastID} `,
      `Uploaded investigation evidence to Complaint #${complaintId} — ${fileName} (SHA - 256: ${fileSha256.substring(0, 10)}…)`,
    );
    savedEvidenceFiles.push({
      evidence_id: saved.lastID,
      file_name: fileName,
      mime_type: EVIDENCE_MIME_TYPES[extension],
      file_size: file.size,
      sha256_hash: fileSha256,
    });
  }
  res.status(201).json({ evidence_files: savedEvidenceFiles });
} catch (error) {
  console.error("Failed to save investigation evidence:", error);
  res.status(500).json({ error: "Failed to save investigation evidence." });
}
});

app.get("/api/complaint-evidence/:evidenceId", async (req, res) => {
  try {
    const evidenceId = Number.parseInt(req.params.evidenceId, 10);
    if (!Number.isInteger(evidenceId) || evidenceId < 1) {
      return res.status(400).json({ error: "Invalid evidence ID." });
    }
    const evidence = await getAsync(
      `SELECT e.file_name, e.mime_type, e.file_data, e.file_path, e.complaint_id,
  c.student_id AS complaint_student_id, c.complainant_student_number,
    c.complainant_department, s.department AS student_department
       FROM complaint_evidence e
       JOIN complaints c ON c.complaint_id = e.complaint_id
       LEFT JOIN students s ON s.student_id = c.student_id
       WHERE e.evidence_id = ? `,
      [evidenceId],
    );
    if (!evidence) return res.status(404).json({ error: "Evidence file not found." });

    const requestedStudentId = req.query.studentId === undefined
      ? null
      : Number.parseInt(req.query.studentId, 10);
    if (req.query.studentId !== undefined
      && (!Number.isInteger(requestedStudentId) || requestedStudentId < 1)) {
      return res.status(400).json({ error: "Invalid student ID for evidence access." });
    }
    if (requestedStudentId !== null) {
      const profileStudent = await getAsync(
        "SELECT student_id, student_number, department FROM students WHERE student_id = ?",
        [requestedStudentId],
      );
      if (!profileStudent) return res.status(404).json({ error: "Student not found." });
      const violationColumns = await getTableColumnsCached("violations");
      const violationStudentNumberColumn = violationColumns.some((column) => column.name === "student_number")
        ? "student_number"
        : violationColumns.some((column) => column.name === "studentNumber")
          ? "studentNumber"
          : null;
      const linkedViolation = await getAsync(
        `SELECT 1 AS linked
         FROM violations
         WHERE complaint_id = ?
  AND(student_id = ? ${violationStudentNumberColumn ? ` OR ${violationStudentNumberColumn} = ?` : ""})
         LIMIT 1`,
        violationStudentNumberColumn
          ? [evidence.complaint_id, requestedStudentId, profileStudent.student_number]
          : [evidence.complaint_id, requestedStudentId],
      );
      const linkedVictim = await getAsync(
        `SELECT 1 AS linked
         FROM complaint_victims
         WHERE complaint_id = ? AND student_id = ?
  LIMIT 1`,
        [evidence.complaint_id, requestedStudentId],
      );
      const linkedInvestigation = await getAsync(
        `SELECT 1 AS linked
         FROM investigations
         WHERE complaint_id = ? AND student_id = ?
  LIMIT 1`,
        [evidence.complaint_id, requestedStudentId],
      );
      const isLinkedToStudent = Number(evidence.complaint_student_id) === requestedStudentId
        || Boolean(profileStudent.student_number
          && evidence.complainant_student_number === profileStudent.student_number)
        || Boolean(linkedViolation || linkedVictim || linkedInvestigation);
      if (!isLinkedToStudent) {
        return res.status(403).json({ error: "Evidence is not linked to this student profile." });
      }
      if (req.auth.accountType === "sub_admin"
        && departmentGroup(profileStudent.department) !== departmentGroup(req.auth.department)) {
        return res.status(403).json({ error: "You can only access evidence for your assigned department." });
      }
    } else if (req.auth.accountType === "sub_admin"
      && !(await subAdminCanAccessComplaint(evidence.complaint_id, req.auth.department))) {
      return res.status(403).json({ error: "You can only access evidence for your assigned department." });
    }

    const fallbackFileName = evidence.file_name.replace(/[^\x20-\x7e]|["\\;]/g, "_");
    let payloadBuffer = null;
    if (evidence.file_path) {
      const safeDiskPath = path.join(EVIDENCE_STORAGE_DIR, path.basename(evidence.file_path));
      if (fs.existsSync(safeDiskPath)) {
        payloadBuffer = decryptVaultFileBuffer(fs.readFileSync(safeDiskPath));
      }
    }
    if (!payloadBuffer && evidence.file_data && evidence.file_data.length > 0) {
      payloadBuffer = Buffer.from(evidence.file_data);
    }
    if (!payloadBuffer) {
      return res.status(404).json({ error: "Evidence binary payload not found." });
    }
    res.set({
      "Cache-Control": "no-store",
      "Content-Disposition": `inline; filename = "${fallbackFileName}"; filename *= UTF - 8''${encodeURIComponent(evidence.file_name)} `,
      "X-Content-Type-Options": "nosniff",
    });
    res.type(evidence.mime_type).send(payloadBuffer);
  } catch (error) {
    console.error("Failed to load complaint evidence:", error);
    res.status(500).json({ error: "Failed to load complaint evidence." });
  }
});

app.delete("/api/complaint-evidence/:evidenceId", async (req, res) => {
  try {
    const evidenceId = Number.parseInt(req.params.evidenceId, 10);
    if (!Number.isInteger(evidenceId) || evidenceId < 1) {
      return res.status(400).json({ error: "Invalid evidence ID." });
    }
    const actor = req.auth.accountType === "admin"
      ? { adminId: req.auth.accountId }
      : { subAdminId: req.auth.accountId };

    const evidence = await getAsync(
      `SELECT e.complaint_id, e.file_name, e.file_path, c.complainant_department, s.department AS student_department
       FROM complaint_evidence e
       JOIN complaints c ON c.complaint_id = e.complaint_id
       LEFT JOIN students s ON s.student_id = c.student_id
       WHERE e.evidence_id = ? `,
      [evidenceId],
    );
    if (!evidence) return res.status(404).json({ error: "Evidence file not found." });
    if (req.auth.accountType === "sub_admin"
      && !(await subAdminCanAccessComplaint(evidence.complaint_id, req.auth.department))) {
      return res.status(403).json({ error: "You can only delete evidence for your assigned department." });
    }

    await runAsync("DELETE FROM complaint_evidence WHERE evidence_id = ?", [evidenceId]);
    if (evidence.file_path) {
      try {
        const safeDiskPath = path.join(EVIDENCE_STORAGE_DIR, path.basename(evidence.file_path));
        if (fs.existsSync(safeDiskPath)) {
          fs.unlinkSync(safeDiskPath);
        }
      } catch (unlinkErr) {
        console.warn("Could not delete evidence file from disk:", unlinkErr);
      }
    }
    await insertActivityLog(
      actor,
      "delete",
      `Evidence #${evidenceId} `,
      `Deleted evidence from Complaint #${evidence.complaint_id} — ${evidence.file_name} `,
    );
    res.json({ deleted: true, evidence_id: evidenceId });
  } catch (error) {
    console.error("Failed to delete complaint evidence:", error);
    res.status(500).json({ error: "Failed to delete complaint evidence." });
  }
});

app.get("/api/complaints", async (req, res) => {
  try {
    return await sendCachedOrComputeJson("complaints", req, res, async () => {
      const activeSchoolYear = await getActiveSchoolYearSetting();
      const schoolYearCtx = {
        activeSchoolYear,
        selectedSchoolYear: activeSchoolYear,
        isAllYears: false,
        isArchivedView: false,
      };
      const authenticatedDepartment = req.auth.accountType === "sub_admin" ? req.auth.department : null;
      const normalizedDepartment = normalizeDepartmentValue(authenticatedDepartment || req.query.department?.toString());
      const departmentFilterValues = normalizedDepartment
        ? getLowerDepartmentFilterValues(normalizedDepartment)
        : [];
      const normalizedComplainantDepartment = authenticatedDepartment
        ? null
        : normalizeDepartmentValue(req.query.complainant_department?.toString());
      const complainantDepartmentFilterValues = normalizedComplainantDepartment
        ? getLowerDepartmentFilterValues(normalizedComplainantDepartment)
        : [];
      const whereClauses = [];
      const queryValues = [];
      const syClause = buildSchoolYearClause("c", schoolYearCtx, queryValues);
      whereClauses.push(syClause);
      if (complainantDepartmentFilterValues.length) {
        whereClauses.push(
          `LOWER(TRIM(COALESCE(c.complainant_department, ''))) IN(${complainantDepartmentFilterValues.map(() => "?").join(", ")})`,
        );
        queryValues.push(...complainantDepartmentFilterValues);
      } else if (departmentFilterValues.length) {
        whereClauses.push(
          buildComplaintDepartmentPredicate(departmentFilterValues, queryValues, "c", "s"),
        );
      }
      const departmentWhere = whereClauses.length ? `WHERE ${whereClauses.join(" AND ")} ` : "";

      const complaints = await allAsync(
        `SELECT c.complaint_id, c.student_id, c.complainant_name, c.complainant_gender,
  c.complainant_student_number, c.relationship, c.complainant_role,
  c.complainant_contact, c.complainant_email, c.complainant_year_level,
  c.complainant_section, c.complainant_department,
  c.assigned_officer_student_id,
  assigned_officer.full_name AS assigned_officer,
    assigned_officer.full_name AS assigned_officer_name,
      assigned_officer.student_number AS assigned_officer_student_number,
        assigned_officer.department AS assigned_officer_department,
          c.is_affected_person,
          c.violation_type, c.complaint_details, c.date_of_incident,
          c.incident_time, c.incident_location, c.additional_remarks,
          c.encoded_by, c.date_filed,
          COALESCE(NULLIF(TRIM(c.school_year), ''), ?) AS school_year,
            COALESCE(c.is_reviewed, 0) AS is_reviewed, c.reviewed_at, c.reviewed_by,
              s.full_name AS student_full_name, s.student_number AS student_student_number,
                s.gender AS student_gender, s.contactNo AS student_contactNo,
                  s.year_level AS student_year_level, s.section AS student_section,
                    s.department AS student_department
       FROM complaints c
       LEFT JOIN students s ON s.student_id = c.student_id
       LEFT JOIN students assigned_officer
         ON assigned_officer.student_id = c.assigned_officer_student_id
            ${departmentWhere}
       ORDER BY datetime(c.date_filed) DESC`
        , [schoolYearCtx.activeSchoolYear, ...queryValues]
      );

      const complaintIds = [
        ...new Set(complaints.map((c) => c.complaint_id).filter(Boolean)),
      ];
      const victimsByComplaint = new Map();
      const witnessesByComplaint = new Map();
      const respondentsByComplaint = new Map();
      const latestInvestigationByComplaint = new Map();
      const evidenceByComplaint = new Map();
      const vIdsByComplaint = new Map();
      const vIdsByStudentId = new Map();
      const vIdsByStudentNum = new Map();

      if (complaintIds.length > 0) {
        const inPlaceholders = complaintIds.map(() => "?").join(", ");
        const linkedStudentIds = [...new Set(complaints.map((c) => Number(c.student_id)).filter((id) => Number.isInteger(id) && id > 0))];
        const linkedStudentNums = [
          ...new Set(
            complaints
              .flatMap((c) => [c.student_student_number, c.complainant_student_number])
              .map((n) => String(n || "").trim().toLowerCase())
              .filter(Boolean),
          ),
        ];
        const linkPredicates = [`complaint_id IN(${inPlaceholders})`];
        const linkParams = [...complaintIds];
        if (linkedStudentIds.length > 0) {
          linkPredicates.push(`student_id IN(${linkedStudentIds.map(() => "?").join(", ")})`);
          linkParams.push(...linkedStudentIds);
        }
        if (linkedStudentNums.length > 0) {
          linkPredicates.push(`LOWER(TRIM(COALESCE(student_number, ''))) IN(${linkedStudentNums.map(() => "?").join(", ")})`);
          linkParams.push(...linkedStudentNums);
        }
        const allViolationLinkRows = await allAsync(
          `SELECT violation_id, complaint_id, student_id, LOWER(TRIM(COALESCE(student_number, ''))) AS norm_num
           FROM violations
           WHERE ${linkPredicates.join(" OR ")}`,
          linkParams,
        );
        const addVSet = (map, k, id) => {
          if (!k && k !== 0) return;
          let s = map.get(k);
          if (!s) { s = new Set(); map.set(k, s); }
          s.add(id);
        };
        for (const vr of allViolationLinkRows) {
          const vid = Number(vr.violation_id);
          if (vr.complaint_id) addVSet(vIdsByComplaint, Number(vr.complaint_id), vid);
          if (vr.student_id) addVSet(vIdsByStudentId, Number(vr.student_id), vid);
          if (vr.norm_num) addVSet(vIdsByStudentNum, vr.norm_num, vid);
        }
        const [
          allVictims,
          allWitnesses,
          allRespondents,
          allInvestigations,
          allEvidence,
        ] = await Promise.all([
          allAsync(
            `SELECT complaint_id, victim_detail_id AS victim_id, student_id, full_name AS name, student_number,
  gender, department, year_level, section, contact_number
           FROM complaint_victim_details
           WHERE complaint_id IN(${inPlaceholders})
           UNION ALL
           SELECT cv.complaint_id, cv.victim_id, s.student_id, s.full_name AS name, s.student_number,
  s.gender, s.department, s.year_level, s.section, s.contactNo AS contact_number
           FROM complaint_victims cv
           JOIN students s ON s.student_id = cv.student_id
           WHERE cv.complaint_id IN(${inPlaceholders})
             AND NOT EXISTS(
    SELECT 1
               FROM complaint_victim_details cvd
               WHERE cvd.complaint_id = cv.complaint_id
                 AND cvd.student_id = cv.student_id
  )
           ORDER BY victim_id`,
            [...complaintIds, ...complaintIds],
          ),
          allAsync(
            `SELECT cw.complaint_id, cw.witness_role, cw.student_id, cw.contact_info,
  COALESCE(NULLIF(TRIM(cw.department), ''), s.department) AS department,
    CASE
                    WHEN cw.witness_role = 'Students' AND s.student_id IS NOT NULL THEN s.full_name
                    ELSE cw.witness_name
                  END AS name,
  CASE
                    WHEN cw.witness_role = 'Students' AND s.student_id IS NOT NULL THEN s.student_number
                    ELSE ''
                  END AS student_number,
  CASE
                    WHEN cw.witness_role = 'Students' AND s.student_id IS NOT NULL THEN s.section
                    ELSE cw.contact_info
                  END AS contact
           FROM complaint_witnesses cw
           LEFT JOIN students s ON s.student_id = cw.student_id
           WHERE cw.complaint_id IN(${inPlaceholders})
           ORDER BY cw.witness_id`,
            complaintIds,
          ),
          allAsync(
            `SELECT v.complaint_id, v.violation_id, v.student_id,
  COALESCE(NULLIF(s.full_name, ''), v.full_name, '') AS name,
    COALESCE(s.gender, v.gender, '') AS gender,
      COALESCE(s.year_level, v.year_level, '') AS year_level,
        COALESCE(s.section, v.section, '') AS section,
          COALESCE(s.department, v.department, '') AS department,
            COALESCE(s.student_number, v.student_number, '') AS student_number,
              COALESCE(s.contactNo, v.contactNo, '') AS contact_number
           FROM violations v
           LEFT JOIN students s ON s.student_id = v.student_id
           WHERE v.complaint_id IN(${inPlaceholders})
           ORDER BY v.created_at DESC`,
            complaintIds,
          ),
          allAsync(
            `SELECT * FROM investigations WHERE complaint_id IN(${inPlaceholders}) ORDER BY investigation_id DESC`,
            complaintIds,
          ),
          allAsync(
            `SELECT complaint_id, evidence_id, file_name, mime_type, file_size, created_at
           FROM complaint_evidence
           WHERE complaint_id IN(${inPlaceholders})
           ORDER BY evidence_id`,
            complaintIds,
          ),
        ]);

        for (const { complaint_id, ...vic } of allVictims) {
          if (!victimsByComplaint.has(complaint_id)) victimsByComplaint.set(complaint_id, []);
          victimsByComplaint.get(complaint_id).push(vic);
        }
        for (const { complaint_id, ...wit } of allWitnesses) {
          if (!witnessesByComplaint.has(complaint_id)) witnessesByComplaint.set(complaint_id, []);
          witnessesByComplaint.get(complaint_id).push(wit);
        }
        for (const { complaint_id, ...resp } of allRespondents) {
          if (!respondentsByComplaint.has(complaint_id)) respondentsByComplaint.set(complaint_id, []);
          const list = respondentsByComplaint.get(complaint_id);
          if (list.length < 25) list.push(resp);
        }
        for (const inv of allInvestigations) {
          if (!latestInvestigationByComplaint.has(inv.complaint_id)) {
            latestInvestigationByComplaint.set(inv.complaint_id, inv);
          }
        }
        for (const { complaint_id, ...ev } of allEvidence) {
          if (!evidenceByComplaint.has(complaint_id)) evidenceByComplaint.set(complaint_id, []);
          evidenceByComplaint.get(complaint_id).push(ev);
        }
      }

      const normalized = complaints.map((complaint) => {
        const victims = victimsByComplaint.get(complaint.complaint_id) || [];
        const witnesses = witnessesByComplaint.get(complaint.complaint_id) || [];
        const respondents = respondentsByComplaint.get(complaint.complaint_id) || [];
        const storedRespondents = parseJsonArray(complaint.respondents);
        const respondentRows = respondents.length > 0 ? respondents : storedRespondents;
        const investigation = latestInvestigationByComplaint.get(complaint.complaint_id) || null;
        const evidenceFiles = evidenceByComplaint.get(complaint.complaint_id) || [];
        const fallbackStudent = complaint.student_id
          ? {
            full_name: complaint.student_full_name || complaint.complainant_name || "",
            student_number: complaint.student_student_number || complaint.complainant_student_number || "",
            gender: complaint.student_gender || complaint.complainant_gender || "",
            contactNo: complaint.student_contactNo || complaint.complainant_contact || "",
            year_level: complaint.student_year_level || complaint.complainant_year_level || "",
            section: complaint.student_section || complaint.complainant_section || "",
            department: complaint.student_department || complaint.complainant_department || "",
          }
          : null;

        const compVids = new Set();
        for (const id of vIdsByComplaint.get(Number(complaint.complaint_id)) || []) compVids.add(id);
        if (complaint.student_id) {
          for (const id of vIdsByStudentId.get(Number(complaint.student_id)) || []) compVids.add(id);
        }
        for (const rawNum of [complaint.student_student_number, complaint.complainant_student_number]) {
          const k = String(rawNum || "").trim().toLowerCase();
          if (k) for (const id of vIdsByStudentNum.get(k) || []) compVids.add(id);
        }
        const complaintRecord = {
          ...normalizeComplaintRecord(complaint),
          violations_count: compVids.size,
          complainant_name: complaint.complainant_name || fallbackStudent?.full_name || "",
          complainant_student_number: complaint.complainant_student_number || fallbackStudent?.student_number || "",
          complainant_gender: complaint.complainant_gender || fallbackStudent?.gender || "",
          complainant_contact: complaint.complainant_contact || fallbackStudent?.contactNo || "",
          complainant_year_level: complaint.complainant_year_level || fallbackStudent?.year_level || "",
          complainant_section: complaint.complainant_section || fallbackStudent?.section || "",
          complainant_department: complaint.complainant_department || fallbackStudent?.department || "",
        };

        return {
          ...complaintRecord,
          assigned_officer_details: complaint.assigned_officer_student_id
            ? {
              student_id: complaint.assigned_officer_student_id,
              officer_name: complaint.assigned_officer || "",
              student_number: complaint.assigned_officer_student_number || "",
              department: complaint.assigned_officer_department || "",
            }
            : null,
          case_reference_no: formatCaseReferenceNo(
            complaint.complaint_id,
            complaint.violation_type,
            complaintRecord.complaint_details,
          ),
          investigation_status: investigation?.current_status || "Pending",
          victims,
          respondents: respondentRows.length > 0
            ? respondentRows.map((r) => ({
              violation_id: r.violation_id || null,
              name: r.name,
              gender: r.gender || "",
              year_level: r.year_level || r.yearLevel || "",
              section: r.section || "",
              department: r.department || "",
              investigation_status: "Under Investigation",
              hearing_dates: [],
              student_id: r.student_id,
              student_number: /^RESPONDENT-/.test(r.student_number || r.studentNumber || "")
                ? ""
                : r.student_number || r.studentNumber || "",
              contact_number: r.contact_number || r.contactNo || "",
            }))
            : [],
          witnesses: witnesses.length > 0 ? witnesses : [],
          investigation: investigation ? decryptInvestigationRecord(investigation) : null,
          evidence_files: evidenceFiles,
        };
      });

      return normalized;
    });
  } catch (error) {
    console.error("/api/complaints failed:", error);
    res.status(500).json({ error: "Failed to load complaint records." });
  }
});

app.put("/api/complaints/:complaintId", async (req, res) => {
  try {
    const complaintId = Number(req.params.complaintId);
    if (!Number.isInteger(complaintId) || complaintId < 1) {
      return res.status(400).json({ error: "A valid complaint ID is required." });
    }
    if (req.auth?.accountType === "sub_admin") {
      const complaint = await getAsync(
        `SELECT COALESCE(s.department, c.complainant_department) AS department
         FROM complaints c LEFT JOIN students s ON s.student_id = c.student_id
         WHERE c.complaint_id = ? `,
        [complaintId],
      );
      if (!complaint) return res.status(404).json({ error: "Complaint record not found." });
      if (departmentGroup(complaint.department) !== departmentGroup(req.auth.department)) {
        return res.status(403).json({ error: "You can only modify complaints in your assigned department." });
      }
    }

    const fields = [
      "complainant_name",
      "complainant_contact",
      "complainant_email",
      "relationship",
      "violation_type",
      "complaint_details",
      "date_of_incident",
      "incident_time",
      "incident_location",
      "additional_remarks",
    ];
    const updates = fields.filter((field) => Object.hasOwn(req.body || {}, field));
    if (!updates.length) {
      return res.status(400).json({ error: "At least one complaint field must be provided." });
    }
    for (const field of updates) {
      if (typeof req.body[field] !== "string") {
        return res.status(400).json({ error: `${field} must be a string.` });
      }
      if (["complainant_name", "violation_type", "complaint_details", "date_of_incident"].includes(field) && !req.body[field].trim()) {
        return res.status(400).json({ error: `${field} cannot be empty.` });
      }
    }

    const result = await runAsync(
      `UPDATE complaints SET ${updates.map((field) => `${field} = ?`).join(", ")} WHERE complaint_id = ? `,
      [
        ...updates.map((field) =>
          field === "complaint_details" || field === "additional_remarks"
            ? encryptVaultText(req.body[field])
            : req.body[field],
        ),
        complaintId,
      ],
    );
    if (!result.changes) return res.status(404).json({ error: "Complaint record not found." });

    if (updates.includes("violation_type") || updates.includes("complaint_details")) {
      const complaintFields = await getAsync(
        "SELECT violation_type, complaint_details FROM complaints WHERE complaint_id = ?",
        [complaintId],
      );
      await runAsync(
        `UPDATE violations
         SET violation_type = ?, specific_violation = ?
  WHERE complaint_id = ? `,
        [
          complaintFields.violation_type,
          buildComplaintSpecificViolation(decryptVaultText(complaintFields.complaint_details)),
          complaintId,
        ],
      );
    }

    const saved = await getAsync(
      `SELECT c.*, s_officer.full_name AS assigned_officer,
  s_officer.student_number AS assigned_officer_student_number,
    s_officer.department AS assigned_officer_department
       FROM complaints c
       LEFT JOIN students s_officer ON s_officer.student_id = c.assigned_officer_student_id
       WHERE c.complaint_id = ? `,
      [complaintId],
    );
    await insertActivityLog(
      getActor(req),
      "edit",
      `Complaint #${complaintId} `,
      `Updated complaint record(${updates.join(", ")}) — ${saved?.complainant_name || ""} `,
    );
    res.json(normalizeComplaintRecord(saved));
  } catch (error) {
    console.error("/api/complaints/:complaintId PUT failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to update complaint record." });
  }
});

app.get("/api/notifications/incidents", async (req, res) => {
  try {
    const scope = resolveNotificationDepartmentScope(req);
    if (scope.error) {
      return res.status(scope.status || 403).json({ error: scope.error });
    }
    const { isSubAdmin, normalizedDepartment, departmentFilterValues } = scope;
    return await sendCachedOrComputeJson(
      "notifications_incidents",
      req,
      res,
      async () => {
        const activeSchoolYear = await getActiveSchoolYearSetting();
        const activeYearCtx = {
          activeSchoolYear,
          selectedSchoolYear: activeSchoolYear,
          isAllYears: false,
          isArchivedView: false,
        };

        const unreadParams = [];
        const unreadSyClause = buildSchoolYearClause("c", activeYearCtx, unreadParams);
        const unreadDeptClause = departmentFilterValues.length
          ? ` AND ${buildIncidentNotificationDepartmentPredicate(departmentFilterValues, unreadParams, "c", "s")}`
          : "";
        const unreadRow = await getAsync(
          `SELECT COUNT(*) AS count
       FROM complaints c
       LEFT JOIN students s ON s.student_id = c.student_id
       WHERE ${unreadSyClause} AND (c.is_reviewed IS NULL OR c.is_reviewed = 0)${unreadDeptClause}`,
          unreadParams,
        );

        const isSummaryOnly = req.query.summary === "1" || req.query.summary === "true";
        const infractionDeptExpr =
          "LOWER(TRIM(COALESCE(NULLIF(TRIM(s_id.department), ''), NULLIF(TRIM(s_num.department), ''), NULLIF(TRIM(v.department), ''), '')))";
        const infractionDepartmentWhere = departmentFilterValues.length
          ? `WHERE ${infractionDeptExpr} IN (${departmentFilterValues.map(() => "?").join(", ")})`
          : "";
        const discStudentIdExpr = "COALESCE(s_id.student_id, s_num.student_id, v.student_id)";
        const discStudentNumExpr = "COALESCE(s_id.student_number, s_num.student_number, v.student_number, '')";
        const discStudentNameExpr = "COALESCE(s_id.full_name, s_num.full_name, v.full_name, '')";
        const discStudentKeyExpr = `CASE
      WHEN ${discStudentIdExpr} IS NOT NULL THEN 'id:' || CAST(${discStudentIdExpr} AS TEXT)
      WHEN NULLIF(TRIM(${discStudentNumExpr}), '') IS NOT NULL THEN 'num:' || LOWER(TRIM(${discStudentNumExpr}))
      ELSE 'name:' || LOWER(TRIM(${discStudentNameExpr}))
    END`;

        if (isSummaryOnly) {
          const summaryVParams = [...departmentFilterValues];
          const summaryVSyClause = buildSchoolYearClause("v", activeYearCtx, summaryVParams);
          const unreadDisciplinarySummary = await allAsync(
            `SELECT
           CASE
             WHEN a.acknowledged_infraction_count >= COUNT(v.violation_id) THEN 1
             ELSE 0
           END AS is_acknowledged
         FROM violations v
         ${buildIndexedStudentJoinSql("v", "s_id", "s_num", true)}
         LEFT JOIN student_infraction_acknowledgments a ON a.student_identifier = (${discStudentKeyExpr})
         ${infractionDepartmentWhere ? infractionDepartmentWhere + " AND" : "WHERE"} ${summaryVSyClause} AND ${buildActiveUnresolvedViolationClause("v")}
         GROUP BY (${discStudentKeyExpr})
         HAVING COUNT(v.violation_id) >= 3`,
            summaryVParams,
          );
          const unreadDisciplinaryCount = unreadDisciplinarySummary.filter((r) => !r.is_acknowledged).length;
          const unreadIncidentsCount = unreadRow?.count || 0;
          return {
            summary: true,
            active_school_year: activeSchoolYear,
            department: normalizedDepartment || "All Departments",
            unread_count: unreadIncidentsCount + unreadDisciplinaryCount,
            unread_incidents_count: unreadIncidentsCount,
            unread_disciplinary_alerts_count: unreadDisciplinaryCount,
          };
        }

        const incidentsParams = [];
        const incidentsSyClause = buildSchoolYearClause("c", activeYearCtx, incidentsParams);
        const incidentsDeptClause = departmentFilterValues.length
          ? ` AND ${buildIncidentNotificationDepartmentPredicate(departmentFilterValues, incidentsParams, "c", "s")}`
          : "";
        const incidents = await allAsync(
          `SELECT c.complaint_id, c.student_id, c.complainant_name, c.complainant_gender,
              c.complainant_student_number, c.relationship, c.complainant_role,
              c.complainant_contact, c.complainant_email, c.complainant_year_level,
              c.complainant_section, c.complainant_department,
              c.violation_type, c.complaint_details, c.date_of_incident,
              c.incident_time, c.incident_location, c.additional_remarks,
              c.encoded_by, c.date_filed,
              COALESCE(c.is_reviewed, 0) AS is_reviewed,
              c.reviewed_at, c.reviewed_by,
              s.department AS student_department,
              s.full_name AS student_full_name,
              (
                SELECT COUNT(*) FROM complaint_evidence e WHERE e.complaint_id = c.complaint_id
              ) AS evidence_count
       FROM complaints c
       LEFT JOIN students s ON s.student_id = c.student_id
       WHERE ${incidentsSyClause}${incidentsDeptClause}
       ORDER BY datetime(c.date_filed) DESC
       LIMIT 50`,
          incidentsParams
        );

        const incidentComplaintIds = [
          ...new Set(incidents.map((item) => item.complaint_id).filter(Boolean)),
        ];
        const evidenceByComplaint = new Map();
        const respondentsByComplaint = new Map();
        const victimsByComplaint = new Map();
        const witnessesByComplaint = new Map();
        const latestInvestigationByComplaint = new Map();

        if (incidentComplaintIds.length > 0) {
          const inPlaceholders = incidentComplaintIds.map(() => "?").join(", ");
          const [
            allEvidence,
            allRespondents,
            allVictims,
            allWitnesses,
            allInvestigations,
          ] = await Promise.all([
            allAsync(
              `SELECT complaint_id, evidence_id, file_name, mime_type, file_size, created_at
           FROM complaint_evidence
           WHERE complaint_id IN (${inPlaceholders})
           ORDER BY evidence_id`,
              incidentComplaintIds,
            ),
            allAsync(
              `SELECT v.complaint_id, v.violation_id, v.student_id,
                  COALESCE(NULLIF(s_id.full_name, ''), NULLIF(s_num.full_name, ''), v.full_name, '') AS name,
                  COALESCE(NULLIF(TRIM(s_id.department), ''), NULLIF(TRIM(s_num.department), ''), NULLIF(TRIM(v.department), ''), '') AS department,
                  COALESCE(s_id.section, s_num.section, v.section, '') AS section,
                  COALESCE(s_id.student_number, s_num.student_number, v.student_number, '') AS student_number
           FROM violations v
           ${buildIndexedStudentJoinSql("v", "s_id", "s_num", true)}
           WHERE v.complaint_id IN (${inPlaceholders})
           ORDER BY v.created_at DESC`,
              incidentComplaintIds,
            ),
            allAsync(
              `SELECT complaint_id, full_name AS name, student_number, department, section
           FROM complaint_victim_details
           WHERE complaint_id IN (${inPlaceholders})
           ORDER BY victim_detail_id`,
              incidentComplaintIds,
            ),
            allAsync(
              `SELECT complaint_id, witness_name AS name, witness_role, department, contact_info
           FROM complaint_witnesses
           WHERE complaint_id IN (${inPlaceholders})
           ORDER BY witness_id`,
              incidentComplaintIds,
            ),
            allAsync(
              `SELECT complaint_id, current_status, investigation_id
           FROM investigations
           WHERE complaint_id IN (${inPlaceholders})
           ORDER BY investigation_id DESC`,
              incidentComplaintIds,
            ),
          ]);

          for (const { complaint_id, ...ev } of allEvidence) {
            if (!evidenceByComplaint.has(complaint_id)) evidenceByComplaint.set(complaint_id, []);
            evidenceByComplaint.get(complaint_id).push(ev);
          }
          for (const { complaint_id, ...resp } of allRespondents) {
            if (!respondentsByComplaint.has(complaint_id)) respondentsByComplaint.set(complaint_id, []);
            respondentsByComplaint.get(complaint_id).push(resp);
          }
          for (const { complaint_id, ...vic } of allVictims) {
            if (!victimsByComplaint.has(complaint_id)) victimsByComplaint.set(complaint_id, []);
            victimsByComplaint.get(complaint_id).push(vic);
          }
          for (const { complaint_id, ...wit } of allWitnesses) {
            if (!witnessesByComplaint.has(complaint_id)) witnessesByComplaint.set(complaint_id, []);
            witnessesByComplaint.get(complaint_id).push(wit);
          }
          for (const inv of allInvestigations) {
            if (!latestInvestigationByComplaint.has(inv.complaint_id)) {
              latestInvestigationByComplaint.set(inv.complaint_id, inv);
            }
          }
        }

        const detailedIncidents = incidents.map((item) => {
          const evidenceFiles = evidenceByComplaint.get(item.complaint_id) || [];
          const allComplaintRespondents = respondentsByComplaint.get(item.complaint_id) || [];
          const allComplaintVictims = victimsByComplaint.get(item.complaint_id) || [];
          const allComplaintWitnesses = witnessesByComplaint.get(item.complaint_id) || [];
          const investigation = latestInvestigationByComplaint.get(item.complaint_id);

          const scopedRespondents = normalizedDepartment
            ? allComplaintRespondents.filter((r) => departmentGroup(r.department) === departmentGroup(normalizedDepartment))
            : allComplaintRespondents;
          const respondents = isSubAdmin && scopedRespondents.length > 0 ? scopedRespondents : allComplaintRespondents;
          const victims = isSubAdmin && normalizedDepartment
            ? allComplaintVictims.filter((v) => !v.department || departmentGroup(v.department) === departmentGroup(normalizedDepartment))
            : allComplaintVictims;
          const witnesses = isSubAdmin && normalizedDepartment
            ? allComplaintWitnesses.filter((w) => !w.department || departmentGroup(w.department) === departmentGroup(normalizedDepartment))
            : allComplaintWitnesses;

          const respondentDept = respondents.find((r) => String(r.department || "").trim())?.department || "";
          const victimDept = victims.find((v) => String(v.department || "").trim())?.department || "";
          const rawDept =
            respondentDept ||
            victimDept ||
            item.complainant_department ||
            item.student_department ||
            "General";
          const dept = normalizedDepartment || normalizeDepartmentValue(rawDept) || rawDept;
          const decryptedDetails = decryptVaultText(item.complaint_details);
          const decryptedRemarks = decryptVaultText(item.additional_remarks);
          return {
            ...item,
            complaint_details: decryptedDetails,
            additional_remarks: decryptedRemarks,
            department: dept,
            case_reference_no: formatCaseReferenceNo(
              item.complaint_id,
              item.violation_type,
              decryptedDetails,
            ),
            investigation_status: investigation?.current_status || "Pending",
            evidence_files: evidenceFiles,
            respondents,
            victims,
            witnesses,
          };
        });

        const discParams = [...departmentFilterValues];
        const discSyClause = buildSchoolYearClause("v", activeYearCtx, discParams);
        const rawDisciplinaryRows = await allAsync(
          `SELECT 
        ${discStudentIdExpr} AS student_id,
        ${discStudentNumExpr} AS student_number,
        ${discStudentNameExpr} AS student_name,
        COALESCE(NULLIF(TRIM(s_id.department), ''), NULLIF(TRIM(s_num.department), ''), NULLIF(TRIM(v.department), ''), '') AS department,
        COALESCE(s_id.year_level, s_num.year_level, v.year_level) AS year_level,
        COALESCE(s_id.section, s_num.section, v.section) AS section,
        COALESCE(s_id.gender, s_num.gender, v.gender) AS gender,
        COALESCE(s_id.contactNo, s_num.contactNo, v.contactNo) AS contact_no,
        COUNT(v.violation_id) AS infraction_count,
        MAX(v.date_of_incident) AS latest_incident_date,
        MAX(v.created_at) AS latest_created_at,
        COALESCE(a.acknowledged_infraction_count, 0) AS acknowledged_infraction_count,
        a.acknowledged_at,
        a.acknowledged_by,
        CASE 
          WHEN a.acknowledged_infraction_count >= COUNT(v.violation_id) THEN 1
          ELSE 0
        END AS is_acknowledged,
        (${discStudentKeyExpr}) AS student_identifier
      FROM violations v
      ${buildIndexedStudentJoinSql("v", "s_id", "s_num", true)}
      LEFT JOIN student_infraction_acknowledgments a ON a.student_identifier = (${discStudentKeyExpr})
      ${infractionDepartmentWhere ? infractionDepartmentWhere + " AND" : "WHERE"} ${discSyClause} AND ${buildActiveUnresolvedViolationClause("v")}
      GROUP BY (${discStudentKeyExpr})
      HAVING COUNT(v.violation_id) >= 3
      ORDER BY is_acknowledged ASC, infraction_count DESC, datetime(MAX(v.created_at)) DESC`,
          discParams
        );

        const detailedDisciplinaryAlerts = await Promise.all(rawDisciplinaryRows.map(async (row) => {
          const svParams = [];
          let identityClause = "";
          if (row.student_id != null) {
            identityClause = "v.student_id = ?";
            svParams.push(row.student_id);
          } else if (row.student_number && String(row.student_number).trim()) {
            identityClause = "v.student_id IS NULL AND LOWER(TRIM(COALESCE(v.student_number, ''))) = LOWER(TRIM(?))";
            svParams.push(String(row.student_number).trim());
          } else {
            identityClause =
              "v.student_id IS NULL AND NULLIF(TRIM(COALESCE(v.student_number, '')), '') IS NULL AND LOWER(TRIM(COALESCE(v.full_name, ''))) = LOWER(TRIM(?))";
            svParams.push(String(row.student_name || "").trim());
          }
          const svSyClause = buildSchoolYearClause("v", activeYearCtx, svParams);
          let svDeptClause = "";
          if (departmentFilterValues.length > 0) {
            svDeptClause = ` AND (NULLIF(TRIM(COALESCE(v.department, '')), '') IS NULL OR LOWER(TRIM(v.department)) IN (${departmentFilterValues.map(() => "?").join(", ")}))`;
            svParams.push(...departmentFilterValues);
          }
          const studentViolations = await allAsync(
            `SELECT v.violation_id, v.violation_type, v.specific_violation, v.sanction, v.status,
                v.date_of_incident, v.created_at
         FROM violations v
         WHERE (${identityClause})
           AND ${svSyClause}
           AND ${buildActiveUnresolvedViolationClause("v")}${svDeptClause}
         ORDER BY datetime(v.date_of_incident) DESC, v.violation_id DESC`,
            svParams
          );

          return {
            ...row,
            department: normalizedDepartment || normalizeDepartmentValue(row.department) || row.department || "General",
            violations: studentViolations,
          };
        }));

        const unreadDisciplinaryCount = detailedDisciplinaryAlerts.filter((a) => !a.is_acknowledged).length;
        const unreadIncidentsCount = unreadRow?.count || 0;

        return {
          active_school_year: activeSchoolYear,
          department: normalizedDepartment || "All Departments",
          unread_count: unreadIncidentsCount + unreadDisciplinaryCount,
          unread_incidents_count: unreadIncidentsCount,
          unread_disciplinary_alerts_count: unreadDisciplinaryCount,
          total_count: incidents.length + detailedDisciplinaryAlerts.length,
          incidents: detailedIncidents,
          disciplinary_alerts: detailedDisciplinaryAlerts,
        };
      },
      ["complaints", "violations", "students", "analytics"],
    );
  } catch (error) {
    console.error("/api/notifications/incidents failed:", error);
    res.status(500).json({ error: "Failed to load incident notifications." });
  }
});

app.get("/api/notifications/sidebar-summary", async (req, res) => {
  try {
    const scope = resolveNotificationDepartmentScope(req);
    if (scope.error) {
      return res.status(scope.status || 403).json({ error: scope.error });
    }
    return await sendCachedOrComputeJson("sidebar_summary", req, res, async () => {
      const { normalizedDepartment, departmentFilterValues } = scope;
      const activeSchoolYear = await getActiveSchoolYearSetting();
      const activeYearCtx = {
        activeSchoolYear,
        selectedSchoolYear: activeSchoolYear,
        isAllYears: false,
        isArchivedView: false,
      };
      const deptOrder = [
        { department: "Elementary", short: "EL" },
        { department: "Junior High School", short: "JH" },
        { department: "Senior High School", short: "SH" },
        { department: "College", short: "CO" },
      ];
      const syParams = [];
      const syClause = buildSchoolYearClause("v", activeYearCtx, syParams);
      const deptClause = departmentFilterValues.length
        ? ` AND LOWER(TRIM(COALESCE(NULLIF(TRIM(v.department), ''), st_id.department, st_num.department, ''))) IN (${departmentFilterValues.map(() => "?").join(", ")})`
        : "";

      const rows = await allAsync(
        `SELECT
           v.violation_id,
           v.complaint_id,
           v.student_id,
           COALESCE(NULLIF(TRIM(st_id.student_number), ''), NULLIF(TRIM(st_num.student_number), ''), v.student_number, '') AS student_number,
           COALESCE(NULLIF(TRIM(st_id.full_name), ''), NULLIF(TRIM(st_num.full_name), ''), v.full_name, '') AS full_name,
           COALESCE(NULLIF(TRIM(st_id.department), ''), NULLIF(TRIM(st_num.department), ''), v.department, '') AS student_or_v_dept,
           COALESCE(NULLIF(TRIM(v.department), ''), st_id.department, st_num.department, '') AS raw_v_dept,
           c.complainant_department AS complainant_department,
           v.violation_type,
           v.specific_violation,
           v.date_of_incident,
           v.created_at,
           v.status,
           v.date_resolved,
           inv.investigation_id AS investigation_id,
           inv.current_status AS investigation_status,
           inv.date_resolved AS investigation_date_resolved
         FROM violations v
         LEFT JOIN students st_id ON st_id.student_id = v.student_id
         LEFT JOIN students st_num ON st_id.student_id IS NULL
           AND NULLIF(TRIM(COALESCE(v.student_number, '')), '') IS NOT NULL
           AND LOWER(TRIM(st_num.student_number)) = LOWER(TRIM(v.student_number))
         LEFT JOIN complaints c ON c.complaint_id = v.complaint_id
         LEFT JOIN (
           SELECT complaint_id, MAX(investigation_id) AS max_inv_id
           FROM investigations
           WHERE complaint_id IS NOT NULL
           GROUP BY complaint_id
         ) inv_idx ON inv_idx.complaint_id = v.complaint_id
         LEFT JOIN investigations inv ON inv.investigation_id = inv_idx.max_inv_id
         WHERE ${syClause}${deptClause}`,
        [...syParams, ...departmentFilterValues],
      );

      const isClosedRow = (r) => {
        const eff = String(r.investigation_status || r.status || "").trim().toLowerCase();
        if (eff.includes("resolve") || eff.includes("close") || eff.includes("complete") || eff.includes("dismiss")) {
          return true;
        }
        return Boolean((r.date_resolved && String(r.date_resolved).trim()) || (r.investigation_date_resolved && String(r.investigation_date_resolved).trim()));
      };

      const seenViolationKeys = new Set();
      const vByDeptCounts = new Map();
      const iByDeptCounts = new Map();
      let vTotalCount = 0;
      let iTotalCount = 0;

      for (const row of rows) {
        if (isClosedRow(row)) continue;

        const studentNum = String(row.student_number || "").trim();
        const fullName = String(row.full_name || "").trim();
        const normStudent = (studentNum.toLowerCase() || fullName.replace(/\s+/g, " ").toLowerCase());
        const resolvedDept = normalizeDepartmentValue(row.student_or_v_dept) || normalizedDepartment || "";
        const violationText = [row.violation_type, row.specific_violation]
          .filter(Boolean)
          .map(String)
          .join(" - ")
          .trim()
          .replace(/\s+/g, " ")
          .toLowerCase();
        const dateStr = String(row.date_of_incident || row.created_at || "").trim().slice(0, 10);

        if (resolvedDept && (!normalizedDepartment || resolvedDept === normalizedDepartment)) {
          const dedupeKey = `${normStudent}|${resolvedDept.toLowerCase()}|${violationText}|${dateStr}`;
          if (!seenViolationKeys.has(dedupeKey)) {
            seenViolationKeys.add(dedupeKey);
            vTotalCount += 1;
            vByDeptCounts.set(resolvedDept, (vByDeptCounts.get(resolvedDept) ?? 0) + 1);
          }
        }

        const complaintId = Number(row.complaint_id);
        if (Number.isInteger(complaintId) && complaintId >= 1 && !row.investigation_id) {
          const invDept =
            normalizeDepartmentValue(row.raw_v_dept || row.student_or_v_dept || row.complainant_department) ||
            normalizedDepartment ||
            "";
          if (invDept && (!normalizedDepartment || invDept === normalizedDepartment)) {
            iTotalCount += 1;
            iByDeptCounts.set(invDept, (iByDeptCounts.get(invDept) ?? 0) + 1);
          }
        }
      }

      const buildByDept = (countsMap) =>
        deptOrder
          .filter(({ department }) => !normalizedDepartment || department === normalizedDepartment)
          .map(({ department, short }) => ({
            department,
            short,
            count: countsMap.get(department) ?? 0,
          }))
          .filter((item) => item.count > 0);

      const combinedByDept = deptOrder
        .filter(({ department }) => !normalizedDepartment || department === normalizedDepartment)
        .map(({ department, short }) => {
          const violationsCount = vByDeptCounts.get(department) ?? 0;
          const investigationsCount = iByDeptCounts.get(department) ?? 0;
          return {
            department,
            short,
            violationsCount,
            investigationsCount,
            totalCount: violationsCount + investigationsCount,
          };
        });

      return {
        violations: {
          total: vTotalCount,
          byDept: buildByDept(vByDeptCounts),
        },
        investigations: {
          total: iTotalCount,
          byDept: buildByDept(iByDeptCounts),
        },
        combinedByDept,
      };
    });
  } catch (error) {
    console.error("/api/notifications/sidebar-summary failed:", error);
    res.status(500).json({ error: "Failed to load sidebar notification summary." });
  }
});

app.post("/api/notifications/incidents/:complaintId/review", async (req, res) => {
  try {
    const complaintId = Number.parseInt(req.params.complaintId, 10);
    if (!Number.isInteger(complaintId) || complaintId < 1) {
      return res.status(400).json({ error: "Invalid complaint ID." });
    }

    const complaint = await getAsync(
      `SELECT c.complaint_id, c.complainant_name, COALESCE(s.department, c.complainant_department) AS department, c.is_reviewed
       FROM complaints c
       LEFT JOIN students s ON s.student_id = c.student_id
       WHERE c.complaint_id = ?`,
      [complaintId]
    );

    if (!complaint) {
      return res.status(404).json({ error: "Complaint not found." });
    }

    if (req.auth?.accountType === "sub_admin") {
      const scope = resolveNotificationDepartmentScope(req);
      if (scope.error) {
        return res.status(scope.status || 403).json({ error: scope.error });
      }
      const matchParams = [complaintId];
      const matchClause = buildIncidentNotificationDepartmentPredicate(
        scope.departmentFilterValues,
        matchParams,
        "c",
        "s",
      );
      const accessible = await getAsync(
        `SELECT 1 AS allowed
         FROM complaints c
         LEFT JOIN students s ON s.student_id = c.student_id
         WHERE c.complaint_id = ? AND ${matchClause}
         LIMIT 1`,
        matchParams,
      );
      if (!accessible) {
        return res.status(403).json({ error: "You can only review incident reports in your assigned department." });
      }
    }

    const nextReviewed = req.body?.is_reviewed !== undefined ? (req.body.is_reviewed ? 1 : 0) : 1;
    const reviewedAt = nextReviewed ? new Date().toISOString() : null;
    const reviewedBy = nextReviewed ? (req.auth.username || "Staff") : null;

    await runAsync(
      `UPDATE complaints SET is_reviewed = ?, reviewed_at = ?, reviewed_by = ? WHERE complaint_id = ?`,
      [nextReviewed, reviewedAt, reviewedBy, complaintId]
    );

    let activityActor = null;
    if (req.auth.accountType === "admin") {
      const admin = await getAsync("SELECT id FROM admin WHERE username = ?", [req.auth.username]);
      if (admin) activityActor = { adminId: admin.id };
    } else if (req.auth.accountType === "sub_admin") {
      const sub = await getAsync("SELECT id FROM sub_admin WHERE username = ?", [req.auth.username]);
      if (sub) activityActor = { subAdminId: sub.id };
    }

    await insertActivityLog(
      activityActor,
      "update",
      `Incident Report #${complaintId}`,
      nextReviewed
        ? `Reviewed incident report #${complaintId} (${complaint.complainant_name})`
        : `Marked incident report #${complaintId} as pending review`
    );

    res.json({
      success: true,
      complaint_id: complaintId,
      is_reviewed: nextReviewed,
      reviewed_at: reviewedAt,
      reviewed_by: reviewedBy,
    });
  } catch (error) {
    console.error("/api/notifications/incidents/:complaintId/review failed:", error);
    res.status(500).json({ error: "Failed to update review status." });
  }
});

app.post("/api/notifications/incidents/mark-all-read", async (req, res) => {
  try {
    const scope = resolveNotificationDepartmentScope(req);
    if (scope.error) {
      return res.status(scope.status || 403).json({ error: scope.error });
    }
    const { normalizedDepartment, departmentFilterValues } = scope;
    const activeSchoolYear = await getActiveSchoolYearSetting();
    const activeYearCtx = {
      activeSchoolYear,
      selectedSchoolYear: activeSchoolYear,
      isAllYears: false,
      isArchivedView: false,
    };

    const reviewedAt = new Date().toISOString();
    const reviewedBy = req.auth.username || "Staff";

    const markParams = [reviewedAt, reviewedBy];
    const markSyClause = buildSchoolYearClause("complaints", activeYearCtx, markParams);
    let departmentSubqueryClause = "";
    if (departmentFilterValues.length) {
      const deptClause = buildIncidentNotificationDepartmentPredicate(
        departmentFilterValues,
        markParams,
        "c_sub",
        "s_sub",
      );
      departmentSubqueryClause = ` AND EXISTS (
        SELECT 1 FROM complaints c_sub
        LEFT JOIN students s_sub ON s_sub.student_id = c_sub.student_id
        WHERE c_sub.complaint_id = complaints.complaint_id AND ${deptClause}
      )`;
    }
    const markResult = await runAsync(
      `UPDATE complaints
       SET is_reviewed = 1, reviewed_at = ?, reviewed_by = ?
       WHERE ${markSyClause} AND (is_reviewed IS NULL OR is_reviewed = 0)${departmentSubqueryClause}`,
      markParams
    );

    await insertActivityLog(
      getActor(req),
      "edit",
      `Incident Notifications(${normalizedDepartment || "All Departments"})`,
      `Marked ${markResult?.changes || 0} incident complaint notification(s) as reviewed`,
    );

    res.json({ success: true, reviewed_at: reviewedAt, reviewed_by: reviewedBy });
  } catch (error) {
    console.error("/api/notifications/incidents/mark-all-read failed:", error);
    res.status(500).json({ error: "Failed to mark all as reviewed." });
  }
});

app.post("/api/notifications/disciplinary-alerts/:studentIdentifier/acknowledge", async (req, res) => {
  try {
    const { studentIdentifier } = req.params;
    if (!studentIdentifier || typeof studentIdentifier !== "string") {
      return res.status(400).json({ error: "Invalid student identifier." });
    }

    const isAcknowledged = req.body?.is_acknowledged !== false && req.body?.is_acknowledged !== 0;

    let studentDept = null;
    let currentCount = 0;

    if (studentIdentifier.startsWith("id:")) {
      const studentId = Number.parseInt(studentIdentifier.slice(3), 10);
      if (Number.isInteger(studentId) && studentId > 0) {
        const sRow = await getAsync("SELECT department FROM students WHERE student_id = ?", [studentId]);
        studentDept = sRow?.department;
        const vCount = await getAsync(
          `SELECT COUNT(*) AS count, department FROM violations WHERE student_id = ? AND ${buildActiveUnresolvedViolationClause("violations")}`,
          [studentId]
        );
        currentCount = vCount?.count || 0;
        if (!studentDept) studentDept = vCount?.department;
      }
    } else if (studentIdentifier.startsWith("num:")) {
      const num = studentIdentifier.slice(4).trim();
      const sRow = await getAsync(
        "SELECT department FROM students WHERE LOWER(TRIM(COALESCE(student_number, ''))) = LOWER(TRIM(?)) LIMIT 1",
        [num],
      );
      studentDept = sRow?.department;
      const vCount = await getAsync(
        `SELECT COUNT(*) AS count, department FROM violations WHERE LOWER(TRIM(COALESCE(student_number, ''))) = LOWER(TRIM(?)) AND ${buildActiveUnresolvedViolationClause("violations")}`,
        [num]
      );
      currentCount = vCount?.count || 0;
      if (!studentDept) studentDept = vCount?.department;
    } else {
      const name = studentIdentifier.replace(/^name:/, "").trim();
      const vCount = await getAsync(
        `SELECT COUNT(*) AS count, department FROM violations WHERE LOWER(TRIM(COALESCE(full_name, ''))) = LOWER(TRIM(?)) AND ${buildActiveUnresolvedViolationClause("violations")}`,
        [name]
      );
      currentCount = vCount?.count || 0;
      studentDept = vCount?.department;
    }

    if (req.auth?.accountType === "sub_admin") {
      const authDept = normalizeDepartmentValue(req.auth.department);
      if (!authDept || !studentDept || departmentGroup(studentDept) !== departmentGroup(authDept)) {
        return res.status(403).json({ error: "You can only acknowledge disciplinary alerts for students in your assigned department." });
      }
    }

    const ackCount = isAcknowledged ? Math.max(currentCount, 3) : 0;
    const ackAt = isAcknowledged ? new Date().toISOString() : null;
    const ackBy = isAcknowledged ? (req.auth?.username || "Staff") : null;

    await runAsync(
      `INSERT INTO student_infraction_acknowledgments(student_identifier, acknowledged_infraction_count, acknowledged_at, acknowledged_by)
VALUES(?, ?, ?, ?)
       ON CONFLICT(student_identifier) DO UPDATE SET
acknowledged_infraction_count = excluded.acknowledged_infraction_count,
  acknowledged_at = excluded.acknowledged_at,
  acknowledged_by = excluded.acknowledged_by`,
      [studentIdentifier, ackCount, ackAt, ackBy]
    );

    let activityActor = null;
    if (req.auth?.accountType === "admin") {
      const admin = await getAsync("SELECT id FROM admin WHERE username = ?", [req.auth.username]);
      if (admin) activityActor = { adminId: admin.id };
    } else if (req.auth?.accountType === "sub_admin") {
      const sub = await getAsync("SELECT id FROM sub_admin WHERE username = ?", [req.auth.username]);
      if (sub) activityActor = { subAdminId: sub.id };
    }

    await insertActivityLog(
      activityActor,
      isAcknowledged ? "acknowledge" : "unacknowledge",
      `Disciplinary Alert: ${studentIdentifier} `,
      `${isAcknowledged ? "Acknowledged" : "Reverted acknowledgment of"} 3 + infractions alert for ${studentIdentifier}`
    );

    res.json({
      success: true,
      student_identifier: studentIdentifier,
      is_acknowledged: isAcknowledged ? 1 : 0,
      acknowledged_infraction_count: ackCount,
      acknowledged_at: ackAt,
      acknowledged_by: ackBy,
    });
  } catch (error) {
    console.error("/api/notifications/disciplinary-alerts/:studentIdentifier/acknowledge failed:", error);
    res.status(500).json({ error: "Failed to update disciplinary alert acknowledgment status." });
  }
});

app.post("/api/notifications/disciplinary-alerts/mark-all-read", async (req, res) => {
  try {
    const scope = resolveNotificationDepartmentScope(req);
    if (scope.error) {
      return res.status(scope.status || 403).json({ error: scope.error });
    }
    const { normalizedDepartment, departmentFilterValues } = scope;
    const activeSchoolYear = await getActiveSchoolYearSetting();
    const activeYearCtx = {
      activeSchoolYear,
      selectedSchoolYear: activeSchoolYear,
      isAllYears: false,
      isArchivedView: false,
    };

    const infractionDeptExpr = "LOWER(TRIM(COALESCE(NULLIF(TRIM(s.department), ''), NULLIF(TRIM(v.department), ''), '')))";
    const infractionDepartmentWhere = departmentFilterValues.length
      ? `WHERE ${infractionDeptExpr} IN(${departmentFilterValues.map(() => "?").join(", ")})`
      : "";
    const discMarkParams = [...departmentFilterValues];
    const discMarkSyClause = buildSchoolYearClause("v", activeYearCtx, discMarkParams);

    const rows = await allAsync(
      `SELECT
        COUNT(v.violation_id) AS infraction_count,
        CASE
          WHEN COALESCE(s.student_id, v.student_id) IS NOT NULL THEN 'id:' || COALESCE(s.student_id, v.student_id)
          WHEN NULLIF(TRIM(COALESCE(s.student_number, v.student_number, '')), '') IS NOT NULL THEN 'num:' || LOWER(TRIM(COALESCE(s.student_number, v.student_number)))
          ELSE 'name:' || LOWER(TRIM(COALESCE(s.full_name, v.full_name, '')))
        END AS student_identifier
      FROM violations v
      LEFT JOIN students s ON (
        (v.student_id IS NOT NULL AND s.student_id = v.student_id)
        OR (
          v.student_id IS NULL
          AND NULLIF(TRIM(COALESCE(v.student_number, '')), '') IS NOT NULL
          AND LOWER(TRIM(COALESCE(s.student_number, ''))) = LOWER(TRIM(v.student_number))
        )
      )
      ${infractionDepartmentWhere ? infractionDepartmentWhere + " AND" : "WHERE"} ${discMarkSyClause} AND ${buildActiveUnresolvedViolationClause("v")}
      GROUP BY (
        CASE
          WHEN COALESCE(s.student_id, v.student_id) IS NOT NULL THEN 'id:' || CAST(COALESCE(s.student_id, v.student_id) AS TEXT)
          WHEN NULLIF(TRIM(COALESCE(s.student_number, v.student_number, '')), '') IS NOT NULL THEN 'num:' || LOWER(TRIM(COALESCE(s.student_number, v.student_number)))
          ELSE 'name:' || LOWER(TRIM(COALESCE(s.full_name, v.full_name, '')))
        END
      )
      HAVING COUNT(v.violation_id) >= 3`,
      discMarkParams
    );

    const reviewedAt = new Date().toISOString();
    const reviewedBy = req.auth.username || "Staff";

    for (const r of rows) {
      await runAsync(
        `INSERT INTO student_infraction_acknowledgments(student_identifier, acknowledged_infraction_count, acknowledged_at, acknowledged_by)
VALUES(?, ?, ?, ?)
         ON CONFLICT(student_identifier) DO UPDATE SET
acknowledged_infraction_count = excluded.acknowledged_infraction_count,
  acknowledged_at = excluded.acknowledged_at,
  acknowledged_by = excluded.acknowledged_by`,
        [r.student_identifier, r.infraction_count, reviewedAt, reviewedBy]
      );
    }

    await insertActivityLog(
      getActor(req),
      "edit",
      `Disciplinary Alerts(${normalizedDepartment || "All Departments"})`,
      `Marked ${rows.length} disciplinary alert(s) as acknowledged`,
    );

    res.json({ success: true, updated_count: rows.length, reviewed_at: reviewedAt, reviewed_by: reviewedBy });
  } catch (error) {
    console.error("/api/notifications/disciplinary-alerts/mark-all-read failed:", error);
    res.status(500).json({ error: "Failed to mark all disciplinary alerts as read." });
  }
});

// ============================================================================
// BUILT-IN HEADER GUIDANCE & DISCIPLINARY CALENDAR API
// ============================================================================

const normalizeCalendarIsoDate = (raw) => {
  const str = String(raw || "").trim();
  if (!str) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
};

const formatLocalIsoDate = (dateObj) => {
  const yr = dateObj.getFullYear();
  const mo = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${yr} -${mo} -${day} `;
};

const computeCatholicEaster = (year) => {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
};

const buildPhilippineHolidaysForCalendarYear = (year) => {
  const pad2 = (n) => String(n).padStart(2, "0");
  const fixedHolidays = [
    [1, 1, "New Year's Day", "Regular Holiday"],
    [2, 25, "EDSA People Power Revolution Anniversary", "Special Holiday"],
    [4, 9, "Araw ng Kagitingan (Day of Valor)", "Regular Holiday"],
    [5, 1, "Labor Day", "Regular Holiday"],
    [6, 12, "Independence Day", "Regular Holiday"],
    [8, 21, "Ninoy Aquino Day", "Special Non-Working Day"],
    [11, 1, "All Saints' Day", "Special Non-Working Day"],
    [11, 2, "All Souls' Day", "Special Non-Working Day"],
    [11, 30, "Bonifacio Day", "Regular Holiday"],
    [12, 8, "Feast of the Immaculate Conception", "Special Non-Working Day"],
    [12, 24, "Christmas Eve", "Special Non-Working Day"],
    [12, 25, "Christmas Day", "Regular Holiday"],
    [12, 30, "Rizal Day", "Regular Holiday"],
    [12, 31, "Last Day of the Year", "Special Non-Working Day"],
  ].map(([mo, day, title, kind]) => ({
    id: `holiday - ${year} -${pad2(mo)} -${pad2(day)} `,
    category: "holiday",
    event_type: kind,
    title,
    event_date: `${year} -${pad2(mo)} -${pad2(day)} `,
    event_time: "",
    venue: "Nationwide (Philippines)",
    department: "All Departments",
    notes: `${kind} — Avoid scheduling hearings or regular conferences.`,
  }));

  // National Heroes Day (Last Monday of August)
  const aug31 = new Date(year, 7, 31);
  const dayOfWeek = aug31.getDay(); // 0=Sun, 1=Mon...
  const offsetToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const heroesDate = new Date(year, 7, 31 - offsetToMonday);
  fixedHolidays.push({
    id: `holiday - ${year} -heroes`,
    category: "holiday",
    event_type: "Regular Holiday",
    title: "National Heroes Day",
    event_date: formatLocalIsoDate(heroesDate),
    event_time: "",
    venue: "Nationwide (Philippines)",
    department: "All Departments",
    notes: "Regular Holiday (Last Monday of August) — No classes.",
  });

  // Movable Holy Week Holidays from Easter Computus
  const easter = computeCatholicEaster(year);
  for (const [deltaDays, title, kind] of [
    [-3, "Maundy Thursday", "Regular Holiday"],
    [-2, "Good Friday", "Regular Holiday"],
    [-1, "Black Saturday", "Special Non-Working Day"],
  ]) {
    const d = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() + deltaDays);
    fixedHolidays.push({
      id: `holiday - ${year} -hw - ${deltaDays} `,
      category: "holiday",
      event_type: kind,
      title,
      event_date: formatLocalIsoDate(d),
      event_time: "",
      venue: "Nationwide (Philippines)",
      department: "All Departments",
      notes: `${kind} — Holy Week observance.`,
    });
  }
  return fixedHolidays;
};

const buildPhilippineHolidaysForSchoolYear = (schoolYear) => {
  const match = /^(\d{4})-(\d{4})$/.exec(String(schoolYear || "").trim());
  const startYr = match ? Number(match[1]) : new Date().getFullYear();
  const endYr = match ? Number(match[2]) : startYr + 1;
  const rangeStart = `${startYr}-06-01`;
  const rangeEnd = `${endYr}-05 - 31`;
  const all = [
    ...buildPhilippineHolidaysForCalendarYear(startYr),
    ...buildPhilippineHolidaysForCalendarYear(endYr),
  ];
  return all.filter((h) => h.event_date >= rangeStart && h.event_date <= rangeEnd);
};

const buildAcademicMilestonesForYear = (schoolYear) => {
  const match = /^(\d{4})-(\d{4})$/.exec(String(schoolYear || "").trim());
  if (!match) return [];
  const startYr = Number(match[1]);
  const endYr = Number(match[2]);
  if (startYr >= 2026) {
    return [
      {
        id: `milestone - ${schoolYear} -t1 - start`,
        category: "academic",
        title: `DepEd SY ${schoolYear}: 1st Term Begins(Three - Term Calendar)`,
        event_date: `${startYr}-06 -08`,
        event_time: "",
        venue: "All DepEd Basic Ed Departments",
        department: "All Departments",
        notes: "DepEd Order No. 009, s. 2026 Opening Block & 1st Trimester start.",
      },
      {
        id: `milestone - ${schoolYear} -t1 - end`,
        category: "academic",
        title: `DepEd SY ${schoolYear}: 1st Term Ends / Term 2 Transition`,
        event_date: `${startYr} -09 - 15`,
        event_time: "",
        venue: "Elementary, JHS & SHS",
        department: "All Departments",
        notes: "End of 1st Term grading block.",
      },
      {
        id: `milestone - ${schoolYear} -t2 - start`,
        category: "academic",
        title: `DepEd SY ${schoolYear}: 2nd Term Begins`,
        event_date: `${startYr} -09 - 16`,
        event_time: "",
        venue: "Elementary, JHS & SHS",
        department: "All Departments",
        notes: "Start of 2nd Trimester instructional period.",
      },
      {
        id: `milestone - ${schoolYear} -xmas`,
        category: "academic",
        title: `DepEd SY ${schoolYear}: 2nd Term Ends / Christmas Break`,
        event_date: `${startYr} -12 - 18`,
        event_time: "",
        venue: "School-Wide",
        department: "All Departments",
        notes: "Last school day before Dec 19 – Jan 3 holiday break.",
      },
      {
        id: `milestone - ${schoolYear} -t3 - start`,
        category: "academic",
        title: `DepEd SY ${schoolYear}: 3rd Term Begins(Classes Resume)`,
        event_date: `${endYr}-01-04`,
        event_time: "",
        venue: "Elementary, JHS & SHS",
        department: "All Departments",
        notes: "Start of 3rd Trimester instructional period.",
      },
      {
        id: `milestone - ${schoolYear} -t3 - end`,
        category: "academic",
        title: `DepEd SY ${schoolYear}: 3rd Term / School Year End`,
        event_date: `${endYr}-04 -08`,
        event_time: "",
        venue: "All DepEd Basic Ed Departments",
        department: "All Departments",
        notes: "Closing of SY under DepEd Order No. 009, s. 2026.",
      },
    ];
  }
  return [
    {
      id: `milestone - ${schoolYear} -open`,
      category: "academic",
      title: `SY ${schoolYear}: Academic Year Reference`,
      event_date: `${startYr} -08-01`,
      event_time: "",
      venue: "School-Wide",
      department: "All Departments",
      notes: "Active institutional academic calendar cycle.",
    },
  ];
};

app.get("/api/calendar/events", async (req, res) => {
  try {
    const activeSchoolYear = await getActiveSchoolYearSetting();
    const activeYearCtx = {
      activeSchoolYear,
      selectedSchoolYear: activeSchoolYear,
      isAllYears: false,
      isArchivedView: false,
    };
    const isSubAdmin = req.auth?.accountType === "sub_admin";
    const scopedDept = isSubAdmin
      ? normalizeDepartmentValue(req.auth.department)
      : normalizeDepartmentValue(req.query?.department?.toString());
    const deptFilterValues = scopedDept ? getDepartmentFilterValues(scopedDept) : [];
    const deptFilterSet = new Set(deptFilterValues.map((d) => d.trim().toLowerCase()));

    const syInvParams = [];
    const syInvClause = buildSchoolYearClause("i", activeYearCtx, syInvParams);
    const syCmpParams = [];
    const syCmpClause = buildSchoolYearClause("c", activeYearCtx, syCmpParams);
    const syEvtParams = [];
    const syEvtClause = buildSchoolYearClause("", activeYearCtx, syEvtParams);

    const [invRows, cmpRows, customRows] = await Promise.all([
      allAsync(
        `SELECT i.investigation_id, i.complaint_id, i.current_status, i.hearing_schedule_json,
  i.appeal_status, i.appeal_body, i.appeal_filed_at, i.date_resolved,
  c.violation_type, c.complaint_details,
  COALESCE(NULLIF(TRIM(c.complainant_department), ''), s.department, 'General') AS dept,
    COALESCE(s.full_name, c.complainant_name, 'Respondent on file') AS primary_name
         FROM investigations i
         LEFT JOIN complaints c ON c.complaint_id = i.complaint_id
         LEFT JOIN students s ON s.student_id = COALESCE(i.student_id, c.student_id)
         WHERE ${syInvClause} `,
        syInvParams,
      ),
      allAsync(
        `SELECT c.complaint_id, c.violation_type, c.complaint_details, c.date_of_incident,
  c.incident_time, c.incident_location, c.complainant_name,
  COALESCE(s.department, c.complainant_department, 'General') AS dept
         FROM complaints c
         LEFT JOIN students s ON s.student_id = c.student_id
         WHERE ${syCmpClause}
         ORDER BY datetime(c.date_of_incident) DESC
         LIMIT 120`,
        syCmpParams,
      ),
      allAsync(
        `SELECT event_id, title, event_type, event_date, event_time, venue, department, notes, created_by
         FROM guidance_calendar_events
         WHERE ${syEvtClause}
         ORDER BY event_date ASC, event_time ASC, event_id DESC`,
        syEvtParams,
      ),
    ]);

    const events = [];
    const matchDept = (deptValue) => {
      if (!scopedDept) return true;
      const lower = String(deptValue || "").trim().toLowerCase();
      if (!lower || lower === "all departments" || lower === "school-wide") return true;
      return deptFilterSet.has(lower);
    };

    // 1. Investigation Hearings & Pending Appeals
    for (const inv of invRows) {
      if (!matchDept(inv.dept)) continue;
      const decryptedDetails = decryptVaultText(inv.complaint_details);
      const caseRef = formatCaseReferenceNo(inv.complaint_id, inv.violation_type, decryptedDetails);
      if (inv.hearing_schedule_json) {
        try {
          const parsed = JSON.parse(inv.hearing_schedule_json);
          for (const [label, key] of [["1st Hearing", "hearing1"], ["2nd Hearing", "hearing2"]]) {
            if (key === "hearing2" && !parsed.hasSecondHearing) continue;
            const h = parsed[key];
            const dateStr = normalizeCalendarIsoDate(h?.date);
            if (!dateStr) continue;
            events.push({
              id: `hearing - ${inv.investigation_id} -${key} `,
              category: "hearing",
              title: `${caseRef}: ${label} `,
              event_date: dateStr,
              event_time: String(h?.time || "").trim(),
              venue: String(h?.venue || "Guidance Office").trim(),
              department: inv.dept,
              complaint_id: inv.complaint_id,
              case_ref: caseRef,
              status: inv.current_status || "For Hearing",
              notes: `${inv.primary_name} • ${inv.violation_type || "Case Hearing"} `,
            });
          }
        } catch {
          // ignore malformed schedule json
        }
      }
      const appealDate = normalizeCalendarIsoDate(inv.appeal_filed_at);
      if (appealDate && inv.appeal_status && inv.appeal_status !== "None") {
        events.push({
          id: `appeal - ${inv.investigation_id} `,
          category: "appeal",
          title: `${caseRef}: ${inv.appeal_status} `,
          event_date: appealDate,
          event_time: "",
          venue: inv.appeal_body || "School Head",
          department: inv.dept,
          complaint_id: inv.complaint_id,
          case_ref: caseRef,
          status: inv.appeal_status,
          notes: `Appellate Office: ${inv.appeal_body || "School Head"} `,
          is_resolved: true,
        });
      }
    }

    // 2. Filed Incident Dates
    for (const cmp of cmpRows) {
      if (!matchDept(cmp.dept)) continue;
      const dateStr = normalizeCalendarIsoDate(cmp.date_of_incident);
      if (!dateStr) continue;
      const decryptedDetails = decryptVaultText(cmp.complaint_details);
      const caseRef = formatCaseReferenceNo(cmp.complaint_id, cmp.violation_type, decryptedDetails);
      events.push({
        id: `incident - ${cmp.complaint_id} `,
        category: "incident",
        title: `${caseRef}: ${cmp.violation_type || "Filed Complaint"} `,
        event_date: dateStr,
        event_time: String(cmp.incident_time || "").trim(),
        venue: String(cmp.incident_location || "").trim(),
        department: cmp.dept,
        complaint_id: cmp.complaint_id,
        case_ref: caseRef,
        notes: decryptedDetails.slice(0, 120),
      });
    }

    // 3. Custom Guidance Counseling / Conference Events
    for (const ev of customRows) {
      if (!matchDept(ev.department)) continue;
      const dateStr = normalizeCalendarIsoDate(ev.event_date);
      if (!dateStr) continue;
      const evType = String(ev.event_type || "Parent Conference");
      const isCustomHoliday = /holiday|no\s*classes|suspension/i.test(evType);
      events.push({
        id: `custom - ${ev.event_id} `,
        event_id: ev.event_id,
        category: isCustomHoliday ? "holiday" : "custom",
        event_type: evType,
        title: ev.title,
        event_date: dateStr,
        event_time: ev.event_time || "",
        venue: ev.venue || "",
        department: ev.department || "All Departments",
        notes: decryptVaultText(ev.notes || ""),
        created_by: ev.created_by || "",
        can_delete: !isSubAdmin || matchDept(ev.department),
      });
    }

    // 4. DepEd SY Milestones & Philippine National/School Holidays
    for (const m of buildAcademicMilestonesForYear(activeSchoolYear)) {
      events.push(m);
    }
    for (const h of buildPhilippineHolidaysForSchoolYear(activeSchoolYear)) {
      events.push(h);
    }

    events.sort((a, b) => (a.event_date + (a.event_time || "")).localeCompare(b.event_date + (b.event_time || "")));

    const nowLocal = new Date();
    const todayStr = formatLocalIsoDate(nowLocal);
    const in3DaysStr = formatLocalIsoDate(new Date(nowLocal.getTime() + 3 * 86400000));
    const in7DaysStr = formatLocalIsoDate(new Date(nowLocal.getTime() + 7 * 86400000));
    const isNotificationEvent = (e) => {
      if (e.event_date < todayStr) return false;
      if (e.category === "hearing" || e.category === "custom" || (e.category === "appeal" && e.status === "Under Appeal")) {
        return e.event_date <= in7DaysStr;
      }
      if (e.category === "holiday") {
        return e.event_date <= in3DaysStr;
      }
      return false;
    };

    const upcomingAlerts = events.filter(isNotificationEvent).slice(0, 15);
    const todayCount = events.filter((e) => e.event_date === todayStr && e.category !== "academic").length;
    const upcomingCount = upcomingAlerts.length;

    if (req.query?.summary === "1" || req.query?.summary === "true") {
      return res.json({
        summary: true,
        active_school_year: activeSchoolYear,
        today_count: todayCount,
        upcoming_count: upcomingCount,
        upcoming_alerts: upcomingAlerts.slice(0, 5),
        total_events: events.length,
      });
    }

    res.json({
      active_school_year: activeSchoolYear,
      today_count: todayCount,
      upcoming_count: upcomingCount,
      upcoming_alerts: upcomingAlerts,
      events,
    });
  } catch (error) {
    console.error("/api/calendar/events failed:", error);
    res.status(500).json({ error: "Failed to load calendar events." });
  }
});

app.post("/api/calendar/events", async (req, res) => {
  try {
    const title = String(req.body?.title || "").trim();
    const eventDate = normalizeCalendarIsoDate(req.body?.event_date);
    const eventType = String(req.body?.event_type || "Parent Conference").trim() || "Parent Conference";
    const eventTime = String(req.body?.event_time || "").trim().slice(0, 20);
    const venue = String(req.body?.venue || "").trim().slice(0, 120);
    const notes = String(req.body?.notes || "").trim();
    const isSubAdmin = req.auth?.accountType === "sub_admin";
    const requestedDept = isSubAdmin
      ? normalizeDepartmentValue(req.auth.department) || req.auth.department
      : String(req.body?.department || "").trim() === "All Departments"
        ? "All Departments"
        : normalizeDepartmentValue(req.body?.department) || "All Departments";

    if (!title) {
      return res.status(400).json({ error: "Event title is required." });
    }
    if (!eventDate) {
      return res.status(400).json({ error: "A valid YYYY-MM-DD event date is required." });
    }

    const activeSchoolYear = await getActiveSchoolYearSetting();
    const createdBy = req.auth?.username || "Staff";
    const insertRes = await runAsync(
      `INSERT INTO guidance_calendar_events(
    title, event_type, event_date, event_time, venue, department, notes, school_year, created_by
  ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        title,
        eventType,
        eventDate,
        eventTime,
        venue,
        requestedDept,
        encryptVaultText(notes),
        activeSchoolYear,
        createdBy,
      ],
    );

    const saved = await getAsync("SELECT * FROM guidance_calendar_events WHERE event_id = ?", [insertRes.lastID]);
    await insertActivityLog(
      getActor(req),
      "add",
      `Calendar Event #${insertRes.lastID} `,
      `Scheduled ${eventType}: ${title} on ${eventDate} `,
    );

    const evCat = /holiday|no\s*classes|suspension/i.test(eventType) ? "holiday" : "custom";
    res.status(201).json({
      ...saved,
      notes: decryptVaultText(saved?.notes || ""),
      category: evCat,
    });
  } catch (error) {
    console.error("/api/calendar/events POST failed:", error);
    res.status(500).json({ error: "Failed to save calendar event." });
  }
});

app.delete("/api/calendar/events/:eventId", async (req, res) => {
  try {
    const eventId = Number.parseInt(req.params.eventId, 10);
    if (!Number.isInteger(eventId) || eventId < 1) {
      return res.status(400).json({ error: "A valid calendar event ID is required." });
    }
    const existing = await getAsync("SELECT * FROM guidance_calendar_events WHERE event_id = ?", [eventId]);
    if (!existing) {
      return res.status(404).json({ error: "Calendar event not found." });
    }
    if (req.auth?.accountType === "sub_admin") {
      if (
        existing.department &&
        existing.department !== "All Departments" &&
        departmentGroup(existing.department) !== departmentGroup(req.auth.department)
      ) {
        return res.status(403).json({ error: "You can only remove events within your assigned department." });
      }
      if (existing.department === "All Departments" && existing.created_by !== req.auth.username) {
        return res.status(403).json({ error: "Only the creator or Super Admin can remove this event." });
      }
    }

    await runAsync("DELETE FROM guidance_calendar_events WHERE event_id = ?", [eventId]);
    await insertActivityLog(
      getActor(req),
      "delete",
      `Calendar Event #${eventId} `,
      `Removed calendar event: ${existing.title} (${existing.event_date})`,
    );
    res.json({ deleted: true, event_id: eventId });
  } catch (error) {
    console.error("/api/calendar/events DELETE failed:", error);
    res.status(500).json({ error: "Failed to remove calendar event." });
  }
});

app.get("/api/investigations", async (req, res) => {
  try {
    const activeSchoolYear = await getActiveSchoolYearSetting();
    const schoolYearCtx = {
      activeSchoolYear,
      selectedSchoolYear: activeSchoolYear,
      isAllYears: false,
      isArchivedView: false,
    };
    const lowerDepartmentValues = req.auth.accountType === "sub_admin"
      ? getLowerDepartmentFilterValues(normalizeDepartmentValue(req.auth.department) || req.auth.department)
      : [];
    const whereClauses = [];
    const params = [];
    const syClause = buildSchoolYearClause("investigations", schoolYearCtx, params);
    whereClauses.push(syClause);
    if (lowerDepartmentValues.length) {
      const deptPredicate = buildComplaintDepartmentPredicate(lowerDepartmentValues, params, "c", "s");
      whereClauses.push(`EXISTS(
        SELECT 1 FROM complaints c
        LEFT JOIN students s ON s.student_id = c.student_id
        WHERE c.complaint_id = investigations.complaint_id
          AND ${deptPredicate}
      )`);
    }
    const whereClause = whereClauses.length ? `WHERE ${whereClauses.join(" AND ")} ` : "";
    const investigations = await allAsync(
      `SELECT investigations.*,
  COALESCE(NULLIF(TRIM(investigations.school_year), ''), ?) AS school_year
       FROM investigations
       ${whereClause}
       ORDER BY investigation_id DESC`,
      [schoolYearCtx.activeSchoolYear, ...params],
    );
    res.json(investigations.map(decryptInvestigationRecord));
  } catch (error) {
    console.error("/api/investigations failed:", error);
    res.status(500).json({ error: "Failed to load investigation records." });
  }
});

app.get("/api/complaint-reference-data", async (req, res) => {
  if (!req.auth || !["admin", "sub_admin"].includes(req.auth.accountType)) {
    return res.status(401).json({ error: "Authentication is required." });
  }
  if (req.auth.accountType !== "admin") {
    return res.status(403).json({ error: "This account is not authorized to access that resource." });
  }
  try {
    const [students, complaints, activity_logs, assigned_officers, complaint_victims, complaint_witnesses, investigations, violations] = await Promise.all([
      allAsync("SELECT * FROM students ORDER BY full_name COLLATE NOCASE"),
      allAsync(`SELECT c.complaint_id, c.student_id, c.assigned_officer_student_id,
  s_officer.full_name AS assigned_officer,
    s_officer.full_name AS assigned_officer_name,
      s_officer.student_number AS assigned_officer_student_number,
        s_officer.department AS assigned_officer_department,
          c.complainant_name, c.complainant_gender,
          complainant_student_number, relationship, complainant_role,
          complainant_contact, complainant_email, complainant_year_level,
          complainant_section, complainant_department, is_affected_person,
          violation_type, complaint_details, date_of_incident, incident_time,
          incident_location, additional_remarks, encoded_by, date_filed
            FROM complaints c
            LEFT JOIN students s_officer ON s_officer.student_id = c.assigned_officer_student_id
            ORDER BY datetime(c.date_filed) DESC`),
      allAsync(`SELECT al.log_id,
  CASE
                         WHEN al.admin_id IS NOT NULL THEN 'Admin ' || al.admin_id
                         WHEN al.sub_admin_id IS NOT NULL THEN 'Sub_Admin ' || al.sub_admin_id
                         ELSE NULL
                       END AS user,
  al.action, al.affected_record, al.details, al.created_at, al.archived_at
                FROM activity_logs al
                ORDER BY datetime(al.created_at) DESC, al.log_id DESC`),
      allAsync("SELECT * FROM assigned_officers ORDER BY officer_name COLLATE NOCASE"),
      allAsync(`SELECT victim_detail_id AS victim_id, legacy_victim_id, complaint_id, student_id,
  full_name, student_number, gender, department, year_level, section,
  contact_number
                FROM complaint_victim_details
                ORDER BY complaint_id DESC, victim_detail_id`),
      allAsync(`SELECT cw.witness_id, cw.complaint_id, cw.student_id, cw.witness_role,
  cw.witness_name, cw.contact_info, cw.department AS witness_department,
    s.student_number, s.full_name AS student_full_name, s.gender,
      COALESCE(NULLIF(TRIM(cw.department), ''), s.department) AS department,
        s.year_level, s.section, s.contactNo
                FROM complaint_witnesses cw LEFT JOIN students s ON s.student_id = cw.student_id
                ORDER BY cw.complaint_id DESC, cw.witness_id`),
      allAsync("SELECT * FROM investigations ORDER BY datetime(date_filed) DESC"),
      allAsync("SELECT * FROM violations ORDER BY datetime(created_at) DESC"),
    ]);

    res.json({
      students,
      complaints: complaints.map(normalizeComplaintRecord),
      activity_logs,
      assigned_officers,
      complaint_victims,
      complaint_witnesses,
      investigations: investigations.map(decryptInvestigationRecord),
      violations,
    });
  } catch (error) {
    console.error("/api/complaint-reference-data failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load complaint reference data." });
  }
});

app.post("/api/investigations", async (req, res) => {
  try {
    const payload = req.body || {};
    const complaintId = Number(payload.complaint_id);
    if (!Number.isInteger(complaintId) || complaintId <= 0) {
      return res.status(400).json({ error: "A valid complaint_id is required." });
    }
    if (req.auth?.accountType === "sub_admin") {
      const canAccess = await subAdminCanAccessComplaint(complaintId, req.auth.department);
      if (!canAccess) {
        return res.status(403).json({ error: "You can only investigate complaints in your assigned department." });
      }
    }

    const respondents = Array.isArray(payload.respondents) ? payload.respondents : [];
    if (req.auth?.accountType === "sub_admin") {
      const departmentValues = getDepartmentFilterValues(req.auth.department);
      for (const respondent of respondents) {
        if (respondent.department
          && departmentGroup(respondent.department) !== departmentGroup(req.auth.department)) {
          return res.status(403).json({ error: "Respondents must belong to your assigned department." });
        }
        const linkedStudent = respondent.student_id
          ? await getAsync("SELECT department FROM students WHERE student_id = ?", [respondent.student_id])
          : respondent.student_number
            ? await getAsync("SELECT department FROM students WHERE student_number = ?", [respondent.student_number])
            : null;
        if (linkedStudent && !departmentValues.includes(linkedStudent.department)) {
          return res.status(403).json({ error: "Respondents must belong to your assigned department." });
        }
        respondent.department = req.auth.department;
      }
    }
    let investigationStudentId = null;
    for (const respondent of respondents) {
      const suppliedStudentId = Number(respondent.student_id);
      let linkedStudentId = Number.isInteger(suppliedStudentId) && suppliedStudentId > 0
        ? suppliedStudentId
        : null;
      const studentNumber = typeof respondent.student_number === "string"
        ? respondent.student_number.trim()
        : "";
      const contactNumber = typeof respondent.contact_number === "string"
        ? respondent.contact_number.trim()
        : "";
      const suppliedViolationId = Number(respondent.violation_id);
      const violationId = Number.isInteger(suppliedViolationId) && suppliedViolationId > 0
        ? suppliedViolationId
        : null;
      const respondentName = typeof respondent.full_name === "string"
        ? respondent.full_name.trim()
        : "";
      const linkedViolation = violationId
        ? await getAsync("SELECT * FROM violations WHERE violation_id = ? AND complaint_id = ?", [violationId, complaintId])
        : linkedStudentId
          ? await getAsync("SELECT * FROM violations WHERE complaint_id = ? AND student_id = ? ORDER BY violation_id DESC LIMIT 1", [complaintId, linkedStudentId])
          : respondentName
            ? await getAsync("SELECT * FROM violations WHERE complaint_id = ? AND LOWER(TRIM(full_name)) = LOWER(TRIM(?)) ORDER BY violation_id DESC LIMIT 1", [complaintId, respondentName])
            : null;

      if (!linkedStudentId) linkedStudentId = linkedViolation?.student_id || null;
      if (!linkedStudentId && linkedViolation && studentNumber) {
        const existingStudent = await getAsync(
          "SELECT student_id FROM students WHERE LOWER(TRIM(student_number)) = LOWER(TRIM(?))",
          [studentNumber],
        );
        linkedStudentId = existingStudent?.student_id || null;
        if (!linkedStudentId) {
          const createdStudent = await runAsync(
            `INSERT INTO students(student_number, full_name, gender, department, year_level, section, contactNo)
VALUES(?, ?, ?, ?, ?, ?, ?)`,
            [
              studentNumber,
              linkedViolation.full_name || respondentName,
              linkedViolation.gender || "",
              linkedViolation.department || "",
              linkedViolation.year_level || "",
              linkedViolation.section || "",
              contactNumber,
            ],
          );
          linkedStudentId = createdStudent.lastID;
        }
      }
      if (investigationStudentId === null && linkedStudentId !== null) {
        investigationStudentId = linkedStudentId;
      }

      if (linkedStudentId && (studentNumber || contactNumber)) {
        await runAsync(
          `UPDATE students
           SET student_number = COALESCE(NULLIF(?, ''), student_number),
  contactNo = COALESCE(NULLIF(?, ''), contactNo)
           WHERE student_id = ? `,
          [studentNumber, contactNumber, linkedStudentId],
        );
      }

      if (linkedViolation && (studentNumber || contactNumber)) {
        await runAsync(
          `UPDATE violations
           SET student_id = COALESCE(?, student_id),
  student_number = COALESCE(NULLIF(?, ''), student_number),
  contactNo = COALESCE(NULLIF(?, ''), contactNo)
           WHERE violation_id = ? AND complaint_id = ? `,
          [linkedStudentId, studentNumber, contactNumber, linkedViolation.violation_id, complaintId],
        );
      }
    }

    const isResolvedPayloadStatus = (value) =>
      ["resolved", "closed", "dismissed", "completed"].includes(
        String(value || "").trim().toLowerCase(),
      );
    const nextStatus = String(payload.current_status || "Under Investigation").trim() || "Under Investigation";
    const isResolvedNext = isResolvedPayloadStatus(nextStatus);
    const nextResolvedAt = isResolvedNext
      ? (String(payload.date_resolved || "").trim() || new Date().toISOString())
      : null;

    const guardianNotified =
      payload.guardian_notified === true || Number(payload.guardian_notified) === 1 ? 1 : 0;
    const guardianName = String(payload.guardian_name || "").trim();
    const guardianContact = String(payload.guardian_contact || "").trim();
    const guardianNotifiedDate = String(payload.guardian_notified_date || "").trim();
    const writtenNoticeIssued =
      payload.written_notice_issued === true || Number(payload.written_notice_issued) === 1 ? 1 : 0;
    const writtenNoticeIssuedAt = String(payload.written_notice_issued_at || "").trim();
    const hearingScheduleJson =
      typeof payload.hearing_schedule_json === "string"
        ? payload.hearing_schedule_json
        : payload.hearing_schedule && typeof payload.hearing_schedule === "object"
          ? JSON.stringify(payload.hearing_schedule)
          : "";
    const statutoryFramework = String(payload.statutory_framework || "").trim();
    const investigatingOfficer = String(
      payload.investigating_officer || req.auth?.username || "",
    ).trim();
    const approvingAuthority = String(payload.approving_authority || "").trim();

    // Enforce DepEd Order No. 40, s. 2012 parent/guardian notification gate for Suspension/Expulsion
    const recommendedLower = String(payload.recommended_action || "").trim().toLowerCase();
    if (isResolvedNext && (recommendedLower === "suspension" || recommendedLower === "expulsion")) {
      const complaintDeptRow = await getAsync(
        `SELECT COALESCE(s.department, c.complainant_department) AS department
         FROM complaints c LEFT JOIN students s ON s.student_id = c.student_id
         WHERE c.complaint_id = ? `,
        [complaintId],
      );
      const effectiveDept = String(
        respondents.find((r) => r?.department)?.department || complaintDeptRow?.department || "",
      ).trim();
      const hasNotifiedPersonFallback = Boolean(
        String(payload.personinvolved_name || "").trim() &&
        String(payload.personinvolved_contact || "").trim(),
      );
      const hasGuardianContact = Boolean(guardianName && guardianContact);
      const guardianConfirmed = guardianNotified === 1 || hasGuardianContact || hasNotifiedPersonFallback;
      if (isDepEdDepartment(effectiveDept || "Elementary") && !guardianConfirmed) {
        return res.status(400).json({
          error:
            "Philippine due process (DepEd Order No. 40, s. 2012) requires notifying a parent or legal guardian (name & contact or confirmed notification) before imposing Suspension or Expulsion on a basic education student.",
        });
      }
    }

    const values = [
      payload.student_id || investigationStudentId || null,
      payload.email || "",
      payload.personinvolved_name || "",
      payload.personinvolved_role || "",
      payload.personinvolved_contact || "",
      encryptVaultText(payload.summary_respondent || ""),
      encryptVaultText(payload.summary_complainant || ""),
      encryptVaultText(payload.summary_evidence_witness || ""),
      nextStatus,
      payload.recommended_action || "",
      payload.action_matrix || "",
      encryptVaultText(payload.case_note || ""),
      nextResolvedAt,
    ];
    await runAsync(
      `UPDATE violations
       SET sanction = COALESCE(NULLIF(TRIM(?), ''), sanction),
  specific_violation = CASE
             WHEN NULLIF(TRIM(?), '') IS NOT NULL AND NULLIF(TRIM(COALESCE(specific_violation, '')), '') IS NULL THEN ?
  ELSE specific_violation
END,
  status = ?,
  date_resolved = CASE
WHEN ? = 1 THEN COALESCE(NULLIF(TRIM(date_resolved), ''), ?)
             ELSE NULL
END
       WHERE complaint_id = ? `,
      [
        payload.recommended_action || "",
        payload.action_matrix || "",
        payload.action_matrix || "",
        nextStatus,
        isResolvedNext ? 1 : 0,
        nextResolvedAt,
        complaintId,
      ],
    );

    const existing = await getAsync("SELECT investigation_id FROM investigations WHERE complaint_id = ? ORDER BY investigation_id DESC LIMIT 1", [complaintId]);
    if (existing) {
      await runAsync(
        `UPDATE investigations SET student_id = ?, email = ?, personinvolved_name = ?, personinvolved_role = ?,
  personinvolved_contact = ?, summary_respondent = ?, summary_complainant = ?, summary_evidence_witness = ?,
  current_status = ?, recommended_action = ?, action_matrix = ?, case_note = ?,
  guardian_notified = ?, guardian_notified_date = ?, guardian_name = ?, guardian_contact = ?,
  written_notice_issued = ?, written_notice_issued_at = ?, hearing_schedule_json = ?,
  statutory_framework = ?, investigating_officer = ?, approving_authority = ?,
  date_filed = CURRENT_TIMESTAMP,
  date_resolved = CASE
WHEN ? = 1 THEN COALESCE(NULLIF(TRIM(date_resolved), ''), ?, CURRENT_TIMESTAMP)
              ELSE NULL
END
           WHERE investigation_id = ? `,
        [
          ...values.slice(0, 12),
          guardianNotified,
          guardianNotifiedDate,
          guardianName,
          guardianContact,
          writtenNoticeIssued,
          writtenNoticeIssuedAt,
          hearingScheduleJson,
          statutoryFramework,
          investigatingOfficer,
          approvingAuthority,
          isResolvedNext ? 1 : 0,
          nextResolvedAt,
          existing.investigation_id,
        ],
      );
    } else {
      const complaintSchoolYearRow = complaintId
        ? await getAsync("SELECT school_year FROM complaints WHERE complaint_id = ?", [complaintId])
        : null;
      const investigationSchoolYear =
        String(complaintSchoolYearRow?.school_year || "").trim() || (await getActiveSchoolYearSetting());
      await runAsync(
        `INSERT INTO investigations(
  complaint_id, student_id, email, personinvolved_name, personinvolved_role, personinvolved_contact,
  summary_respondent, summary_complainant, summary_evidence_witness, current_status,
  recommended_action, action_matrix, case_note,
  guardian_notified, guardian_notified_date, guardian_name, guardian_contact,
  written_notice_issued, written_notice_issued_at, hearing_schedule_json,
  statutory_framework, investigating_officer, approving_authority,
  school_year, date_filed, date_resolved
) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP,
  CASE WHEN ? = 1 THEN COALESCE(?, CURRENT_TIMESTAMP) ELSE NULL END)`,
        [
          complaintId,
          ...values.slice(0, 12),
          guardianNotified,
          guardianNotifiedDate,
          guardianName,
          guardianContact,
          writtenNoticeIssued,
          writtenNoticeIssuedAt,
          hearingScheduleJson,
          statutoryFramework,
          investigatingOfficer,
          approvingAuthority,
          investigationSchoolYear,
          isResolvedNext ? 1 : 0,
          nextResolvedAt,
        ],
      );
    }
    const saved = await getAsync("SELECT * FROM investigations WHERE complaint_id = ? ORDER BY investigation_id DESC LIMIT 1", [complaintId]);
    await insertActivityLog(
      getActor(req),
      existing ? "edit" : "add",
      `Investigation #${saved?.investigation_id || ""} (Complaint #${complaintId})`,
      `${existing ? "Updated" : "Filed"} investigation report — Status: ${saved?.current_status || nextStatus} `,
    );
    res.status(existing ? 200 : 201).json(decryptInvestigationRecord(saved));
  } catch (error) {
    console.error("/api/investigations POST failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to save investigation report." });
  }
});

app.post("/api/complaints/:complaintId/appeal", async (req, res) => {
  try {
    const complaintId = Number(req.params.complaintId);
    if (!Number.isInteger(complaintId) || complaintId < 1) {
      return res.status(400).json({ error: "A valid complaint ID is required." });
    }
    if (req.auth?.accountType === "sub_admin") {
      const canAccess = await subAdminCanAccessComplaint(complaintId, req.auth.department);
      if (!canAccess) {
        return res.status(403).json({ error: "You can only manage appeals in your assigned department." });
      }
    }

    const allowedAppealStatuses = new Set([
      "None",
      "Under Appeal",
      "Appeal Upheld",
      "Appeal Modified",
      "Appeal Overturned",
    ]);
    const appealStatus = String(req.body?.appeal_status || "Under Appeal").trim();
    if (!allowedAppealStatuses.has(appealStatus)) {
      return res.status(400).json({ error: "Invalid appeal status specified." });
    }
    const appealBody = String(req.body?.appeal_body || "School Head").trim();
    const appealNotes = String(req.body?.appeal_notes || "").trim();
    const appealFiledAt =
      String(req.body?.appeal_filed_at || "").trim() || new Date().toISOString().slice(0, 10);
    const appealDecisionDate =
      appealStatus !== "Under Appeal" && appealStatus !== "None"
        ? (String(req.body?.appeal_decision_date || "").trim() || new Date().toISOString().slice(0, 10))
        : "";

    let existing = await getAsync(
      "SELECT * FROM investigations WHERE complaint_id = ? ORDER BY investigation_id DESC LIMIT 1",
      [complaintId],
    );
    if (!existing) {
      const complaintRow = await getAsync(
        "SELECT student_id, school_year FROM complaints WHERE complaint_id = ?",
        [complaintId],
      );
      if (!complaintRow) {
        return res.status(404).json({ error: "Complaint record not found." });
      }
      const sy = String(complaintRow.school_year || "").trim() || (await getActiveSchoolYearSetting());
      await runAsync(
        `INSERT INTO investigations(complaint_id, student_id, current_status, school_year, date_resolved)
VALUES(?, ?, 'Resolved', ?, CURRENT_TIMESTAMP)`,
        [complaintId, complaintRow.student_id || null, sy],
      );
      existing = await getAsync(
        "SELECT * FROM investigations WHERE complaint_id = ? ORDER BY investigation_id DESC LIMIT 1",
        [complaintId],
      );
    }

    await runAsync(
      `UPDATE investigations
       SET appeal_status = ?,
  appeal_body = ?,
  appeal_filed_at = ?,
  appeal_decision_date = ?,
  appeal_notes = ?
    WHERE investigation_id = ? `,
      [
        appealStatus,
        appealBody,
        appealFiledAt,
        appealDecisionDate,
        encryptVaultText(appealNotes),
        existing.investigation_id,
      ],
    );

    if (appealStatus === "Appeal Overturned") {
      await runAsync(
        `UPDATE violations SET status = 'Dismissed', date_resolved = COALESCE(NULLIF(TRIM(date_resolved), ''), CURRENT_TIMESTAMP)
         WHERE complaint_id = ? `,
        [complaintId],
      );
    }

    const updated = await getAsync("SELECT * FROM investigations WHERE investigation_id = ?", [
      existing.investigation_id,
    ]);
    await insertActivityLog(
      getActor(req),
      "edit",
      `Case Appeal(Complaint #${complaintId})`,
      `Recorded appeal status: ${appealStatus} (${appealBody || "School Head"})`,
    );
    res.json(decryptInvestigationRecord(updated));
  } catch (error) {
    console.error("/api/complaints/:complaintId/appeal failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to save case appeal." });
  }
});

app.put("/api/investigations/:investigationId", async (req, res) => {
  try {
    const investigationId = Number(req.params.investigationId);
    if (!Number.isInteger(investigationId) || investigationId < 1) {
      return res.status(400).json({ error: "A valid investigation ID is required." });
    }
    if (req.auth?.accountType === "sub_admin") {
      const record = await getAsync(
        "SELECT complaint_id FROM investigations WHERE investigation_id = ?",
        [investigationId],
      );
      if (!record || !(await subAdminCanAccessComplaint(record.complaint_id, req.auth.department))) {
        return res.status(403).json({ error: "You can only modify investigations in your assigned department." });
      }
    }

    const fields = [
      "summary_respondent",
      "summary_complainant",
      "summary_evidence_witness",
      "current_status",
      "recommended_action",
      "action_matrix",
      "case_note",
    ];
    const updates = fields.filter((field) => Object.hasOwn(req.body || {}, field));
    if (!updates.length) {
      return res.status(400).json({ error: "At least one investigation field must be provided." });
    }
    for (const field of updates) {
      if (typeof req.body[field] !== "string") {
        return res.status(400).json({ error: `${field} must be a string.` });
      }
    }

    const result = await runAsync(
      `UPDATE investigations SET ${updates.map((field) => `${field} = ?`).join(", ")} WHERE investigation_id = ? `,
      [
        ...updates.map((field) =>
          ENCRYPTED_INVESTIGATION_FIELDS.has(field) ? encryptVaultText(req.body[field]) : req.body[field],
        ),
        investigationId,
      ],
    );
    if (!result.changes) return res.status(404).json({ error: "Investigation record not found." });

    let saved = await getAsync("SELECT * FROM investigations WHERE investigation_id = ?", [investigationId]);
    if (saved && Object.hasOwn(req.body || {}, "current_status")) {
      const nextStatus = String(saved.current_status || "").trim() || "Under Investigation";
      const isResolvedNext = ["resolved", "closed", "dismissed", "completed"].includes(
        nextStatus.toLowerCase(),
      );
      await runAsync(
        `UPDATE investigations
         SET date_resolved = CASE
WHEN ? = 1 THEN COALESCE(NULLIF(TRIM(date_resolved), ''), CURRENT_TIMESTAMP)
           ELSE NULL
END
         WHERE investigation_id = ? `,
        [isResolvedNext ? 1 : 0, investigationId],
      );
      saved = await getAsync("SELECT * FROM investigations WHERE investigation_id = ?", [investigationId]);
    }
    if (
      saved?.complaint_id &&
      (Object.hasOwn(req.body || {}, "current_status") || Object.hasOwn(req.body || {}, "recommended_action"))
    ) {
      const nextStatus = String(saved.current_status || "").trim() || "Under Investigation";
      const isResolvedNext = ["resolved", "closed", "dismissed", "completed"].includes(
        nextStatus.toLowerCase(),
      );
      await runAsync(
        `UPDATE violations
         SET sanction = COALESCE(NULLIF(TRIM(?), ''), sanction),
  status = ?,
  date_resolved = CASE
WHEN ? = 1 THEN COALESCE(NULLIF(TRIM(date_resolved), ''), ?, CURRENT_TIMESTAMP)
               ELSE NULL
END
         WHERE complaint_id = ? `,
        [saved.recommended_action || "", nextStatus, isResolvedNext ? 1 : 0, saved.date_resolved || null, saved.complaint_id],
      );
    }
    await insertActivityLog(
      getActor(req),
      "edit",
      `Investigation #${investigationId} (Complaint #${saved?.complaint_id || ""})`,
      `Updated investigation report(${updates.join(", ")}) — Status: ${saved?.current_status || ""} `,
    );
    res.json(decryptInvestigationRecord(saved));
  } catch (error) {
    console.error("/api/investigations/:investigationId PUT failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to update investigation record." });
  }
});

// ============================================================================
// INTERNAL WAL CHECKPOINT, PDF VERIFICATION LEDGER & SECURED P2P EVIDENCE TRANSFER
// ============================================================================

app.post("/api/internal/checkpoint-wal", async (req, res) => {
  if (!hasValidInternalControlToken(req)) {
    return res.status(403).json({ error: "Internal control authorization required." });
  }
  try {
    await runAsync("PRAGMA wal_checkpoint(TRUNCATE)");
    return res.json({ ok: true });
  } catch (err) {
    console.error("WAL checkpoint failed:", err);
    return res.status(500).json({ error: "Failed to checkpoint SQLite WAL." });
  }
});

const ALLOWED_PDF_FONTS = new Set(["arial.ttf", "arialbd.ttf", "ariali.ttf", "arialbi.ttf"]);

app.get("/api/assets/pdf-font/:fontFile", (req, res) => {
  const fontFile = path.basename(String(req.params.fontFile || ""));
  if (!ALLOWED_PDF_FONTS.has(fontFile)) {
    return res.status(404).json({ error: "Font asset not found." });
  }
  const candidates = [
    path.join(DIST_DIR, "fonts", "pdf", fontFile),
    path.join(__dirname, "public", "fonts", "pdf", fontFile),
  ];
  const resolved = candidates.find((p) => fs.existsSync(p));
  if (!resolved) {
    return res.status(404).json({ error: "Font file unavailable." });
  }
  res.setHeader("Content-Type", "font/ttf");
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  return res.sendFile(resolved);
});

app.post("/api/pdf-verifications", async (req, res) => {
  if (!req.auth || (req.auth.accountType !== "admin" && req.auth.accountType !== "sub_admin")) {
    return res.status(403).json({ error: "Authenticated guidance personnel required." });
  }
  try {
    const watermarkId = String(req.body?.watermarkId || "").trim().toUpperCase();
    const documentRef = String(req.body?.documentRef || "").trim().slice(0, 120) || null;
    const docType = String(req.body?.docType || "Official PDF Export").trim().slice(0, 140);
    const department = String(req.body?.department || req.auth.department || "All Departments").trim().slice(0, 80);
    const digestPrefix = String(req.body?.digestPrefix || "").trim().toUpperCase().slice(0, 64);
    const subjectName = String(req.body?.subjectName || "").trim().slice(0, 160) || null;
    const issuedBy = String(req.body?.issuedBy || req.auth.fullName || req.auth.username || "Guidance Personnel").trim().slice(0, 120);
    const issuedAt = String(req.body?.issuedAt || new Date().toISOString()).trim().slice(0, 40);

    if (!/^WM-MFMC-[A-F0-9]{6,16}$/.test(watermarkId) || !/^[A-F0-9]{8,64}$/.test(digestPrefix)) {
      return res.status(400).json({ error: "Valid watermarkId and digestPrefix are required." });
    }

    await runAsync(
      `INSERT INTO document_verifications
         (watermark_id, document_ref, doc_type, department, digest_prefix, subject_name, issued_by, issued_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(watermark_id) DO UPDATE SET
         document_ref = COALESCE(excluded.document_ref, document_verifications.document_ref),
         doc_type = excluded.doc_type,
         department = excluded.department,
         subject_name = COALESCE(excluded.subject_name, document_verifications.subject_name)`,
      [watermarkId, documentRef, docType, department, digestPrefix, subjectName, issuedBy, issuedAt],
    );

    return res.status(201).json({ success: true, watermarkId, documentRef });
  } catch (err) {
    console.error("Failed to record PDF watermark verification:", err);
    return res.status(500).json({ error: "Failed to record PDF watermark verification." });
  }
});

app.get("/api/pdf-verifications/:watermarkId", async (req, res) => {
  if (!req.auth || (req.auth.accountType !== "admin" && req.auth.accountType !== "sub_admin")) {
    return res.status(403).json({ error: "Authenticated guidance personnel required." });
  }
  try {
    const watermarkId = String(req.params.watermarkId || "").trim().toUpperCase();
    const record = await getAsync(
      `SELECT watermark_id, document_ref, doc_type, department, digest_prefix, subject_name, issued_by, issued_at
       FROM document_verifications
       WHERE watermark_id = ?
       LIMIT 1`,
      [watermarkId],
    );
    if (!record) {
      return res.status(404).json({ verified: false, error: "Watermark ID not found in institutional ledger." });
    }
    return res.json({ verified: true, record });
  } catch (err) {
    console.error("PDF verification lookup failed:", err);
    return res.status(500).json({ error: "Failed to verify document watermark." });
  }
});

app.post("/api/evidence-transfer/init", async (req, res) => {
  try {
    const lanIp = getLocalLanIp();
    const port = req.socket?.localPort || process.env.PORT || 5175;
    const sessionId = crypto.randomUUID();
    const pin = crypto.randomInt(1000, 10000).toString();
    const maxFiles = Math.min(10, Math.max(1, Number.parseInt(String(req.body?.maxFiles ?? req.query?.maxFiles ?? 10), 10) || 10));
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10-minute TTL for multi-file ingestion

    const uploadUrl = `http://${lanIp}:${port}/mobile-evidence?session=${sessionId}&pin=${pin}&max=${maxFiles}`;
    const QRCode = await getQrCode();
    const qrCodeDataUrl = await QRCode.toDataURL(uploadUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: "#0a2618",
        light: "#ffffff",
      },
    });

    const session = {
      sessionId,
      pin,
      failedPinAttempts: 0,
      lockedUntil: 0,
      lanIp,
      port,
      maxFiles,
      createdAt: Date.now(),
      expiresAt,
      status: "PENDING",
      files: [],
      fileData: null,
    };
    evidenceUploadSessions.set(sessionId, session);

    // Resolve optional authenticated actor from session cookie when available; P2P kiosk portal may also run unauthenticated
    let actor = getActor(req);
    const cookieToken = parseCookie(req.headers.cookie, "svms_session");
    if (cookieToken && !req.auth) {
      try {
        const sessionHash = crypto.createHash("sha256").update(cookieToken).digest("hex");
        const authRow = await getAsync(
          `SELECT account_type, account_id FROM auth_sessions WHERE session_hash = ? AND datetime(expires_at) > datetime('now') LIMIT 1`,
          [sessionHash],
        );
        if (authRow?.account_type === "admin") {
          actor = { adminId: authRow.account_id, ipAddress: getClientIp(req) };
        } else if (authRow?.account_type === "sub_admin") {
          actor = { subAdminId: authRow.account_id, ipAddress: getClientIp(req) };
        }
      } catch {
        // Fallback safely to IP-only actor
      }
    }

    await insertActivityLog(
      actor,
      "add",
      "Evidence Transfer Session",
      `Initialized multi-evidence QR upload session (${sessionId.slice(0, 8)}, max ${maxFiles})`,
    );

    res.json({
      success: true,
      sessionId,
      pin,
      lanIp,
      port,
      maxFiles,
      uploadUrl,
      qrCodeDataUrl,
      expiresAt,
    });
  } catch (err) {
    console.error("Failed to initialize evidence transfer session:", err);
    res.status(500).json({ error: "Failed to initialize evidence transfer session." });
  }
});

app.get("/api/evidence-transfer/session/:sessionId", (req, res) => {
  const { sessionId } = req.params;
  const session = evidenceUploadSessions.get(sessionId);
  if (!session) {
    return res.status(404).json({ error: "Session not found or has expired." });
  }
  if (Date.now() > session.expiresAt) {
    evidenceUploadSessions.delete(sessionId);
    return res.status(410).json({ error: "Evidence upload session has expired." });
  }
  const files = Array.isArray(session.files) ? session.files : session.fileData ? [session.fileData] : [];
  res.json({
    success: true,
    sessionId: session.sessionId,
    status: session.status,
    maxFiles: session.maxFiles || 10,
    count: files.length,
    expiresAt: session.expiresAt,
    files,
    fileData: session.fileData || null,
  });
});

app.post("/api/evidence-transfer/upload", (req, res, next) => {
  complaintEvidenceUpload.array("evidence", 10)(req, res, (error) => {
    if (error) {
      const status = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(status).json({
        error: error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE"
          ? "Each evidence file must be 10 MB or smaller."
          : error.message || "Failed to process uploaded file(s).",
      });
    }
    next();
  });
}, (req, res) => {
  try {
    const sessionId = (req.body?.session || req.query?.session || "").trim();
    const pin = (req.body?.pin || req.query?.pin || "").trim();
    if (!sessionId) {
      return res.status(400).json({ error: "Session token is required." });
    }
    const session = evidenceUploadSessions.get(sessionId);
    if (!session) {
      return res.status(404).json({ error: "Session not found or has expired." });
    }
    if (Date.now() > session.expiresAt) {
      cleanupEvidenceSessionFiles(session);
      evidenceUploadSessions.delete(sessionId);
      return res.status(410).json({ error: "Session has expired. Please refresh the QR code on the kiosk." });
    }
    if (session.lockedUntil && Date.now() < session.lockedUntil) {
      return res.status(429).json({
        error: "Too many incorrect PIN attempts. Refresh the QR code on the kiosk to start a new upload session.",
      });
    }
    if (session.pin !== pin) {
      session.failedPinAttempts = (session.failedPinAttempts || 0) + 1;
      if (session.failedPinAttempts >= 5) {
        session.lockedUntil = session.expiresAt;
        return res.status(429).json({
          error: "Session locked after 5 failed PIN attempts. Please generate a new QR code on the kiosk.",
        });
      }
      return res.status(403).json({ error: "Invalid 4-digit PIN. Please enter the PIN shown on the kiosk screen." });
    }
    session.failedPinAttempts = 0;
    const incomingFiles = Array.isArray(req.files) && req.files.length > 0
      ? req.files
      : req.file
        ? [req.file]
        : [];
    if (incomingFiles.length === 0) {
      return res.status(400).json({ error: "No evidence files were selected." });
    }
    const existingFiles = Array.isArray(session.files) ? session.files : [];
    const sessionLimit = session.maxFiles || 10;
    if (existingFiles.length + incomingFiles.length > sessionLimit) {
      const remaining = Math.max(0, sessionLimit - existingFiles.length);
      return res.status(400).json({
        error: remaining === 0
          ? `Maximum of ${sessionLimit} evidence files already attached for this session.`
          : `You can only upload ${remaining} more file(s) in this session (limit: ${sessionLimit}).`,
      });
    }
    for (const file of incomingFiles) {
      if (!hasValidEvidenceSignature(file)) {
        return res.status(400).json({
          error: `File format verification failed for "${file.originalname}". Supported formats are JPG, PNG, PDF, and MP4.`,
        });
      }
    }

    const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
    const uploadedAt = new Date().toISOString();
    const ingestedFiles = incomingFiles.map((file, idx) => {
      const sha256Hash = crypto.createHash("sha256").update(file.buffer).digest("hex");
      const ext = path.extname(file.originalname).toLowerCase();
      const baseSafeName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 50) || "evidence";
      const storedFileName = `${sessionId}_${Date.now()}_${idx}_${baseSafeName}${ext}`;
      const targetPath = path.join(EVIDENCE_STORAGE_DIR, storedFileName);
      if (!fs.existsSync(EVIDENCE_STORAGE_DIR)) {
        fs.mkdirSync(EVIDENCE_STORAGE_DIR, { recursive: true });
      }
      fs.writeFileSync(targetPath, encryptVaultFileBuffer(file.buffer));

      return {
        fileName: storedFileName,
        originalName: file.originalname,
        mimeType: EVIDENCE_MIME_TYPES[ext] || file.mimetype,
        fileSize: file.size,
        sha256Hash,
        uploadedAt,
        downloadUrl: `/api/evidence-transfer/file/${storedFileName}`,
        description,
      };
    });

    session.files = [...existingFiles, ...ingestedFiles];
    session.fileData = ingestedFiles[ingestedFiles.length - 1];
    session.status = "UPLOADED";

    res.json({
      success: true,
      message: `${ingestedFiles.length} evidence file${ingestedFiles.length === 1 ? "" : "s"} successfully ingested by local kiosk.`,
      files: ingestedFiles,
      sessionTotal: session.files.length,
      maxFiles: sessionLimit,
      fileName: session.fileData.originalName,
      fileSize: session.fileData.fileSize,
      sha256Hash: session.fileData.sha256Hash,
      downloadUrl: session.fileData.downloadUrl,
    });
  } catch (err) {
    console.error("Error processing evidence transfer upload:", err);
    res.status(500).json({ error: "Failed to store transferred evidence." });
  }
});

app.get("/api/evidence-transfer/file/:filename", (req, res) => {
  if (!isLoopbackAddress(req)) {
    return res.status(403).json({ error: "Staged evidence retrieval is restricted to the local kiosk host." });
  }
  const filename = path.basename(req.params.filename);
  let matchedSession = false;
  for (const session of evidenceUploadSessions.values()) {
    if (Date.now() > session.expiresAt) continue;
    const files = Array.isArray(session.files) ? session.files : session.fileData ? [session.fileData] : [];
    if (files.some((f) => f && f.fileName === filename)) {
      matchedSession = true;
      break;
    }
  }
  if (!matchedSession) {
    return res.status(404).json({ error: "Evidence file session has expired or is invalid." });
  }
  const filePath = path.join(EVIDENCE_STORAGE_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "Evidence file not found." });
  }
  const ext = path.extname(filename).toLowerCase();
  const contentType = EVIDENCE_MIME_TYPES[ext] || "application/octet-stream";
  try {
    const plainBuffer = decryptVaultFileBuffer(fs.readFileSync(filePath));
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
    return res.send(plainBuffer);
  } catch (err) {
    console.error("Failed to decrypt staged evidence file:", err);
    return res.status(500).json({ error: "Failed to read staged evidence file." });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// EDITABLE STUDENT HANDBOOK FILE ENGINE & REVISION API
// ══════════════════════════════════════════════════════════════════════════════

const HANDBOOK_SCOPES = {
  master: {
    scope: "master",
    label: "Institutional Master",
    department: "All Departments (Master Baseline)",
    filename: "master.md",
  },
  elementary: {
    scope: "elementary",
    label: "Elementary Department",
    department: "Elementary",
    filename: "elementary.md",
  },
  "junior-high": {
    scope: "junior-high",
    label: "Junior High School",
    department: "Junior High School",
    filename: "junior-high.md",
  },
  "senior-high": {
    scope: "senior-high",
    label: "Senior High School",
    department: "Senior High School",
    filename: "senior-high.md",
  },
  college: {
    scope: "college",
    label: "College / Higher Education",
    department: "College",
    filename: "college.md",
  },
};

const normalizeHandbookScope = (value) => {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw || raw === "master" || raw === "all" || raw === "institutional") return "master";
  if (raw === "elementary" || raw.includes("elem")) return "elementary";
  if (raw === "junior-high" || raw === "jh" || raw.includes("junior high")) return "junior-high";
  if (raw === "senior-high" || raw === "sh" || raw.includes("senior high")) return "senior-high";
  if (raw === "college" || raw.includes("higher ed")) return "college";
  return null;
};

const resolveSubAdminHandbookScope = (req) => {
  const group = departmentGroup(req.auth?.department);
  if (group === "elementary") return "elementary";
  if (group === "junior high school") return "junior-high";
  if (group === "senior high school") return "senior-high";
  if (group === "college") return "college";
  return null;
};

const canReadHandbookScope = (req, scope) => {
  if (!HANDBOOK_SCOPES[scope]) return false;
  if (req.auth?.accountType === "admin") return true;
  if (scope === "master") return true;
  return resolveSubAdminHandbookScope(req) === scope;
};

const canModifyHandbookScope = (req, scope) => {
  if (!HANDBOOK_SCOPES[scope]) return false;
  // Only Super Admin and Associate Super Admin (stored in the `admin` table) may revise handbook files
  return req.auth?.accountType === "admin";
};

const ensureHandbookBaselineFiles = () => {
  for (const dir of [HANDBOOK_STORAGE_DIR, HANDBOOK_HISTORY_DIR, HANDBOOK_ATTACHMENTS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
  const bundledDir = process.env.SVMS_BUNDLED_HANDBOOK_DIR
    ? path.resolve(process.env.SVMS_BUNDLED_HANDBOOK_DIR)
    : path.join(__dirname, "db", "handbooks");
  const defaultPath = path.join(HANDBOOK_STORAGE_DIR, "default-2025.md");
  const masterPath = path.join(HANDBOOK_STORAGE_DIR, "master.md");
  const bundledDefault = path.join(bundledDir, "default-2025.md");
  const bundledMaster = path.join(bundledDir, "master.md");

  if (!fs.existsSync(defaultPath) && fs.existsSync(bundledDefault)) {
    fs.copyFileSync(bundledDefault, defaultPath);
  }
  if (!fs.existsSync(masterPath)) {
    if (fs.existsSync(defaultPath)) {
      fs.copyFileSync(defaultPath, masterPath);
    } else if (fs.existsSync(bundledMaster)) {
      fs.copyFileSync(bundledMaster, masterPath);
    } else {
      fs.writeFileSync(
        masterPath,
        [
          "---",
          "title: Marcelino Fule Memorial College — Student Handbook",
          "department: All Departments (Master Baseline)",
          "edition: Revised 2025",
          "effectiveDate: 2025-06-01",
          "revisionSummary: Initial Student Handbook File",
          "updatedBy: System",
          `updatedAt: ${new Date().toISOString()}`,
          "---",
          "",
          '<!-- @page {"tag":"COVER","title":"Student Handbook"} -->',
          "# Marcelino Fule Memorial College",
          "",
          "Edit this handbook file or import a revised `.md`, `.txt`, or `.docx` document.",
          "",
        ].join("\n"),
        "utf8",
      );
    }
  }
};

const stripMarkdownToSearchText = (markdown) =>
  String(markdown || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/^:::\s*[a-zA-Z0-9_-]*.*$/gm, " ")
    .replace(/[#>*_`~|\[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const sanitizeYamlValue = (value) =>
  String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim();

const parseYamlFrontmatterBlock = (rawText) => {
  const normalized = String(rawText || "").replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return { metadata: {}, body: normalized };
  }
  const metadata = {};
  for (const line of match[1].split("\n")) {
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim();
    let val = line.slice(colonIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    metadata[key] = val;
  }
  return { metadata, body: match[2] };
};

const chunkMarkdownByHeadings = (body) => {
  const cleanBody = String(body || "").trim();
  if (!cleanBody) {
    return [
      {
        id: "1",
        tag: "SECTION 1",
        title: "Handbook Overview",
        markdown: "",
        searchText: "",
      },
    ];
  }

  const lines = cleanBody.split("\n");
  const sections = [];
  let currentTitle = "Handbook Overview";
  let currentLines = [];

  for (const line of lines) {
    const hMatch = line.match(/^#{1,2}\s+(.+?)\s*$/);
    if (hMatch && currentLines.join("\n").trim().length > 180) {
      sections.push({
        tag: sections.length === 0 ? "COVER" : `SECTION ${sections.length}`,
        title: currentTitle,
        markdown: currentLines.join("\n").trim(),
      });
      currentTitle = hMatch[1].replace(/\*\*/g, "").trim();
      currentLines = [line];
    } else {
      if (sections.length === 0 && currentLines.length === 0 && hMatch) {
        currentTitle = hMatch[1].replace(/\*\*/g, "").trim();
      }
      currentLines.push(line);
    }
  }

  if (currentLines.length > 0) {
    sections.push({
      tag: sections.length === 0 ? "COVER" : `SECTION ${sections.length}`,
      title: currentTitle,
      markdown: currentLines.join("\n").trim(),
    });
  }

  return sections.map((sec, idx) => ({
    id: String(idx + 1),
    tag: sec.tag,
    title: sec.title,
    markdown: sec.markdown,
    searchText: stripMarkdownToSearchText(`${sec.tag} ${sec.title} ${sec.markdown}`),
  }));
};

const parseHandbookMarkdown = (rawText, scopeInfo = HANDBOOK_SCOPES.master) => {
  const { metadata: rawMeta, body } = parseYamlFrontmatterBlock(rawText);
  const metadata = {
    title: rawMeta.title || "Marcelino Fule Memorial College — Student Handbook",
    department: rawMeta.department || scopeInfo.department,
    edition: rawMeta.edition || "Revised 2025",
    effectiveDate: rawMeta.effectiveDate || new Date().toISOString().slice(0, 10),
    revisionSummary: rawMeta.revisionSummary || "Official Student Handbook",
    updatedBy: rawMeta.updatedBy || "Administration",
    updatedAt: rawMeta.updatedAt || new Date().toISOString(),
    attachmentFile: rawMeta.attachmentFile || "",
    attachmentOriginalName: rawMeta.attachmentOriginalName || "",
    attachmentUploadedAt: rawMeta.attachmentUploadedAt || "",
  };

  const markerRegex = /<!--\s*@page\s+(\{[\s\S]*?\})\s*-->/g;
  const matches = [...body.matchAll(markerRegex)];

  let pages = [];
  if (matches.length === 0) {
    pages = chunkMarkdownByHeadings(body);
  } else {
    for (let i = 0; i < matches.length; i += 1) {
      const m = matches[i];
      let pageMeta = { tag: `SECTION ${i + 1}`, title: `Section ${i + 1}` };
      try {
        const parsed = JSON.parse(m[1]);
        pageMeta = {
          tag: String(parsed.tag || `SECTION ${i + 1}`).trim() || `SECTION ${i + 1}`,
          title: String(parsed.title || `Section ${i + 1}`).trim() || `Section ${i + 1}`,
        };
      } catch {
        // Fallback to default tag/title if marker JSON is malformed
      }
      const startIdx = (m.index ?? 0) + m[0].length;
      const endIdx = i + 1 < matches.length ? (matches[i + 1].index ?? body.length) : body.length;
      const markdown = body.slice(startIdx, endIdx).trim();
      pages.push({
        id: String(i + 1),
        tag: pageMeta.tag,
        title: pageMeta.title,
        markdown,
        searchText: stripMarkdownToSearchText(`${pageMeta.tag} ${pageMeta.title} ${markdown}`),
      });
    }
  }

  return { metadata, pages };
};

const serializeHandbookMarkdown = (metadata, pages) => {
  const orderedKeys = [
    "title",
    "department",
    "edition",
    "effectiveDate",
    "revisionSummary",
    "updatedBy",
    "updatedAt",
    "attachmentFile",
    "attachmentOriginalName",
    "attachmentUploadedAt",
  ];
  const fmLines = ["---"];
  for (const key of orderedKeys) {
    const val = sanitizeYamlValue(metadata[key] ?? "");
    if (key.startsWith("attachment") && !val) continue;
    fmLines.push(`${key}: ${val}`);
  }
  fmLines.push("---", "");

  const pageBlocks = (Array.isArray(pages) ? pages : []).map((page, idx) => {
    const tag = sanitizeYamlValue(page?.tag || `SECTION ${idx + 1}`) || `SECTION ${idx + 1}`;
    const title = sanitizeYamlValue(page?.title || `Section ${idx + 1}`) || `Section ${idx + 1}`;
    const marker = `<!-- @page ${JSON.stringify({ tag, title })} -->`;
    const content = String(page?.markdown ?? "").replace(/\r\n/g, "\n").trim();
    return `${marker}\n${content}`;
  });

  return `${fmLines.join("\n")}\n${pageBlocks.join("\n\n")}\n`;
};

const decodeXmlEntities = (str) =>
  String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");

const extractEntryFromZipBuffer = (zipBuffer, targetEntryName) => {
  if (!Buffer.isBuffer(zipBuffer) || zipBuffer.length < 22) {
    throw new Error("Invalid archive buffer.");
  }
  // Locate End of Central Directory (PK\x05\x06)
  let eocdOffset = -1;
  const searchStart = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= searchStart; i -= 1) {
    if (
      zipBuffer[i] === 0x50 &&
      zipBuffer[i + 1] === 0x4b &&
      zipBuffer[i + 2] === 0x05 &&
      zipBuffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("Uploaded DOCX archive is corrupted or unreadable.");
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  let cursor = centralDirOffset;

  for (let idx = 0; idx < totalEntries && cursor + 46 <= zipBuffer.length; idx += 1) {
    if (zipBuffer.readUInt32LE(cursor) !== 0x02014b50) break;
    const compressionMethod = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const nameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);
    const fileName = zipBuffer.toString("utf8", cursor + 46, cursor + 46 + nameLen);
    cursor += 46 + nameLen + extraLen + commentLen;

    if (fileName !== targetEntryName) continue;

    if (localHeaderOffset + 30 > zipBuffer.length || zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error("Corrupt local file header inside DOCX archive.");
    }
    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedSlice = zipBuffer.subarray(dataStart, dataStart + compressedSize);
    if (compressionMethod === 0) return compressedSlice;
    if (compressionMethod === 8) return zlib.inflateRawSync(compressedSlice);
    throw new Error(`Unsupported ZIP compression method (${compressionMethod}) in DOCX file.`);
  }
  return null;
};

const extractMarkdownFromDocx = (buffer) => {
  const xmlBytes = extractEntryFromZipBuffer(buffer, "word/document.xml");
  if (!xmlBytes) {
    throw new Error("The uploaded .docx file does not contain word/document.xml.");
  }
  const xml = xmlBytes.toString("utf8");
  const extractParagraphText = (pXml) => {
    const textParts = [];
    const tokenRegex = /<w:(?:t|tab|br)[^>]*(?:\/>|>([\s\S]*?)<\/w:t>)/g;
    let match;
    while ((match = tokenRegex.exec(pXml)) !== null) {
      const fullTag = match[0];
      if (fullTag.startsWith("<w:tab")) textParts.push(" ");
      else if (fullTag.startsWith("<w:br")) textParts.push("\n");
      else if (match[1] !== undefined) textParts.push(decodeXmlEntities(match[1]));
    }
    return textParts.join("").replace(/[ \t]+/g, " ").trim();
  };

  // Walk top-level paragraphs and tables in word/document.xml body
  const bodyMatch = xml.match(/<w:body>([\s\S]*?)<\/w:body>/);
  const bodyXml = bodyMatch ? bodyMatch[1] : xml;
  const blocks = [];
  const blockRegex = /<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>/g;
  let blockMatch;
  while ((blockMatch = blockRegex.exec(bodyXml)) !== null) {
    const chunk = blockMatch[0];
    if (chunk.startsWith("<w:tbl")) {
      const rows = [];
      const rowRegex = /<w:tr\b[\s\S]*?<\/w:tr>/g;
      let rMatch;
      while ((rMatch = rowRegex.exec(chunk)) !== null) {
        const cells = [];
        const cellRegex = /<w:tc\b[\s\S]*?<\/w:tc>/g;
        let cMatch;
        while ((cMatch = cellRegex.exec(rMatch[0])) !== null) {
          const cellParas = [];
          const pRegex = /<w:p\b[\s\S]*?<\/w:p>/g;
          let pMatch;
          while ((pMatch = pRegex.exec(cMatch[0])) !== null) {
            const txt = extractParagraphText(pMatch[0]);
            if (txt) cellParas.push(txt);
          }
          cells.push(cellParas.join(" ").replace(/\|/g, "\\|"));
        }
        if (cells.some(Boolean)) rows.push(cells);
      }
      if (rows.length > 0) {
        const colCount = Math.max(...rows.map((r) => r.length));
        const normRow = (r) =>
          `| ${Array.from({ length: colCount }, (_, i) => r[i] || "").join(" | ")} |`;
        const tableLines = [
          normRow(rows[0]),
          `| ${Array.from({ length: colCount }, () => ":---").join(" | ")} |`,
          ...rows.slice(1).map(normRow),
        ];
        blocks.push(tableLines.join("\n"));
      }
    } else {
      const text = extractParagraphText(chunk);
      if (!text) continue;
      const styleMatch = chunk.match(/<w:pStyle\s+w:val="([^"]+)"/);
      const styleName = (styleMatch?.[1] || "").toLowerCase();
      const hasListPr = /<w:numPr\b/.test(chunk);
      if (styleName.includes("title") || styleName === "heading1") {
        blocks.push(`# ${text}`);
      } else if (styleName.includes("heading2") || styleName.includes("subtitle")) {
        blocks.push(`## ${text}`);
      } else if (styleName.includes("heading")) {
        blocks.push(`### ${text}`);
      } else if (hasListPr) {
        blocks.push(`- ${text}`);
      } else {
        blocks.push(text);
      }
    }
  }

  return blocks.join("\n\n").trim();
};

const saveHandbookRevisionBackup = (scopeKey, sourceFilePath) => {
  if (!fs.existsSync(sourceFilePath)) return null;
  const scopeHistDir = path.join(HANDBOOK_HISTORY_DIR, scopeKey);
  if (!fs.existsSync(scopeHistDir)) {
    fs.mkdirSync(scopeHistDir, { recursive: true });
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupName = `rev-${stamp}.md`;
  const backupPath = path.join(scopeHistDir, backupName);
  fs.copyFileSync(sourceFilePath, backupPath);

  const files = fs
    .readdirSync(scopeHistDir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .reverse();
  for (const stale of files.slice(30)) {
    try {
      fs.unlinkSync(path.join(scopeHistDir, stale));
    } catch {
      // Ignore cleanup errors for old snapshots
    }
  }
  return backupName;
};

const listHandbookRevisions = (scopeKey) => {
  const scopeHistDir = path.join(HANDBOOK_HISTORY_DIR, scopeKey);
  if (!fs.existsSync(scopeHistDir)) return [];
  const files = fs
    .readdirSync(scopeHistDir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .reverse();
  return files.slice(0, 20).map((fileName) => {
    const fullPath = path.join(scopeHistDir, fileName);
    const stat = fs.statSync(fullPath);
    const { metadata } = parseYamlFrontmatterBlock(fs.readFileSync(fullPath, "utf8"));
    return {
      fileName,
      edition: metadata.edition || "Revision Snapshot",
      effectiveDate: metadata.effectiveDate || "",
      revisionSummary: metadata.revisionSummary || "Previous handbook version",
      updatedBy: metadata.updatedBy || "Administrator",
      updatedAt: metadata.updatedAt || stat.mtime.toISOString(),
      sizeBytes: stat.size,
    };
  });
};

const buildHandbookPayload = (req, requestedScope) => {
  ensureHandbookBaselineFiles();
  const scopeInfo = HANDBOOK_SCOPES[requestedScope];
  const scopeFilePath = path.join(HANDBOOK_STORAGE_DIR, scopeInfo.filename);
  const masterFilePath = path.join(HANDBOOK_STORAGE_DIR, HANDBOOK_SCOPES.master.filename);
  const hasOverride = requestedScope === "master" || fs.existsSync(scopeFilePath);
  const activeFilePath = hasOverride ? scopeFilePath : masterFilePath;
  const rawMarkdown = fs.readFileSync(activeFilePath, "utf8");
  const stat = fs.statSync(activeFilePath);
  const { metadata, pages } = parseHandbookMarkdown(rawMarkdown, scopeInfo);

  const scopesSummary = Object.values(HANDBOOK_SCOPES).map((entry) => ({
    scope: entry.scope,
    label: entry.label,
    filename: entry.filename,
    hasOverride: entry.scope === "master" ? true : fs.existsSync(path.join(HANDBOOK_STORAGE_DIR, entry.filename)),
  }));

  const ownAttachmentName = metadata.attachmentFile ? path.basename(metadata.attachmentFile) : "";
  const attachmentDiskPath = ownAttachmentName ? path.join(HANDBOOK_ATTACHMENTS_DIR, ownAttachmentName) : "";
  const attachmentExists = Boolean(ownAttachmentName && fs.existsSync(attachmentDiskPath));
  const attachmentStats = attachmentExists ? fs.statSync(attachmentDiskPath) : null;

  return {
    scope: scopeInfo.scope,
    scopeLabel: scopeInfo.label,
    source: requestedScope === "master" ? "master" : hasOverride ? "department-override" : "inherited-master",
    hasOverride,
    activeFile: path.basename(activeFilePath),
    targetFile: scopeInfo.filename,
    storagePath: path.relative(__dirname, activeFilePath).replace(/\\/g, "/"),
    canEdit: canModifyHandbookScope(req, scopeInfo.scope),
    canEditMaster: req.auth?.accountType === "admin",
    isSuperAdmin: req.auth?.accountType === "admin",
    assignedScope: resolveSubAdminHandbookScope(req),
    metadata,
    pages,
    rawMarkdown,
    fileStats: {
      sizeBytes: stat.size,
      modifiedAt: stat.mtime.toISOString(),
      pageCount: pages.length,
    },
    attachment: attachmentExists
      ? {
        filename: ownAttachmentName,
        originalName: metadata.attachmentOriginalName || ownAttachmentName,
        uploadedAt: metadata.attachmentUploadedAt || attachmentStats?.mtime.toISOString() || "",
        sizeBytes: attachmentStats?.size || 0,
        url: `/api/handbook/attachment?scope=${encodeURIComponent(hasOverride ? scopeInfo.scope : "master")}`,
        inheritedFromMaster: !hasOverride && requestedScope !== "master",
      }
      : null,
    revisions: listHandbookRevisions(scopeInfo.scope),
    scopes: scopesSummary,
  };
};

const handbookImportUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (![".md", ".markdown", ".txt", ".docx"].includes(ext)) {
      callback(new Error("Handbook import must be a .md, .markdown, .txt, or .docx file."));
      return;
    }
    callback(null, true);
  },
});

const handbookPdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== ".pdf") {
      callback(new Error("Official circular attachment must be a PDF (.pdf) file."));
      return;
    }
    callback(null, true);
  },
});

const resolveRequestedScopeForRequest = (req, explicitScope) => {
  const normalized = explicitScope ? normalizeHandbookScope(explicitScope) : null;
  if (explicitScope && !normalized) return null;
  if (normalized) return normalized;
  if (req.auth?.accountType === "admin") return "master";
  return resolveSubAdminHandbookScope(req) || "master";
};

app.get("/api/handbook", (req, res) => {
  try {
    const scope = resolveRequestedScopeForRequest(req, req.query.scope);
    if (!scope || !canReadHandbookScope(req, scope)) {
      return res.status(403).json({ error: "You are not authorized to access this handbook scope." });
    }
    res.json(buildHandbookPayload(req, scope));
  } catch (error) {
    console.error("Failed to read handbook file:", error);
    res.status(500).json({ error: "Failed to load the Student Handbook file." });
  }
});

app.put("/api/handbook", async (req, res) => {
  try {
    const scope = resolveRequestedScopeForRequest(req, req.body?.scope || req.query.scope);
    if (!scope || !HANDBOOK_SCOPES[scope]) {
      return res.status(400).json({ error: "Invalid handbook scope." });
    }
    if (!canModifyHandbookScope(req, scope)) {
      return res.status(403).json({ error: "Only the Super Admin and Associate Super Admin have the authority to revise the Student Handbook." });
    }

    ensureHandbookBaselineFiles();
    const scopeInfo = HANDBOOK_SCOPES[scope];
    const targetPath = path.join(HANDBOOK_STORAGE_DIR, scopeInfo.filename);
    const actorName = req.auth?.username || "Administrator";
    const nowIso = new Date().toISOString();

    let nextRaw = "";
    let parsedMeta;
    let parsedPages;

    if (typeof req.body?.rawMarkdown === "string" && req.body.rawMarkdown.trim().length > 0) {
      const parsed = parseHandbookMarkdown(req.body.rawMarkdown, scopeInfo);
      parsedMeta = {
        ...parsed.metadata,
        updatedBy: actorName,
        updatedAt: nowIso,
      };
      parsedPages = parsed.pages;
      nextRaw = serializeHandbookMarkdown(parsedMeta, parsedPages);
    } else if (Array.isArray(req.body?.pages) && req.body.pages.length > 0) {
      const existing = buildHandbookPayload(req, scope);
      const inputMeta = req.body.metadata || {};
      parsedMeta = {
        ...existing.metadata,
        title: String(inputMeta.title ?? existing.metadata.title).trim() || existing.metadata.title,
        department: String(inputMeta.department ?? existing.metadata.department).trim() || scopeInfo.department,
        edition: String(inputMeta.edition ?? existing.metadata.edition).trim() || existing.metadata.edition,
        effectiveDate: String(inputMeta.effectiveDate ?? existing.metadata.effectiveDate).trim() || nowIso.slice(0, 10),
        revisionSummary: String(inputMeta.revisionSummary ?? existing.metadata.revisionSummary).trim() || "Updated handbook revision",
        updatedBy: actorName,
        updatedAt: nowIso,
      };
      parsedPages = req.body.pages.map((p, idx) => ({
        tag: String(p?.tag || `SECTION ${idx + 1}`).trim() || `SECTION ${idx + 1}`,
        title: String(p?.title || `Section ${idx + 1}`).trim() || `Section ${idx + 1}`,
        markdown: String(p?.markdown ?? "").trim(),
      }));
      nextRaw = serializeHandbookMarkdown(parsedMeta, parsedPages);
    } else {
      return res.status(400).json({ error: "Provide non-empty handbook pages or rawMarkdown content." });
    }

    saveHandbookRevisionBackup(scope, targetPath);
    fs.writeFileSync(targetPath, nextRaw, "utf8");

    await insertActivityLog(
      getActor(req),
      "edit",
      `Handbook:${scopeInfo.filename}`,
      `Updated ${scopeInfo.label} Student Handbook (${parsedMeta.edition}, ${parsedPages.length} sections) — ${parsedMeta.revisionSummary}`,
      getClientIp(req),
    );

    res.json({
      message: `${scopeInfo.label} handbook saved to ${scopeInfo.filename}.`,
      ...buildHandbookPayload(req, scope),
    });
  } catch (error) {
    console.error("Failed to update handbook file:", error);
    res.status(500).json({ error: "Failed to save Student Handbook changes." });
  }
});

app.post("/api/handbook/import", (req, res) => {
  handbookImportUpload.single("file")(req, res, async (uploadErr) => {
    if (uploadErr) {
      const status = uploadErr instanceof multer.MulterError && uploadErr.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(status).json({ error: uploadErr.message || "Invalid handbook import file." });
    }
    try {
      const scope = resolveRequestedScopeForRequest(req, req.body?.scope || req.query.scope);
      if (!scope || !HANDBOOK_SCOPES[scope]) {
        return res.status(400).json({ error: "Invalid handbook scope." });
      }
      if (!canModifyHandbookScope(req, scope)) {
        return res.status(403).json({ error: "Only the Super Admin and Associate Super Admin have the authority to revise the Student Handbook." });
      }
      if (!req.file || !req.file.buffer?.length) {
        return res.status(400).json({ error: "Select a .md, .txt, or .docx handbook file to import." });
      }

      ensureHandbookBaselineFiles();
      const scopeInfo = HANDBOOK_SCOPES[scope];
      const ext = path.extname(req.file.originalname).toLowerCase();
      let importedText = "";

      if (ext === ".docx") {
        importedText = extractMarkdownFromDocx(req.file.buffer);
      } else {
        importedText = req.file.buffer.toString("utf8").replace(/^\uFEFF/, "");
      }

      if (!importedText || !importedText.trim()) {
        return res.status(400).json({ error: "The uploaded file did not contain readable text." });
      }

      const existing = buildHandbookPayload(req, scope);
      const parsed = parseHandbookMarkdown(importedText, scopeInfo);
      const actorName = req.auth?.username || "Administrator";
      const nowIso = new Date().toISOString();

      const nextMeta = {
        ...existing.metadata,
        ...parsed.metadata,
        department: parsed.metadata.department || scopeInfo.department,
        edition: String(req.body?.edition || parsed.metadata.edition || existing.metadata.edition).trim(),
        effectiveDate: String(req.body?.effectiveDate || parsed.metadata.effectiveDate || nowIso.slice(0, 10)).trim(),
        revisionSummary: String(
          req.body?.revisionSummary || `Imported revision from ${req.file.originalname}`,
        ).trim(),
        updatedBy: actorName,
        updatedAt: nowIso,
      };

      const serialized = serializeHandbookMarkdown(nextMeta, parsed.pages);
      const targetPath = path.join(HANDBOOK_STORAGE_DIR, scopeInfo.filename);
      saveHandbookRevisionBackup(scope, targetPath);
      fs.writeFileSync(targetPath, serialized, "utf8");

      await insertActivityLog(
        getActor(req),
        "edit",
        `HandbookImport:${scopeInfo.filename}`,
        `Imported "${req.file.originalname}" into ${scopeInfo.label} Student Handbook (${parsed.pages.length} sections)`,
        getClientIp(req),
      );

      res.json({
        message: `Imported ${req.file.originalname} into ${scopeInfo.filename}.`,
        ...buildHandbookPayload(req, scope),
      });
    } catch (error) {
      console.error("Failed to import handbook file:", error);
      res.status(400).json({ error: error?.message || "Could not import the uploaded handbook file." });
    }
  });
});

app.get("/api/handbook/download", (req, res) => {
  try {
    const scope = resolveRequestedScopeForRequest(req, req.query.scope);
    if (!scope || !canReadHandbookScope(req, scope)) {
      return res.status(403).json({ error: "You are not authorized to download this handbook file." });
    }
    const payload = buildHandbookPayload(req, scope);
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="MFMC-Student-Handbook-${scope}.md"`,
    );
    res.send(payload.rawMarkdown);
  } catch (error) {
    console.error("Failed to download handbook file:", error);
    res.status(500).json({ error: "Failed to download the Student Handbook file." });
  }
});

app.post("/api/handbook/attachment", (req, res) => {
  handbookPdfUpload.single("file")(req, res, async (uploadErr) => {
    if (uploadErr) {
      const status = uploadErr instanceof multer.MulterError && uploadErr.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(status).json({ error: uploadErr.message || "Invalid PDF circular attachment." });
    }
    try {
      const scope = resolveRequestedScopeForRequest(req, req.body?.scope || req.query.scope);
      if (!scope || !HANDBOOK_SCOPES[scope]) {
        return res.status(400).json({ error: "Invalid handbook scope." });
      }
      if (!canModifyHandbookScope(req, scope)) {
        return res.status(403).json({ error: "Only the Super Admin and Associate Super Admin have the authority to revise the Student Handbook." });
      }
      if (!req.file || !hasValidEvidenceSignature(req.file)) {
        return res.status(400).json({ error: "Attachment must be a valid PDF file (%PDF- signature verified)." });
      }

      ensureHandbookBaselineFiles();
      const scopeInfo = HANDBOOK_SCOPES[scope];
      const existing = buildHandbookPayload(req, scope);
      const attachmentName = `${scope}-circular.pdf`;
      const attachmentPath = path.join(HANDBOOK_ATTACHMENTS_DIR, attachmentName);
      fs.writeFileSync(attachmentPath, req.file.buffer);

      const nowIso = new Date().toISOString();
      const actorName = req.auth?.username || "Administrator";
      const nextMeta = {
        ...existing.metadata,
        updatedBy: actorName,
        updatedAt: nowIso,
        attachmentFile: attachmentName,
        attachmentOriginalName: req.file.originalname,
        attachmentUploadedAt: nowIso,
      };
      const targetPath = path.join(HANDBOOK_STORAGE_DIR, scopeInfo.filename);
      saveHandbookRevisionBackup(scope, targetPath);
      fs.writeFileSync(targetPath, serializeHandbookMarkdown(nextMeta, existing.pages), "utf8");

      await insertActivityLog(
        getActor(req),
        "add",
        `HandbookCircular:${scope}`,
        `Attached official PDF revision circular "${req.file.originalname}" to ${scopeInfo.label} handbook`,
        getClientIp(req),
      );

      res.json({
        message: `Attached official PDF circular "${req.file.originalname}".`,
        ...buildHandbookPayload(req, scope),
      });
    } catch (error) {
      console.error("Failed to upload handbook PDF circular:", error);
      res.status(500).json({ error: "Failed to attach official PDF circular." });
    }
  });
});

app.get("/api/handbook/attachment", (req, res) => {
  try {
    const scope = resolveRequestedScopeForRequest(req, req.query.scope);
    if (!scope || !canReadHandbookScope(req, scope)) {
      return res.status(403).json({ error: "You are not authorized to view this PDF circular." });
    }
    const payload = buildHandbookPayload(req, scope);
    if (!payload.attachment?.filename) {
      return res.status(404).json({ error: "No official PDF circular is attached to this handbook scope." });
    }
    const diskPath = path.join(HANDBOOK_ATTACHMENTS_DIR, path.basename(payload.attachment.filename));
    if (!fs.existsSync(diskPath)) {
      return res.status(404).json({ error: "Attached PDF file was not found on disk." });
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${encodeURIComponent(payload.attachment.originalName || payload.attachment.filename)}"`,
    );
    fs.createReadStream(diskPath).pipe(res);
  } catch (error) {
    console.error("Failed to serve handbook PDF circular:", error);
    res.status(500).json({ error: "Failed to load official PDF circular." });
  }
});

app.delete("/api/handbook/attachment", async (req, res) => {
  try {
    const scope = resolveRequestedScopeForRequest(req, req.query.scope || req.body?.scope);
    if (!scope || !HANDBOOK_SCOPES[scope]) {
      return res.status(400).json({ error: "Invalid handbook scope." });
    }
    if (!canModifyHandbookScope(req, scope)) {
      return res.status(403).json({ error: "Only the Super Admin and Associate Super Admin have the authority to revise the Student Handbook." });
    }
    const scopeInfo = HANDBOOK_SCOPES[scope];
    const targetPath = path.join(HANDBOOK_STORAGE_DIR, scopeInfo.filename);
    const existing = buildHandbookPayload(req, scope);
    if (!existing.attachment?.filename || existing.attachment.inheritedFromMaster) {
      return res.status(404).json({ error: "No department-owned PDF circular attachment exists on this scope." });
    }

    const diskPath = path.join(HANDBOOK_ATTACHMENTS_DIR, path.basename(existing.attachment.filename));
    if (fs.existsSync(diskPath)) {
      fs.unlinkSync(diskPath);
    }

    const nowIso = new Date().toISOString();
    const nextMeta = {
      ...existing.metadata,
      updatedBy: req.auth?.username || "Administrator",
      updatedAt: nowIso,
      attachmentFile: "",
      attachmentOriginalName: "",
      attachmentUploadedAt: "",
    };
    saveHandbookRevisionBackup(scope, targetPath);
    fs.writeFileSync(targetPath, serializeHandbookMarkdown(nextMeta, existing.pages), "utf8");

    await insertActivityLog(
      getActor(req),
      "delete",
      `HandbookCircular:${scope}`,
      `Removed official PDF revision circular "${existing.attachment.originalName}" from ${scopeInfo.label} handbook`,
      getClientIp(req),
    );

    res.json({
      message: "Removed official PDF circular attachment.",
      ...buildHandbookPayload(req, scope),
    });
  } catch (error) {
    console.error("Failed to delete handbook attachment:", error);
    res.status(500).json({ error: "Failed to remove official PDF circular." });
  }
});

app.post("/api/handbook/restore", async (req, res) => {
  try {
    const scope = resolveRequestedScopeForRequest(req, req.body?.scope || req.query.scope);
    if (!scope || !HANDBOOK_SCOPES[scope]) {
      return res.status(400).json({ error: "Invalid handbook scope." });
    }
    if (!canModifyHandbookScope(req, scope)) {
      return res.status(403).json({ error: "Only the Super Admin and Associate Super Admin have the authority to revise the Student Handbook." });
    }

    ensureHandbookBaselineFiles();
    const scopeInfo = HANDBOOK_SCOPES[scope];
    const targetPath = path.join(HANDBOOK_STORAGE_DIR, scopeInfo.filename);
    const target = String(req.body?.target || "").trim();
    const nowIso = new Date().toISOString();
    const actorName = req.auth?.username || "Administrator";
    let detailMsg = "";

    if (target === "master") {
      if (scope === "master") {
        return res.status(400).json({ error: "Master scope cannot inherit from itself; restore default-2025 or a revision snapshot instead." });
      }
      saveHandbookRevisionBackup(scope, targetPath);
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
      detailMsg = `Reset ${scopeInfo.label} handbook override to inherit Institutional Master`;
    } else if (target === "default-2025") {
      const defaultPath = path.join(HANDBOOK_STORAGE_DIR, "default-2025.md");
      if (!fs.existsSync(defaultPath)) {
        return res.status(404).json({ error: "Baseline default-2025.md file was not found." });
      }
      saveHandbookRevisionBackup(scope, targetPath);
      const parsedDefault = parseHandbookMarkdown(fs.readFileSync(defaultPath, "utf8"), scopeInfo);
      const nextMeta = {
        ...parsedDefault.metadata,
        department: scope === "master" ? scopeInfo.department : `${scopeInfo.department} (Revised 2025)`,
        revisionSummary: "Restored to Institutional Revised 2025 baseline",
        updatedBy: actorName,
        updatedAt: nowIso,
      };
      fs.writeFileSync(targetPath, serializeHandbookMarkdown(nextMeta, parsedDefault.pages), "utf8");
      detailMsg = `Restored ${scopeInfo.label} handbook to Revised 2025 baseline`;
    } else if (target === "revision") {
      const safeFile = path.basename(String(req.body?.revisionFileName || ""));
      if (!safeFile || !safeFile.endsWith(".md")) {
        return res.status(400).json({ error: "Specify a valid revisionFileName to restore." });
      }
      const revisionPath = path.join(HANDBOOK_HISTORY_DIR, scope, safeFile);
      if (!fs.existsSync(revisionPath)) {
        return res.status(404).json({ error: "Requested revision snapshot was not found." });
      }
      saveHandbookRevisionBackup(scope, targetPath);
      const parsedRev = parseHandbookMarkdown(fs.readFileSync(revisionPath, "utf8"), scopeInfo);
      const nextMeta = {
        ...parsedRev.metadata,
        revisionSummary: `Restored from snapshot ${safeFile}`,
        updatedBy: actorName,
        updatedAt: nowIso,
      };
      fs.writeFileSync(targetPath, serializeHandbookMarkdown(nextMeta, parsedRev.pages), "utf8");
      detailMsg = `Restored ${scopeInfo.label} handbook from revision snapshot ${safeFile}`;
    } else {
      return res.status(400).json({ error: "Invalid restore target. Use 'revision', 'master', or 'default-2025'." });
    }

    await insertActivityLog(
      getActor(req),
      "edit",
      `HandbookRestore:${scope}`,
      detailMsg,
      getClientIp(req),
    );

    res.json({
      message: detailMsg,
      ...buildHandbookPayload(req, scope),
    });
  } catch (error) {
    console.error("Failed to restore handbook revision:", error);
    res.status(500).json({ error: "Failed to restore handbook revision." });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// SQLITE-BACKED .DOCX HANDBOOK PARSER, OFFENSE MATRIX STUDIO & EXPORTER
// ══════════════════════════════════════════════════════════════════════════════

const SEED_HANDBOOK_OFFENSES = [
  {
    offense_code: "MFMC-MIN-01",
    title: "Tardiness / Absences",
    category: "Attendance & Punctuality",
    severity: "Minor",
    first_sanction: "Oral warning and attendance slip from Classroom Adviser / Guidance",
    second_sanction: "Written warning and mandatory parent/guardian notification",
    third_sanction: "Parent/Guardian conference with Guidance Counselor and Prefect of Discipline",
    description: "Habitual tardiness or unexcused absences from scheduled academic classes and official school assemblies.",
  },
  {
    offense_code: "MFMC-MIN-02",
    title: "Dress Code / Campus Policy",
    category: "Uniform & Decorum",
    severity: "Minor",
    first_sanction: "Oral reprimand and uniform compliance reminder",
    second_sanction: "Written warning recorded in Guidance Office log",
    third_sanction: "Parent/Guardian conference and written undertaking of compliance",
    description: "Failure to wear the prescribed MFMC uniform, proper footwear, ID lace, or adherence to prescribed haircut and grooming rules.",
  },
  {
    offense_code: "MFMC-MIN-03",
    title: "Dress Code Violation",
    category: "Uniform & Decorum",
    severity: "Minor",
    first_sanction: "Oral warning and immediate rectification notice",
    second_sanction: "Written reprimand with parent/guardian notice",
    third_sanction: "Parent/Guardian conference and 1-day campus service assignment",
    description: "Non-compliance with institutional dress code, civilian attire rules, earrings, make-up, or unauthorized accessories.",
  },
  {
    offense_code: "MFMC-MIN-04",
    title: "Tampering or Improper Use of School ID",
    category: "Identification & Security",
    severity: "Minor",
    first_sanction: "Oral warning and replacement ID requirement",
    second_sanction: "Temporary confiscation and written warning",
    third_sanction: "Parent/Guardian conference and official reprimand",
    description: "Lending, borrowing, defacing, tampering with, or failing to wear the official MFMC identification card inside campus.",
  },
  {
    offense_code: "MFMC-MIN-05",
    title: "Littering & Classroom Disturbance",
    category: "Campus Decorum",
    severity: "Minor",
    first_sanction: "Oral counseling and immediate classroom cleanup",
    second_sanction: "Written warning and supervised campus cleanliness duty",
    third_sanction: "Parent/Guardian conference and formal behavioral contract",
    description: "Littering, chewing gum in restricted areas, eating inside instructional rooms, or causing minor disruption during classes.",
  },
  {
    offense_code: "MFMC-MIN-06",
    title: "Unauthorized Electronic Device Usage",
    category: "Instructional Policy",
    severity: "Minor",
    first_sanction: "Verbal warning and device safekeeping until dismissal",
    second_sanction: "Device custody turned over to Guidance for parent retrieval",
    third_sanction: "Written reprimand, parent conference, and semester device restriction",
    description: "Unauthorized operation of mobile phones, gaming devices, or non-academic gadgets during class hours or examinations.",
  },
  {
    offense_code: "MFMC-MAJ-01",
    title: "Misconduct",
    category: "Disruptive Conduct",
    severity: "Major",
    first_sanction: "Written reprimand, Guidance counseling, and parent conference",
    second_sanction: "1 to 3 days in-school suspension and campus service",
    third_sanction: "Disciplinary probation (one semester) or dismissal evaluation",
    description: "Behavior that disrupts school order, campus peace, or violates established MFMC behavioral standards.",
  },
  {
    offense_code: "MFMC-MAJ-02",
    title: "Academic Dishonesty / Cheating",
    category: "Academic Integrity",
    severity: "Major",
    first_sanction: "Automatic failing mark on the test/requirement and written reprimand",
    second_sanction: "Failing grade in the subject for the grading period plus 3-day suspension",
    third_sanction: "Disciplinary probation with endorsement for non-readmission or dismissal",
    description: "Cheating during examinations or quizzes, plagiarism, unauthorized leakage of test materials, or copying graded work.",
  },
  {
    offense_code: "MFMC-MAJ-03",
    title: "Academic Dishonesty",
    category: "Academic Integrity",
    severity: "Major",
    first_sanction: "Zero score on academic assessment and Guidance intervention",
    second_sanction: "Subject failure warning, 2-day suspension, and parent conference",
    third_sanction: "Strict disciplinary probation and Administrative Committee review",
    description: "Falsification of academic outputs, plagiarism, or collusion in coursework and examinations.",
  },
  {
    offense_code: "MFMC-MAJ-04",
    title: "Disrespect to Faculty or Staff",
    category: "Respect & Authority",
    severity: "Major",
    first_sanction: "Written apology, Guidance counseling, and parent/guardian conference",
    second_sanction: "2 to 3 days suspension and behavioral probation contract",
    third_sanction: "5-day suspension and recommendation for dismissal / transfer",
    description: "Insubordination, rude remarks, or defiance toward administrators, faculty, staff, or security personnel.",
  },
  {
    offense_code: "MFMC-MAJ-05",
    title: "Disrespect to Authority",
    category: "Respect & Authority",
    severity: "Major",
    first_sanction: "Formal written reprimand and mandatory Guidance session",
    second_sanction: "Parent/Guardian conference and 3-day suspension",
    third_sanction: "Disciplinary probation or administrative exclusion",
    description: "Direct refusal to comply with lawful school directives or disrespectful conduct toward school authorities.",
  },
  {
    offense_code: "MFMC-MAJ-06",
    title: "Property Damage / Vandalism",
    category: "Campus Property",
    severity: "Major",
    first_sanction: "Full restitution / repair cost plus written warning and campus service",
    second_sanction: "Restitution, 3-day suspension, and parent/guardian conference",
    third_sanction: "Restitution and dismissal / expulsion proceedings",
    description: "Intentional or negligent destruction, defacement, graffiti, or tampering with MFMC facilities or equipment.",
  },
  {
    offense_code: "MFMC-MAJ-07",
    title: "Vaping / Smoking Violation",
    category: "Health & Safety",
    severity: "Major",
    first_sanction: "Confiscation of device/paraphernalia, counseling, and parent notification",
    second_sanction: "3-day suspension and mandatory health-awareness intervention",
    third_sanction: "Strict probation and endorsement for transfer / non-readmission",
    description: "Possession or use of e-cigarettes, vapes, tobacco, or cigarettes within school premises or while in school uniform.",
  },
  {
    offense_code: "MFMC-GRV-01",
    title: "Bullying / Harassment",
    category: "Child Protection & Safety",
    severity: "Grave",
    first_sanction: "Immediate Child Protection Committee intake, 3–5 days suspension, and counseling",
    second_sanction: "Extended suspension and strict disciplinary probation",
    third_sanction: "Expulsion / dismissal in accordance with DepEd & CHED Child Protection Policy",
    description: "Repeated physical, verbal, social, or psychological intimidation targeting another member of the school community.",
  },
  {
    offense_code: "MFMC-GRV-02",
    title: "Cyberbullying / Online Harassment",
    category: "Child Protection & Safety",
    severity: "Grave",
    first_sanction: "Mandatory digital takedown, parent conference, and 3–5 days suspension",
    second_sanction: "Long-term suspension and final disciplinary probation",
    third_sanction: "Exclusion / dismissal from Marcelino Fule Memorial College",
    description: "Harassment, doxxing, defamatory posts, or non-consensual distribution of media via social media or digital messaging.",
  },
  {
    offense_code: "MFMC-GRV-03",
    title: "Physical Altercation / Fighting",
    category: "Physical Safety",
    severity: "Grave",
    first_sanction: "Immediate preventive suspension, medical check, and Disciplinary Committee hearing",
    second_sanction: "Extended suspension with mandatory anger-management counseling",
    third_sanction: "Expulsion / dismissal from the institution",
    description: "Initiating or engaging in physical fights, brawls, or inflicting bodily harm within campus or school-sanctioned activities.",
  },
  {
    offense_code: "MFMC-GRV-04",
    title: "Physical Assault",
    category: "Physical Safety",
    severity: "Grave",
    first_sanction: "Immediate preventive suspension and formal Disciplinary Board investigation",
    second_sanction: "Dismissal / forced transfer recommendation",
    third_sanction: "Permanent expulsion and coordination with local authorities if warranted",
    description: "Intentional physical violence, assault, or hazing committed against any student, teacher, or campus personnel.",
  },
  {
    offense_code: "MFMC-GRV-05",
    title: "Theft / Extortion",
    category: "Property & Integrity",
    severity: "Grave",
    first_sanction: "Full restitution, parent conference, and 5-day suspension",
    second_sanction: "Restitution and strict disciplinary probation / dismissal recommendation",
    third_sanction: "Permanent expulsion / exclusion from MFMC",
    description: "Stealing, pilferage, robbery, or coercing money or property from students, faculty, or the institution.",
  },
  {
    offense_code: "MFMC-GRV-06",
    title: "Substance Use",
    category: "Narcotics & Prohibited Items",
    severity: "Grave",
    first_sanction: "Immediate preventive suspension, parent/guardian intervention, and rehabilitation referral",
    second_sanction: "Dismissal / exclusion from Marcelino Fule Memorial College",
    third_sanction: "Permanent expulsion and statutory reporting",
    description: "Possession, consumption, sale, or distribution of illegal drugs, narcotics, alcohol, or deadly weapons on campus.",
  },
  {
    offense_code: "MFMC-GRV-07",
    title: "Verbal Abuse",
    category: "Human Dignity",
    severity: "Grave",
    first_sanction: "Formal written apology, Guidance counseling, and parent conference",
    second_sanction: "3–5 days suspension and final behavioral contract",
    third_sanction: "Dismissal / non-readmission evaluation",
    description: "Grave slander, defamatory attacks, profanity, or threats directed at peers, teachers, or school officials.",
  },
];

const requireHandbookAdminAndLoopback = (req, res) => {
  if (!isLoopbackAddress(req)) {
    return res.status(403).json({
      error: "Handbook .docx upload, editing, and export are strictly restricted to the local workstation (127.0.0.1).",
    });
  }
  if (req.auth?.accountType !== "admin") {
    return res.status(403).json({
      error: "Only the Super Admin and Associate Super Admin have the authority to revise the Student Handbook.",
    });
  }
  return null;
};

const normalizeSeverityLevel = (raw) => {
  const s = String(raw || "").trim().toLowerCase();
  if (s.includes("grave") || s.includes("severe") || s === "go") return "Grave";
  if (s.includes("major") || s === "mo" || s.includes("moderate")) return "Major";
  return "Minor";
};

const decodeHtmlBasicEntities = (text) =>
  String(text || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");

const stripHtmlTags = (html) =>
  decodeHtmlBasicEntities(String(html || "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

const sanitizeHandbookHtml = (html) =>
  String(html || "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/<img\b[^>]*src\s*=\s*["']data:image\/[^"']{4000,}["'][^>]*>/gi, "")
    .trim();

const escapeHtmlText = (str) =>
  String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const convertSimpleMarkdownToHtml = (markdown) => {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^:::\s*$/.test(line)) {
      closeList();
      continue;
    }
    if (line.startsWith(":::")) {
      closeList();
      const label = line.replace(/^:::\s*[a-zA-Z0-9_-]*\s*/, "").trim();
      if (label) out.push(`<p><strong>${escapeHtmlText(label)}</strong></p>`);
      continue;
    }
    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeList();
      const lvl = Math.min(4, hMatch[1].length);
      out.push(`<h${lvl}>${escapeHtmlText(hMatch[2])}</h${lvl}>`);
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(
        `<li>${escapeHtmlText(line.replace(/^[-*]\s+/, "")).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")}</li>`,
      );
      continue;
    }
    closeList();
    const formatted = escapeHtmlText(line).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out.push(`<p>${formatted}</p>`);
  }
  closeList();
  return out.join("\n");
};

const splitMammothHtmlIntoSections = (html) => {
  const cleaned = sanitizeHandbookHtml(html);
  const headingRegex = /<h([12])[^>]*>([\s\S]*?)<\/h\1>/gi;
  const matches = [...cleaned.matchAll(headingRegex)];
  const sections = [];

  if (matches.length === 0) {
    const text = stripHtmlTags(cleaned);
    if (text) {
      sections.push({
        section_order: 1,
        section_key: "SEC-01",
        heading_level: "h1",
        title: "Student Handbook Content",
        content_html: cleaned,
        content_text: text,
      });
    }
    return sections;
  }

  const preamble = cleaned.slice(0, matches[0].index ?? 0).trim();
  if (stripHtmlTags(preamble)) {
    sections.push({
      section_order: 1,
      section_key: "COVER",
      heading_level: "h1",
      title: "Cover & Document Preamble",
      content_html: preamble,
      content_text: stripHtmlTags(preamble),
    });
  }

  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i];
    const level = `h${m[1]}`;
    const rawTitle = stripHtmlTags(m[2]) || `Section ${i + 1}`;
    const bodyStart = (m.index ?? 0) + m[0].length;
    const bodyEnd = i + 1 < matches.length ? (matches[i + 1].index ?? cleaned.length) : cleaned.length;
    const bodyHtml = cleaned.slice(bodyStart, bodyEnd).trim();
    const orderNum = sections.length + 1;
    sections.push({
      section_order: orderNum,
      section_key: `ART-${String(orderNum).padStart(2, "0")}`,
      heading_level: level,
      title: rawTitle,
      content_html: bodyHtml || `<p>${escapeHtmlText(rawTitle)}</p>`,
      content_text: stripHtmlTags(bodyHtml) || rawTitle,
    });
  }

  return sections;
};

const parseOffenseTablesFromMammothHtml = (html) => {
  const tableRegex = /<table\b[\s\S]*?<\/table>/gi;
  const extracted = [];
  let seq = 1;

  for (const tMatch of html.matchAll(tableRegex)) {
    const rows = [];
    for (const rMatch of tMatch[0].matchAll(/<tr\b[\s\S]*?<\/tr>/gi)) {
      const cells = [];
      for (const cMatch of rMatch[0].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)) {
        cells.push(stripHtmlTags(cMatch[1]));
      }
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length < 2) continue;

    const headers = rows[0].map((h) => h.toLowerCase());
    const findCol = (...needles) =>
      headers.findIndex((h) => needles.some((n) => h.includes(n)));

    const codeIdx = findCol("code", "rule id", "ref");
    const titleIdx = findCol("offense", "violation", "infraction", "title", "rule");
    const catIdx = findCol("category", "classification", "group");
    const sevIdx = findCol("severity", "tier", "level");
    const s1Idx = findCol("1st", "first");
    const s2Idx = findCol("2nd", "second");
    const s3Idx = findCol("3rd", "third");
    const descIdx = findCol("description", "detail", "notes");

    const hasOffenseStructure =
      titleIdx >= 0 &&
      (sevIdx >= 0 || codeIdx >= 0 || (s1Idx >= 0 && s2Idx >= 0));

    if (!hasOffenseStructure) continue;

    for (let r = 1; r < rows.length; r += 1) {
      const row = rows[r];
      const title = String(row[titleIdx] || "").trim();
      if (!title || /^(offense|violation|title|code)$/i.test(title)) continue;

      const rawCode = codeIdx >= 0 ? String(row[codeIdx] || "").trim() : "";
      const offenseCode =
        rawCode || `MFMC-DOCX-${String(seq).padStart(2, "0")}`;
      seq += 1;

      const severity = normalizeSeverityLevel(sevIdx >= 0 ? row[sevIdx] : title);
      const category =
        (catIdx >= 0 ? String(row[catIdx] || "").trim() : "") ||
        `${severity} Offense`;
      const firstSanction =
        (s1Idx >= 0 ? String(row[s1Idx] || "").trim() : "") ||
        "Written reprimand & Guidance counseling";
      const secondSanction =
        (s2Idx >= 0 ? String(row[s2Idx] || "").trim() : "") ||
        "Parent/Guardian conference & Suspension review";
      const thirdSanction =
        (s3Idx >= 0 ? String(row[s3Idx] || "").trim() : "") ||
        "Disciplinary Board hearing / Probation / Dismissal evaluation";
      const description =
        (descIdx >= 0 ? String(row[descIdx] || "").trim() : "") || "";

      extracted.push({
        offense_code: offenseCode.toUpperCase(),
        title,
        category,
        severity,
        first_sanction: firstSanction,
        second_sanction: secondSanction,
        third_sanction: thirdSanction,
        description,
      });
    }
  }

  return extracted;
};

const convertHtmlToDocxNodes = (html, docxMod) => {
  const { HeadingLevel, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } = docxMod;
  const nodes = [];
  const cleaned = sanitizeHandbookHtml(html);
  const blockRegex =
    /<(h[1-4]|p|ul|ol|blockquote|table)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let matchedAny = false;

  for (const m of cleaned.matchAll(blockRegex)) {
    matchedAny = true;
    const tag = m[1].toLowerCase();
    const inner = m[2];

    if (tag === "h1" || tag === "h2" || tag === "h3" || tag === "h4") {
      const text = stripHtmlTags(inner);
      if (!text) continue;
      const heading =
        tag === "h1"
          ? HeadingLevel.HEADING_2
          : tag === "h2"
            ? HeadingLevel.HEADING_3
            : HeadingLevel.HEADING_4;
      nodes.push(
        new Paragraph({
          text,
          heading,
          spacing: { before: 180, after: 80 },
        }),
      );
    } else if (tag === "ul" || tag === "ol") {
      let liNum = 1;
      for (const li of inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
        const text = stripHtmlTags(li[1]);
        if (!text) continue;
        const prefix = tag === "ol" ? `${liNum}. ` : "• ";
        liNum += 1;
        nodes.push(
          new Paragraph({
            children: [new TextRun({ text: `${prefix}${text}`, size: 22 })],
            indent: { left: 360 },
            spacing: { after: 60 },
          }),
        );
      }
    } else if (tag === "table") {
      const tableRows = [];
      for (const tr of inner.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
        const cellNodes = [];
        for (const td of tr[0].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
          const isHead = td[1].toLowerCase() === "th";
          const cellText = stripHtmlTags(td[2]);
          cellNodes.push(
            new TableCell({
              shading: isHead
                ? { type: ShadingType.CLEAR, color: "auto", fill: "0F3D2B" }
                : undefined,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: cellText,
                      bold: isHead,
                      color: isHead ? "FFFFFF" : "1E293B",
                      size: 20,
                    }),
                  ],
                }),
              ],
            }),
          );
        }
        if (cellNodes.length > 0) {
          tableRows.push(new TableRow({ children: cellNodes }));
        }
      }
      if (tableRows.length > 0) {
        nodes.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: tableRows,
          }),
        );
      }
    } else {
      const text = stripHtmlTags(inner);
      if (!text) continue;
      nodes.push(
        new Paragraph({
          children: [
            new TextRun({
              text,
              italics: tag === "blockquote",
              size: 22,
            }),
          ],
          spacing: { after: 110 },
        }),
      );
    }
  }

  if (!matchedAny) {
    const plain = stripHtmlTags(cleaned);
    if (plain) {
      nodes.push(
        new Paragraph({
          children: [new TextRun({ text: plain, size: 22 })],
          spacing: { after: 110 },
        }),
      );
    }
  }

  return nodes;
};

const seedHandbookDatabaseTables = async () => {
  try {
    ensureHandbookBaselineFiles();

    const offenseCountRow = await getAsync(
      "SELECT COUNT(*) AS count FROM handbook_offenses",
    );
    if (Number(offenseCountRow?.count || 0) === 0) {
      for (const rule of SEED_HANDBOOK_OFFENSES) {
        await runAsync(
          `INSERT INTO handbook_offenses
            (offense_code, title, category, severity, first_sanction, second_sanction, third_sanction, description, is_active, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'Institutional Seed')`,
          [
            rule.offense_code,
            rule.title,
            rule.category,
            rule.severity,
            rule.first_sanction,
            rule.second_sanction,
            rule.third_sanction,
            rule.description,
          ],
        );
      }
      console.log(`Seeded ${SEED_HANDBOOK_OFFENSES.length} initial rules into handbook_offenses.`);
    }

    const simpleCountRow = await getAsync(
      "SELECT COUNT(*) AS count FROM simple_handbook_rules",
    );
    if (Number(simpleCountRow?.count || 0) === 0) {
      for (const rule of SEED_HANDBOOK_OFFENSES) {
        await runAsync(
          `INSERT INTO simple_handbook_rules
            (title, category, first_penalty, second_penalty, third_penalty)
           VALUES (?, ?, ?, ?, ?)`,
          [
            rule.title,
            rule.severity,
            rule.first_sanction,
            rule.second_sanction,
            rule.third_sanction,
          ],
        );
      }
      console.log(`Seeded ${SEED_HANDBOOK_OFFENSES.length} baseline rules into simple_handbook_rules.`);
    }
    await refreshHandbookTierCache();

    const sectionCountRow = await getAsync(
      "SELECT COUNT(*) AS count FROM handbook_sections",
    );
    if (Number(sectionCountRow?.count || 0) === 0) {
      const baselineFile = fs.existsSync(path.join(HANDBOOK_STORAGE_DIR, "master.md"))
        ? path.join(HANDBOOK_STORAGE_DIR, "master.md")
        : path.join(HANDBOOK_STORAGE_DIR, "default-2025.md");
      if (fs.existsSync(baselineFile)) {
        const parsed = parseHandbookMarkdown(
          fs.readFileSync(baselineFile, "utf8"),
          HANDBOOK_SCOPES.master,
        );
        for (let i = 0; i < parsed.pages.length; i += 1) {
          const p = parsed.pages[i];
          const html = convertSimpleMarkdownToHtml(p.markdown);
          await runAsync(
            `INSERT INTO handbook_sections
              (section_order, section_key, heading_level, title, content_html, content_text, updated_by)
             VALUES (?, ?, 'h1', ?, ?, ?, 'Institutional Seed')`,
            [i + 1, p.tag || `ART-${String(i + 1).padStart(2, "0")}`, p.title, html, stripMarkdownToSearchText(p.markdown)],
          );
        }
        console.log(`Seeded ${parsed.pages.length} sections into handbook_sections.`);
      }
    }
  } catch (err) {
    console.error("Failed to seed handbook SQLite tables:", err);
  }
};

const hasDocxZipMagicBytes = (buffer) =>
  Buffer.isBuffer(buffer) &&
  buffer.length >= 4 &&
  buffer[0] === 0x50 &&
  buffer[1] === 0x4b &&
  buffer[2] === 0x03 &&
  buffer[3] === 0x04;

const handbookDocxVaultUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== ".docx") {
      callback(new Error("Only Microsoft Word (.docx) files are accepted by this uploader."));
      return;
    }
    callback(null, true);
  },
});

app.get("/api/handbook/offenses", async (req, res) => {
  try {
    const includeInactive = req.query.includeInactive === "true" && req.auth?.accountType === "admin";
    const severityFilter = req.query.severity ? normalizeSeverityLevel(req.query.severity) : "";
    const clauses = [];
    const params = [];
    if (!includeInactive) {
      clauses.push("is_active = 1");
    }
    if (req.query.severity && ["Minor", "Major", "Grave"].includes(severityFilter)) {
      clauses.push("severity = ?");
      params.push(severityFilter);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = await allAsync(
      `SELECT id, offense_code, title, category, severity, first_sanction, second_sanction, third_sanction, description, is_active, source_version_id, updated_by, updated_at
       FROM handbook_offenses ${whereSql}
       ORDER BY CASE severity WHEN 'Minor' THEN 1 WHEN 'Major' THEN 2 WHEN 'Grave' THEN 3 ELSE 4 END, offense_code ASC`,
      params,
    );
    res.json({ offenses: rows });
  } catch (error) {
    console.error("Failed to fetch handbook offenses:", error);
    res.status(500).json({ error: "Failed to load handbook offenses." });
  }
});

app.post("/api/handbook/offenses", async (req, res) => {
  const denied = requireHandbookAdminAndLoopback(req, res);
  if (denied) return;
  try {
    const offenseCode = String(req.body?.offense_code || "").trim().toUpperCase();
    const title = String(req.body?.title || "").trim();
    const category = String(req.body?.category || "Disciplinary Offense").trim();
    const severity = normalizeSeverityLevel(req.body?.severity);
    const firstSanction = String(req.body?.first_sanction || "").trim();
    const secondSanction = String(req.body?.second_sanction || "").trim();
    const thirdSanction = String(req.body?.third_sanction || "").trim();
    const description = String(req.body?.description || "").trim();

    if (!offenseCode || !title) {
      return res.status(400).json({ error: "Offense code and title are required." });
    }

    const actorName = req.auth?.username || "Super Admin";
    const nowIso = new Date().toISOString();
    const result = await runAsync(
      `INSERT INTO handbook_offenses
        (offense_code, title, category, severity, first_sanction, second_sanction, third_sanction, description, is_active, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [offenseCode, title, category, severity, firstSanction, secondSanction, thirdSanction, description, actorName, nowIso],
    );
    const created = await getAsync("SELECT * FROM handbook_offenses WHERE id = ?", [result.lastID]);

    await insertActivityLog(
      getActor(req),
      "add",
      `HandbookOffense:${offenseCode}`,
      `Added handbook offense rule ${offenseCode} (${title} • ${severity})`,
      getClientIp(req),
    );

    res.status(201).json({ offense: created });
  } catch (error) {
    if (String(error?.message || "").includes("UNIQUE")) {
      return res.status(409).json({ error: "An offense rule with that offense code already exists." });
    }
    console.error("Failed to create handbook offense:", error);
    res.status(500).json({ error: "Failed to add offense rule." });
  }
});

app.put("/api/handbook/offenses/:id", async (req, res) => {
  const denied = requireHandbookAdminAndLoopback(req, res);
  if (denied) return;
  try {
    const offenseId = Number(req.params.id);
    if (!Number.isInteger(offenseId) || offenseId <= 0) {
      return res.status(400).json({ error: "Invalid offense ID." });
    }
    const existing = await getAsync("SELECT * FROM handbook_offenses WHERE id = ?", [offenseId]);
    if (!existing) {
      return res.status(404).json({ error: "Offense rule not found." });
    }

    const offenseCode = String(req.body?.offense_code ?? existing.offense_code).trim().toUpperCase();
    const title = String(req.body?.title ?? existing.title).trim();
    const category = String(req.body?.category ?? existing.category).trim();
    const severity = normalizeSeverityLevel(req.body?.severity ?? existing.severity);
    const firstSanction = String(req.body?.first_sanction ?? existing.first_sanction).trim();
    const secondSanction = String(req.body?.second_sanction ?? existing.second_sanction).trim();
    const thirdSanction = String(req.body?.third_sanction ?? existing.third_sanction).trim();
    const description = String(req.body?.description ?? existing.description).trim();
    const isActive = req.body?.is_active === undefined ? existing.is_active : req.body.is_active ? 1 : 0;

    if (!offenseCode || !title) {
      return res.status(400).json({ error: "Offense code and title cannot be empty." });
    }

    const actorName = req.auth?.username || "Super Admin";
    const nowIso = new Date().toISOString();
    await runAsync(
      `UPDATE handbook_offenses
       SET offense_code = ?, title = ?, category = ?, severity = ?, first_sanction = ?, second_sanction = ?, third_sanction = ?, description = ?, is_active = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
      [
        offenseCode,
        title,
        category,
        severity,
        firstSanction,
        secondSanction,
        thirdSanction,
        description,
        isActive,
        actorName,
        nowIso,
        offenseId,
      ],
    );
    const updated = await getAsync("SELECT * FROM handbook_offenses WHERE id = ?", [offenseId]);

    await insertActivityLog(
      getActor(req),
      "edit",
      `HandbookOffense:${offenseCode}`,
      `Revised offense ${offenseCode} (${title} • ${severity})`,
      getClientIp(req),
    );

    res.json({ offense: updated });
  } catch (error) {
    if (String(error?.message || "").includes("UNIQUE")) {
      return res.status(409).json({ error: "Another rule already uses that offense code." });
    }
    console.error("Failed to update handbook offense:", error);
    res.status(500).json({ error: "Failed to revise offense rule." });
  }
});

app.get("/api/handbook/sections", async (_req, res) => {
  try {
    const sections = await allAsync(
      "SELECT id, version_id, section_order, section_key, heading_level, title, content_html, content_text, updated_by, updated_at FROM handbook_sections ORDER BY section_order ASC, id ASC",
    );
    const activeVersion = await getAsync(
      "SELECT * FROM handbook_docx_versions WHERE is_active = 1 ORDER BY id DESC LIMIT 1",
    );
    res.json({ sections, activeVersion: activeVersion || null });
  } catch (error) {
    console.error("Failed to load handbook sections:", error);
    res.status(500).json({ error: "Failed to load handbook sections." });
  }
});

app.post("/api/handbook/sections", async (req, res) => {
  const denied = requireHandbookAdminAndLoopback(req, res);
  if (denied) return;
  try {
    const title = String(req.body?.title || "").trim();
    const sectionKey = String(req.body?.section_key || "ART-NEW").trim().toUpperCase();
    const headingLevel = ["h1", "h2"].includes(String(req.body?.heading_level || "").toLowerCase())
      ? String(req.body.heading_level).toLowerCase()
      : "h1";
    const contentHtml = sanitizeHandbookHtml(req.body?.content_html || `<p>${escapeHtmlText(req.body?.content_text || "")}</p>`);
    const contentText = stripHtmlTags(contentHtml) || String(req.body?.content_text || "").trim();

    if (!title) {
      return res.status(400).json({ error: "Section title is required." });
    }

    const maxOrderRow = await getAsync("SELECT MAX(section_order) AS maxOrder FROM handbook_sections");
    const nextOrder = Number(maxOrderRow?.maxOrder || 0) + 1;
    const actorName = req.auth?.username || "Super Admin";
    const nowIso = new Date().toISOString();

    const result = await runAsync(
      `INSERT INTO handbook_sections
        (section_order, section_key, heading_level, title, content_html, content_text, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [nextOrder, sectionKey, headingLevel, title, contentHtml, contentText, actorName, nowIso],
    );
    const created = await getAsync("SELECT * FROM handbook_sections WHERE id = ?", [result.lastID]);

    await insertActivityLog(
      getActor(req),
      "add",
      `HandbookSection:${sectionKey}`,
      `Added handbook article "${title}" (${sectionKey})`,
      getClientIp(req),
    );

    res.status(201).json({ section: created });
  } catch (error) {
    console.error("Failed to add handbook section:", error);
    res.status(500).json({ error: "Failed to add handbook section." });
  }
});

app.put("/api/handbook/sections/:id", async (req, res) => {
  const denied = requireHandbookAdminAndLoopback(req, res);
  if (denied) return;
  try {
    const sectionId = Number(req.params.id);
    if (!Number.isInteger(sectionId) || sectionId <= 0) {
      return res.status(400).json({ error: "Invalid section ID." });
    }
    const existing = await getAsync("SELECT * FROM handbook_sections WHERE id = ?", [sectionId]);
    if (!existing) {
      return res.status(404).json({ error: "Handbook section not found." });
    }

    const title = String(req.body?.title ?? existing.title).trim();
    const sectionKey = String(req.body?.section_key ?? existing.section_key).trim().toUpperCase();
    const headingLevel = ["h1", "h2"].includes(String(req.body?.heading_level || "").toLowerCase())
      ? String(req.body.heading_level).toLowerCase()
      : existing.heading_level;
    const rawHtmlInput =
      typeof req.body?.content_html === "string"
        ? req.body.content_html
        : typeof req.body?.content_text === "string"
          ? req.body.content_text
            .split(/\n{2,}/)
            .map((p) => `<p>${escapeHtmlText(p).replace(/\n/g, "<br/>")}</p>`)
            .join("\n")
          : existing.content_html;
    const contentHtml = sanitizeHandbookHtml(rawHtmlInput);
    const contentText = stripHtmlTags(contentHtml);

    if (!title) {
      return res.status(400).json({ error: "Section title cannot be empty." });
    }

    const actorName = req.auth?.username || "Super Admin";
    const nowIso = new Date().toISOString();
    await runAsync(
      `UPDATE handbook_sections
       SET section_key = ?, heading_level = ?, title = ?, content_html = ?, content_text = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
      [sectionKey, headingLevel, title, contentHtml, contentText, actorName, nowIso, sectionId],
    );
    const updated = await getAsync("SELECT * FROM handbook_sections WHERE id = ?", [sectionId]);

    await insertActivityLog(
      getActor(req),
      "edit",
      `HandbookSection:${sectionKey}`,
      `Edited handbook section "${title}" (${sectionKey})`,
      getClientIp(req),
    );

    res.json({ section: updated });
  } catch (error) {
    console.error("Failed to update handbook section:", error);
    res.status(500).json({ error: "Failed to revise handbook section." });
  }
});

app.get("/api/handbook/versions", async (req, res) => {
  try {
    const versions = await allAsync(
      "SELECT * FROM handbook_docx_versions ORDER BY id DESC LIMIT 25",
    );
    res.json({ versions });
  } catch (error) {
    console.error("Failed to list handbook .docx versions:", error);
    res.status(500).json({ error: "Failed to list handbook versions." });
  }
});

app.post("/api/handbook/upload-docx", (req, res) => {
  const denied = requireHandbookAdminAndLoopback(req, res);
  if (denied) return;

  handbookDocxVaultUpload.single("file")(req, res, async (uploadErr) => {
    if (uploadErr) {
      const status =
        uploadErr instanceof multer.MulterError && uploadErr.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(status).json({ error: uploadErr.message || "Invalid .docx upload." });
    }

    try {
      const recheck = requireHandbookAdminAndLoopback(req, res);
      if (recheck) return;

      const file = req.file;
      if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length < 4) {
        return res.status(400).json({ error: "Select a valid .docx Student Handbook file." });
      }

      // Verify ZIP / .docx magic bytes: 50 4B 03 04
      if (!hasDocxZipMagicBytes(file.buffer)) {
        return res.status(400).json({
          error: "Security Rejection: Uploaded file failed .docx ZIP magic-byte validation (50 4B 03 04).",
        });
      }

      const sha256Hash = crypto.createHash("sha256").update(file.buffer).digest("hex");
      const storedFilename = `${crypto.randomUUID()}.docx`;
      if (!fs.existsSync(HANDBOOK_DOCX_VAULT_DIR)) {
        fs.mkdirSync(HANDBOOK_DOCX_VAULT_DIR, { recursive: true });
      }
      const vaultFilePath = path.join(HANDBOOK_DOCX_VAULT_DIR, storedFilename);

      const mammoth = await getMammoth();
      const { value: mammothHtml } = await mammoth.convertToHtml({ buffer: file.buffer });
      if (!mammothHtml || !stripHtmlTags(mammothHtml)) {
        return res.status(400).json({
          error: "The uploaded .docx file did not contain readable text or headings.",
        });
      }

      fs.writeFileSync(vaultFilePath, file.buffer);

      const parsedSections = splitMammothHtmlIntoSections(mammothHtml);
      const parsedOffenses = parseOffenseTablesFromMammothHtml(mammothHtml);
      const actorName = req.auth?.username || "Super Admin";
      const nowIso = new Date().toISOString();
      const versionTag =
        String(req.body?.versionTag || "").trim() ||
        `v${nowIso.slice(0, 10).replace(/-/g, ".")}-${sha256Hash.slice(0, 6).toUpperCase()}`;

      await runAsync("UPDATE handbook_docx_versions SET is_active = 0");
      const verRes = await runAsync(
        `INSERT INTO handbook_docx_versions
          (version_tag, original_filename, stored_filename, sha256_hash, file_size, sections_count, offenses_count, uploaded_by, uploaded_at, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          versionTag,
          file.originalname,
          storedFilename,
          sha256Hash,
          file.size || file.buffer.length,
          parsedSections.length,
          parsedOffenses.length,
          actorName,
          nowIso,
        ],
      );
      const versionId = verRes.lastID;

      if (parsedSections.length > 0) {
        await runAsync("DELETE FROM handbook_sections");
        for (const sec of parsedSections) {
          await runAsync(
            `INSERT INTO handbook_sections
              (version_id, section_order, section_key, heading_level, title, content_html, content_text, updated_by, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              versionId,
              sec.section_order,
              sec.section_key,
              sec.heading_level,
              sec.title,
              sec.content_html,
              sec.content_text,
              actorName,
              nowIso,
            ],
          );
        }
      }

      for (const off of parsedOffenses) {
        await runAsync(
          `INSERT INTO handbook_offenses
            (offense_code, title, category, severity, first_sanction, second_sanction, third_sanction, description, is_active, source_version_id, updated_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
           ON CONFLICT(offense_code) DO UPDATE SET
             title = excluded.title,
             category = excluded.category,
             severity = excluded.severity,
             first_sanction = excluded.first_sanction,
             second_sanction = excluded.second_sanction,
             third_sanction = excluded.third_sanction,
             description = excluded.description,
             is_active = 1,
             source_version_id = excluded.source_version_id,
             updated_by = excluded.updated_by,
             updated_at = excluded.updated_at`,
          [
            off.offense_code,
            off.title,
            off.category,
            off.severity,
            off.first_sanction,
            off.second_sanction,
            off.third_sanction,
            off.description,
            versionId,
            actorName,
            nowIso,
          ],
        );
      }

      await insertActivityLog(
        getActor(req),
        "add",
        `HandbookDocx:${versionTag}`,
        `Uploaded .docx Student Handbook "${file.originalname}" (SHA-256: ${sha256Hash}) -> extracted ${parsedSections.length} section(s) and ${parsedOffenses.length} offense rule(s)`,
        getClientIp(req),
      );

      const sections = await allAsync(
        "SELECT * FROM handbook_sections ORDER BY section_order ASC, id ASC",
      );
      const offenses = await allAsync(
        "SELECT * FROM handbook_offenses WHERE is_active = 1 ORDER BY CASE severity WHEN 'Minor' THEN 1 WHEN 'Major' THEN 2 WHEN 'Grave' THEN 3 ELSE 4 END, offense_code ASC",
      );
      const versions = await allAsync(
        "SELECT * FROM handbook_docx_versions ORDER BY id DESC LIMIT 25",
      );

      res.status(201).json({
        message: `Uploaded "${file.originalname}" (${versionTag}) and extracted ${parsedSections.length} sections and ${parsedOffenses.length} offense rules.`,
        version: versions[0] || null,
        sha256Hash,
        extractedSectionsCount: parsedSections.length,
        extractedOffensesCount: parsedOffenses.length,
        sections,
        offenses,
        versions,
      });
    } catch (error) {
      console.error("Failed to ingest .docx student handbook:", error);
      res.status(500).json({ error: error?.message || "Failed to parse and store .docx Student Handbook." });
    }
  });
});

app.get("/api/handbook/export-docx", async (req, res) => {
  const denied = requireHandbookAdminAndLoopback(req, res);
  if (denied) return;

  try {
    const docxMod = await getDocx();
    const {
      AlignmentType,
      BorderStyle,
      Document,
      HeadingLevel,
      Packer,
      Paragraph,
      ShadingType,
      Table,
      TableCell,
      TableRow,
      TextRun,
      WidthType,
    } = docxMod;
    const [sections, offenses, activeVersion] = await Promise.all([
      allAsync("SELECT * FROM handbook_sections ORDER BY section_order ASC, id ASC"),
      allAsync(
        "SELECT * FROM handbook_offenses WHERE is_active = 1 ORDER BY CASE severity WHEN 'Minor' THEN 1 WHEN 'Major' THEN 2 WHEN 'Grave' THEN 3 ELSE 4 END, offense_code ASC",
      ),
      getAsync("SELECT * FROM handbook_docx_versions WHERE is_active = 1 ORDER BY id DESC LIMIT 1"),
    ]);

    const versionTag = activeVersion?.version_tag || "Revised-2026";
    const docChildren = [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 120, after: 60 },
        children: [
          new TextRun({
            text: "MARCELINO FULE MEMORIAL COLLEGE",
            bold: true,
            size: 32,
            color: "0F3D2B",
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: "Alaminos, Laguna • Student Handbook & Institutional Policy Manual",
            size: 22,
            color: "475569",
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 320 },
        children: [
          new TextRun({
            text: `Version Tag: ${versionTag} • Exported ${new Date().toISOString().slice(0, 10)}`,
            italics: true,
            size: 20,
            color: "64748B",
          }),
        ],
      }),
    ];

    for (const sec of sections) {
      docChildren.push(
        new Paragraph({
          text: sec.title,
          heading: sec.heading_level === "h2" ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_1,
          spacing: { before: 280, after: 120 },
        }),
      );
      docChildren.push(...convertHtmlToDocxNodes(sec.content_html || "", docxMod));
    }

    // Structured Offense & Sanction Matrix Appendix (round-trip compatible with mammoth uploader)
    docChildren.push(
      new Paragraph({
        text: "Official Student Offense & Progressive Sanction Matrix",
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 360, after: 140 },
      }),
    );

    const matrixHeaders = [
      "Code",
      "Offense / Violation",
      "Category",
      "Severity",
      "1st Offense Sanction",
      "2nd Offense Sanction",
      "3rd Offense Sanction",
    ];

    const headerRow = new TableRow({
      tableHeader: true,
      children: matrixHeaders.map(
        (label) =>
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: "auto", fill: "0F3D2B" },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: label,
                    bold: true,
                    color: "FFFFFF",
                    size: 18,
                  }),
                ],
              }),
            ],
          }),
      ),
    });

    const offenseRows = offenses.map(
      (off) =>
        new TableRow({
          children: [
            off.offense_code,
            off.title,
            off.category || "Disciplinary",
            off.severity,
            off.first_sanction || "—",
            off.second_sanction || "—",
            off.third_sanction || "—",
          ].map(
            (val) =>
              new TableCell({
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: String(val), size: 18 })],
                  }),
                ],
              }),
          ),
        }),
    );

    docChildren.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
          bottom: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
          left: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
          right: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
          insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: "E2E8F0" },
          insideVertical: { style: BorderStyle.SINGLE, size: 1, color: "E2E8F0" },
        },
        rows: [headerRow, ...offenseRows],
      }),
    );

    const wordDoc = new Document({
      title: "Marcelino Fule Memorial College — Revised Student Handbook",
      creator: req.auth?.username || "SVMS Super Admin",
      sections: [{ children: docChildren }],
    });

    const docxBuffer = await Packer.toBuffer(wordDoc);

    await insertActivityLog(
      getActor(req),
      "view",
      `HandbookExportDocx:${versionTag}`,
      `Exported revised .docx Student Handbook (${sections.length} sections, ${offenses.length} offense rules)`,
      getClientIp(req),
    );

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="MFMC_Student_Handbook_Revised.docx"',
    );
    res.send(docxBuffer);
  } catch (error) {
    console.error("Failed to export revised .docx handbook:", error);
    res.status(500).json({ error: "Failed to generate revised .docx Student Handbook." });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// SIMPLE COUNSELOR-FRIENDLY HANDBOOK (.DOCX TEXT SCANNER + AUTO-SAVE CHECKLIST)
// ══════════════════════════════════════════════════════════════════════════════

const SIMPLE_WORD_DOCX_PATH = () => path.join(SIMPLE_HANDBOOK_WORD_DIR, "school-handbook.docx");
const SIMPLE_WORD_META_PATH = () => path.join(SIMPLE_HANDBOOK_WORD_DIR, "school-handbook.meta.json");

const getSavedSimpleWordFileInfo = () => {
  const docxPath = SIMPLE_WORD_DOCX_PATH();
  const metaPath = SIMPLE_WORD_META_PATH();
  if (!fs.existsSync(docxPath)) {
    return { exists: false, fileName: "", uploadedAt: "", fileSize: 0 };
  }
  let meta = {};
  if (fs.existsSync(metaPath)) {
    try {
      meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) || {};
    } catch {
      meta = {};
    }
  }
  const stat = fs.statSync(docxPath);
  return {
    exists: true,
    fileName: String(meta.fileName || "Student_Handbook.docx"),
    uploadedAt: String(meta.uploadedAt || stat.mtime.toISOString()),
    fileSize: Number(meta.fileSize || stat.size || 0),
  };
};

const DEFAULT_SIMPLE_PENALTIES = {
  Minor: {
    first: "Oral reprimand or counseling",
    second: "Written warning and parent notification",
    third: "Parent conference with Guidance Counselor",
  },
  Major: {
    first: "Written warning and parent conference",
    second: "Suspension (3 days) with modular shift",
    third: "Extended suspension with behavioral intervention",
  },
  Grave: {
    first: "Suspension with formal intervention and parent conference",
    second: "Disciplinary Board review / Exclusion or expulsion recommendation",
    third: "Exclusion or expulsion subject to school & DepEd rules",
  },
};

const extractSimpleRulesFromDocxText = (rawText) => {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  let activeCategory = "";
  let inPenaltyNoteBlock = false;
  let inSanctionsSummarySection = false;
  const categoryPenalties = {
    Minor: { ...DEFAULT_SIMPLE_PENALTIES.Minor },
    Major: { ...DEFAULT_SIMPLE_PENALTIES.Major },
    Grave: { ...DEFAULT_SIMPLE_PENALTIES.Grave },
  };
  const customPenaltiesSeen = { Minor: false, Major: false, Grave: false };
  const rawEntries = [];

  for (const line of lines) {
    // Exit active offense list when reaching unrelated subsequent handbook chapters
    if (
      /^(?:[IVX]+\.(?:\d+\s+|\s+)|article\s+[IVX\d]+|section\s+\d+\.|due\s+process\b|appendix\b|student\s+rights\b)/i.test(
        line,
      ) &&
      !/^\d+[.)]\s+/.test(line)
    ) {
      activeCategory = "";
      inPenaltyNoteBlock = false;
      inSanctionsSummarySection = false;
      continue;
    }

    if (/^sanctions\s+for\s+violations\b/i.test(line)) {
      activeCategory = "";
      inPenaltyNoteBlock = true;
      inSanctionsSummarySection = true;
      continue;
    }

    // Detect "Note: Light/Major/Grave offenses shall be punished..." BEFORE category headings
    if (/^note\s*:.*(punish|penalty|penalties|sanction)/i.test(line)) {
      inPenaltyNoteBlock = true;
      continue;
    }

    // Handle inline or standalone category headers (e.g., "LIGHT OFFENSES:", "(3 days suspension) MAJOR OFFENSES:", "GRAVE OFFENSES:")
    const headingMatch = line.match(/\b(minor|light|major|serious|grave)\s+offenses?\b\s*:?/i);
    if (
      headingMatch &&
      !inSanctionsSummarySection &&
      line.length <= 95 &&
      !/for\s+(minor|light|major|serious|grave)\s+offenses?\b/i.test(line)
    ) {
      const token = headingMatch[1].toLowerCase();
      activeCategory = token === "grave" ? "Grave" : token === "major" || token === "serious" ? "Major" : "Minor";
      inPenaltyNoteBlock = false;
      continue;
    }

    if (!activeCategory || inSanctionsSummarySection) continue;

    // Capture progressive 1st / 2nd / 3rd Offense lines inside or immediately under a category
    const strikeMatch = line.match(/^(1st|2nd|3rd)\s+offense\s*[-–—:]\s*(.*)$/i);
    if (strikeMatch) {
      inPenaltyNoteBlock = true;
      const tier = strikeMatch[1].toLowerCase();
      const penaltyText = strikeMatch[2].trim();
      if (penaltyText && penaltyText !== "-" && penaltyText !== "—") {
        if (!customPenaltiesSeen[activeCategory]) {
          categoryPenalties[activeCategory] = { first: "", second: "", third: "" };
          customPenaltiesSeen[activeCategory] = true;
        }
        if (tier === "1st") categoryPenalties[activeCategory].first = penaltyText;
        if (tier === "2nd") categoryPenalties[activeCategory].second = penaltyText;
        if (tier === "3rd") categoryPenalties[activeCategory].third = penaltyText;
      }
      continue;
    }

    if (inPenaltyNoteBlock) {
      // Continuation note like "(3 days suspension)" or parenthetical details belongs to the last captured penalty
      if (/^\([^)]+\)$/.test(line)) {
        const lastKey = categoryPenalties[activeCategory].third
          ? "third"
          : categoryPenalties[activeCategory].second
            ? "second"
            : categoryPenalties[activeCategory].first
              ? "first"
              : "";
        if (lastKey) {
          categoryPenalties[activeCategory][lastKey] = `${categoryPenalties[activeCategory][lastKey]} ${line}`.trim();
        }
        continue;
      }
      continue;
    }

    // Ignore catch-all boilerplate or intro clauses
    if (
      /^(?:the following|any other cause analogous|due to serious injuries|for this purpose|punishable with|source\s*:)/i.test(line) ||
      /^[\(\[].*[\)\]]$/.test(line) ||
      line.endsWith(":")
    ) {
      continue;
    }

    // Strip leading bullet symbol or list numbering
    let cleaned = line
      .replace(/^[•●○▪▫■□–—\-*]+\s*/, "")
      .replace(/^(?:\d+|[a-zA-Z])[.)]\s+/, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!cleaned || cleaned.length < 5) continue;

    // Support inline pipe syntax: "Violation Title | 1st penalty | 2nd penalty | 3rd penalty"
    let inlinePenalties = null;
    if (cleaned.includes("|")) {
      const parts = cleaned.split("|").map((p) => p.trim());
      if (parts[0] && parts.length >= 2) {
        cleaned = parts[0];
        inlinePenalties = {
          first: parts[1] || "",
          second: parts[2] || "",
          third: parts[3] || "",
        };
      }
    }

    // Remove trailing period or semicolon for clean checklist presentation
    cleaned = cleaned.replace(/[;.]$/, "").trim();
    if (cleaned.length < 5) continue;

    rawEntries.push({
      title: cleaned,
      category: activeCategory,
      inlinePenalties,
    });
  }

  return rawEntries.map((entry) => {
    const defaults = categoryPenalties[entry.category] || DEFAULT_SIMPLE_PENALTIES[entry.category];
    return {
      title: entry.title,
      category: entry.category,
      first_penalty: entry.inlinePenalties?.first || defaults.first || "",
      second_penalty: entry.inlinePenalties?.second || defaults.second || "",
      third_penalty: entry.inlinePenalties?.third || defaults.third || "",
    };
  });
};

app.get("/api/handbook/simple", async (req, res) => {
  try {
    const categoryFilter = req.query.category ? normalizeSeverityLevel(req.query.category) : "";
    const hasFilter = req.query.category && ["Minor", "Major", "Grave"].includes(categoryFilter);
    const [rules, freqRows] = await Promise.all([
      allAsync(
        `SELECT id, title, category, first_penalty, second_penalty, third_penalty, created_at, updated_at
         FROM simple_handbook_rules
         ${hasFilter ? "WHERE category = ?" : ""}
         ORDER BY CASE category WHEN 'Minor' THEN 1 WHEN 'Major' THEN 2 WHEN 'Grave' THEN 3 ELSE 4 END, id ASC`,
        hasFilter ? [categoryFilter] : [],
      ),
      allAsync(
        `SELECT TRIM(violation_type) AS title, COUNT(*) AS freq
         FROM violations
         WHERE TRIM(COALESCE(violation_type, '')) != ''
         GROUP BY LOWER(TRIM(violation_type))
         ORDER BY freq DESC`,
      ).catch(() => []),
    ]);
    const sanctionOnlyTitles = new Set([
      "written warning",
      "suspension",
      "expulsion",
      "community service",
      "oral warning",
      "counseling",
    ]);
    const commonTitles = (Array.isArray(freqRows) ? freqRows : [])
      .map((r) => String(r.title || "").trim())
      .filter((title) => title && !sanctionOnlyTitles.has(title.toLowerCase()));
    res.json({
      rules,
      commonTitles,
      wordFile: getSavedSimpleWordFileInfo(),
    });
  } catch (error) {
    console.error("Failed to fetch simple handbook rules:", error);
    res.status(500).json({ error: "Failed to load Student Handbook list." });
  }
});

app.post("/api/handbook/simple", async (req, res) => {
  const denied = requireHandbookAdminAndLoopback(req, res);
  if (denied) return;
  try {
    const title = String(req.body?.title || "").trim();
    const category = normalizeSeverityLevel(req.body?.category);
    const defaults = DEFAULT_SIMPLE_PENALTIES[category] || DEFAULT_SIMPLE_PENALTIES.Minor;
    const firstPenalty = String(req.body?.first_penalty ?? defaults.first).trim();
    const secondPenalty = String(req.body?.second_penalty ?? defaults.second).trim();
    const thirdPenalty = String(req.body?.third_penalty ?? defaults.third).trim();

    if (!title) {
      return res.status(400).json({ error: "Please type a violation name before adding." });
    }

    const result = await runAsync(
      `INSERT INTO simple_handbook_rules (title, category, first_penalty, second_penalty, third_penalty, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [title, category, firstPenalty, secondPenalty, thirdPenalty, new Date().toISOString(), new Date().toISOString()],
    );
    const created = await getAsync("SELECT * FROM simple_handbook_rules WHERE id = ?", [result.lastID]);
    await refreshHandbookTierCache();

    await insertActivityLog(
      getActor(req),
      "add",
      `SimpleHandbook:${created.id}`,
      `Added ${category} violation "${title}"`,
      getClientIp(req),
    );

    res.status(201).json({ rule: created });
  } catch (error) {
    console.error("Failed to add simple handbook violation:", error);
    res.status(500).json({ error: "Could not add violation to the Student Handbook." });
  }
});

app.put("/api/handbook/simple/:id", async (req, res) => {
  const denied = requireHandbookAdminAndLoopback(req, res);
  if (denied) return;
  try {
    const ruleId = Number(req.params.id);
    if (!Number.isInteger(ruleId) || ruleId <= 0) {
      return res.status(400).json({ error: "Invalid violation ID." });
    }
    const existing = await getAsync("SELECT * FROM simple_handbook_rules WHERE id = ?", [ruleId]);
    if (!existing) {
      return res.status(404).json({ error: "Violation not found." });
    }

    const title = String(req.body?.title ?? existing.title).trim();
    const category = normalizeSeverityLevel(req.body?.category ?? existing.category);
    const firstPenalty = String(req.body?.first_penalty ?? existing.first_penalty).trim();
    const secondPenalty = String(req.body?.second_penalty ?? existing.second_penalty).trim();
    const thirdPenalty = String(req.body?.third_penalty ?? existing.third_penalty).trim();

    if (!title) {
      return res.status(400).json({ error: "Violation name cannot be blank." });
    }

    const nowIso = new Date().toISOString();
    await runAsync(
      `UPDATE simple_handbook_rules
       SET title = ?, category = ?, first_penalty = ?, second_penalty = ?, third_penalty = ?, updated_at = ?
       WHERE id = ?`,
      [title, category, firstPenalty, secondPenalty, thirdPenalty, nowIso, ruleId],
    );
    const updated = await getAsync("SELECT * FROM simple_handbook_rules WHERE id = ?", [ruleId]);
    await refreshHandbookTierCache();

    await insertActivityLog(
      getActor(req),
      "edit",
      `SimpleHandbook:${ruleId}`,
      `Updated ${category} violation "${title}"`,
      getClientIp(req),
    );

    res.json({ rule: updated });
  } catch (error) {
    console.error("Failed to update simple handbook violation:", error);
    res.status(500).json({ error: "Could not save changes to this violation." });
  }
});

app.delete("/api/handbook/simple/:id", async (req, res) => {
  const denied = requireHandbookAdminAndLoopback(req, res);
  if (denied) return;
  try {
    const ruleId = Number(req.params.id);
    if (!Number.isInteger(ruleId) || ruleId <= 0) {
      return res.status(400).json({ error: "Invalid violation ID." });
    }
    const existing = await getAsync("SELECT * FROM simple_handbook_rules WHERE id = ?", [ruleId]);
    if (!existing) {
      return res.status(404).json({ error: "Violation not found." });
    }

    await runAsync("DELETE FROM simple_handbook_rules WHERE id = ?", [ruleId]);
    await refreshHandbookTierCache();
    await insertActivityLog(
      getActor(req),
      "delete",
      `SimpleHandbook:${ruleId}`,
      `Removed ${existing.category} violation "${existing.title}"`,
      getClientIp(req),
    );
    res.json({ deletedId: ruleId });
  } catch (error) {
    console.error("Failed to remove simple handbook violation:", error);
    res.status(500).json({ error: "Could not remove violation from the Student Handbook." });
  }
});

app.post("/api/handbook/simple/upload-docx", (req, res) => {
  const denied = requireHandbookAdminAndLoopback(req, res);
  if (denied) return;

  handbookDocxVaultUpload.single("file")(req, res, async (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({ error: uploadErr.message || "Could not upload Word (.docx) file." });
    }
    try {
      const file = req.file;
      if (!file || !file.buffer || file.buffer.length < 4) {
        return res.status(400).json({ error: "Please select a Word (.docx) file first." });
      }
      // Verify ZIP magic bytes (50 4B 03 04) before saving or parsing
      if (!hasDocxZipMagicBytes(file.buffer)) {
        return res.status(400).json({ error: "That file does not appear to be a valid Word (.docx) document." });
      }

      if (!fs.existsSync(SIMPLE_HANDBOOK_WORD_DIR)) {
        fs.mkdirSync(SIMPLE_HANDBOOK_WORD_DIR, { recursive: true });
      }

      const nowIso = new Date().toISOString();
      fs.writeFileSync(SIMPLE_WORD_DOCX_PATH(), file.buffer);
      fs.writeFileSync(
        SIMPLE_WORD_META_PATH(),
        JSON.stringify(
          {
            fileName: file.originalname,
            uploadedAt: nowIso,
            fileSize: file.size || file.buffer.length,
          },
          null,
          2,
        ),
        "utf8",
      );

      const mammoth = await getMammoth();
      const { value: rawText } = await mammoth.extractRawText({ buffer: file.buffer });
      const detectedRules = extractSimpleRulesFromDocxText(rawText);

      const existingRows = await allAsync("SELECT title FROM simple_handbook_rules");
      const seenTitles = new Set(
        existingRows.map((row) => String(row.title || "").toLowerCase().replace(/\s+/g, " ").trim()),
      );

      const addedRules = [];
      for (const candidate of detectedRules) {
        const key = candidate.title.toLowerCase().replace(/\s+/g, " ").trim();
        if (!key || seenTitles.has(key)) continue;
        seenTitles.add(key);

        const result = await runAsync(
          `INSERT INTO simple_handbook_rules (title, category, first_penalty, second_penalty, third_penalty, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            candidate.title,
            candidate.category,
            candidate.first_penalty,
            candidate.second_penalty,
            candidate.third_penalty,
            nowIso,
            nowIso,
          ],
        );
        const inserted = await getAsync("SELECT * FROM simple_handbook_rules WHERE id = ?", [result.lastID]);
        if (inserted) addedRules.push(inserted);
      }

      await insertActivityLog(
        getActor(req),
        "add",
        "SimpleHandbookWord",
        `Uploaded Word handbook "${file.originalname}" and added ${addedRules.length} new violation(s) (${detectedRules.length} scanned)`,
        getClientIp(req),
      );

      const rules = await allAsync(
        `SELECT id, title, category, first_penalty, second_penalty, third_penalty, created_at, updated_at
         FROM simple_handbook_rules
         ORDER BY CASE category WHEN 'Minor' THEN 1 WHEN 'Major' THEN 2 WHEN 'Grave' THEN 3 ELSE 4 END, id ASC`,
      );
      await refreshHandbookTierCache();

      res.status(201).json({
        message:
          addedRules.length > 0
            ? `Saved "${file.originalname}" and added ${addedRules.length} new violation${addedRules.length === 1 ? "" : "s"}.`
            : `Saved "${file.originalname}". All detected violations were already in your list.`,
        addedCount: addedRules.length,
        scannedCount: detectedRules.length,
        addedRules,
        rules,
        wordFile: getSavedSimpleWordFileInfo(),
      });
    } catch (error) {
      console.error("Failed to process uploaded Word handbook:", error);
      res.status(500).json({ error: error?.message || "Failed to read the uploaded Word (.docx) file." });
    }
  });
});

app.get("/api/handbook/simple/word-file", (req, res) => {
  if (!isLoopbackAddress(req)) {
    return res.status(403).json({ error: "Access denied outside local workstation." });
  }
  if (!req.auth || !["admin", "sub_admin"].includes(req.auth.accountType)) {
    return res.status(401).json({ error: "Authentication required." });
  }
  const info = getSavedSimpleWordFileInfo();
  const docxPath = SIMPLE_WORD_DOCX_PATH();
  if (!info.exists || !fs.existsSync(docxPath)) {
    return res.status(404).json({ error: "No Word handbook (.docx) file has been uploaded yet." });
  }
  const safeDownloadName = path.basename(info.fileName || "Student_Handbook.docx").replace(/"/g, "");
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${safeDownloadName}"`,
  );
  res.sendFile(docxPath);
});

app.get("/mobile-evidence", (req, res) => {
  const html = renderMobileEvidencePage({
    session: req.query?.session,
    pin: req.query?.pin,
  });
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(html);
});

// Serve production static assets from dist/ when built
const distDir = process.env.SVMS_DIST_DIR
  ? path.resolve(process.env.SVMS_DIST_DIR)
  : path.join(__dirname, "dist");
if (fs.existsSync(distDir)) {
  const normalizedAssetsPrefix = `${path.sep}assets${path.sep}`;
  app.use(
    express.static(distDir, {
      etag: true,
      setHeaders(res, filePath) {
        if (filePath.endsWith("index.html")) {
          res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
          res.setHeader("Pragma", "no-cache");
          res.setHeader("Expires", "0");
        } else if (filePath.includes(normalizedAssetsPrefix)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      },
    }),
  );
  const distAssetsDir = path.join(distDir, "assets");
  if (fs.existsSync(distAssetsDir)) {
    app.use((req, res, next) => {
      const assetsMarker = "/assets/";
      const assetsIdx = req.path.indexOf(assetsMarker);
      if (req.method === "GET" && assetsIdx > 0) {
        const relAsset = req.path.slice(assetsIdx + assetsMarker.length);
        const resolvedAsset = path.resolve(distAssetsDir, relAsset);
        if (resolvedAsset.startsWith(distAssetsDir + path.sep) && fs.existsSync(resolvedAsset)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          return res.sendFile(resolvedAsset);
        }
      }
      return next();
    });
  }
  app.use((req, res, next) => {
    if (
      req.method !== "GET" ||
      req.path.startsWith("/api") ||
      req.path.startsWith("/mobile-evidence") ||
      req.path.startsWith("/evidence-transfer")
    ) {
      return next();
    }
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.sendFile(path.join(distDir, "index.html"));
  });
}

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }
  const msg = err instanceof Error ? err.message : "Unexpected server error.";
  if (err?.type === "entity.parse.failed" || (err instanceof SyntaxError && "body" in err)) {
    return res.status(400).json({ error: "Malformed JSON request body." });
  }
  if (err?.type === "entity.too.large" || err?.status === 413) {
    return res.status(413).json({ error: "Request payload exceeds the maximum allowed size." });
  }
  if (/Origin is not allowed/i.test(msg)) {
    return res.status(403).json({ error: msg });
  }
  console.error("Unhandled Express error:", err);
  return res.status(err?.statusCode || err?.status || 500).json({
    error: req.path.startsWith("/api") ? msg : "Internal server error.",
  });
});

const PORT = process.env.PORT || 5175;
initializeDatabase()
  .then(() => {
    tableColumnCache.clear();
    const serverInstance = app.listen(PORT, "0.0.0.0", () => {
      console.log(`SVMS backend listening on http://127.0.0.1:${PORT}`);
      // Defer background maintenance, UTC sync, and SQLite query-planner optimization until after port bind.
      const startupBgTimer = setTimeout(() => {
        void archiveExpiredActivityLogs(true).catch(() => { });
        void refreshAuthoritativeUtcOffset(true).catch(() => { });
        void runAsync("PRAGMA optimize").catch(() => { });
      }, 150);
      startupBgTimer.unref?.();
    });
    const archiveTimer = setInterval(() => {
      void archiveExpiredActivityLogs().catch(() => { });
    }, ACTIVITY_LOG_ARCHIVE_INTERVAL_MS);
    archiveTimer.unref?.();
    serverInstance.on("error", (err) => {
      if (err.code === "EADDRINUSE") {
        console.log(`[SVMS] Backend port ${PORT} already active. Connected to existing instance.`);
        process.exit(0);
      } else {
        console.error("Failed to start server:", err);
        process.exit(1);
      }
    });
  })
  .catch((error) => {
    console.error("Failed to start server:", error);
    process.exit(1);
  });
