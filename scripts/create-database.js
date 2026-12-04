"use strict";

const fs = require("node:fs");
const path = require("node:path");
const initializeSqlJs = require("sql.js");

const databasePath = path.join(__dirname, "..", "database", "payment.sqlite");
const expectedColumns = [
  "id", "merchant_name", "upi_id", "amount", "currency",
  "is_active", "created_at", "updated_at"
];

function readExistingSettings(SQL) {
  if (!fs.existsSync(databasePath)) return [];
  const source = new SQL.Database(new Uint8Array(fs.readFileSync(databasePath)));
  try {
    const table = source.exec("PRAGMA table_info(payment_settings)")[0];
    if (!table) return [];
    const columns = table.values.map(function (row) { return row[1]; });
    const hasAmountAndCurrency = columns.indexOf("amount") !== -1 && columns.indexOf("currency") !== -1;
    const selection = hasAmountAndCurrency
      ? "SELECT id, merchant_name, upi_id, amount, currency, is_active, created_at, updated_at FROM payment_settings ORDER BY id"
      : "SELECT id, merchant_name, upi_id, is_active, created_at, updated_at FROM payment_settings ORDER BY id";
    const result = source.exec(selection)[0];
    if (!result) return [];
    return result.values.map(function (row) {
      if (hasAmountAndCurrency) {
        return {
          id: row[0],
          merchantName: row[1],
          upiId: row[2],
          amount: row[3],
          currency: row[4],
          isActive: row[5],
          createdAt: row[6],
          updatedAt: row[7]
        };
      }
      return {
        id: row[0],
        merchantName: row[1],
        upiId: row[2],
        amount: 49,
        currency: "INR",
        isActive: row[3],
        createdAt: row[4],
        updatedAt: row[5]
      };
    });
  } finally {
    source.close();
  }
}

async function createDatabase() {
  const SQL = await initializeSqlJs();
  const existingSettings = readExistingSettings(SQL);
  const database = new SQL.Database();
  try {
    database.run(`
      CREATE TABLE IF NOT EXISTS payment_settings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        merchant_name TEXT NOT NULL,
        upi_id TEXT NOT NULL,
        amount REAL DEFAULT 0,
        currency TEXT DEFAULT 'INR',
        is_active INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    if (existingSettings.length) {
      const insert = database.prepare(`
        INSERT INTO payment_settings
          (id, merchant_name, upi_id, amount, currency, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      try {
        existingSettings.forEach(function (setting) {
          insert.run([
            setting.id,
            setting.merchantName,
            setting.upiId,
            setting.amount,
            setting.currency,
            setting.isActive,
            setting.createdAt,
            setting.updatedAt
          ]);
        });
      } finally {
        insert.free();
      }
    } else {
      database.run(`
        INSERT INTO payment_settings (merchant_name, upi_id, amount, currency, is_active)
        VALUES (?, ?, ?, ?, ?)
      `, ["Juniper & Co. Demo Store", "juniper.demo@invalid", 49, "INR", 1]);
    }

    const schema = database.exec("PRAGMA table_info(payment_settings)")[0];
    const actualColumns = schema ? schema.values.map(function (row) { return row[1]; }) : [];
    if (!expectedColumns.every(function (column) { return actualColumns.indexOf(column) !== -1; })) {
      throw new Error("Created database does not match the payment settings schema.");
    }

    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    fs.writeFileSync(databasePath, Buffer.from(database.export()));
    console.log("Created browser SQLite database at " + path.relative(process.cwd(), databasePath));
  } finally {
    database.close();
  }
}

createDatabase().catch(function (error) {
  console.error("Could not create the browser SQLite database:", error.message);
  process.exitCode = 1;
});
