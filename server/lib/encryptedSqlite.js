import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const BetterSqlite3 = require("better-sqlite3-multiple-ciphers");

const SQLITE_PLAIN_MAGIC = "SQLite format 3\0";
export const PORTABLE_APP_DB_SEED = "SVMS-MFMC-SQLCIPHER-SEED::v1";

function buildDefaultSeed() {
  return `SVMS-MFMC-TOTP-VAULT-KEY::${os.hostname()}::${os.platform()}::${os.arch()}`;
}

export function resolveDatabaseCipherCandidates() {
  const defaultSeed = buildDefaultSeed();
  const explicitKey = String(process.env.SVMS_DB_CIPHER_KEY || "").trim();
  const allowDpapiRekey = process.env.SVMS_ALLOW_DPAPI_DB_REKEY === "1";

  const seeds = (
    explicitKey || allowDpapiRekey
      ? [
          explicitKey,
          process.env.SVMS_MASTER_VAULT_KEY,
          process.env.SVMS_TOTP_MASTER_KEY,
          PORTABLE_APP_DB_SEED,
          defaultSeed,
        ]
      : [
          PORTABLE_APP_DB_SEED,
          process.env.SVMS_MASTER_VAULT_KEY,
          process.env.SVMS_TOTP_MASTER_KEY,
          defaultSeed,
        ]
  )
    .map((v) => String(v || "").trim())
    .filter(Boolean);

  const uniqueKeys = [];
  for (const seed of new Set(seeds)) {
    const hexKey = crypto
      .createHash("sha256")
      .update(`SVMS-SQLCIPHER-V1::${seed}`, "utf8")
      .digest("hex");
    if (!uniqueKeys.includes(hexKey)) {
      uniqueKeys.push(hexKey);
    }
  }
  return uniqueKeys;
}

export function isPlaintextSqliteFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return false;
    const stat = fs.statSync(filePath);
    if (stat.size < 16) return false;
    const fd = fs.openSync(filePath, "r");
    try {
      const buf = Buffer.alloc(16);
      const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
      return bytesRead === 16 && buf.toString("utf8") === SQLITE_PLAIN_MAGIC;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

function normalizeBindParam(value) {
  if (value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  return value;
}

function splitSqlAndArgs(args) {
  let params = [];
  let callback = null;
  if (args.length === 1) {
    if (typeof args[0] === "function") {
      callback = args[0];
    } else if (Array.isArray(args[0])) {
      params = args[0];
    } else if (args[0] !== undefined) {
      params = [args[0]];
    }
  } else if (args.length >= 2) {
    const last = args[args.length - 1];
    if (typeof last === "function") {
      callback = last;
      const paramArgs = args.slice(0, -1);
      params = paramArgs.length === 1 && Array.isArray(paramArgs[0]) ? paramArgs[0] : paramArgs;
    } else {
      params = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    }
  }
  return { params: params.map(normalizeBindParam), callback };
}

export function wrapBetterSqliteInstance(nativeDb) {
  let isClosed = false;
  const MAX_STATEMENT_CACHE = 256;
  const statementCache = new Map();

  const getPreparedStatement = (sql) => {
    let stmt = statementCache.get(sql);
    if (stmt) {
      statementCache.delete(sql);
      statementCache.set(sql, stmt);
      return stmt;
    }
    stmt = nativeDb.prepare(sql);
    if (statementCache.size >= MAX_STATEMENT_CACHE) {
      const oldestKey = statementCache.keys().next().value;
      if (oldestKey !== undefined) {
        statementCache.delete(oldestKey);
      }
    }
    statementCache.set(sql, stmt);
    return stmt;
  };

  const wrapper = {
    nativeDb,
    serialize(fn) {
      if (typeof fn === "function") fn();
      return wrapper;
    },
    exec(sql, cb) {
      try {
        if (String(sql || "").trim()) {
          nativeDb.exec(sql);
        }
        if (typeof cb === "function") cb(null);
      } catch (err) {
        if (typeof cb === "function") cb(err);
        else throw err;
      }
      return wrapper;
    },
    run(sql, ...args) {
      const { params, callback } = splitSqlAndArgs(args);
      try {
        if (!String(sql || "").trim()) {
          if (callback) callback.call({ lastID: 0, changes: 0 }, null);
          return wrapper;
        }
        const stmt = getPreparedStatement(sql);
        const info = stmt.run(...params);
        const ctx = {
          lastID: Number(info?.lastInsertRowid ?? 0),
          changes: Number(info?.changes ?? 0),
        };
        if (callback) callback.call(ctx, null);
      } catch (err) {
        if (callback) callback(err);
        else throw err;
      }
      return wrapper;
    },
    get(sql, ...args) {
      const { params, callback } = splitSqlAndArgs(args);
      try {
        const stmt = getPreparedStatement(sql);
        const row = stmt.get(...params);
        if (callback) callback(null, row);
      } catch (err) {
        if (callback) callback(err);
        else throw err;
      }
      return wrapper;
    },
    all(sql, ...args) {
      const { params, callback } = splitSqlAndArgs(args);
      try {
        const stmt = getPreparedStatement(sql);
        const rows = stmt.all(...params);
        if (callback) callback(null, rows);
      } catch (err) {
        if (callback) callback(err);
        else throw err;
      }
      return wrapper;
    },
    close(cb) {
      if (isClosed) {
        if (typeof cb === "function") cb(null);
        return;
      }
      try {
        statementCache.clear();
        try {
          nativeDb.pragma("wal_checkpoint(TRUNCATE)");
        } catch {
          // Ignore checkpoint warning if read-only
        }
        nativeDb.close();
        isClosed = true;
        if (typeof cb === "function") cb(null);
      } catch (err) {
        if (typeof cb === "function") cb(err);
      }
    },
  };

  return wrapper;
}

function openWithKey(dbPath, keyHex, options = {}) {
  const nativeDb = new BetterSqlite3(dbPath, options);
  try {
    nativeDb.pragma("busy_timeout = 8000");
    nativeDb.pragma("cipher='sqlcipher'");
    nativeDb.pragma(`key='${keyHex}'`);
    nativeDb.prepare("SELECT count(*) AS c FROM sqlite_master").get();
    return nativeDb;
  } catch (err) {
    try {
      nativeDb.close();
    } catch {
      // ignore close errors
    }
    throw err;
  }
}

/**
 * Opens an encrypted SQLCipher database via better-sqlite3-multiple-ciphers.
 * Plaintext SQLite 3 databases are transparently rekeyed in place on open so
 * copying the raw file cannot be opened by external SQL viewers or IDEs.
 */
export function openSvmsDatabase(dbPath, onOpenCallback) {
  try {
    const candidates = resolveDatabaseCipherCandidates();
    const primaryKey = candidates[0];
    const exists = fs.existsSync(dbPath);
    const size = exists ? fs.statSync(dbPath).size : 0;

    let nativeDb = null;

    if (!exists || size === 0) {
      nativeDb = new BetterSqlite3(dbPath);
      nativeDb.pragma("busy_timeout = 8000");
      nativeDb.pragma("cipher='sqlcipher'");
      nativeDb.pragma(`key='${primaryKey}'`);
      nativeDb.prepare("SELECT count(*) AS c FROM sqlite_master").get();
    } else if (isPlaintextSqliteFile(dbPath)) {
      nativeDb = new BetterSqlite3(dbPath);
      nativeDb.pragma("busy_timeout = 8000");
      try {
        nativeDb.pragma("wal_checkpoint(TRUNCATE)");
        nativeDb.pragma("journal_mode = DELETE");
      } catch {
        // Ignore if not in WAL mode
      }
      nativeDb.pragma("cipher='sqlcipher'");
      nativeDb.pragma(`rekey='${primaryKey}'`);
      nativeDb.prepare("SELECT count(*) AS c FROM sqlite_master").get();
    } else {
      let lastErr = null;
      let matchedKey = null;
      for (const candidateKey of candidates) {
        try {
          nativeDb = openWithKey(dbPath, candidateKey);
          matchedKey = candidateKey;
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (!nativeDb) {
        throw lastErr || new Error("Unable to decrypt SVMS SQLite database.");
      }
      const allowRekey =
        Boolean(String(process.env.SVMS_DB_CIPHER_KEY || "").trim()) ||
        process.env.SVMS_ALLOW_DPAPI_DB_REKEY === "1";
      if (allowRekey && matchedKey && matchedKey !== primaryKey) {
        nativeDb.pragma("cipher='sqlcipher'");
        nativeDb.pragma(`rekey='${primaryKey}'`);
      }
    }

    const wrapped = wrapBetterSqliteInstance(nativeDb);
    if (typeof onOpenCallback === "function") {
      queueMicrotask(() => onOpenCallback(null));
    }
    return wrapped;
  } catch (err) {
    if (typeof onOpenCallback === "function") {
      queueMicrotask(() => onOpenCallback(err));
      return wrapBetterSqliteInstance({ prepare: () => { throw err; }, exec: () => { throw err; }, pragma: () => {}, close: () => {} });
    }
    throw err;
  }
}

export function openPlaintextReadonlySqlite(filePath, onOpenCallback) {
  try {
    const nativeDb = new BetterSqlite3(filePath, { readonly: true });
    const wrapped = wrapBetterSqliteInstance(nativeDb);
    if (typeof onOpenCallback === "function") {
      queueMicrotask(() => onOpenCallback(null));
    }
    return wrapped;
  } catch (err) {
    if (typeof onOpenCallback === "function") {
      queueMicrotask(() => onOpenCallback(err));
    }
    throw err;
  }
}

export function openAnyValidReadonlySnapshot(filePath) {
  if (isPlaintextSqliteFile(filePath)) {
    const nativeDb = new BetterSqlite3(filePath, { readonly: true });
    return wrapBetterSqliteInstance(nativeDb);
  }
  const candidates = resolveDatabaseCipherCandidates();
  let lastErr = null;
  for (const candidateKey of candidates) {
    try {
      const nativeDb = openWithKey(filePath, candidateKey, { readonly: true });
      return wrapBetterSqliteInstance(nativeDb);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Snapshot is neither a valid plaintext SQLite 3 DB nor a valid encrypted SVMS DB.");
}
