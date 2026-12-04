"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const initializeSqlJs = require("sql.js");

const databasePath = path.join(__dirname, "..", "database", "payment.sqlite");

test("bundled SQLite database has the required schema and safe demo defaults", async function () {
  const SQL = await initializeSqlJs();
  const database = new SQL.Database(new Uint8Array(fs.readFileSync(databasePath)));
  try {
    const schema = database.exec("PRAGMA table_info(payment_settings)")[0];
    assert.ok(schema);
    assert.deepEqual(schema.values.map(function (row) { return row[1]; }), [
      "id", "merchant_name", "upi_id", "amount", "currency",
      "is_active", "created_at", "updated_at"
    ]);
    const createStatement = database.exec(`
      SELECT sql FROM sqlite_master
      WHERE type = 'table' AND name = 'payment_settings'
    `)[0].values[0][0];
    assert.match(createStatement, /id INTEGER PRIMARY KEY AUTOINCREMENT/i);

    const settings = database.exec(`
      SELECT merchant_name, upi_id, amount, currency, is_active
      FROM payment_settings
      WHERE is_active = 1
      ORDER BY id DESC
      LIMIT 1
    `)[0].values[0];
    assert.equal(settings[0], "Juniper & Co. Demo Store");
    assert.equal(settings[1], "juniper.demo@invalid");
    assert.equal(settings[2], 49);
    assert.equal(settings[3], "INR");
    assert.equal(settings[4], 1);
  } finally {
    database.close();
  }
});

test("public frontend does not contain a hardcoded merchant UPI ID", function () {
  const files = [
    path.join(__dirname, "..", "index.html"),
    path.join(__dirname, "..", "js", "app.js"),
    path.join(__dirname, "..", "js", "config.js")
  ];
  files.forEach(function (file) {
    assert.doesNotMatch(fs.readFileSync(file, "utf8"), /juniper\.demo@invalid|upiPlaceholder/i);
  });
});
