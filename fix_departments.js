import sqlite3 from "sqlite3";

const db = new sqlite3.Database("./db/sqlite.db");

const allAsync = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });

const runAsync = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.run(sql, params, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });

(async () => {
  try {
    console.log("=== Current sub_admin records ===");
    const current = await allAsync(
      "SELECT id, employee_id, full_name, department FROM sub_admin"
    );
    console.log(JSON.stringify(current, null, 2));

    console.log("\n=== Updating departments ===");
    
    // Update existing records with proper department values
    await runAsync(
      "UPDATE sub_admin SET department = ? WHERE id = ?",
      ["elementary", 1]
    );
    console.log("Updated id=1 to 'elementary'");

    await runAsync(
      "UPDATE sub_admin SET department = ? WHERE id = ?",
      ["elementary", 71]
    );
    console.log("Updated id=71 to 'elementary'");

    // Verify updates
    console.log("\n=== Updated sub_admin records ===");
    const updated = await allAsync(
      "SELECT id, employee_id, full_name, department FROM sub_admin"
    );
    console.log(JSON.stringify(updated, null, 2));

    db.close();
    console.log("\n✅ Done!");
  } catch (err) {
    console.error("Error:", err);
    db.close();
    process.exit(1);
  }
})();
