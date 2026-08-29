import sqlite3 from "sqlite3";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.join(__dirname, "db", "sqlite.db");

console.log("DB PATH:", dbPath);
if (!fs.existsSync(dbPath)) {
  console.error("Database file not found!");
  process.exit(1);
}

const db = new sqlite3.Database(dbPath);

db.all("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name", (err, rows) => {
  if (err) {
    console.error("ERROR listing tables:", err.message);
    process.exit(1);
  }
  console.log("TABLES:", rows.map((r) => r.name).join(", "));
  db.get("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name='violations'", (err2, row2) => {
    if (err2) {
      console.error("ERROR checking violations table:", err2.message);
      process.exit(1);
    }
    const hasViolations = row2.count === 1;
    console.log("HAS violations table:", hasViolations);
    if (!hasViolations) {
      db.close();
      return;
    }
    db.get("SELECT COUNT(*) AS count FROM violations", (err3, row3) => {
      if (err3) {
        console.error("ERROR counting violations rows:", err3.message);
      } else {
        console.log("violations row count:", row3.count);
      }
      db.close();
    });
  });
});
