import sqlite3 from "sqlite3";

const db = new sqlite3.Database("./db/sqlite.db");

const runAsync = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.run(sql, params, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });

const allAsync = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });

(async () => {
  try {
    console.log("=== Normalizing departments to lowercase ===");
    await runAsync("UPDATE sub_admin SET department = LOWER(TRIM(department)) WHERE department IS NOT NULL");
    console.log("✅ Updated departments");

    const results = await allAsync("SELECT id, employee_id, full_name, department FROM sub_admin");
    console.log("\n=== Resulting records ===");
    results.forEach((r) => {
      console.log(`  [${r.id}] ${r.employee_id} | ${r.full_name || "(no name)"} | dept="${r.department}"`);
    });

    db.close();
  } catch (err) {
    console.error("Error:", err);
    db.close();
    process.exit(1);
  }
})();
