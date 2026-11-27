// =====================================================================
// db.js — Cơ sở dữ liệu SQLite (dùng module node:sqlite có sẵn trong Node.js,
// không cần cài SQL Server hay biên dịch thư viện native).
// File DB: backend/data/smartgarage.db — mở được bằng "DB Browser for SQLite".
// =====================================================================
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');
const config = require('./config');

fs.mkdirSync(path.dirname(path.resolve(config.dbFile)), { recursive: true });
const db = new DatabaseSync(config.dbFile);

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'user',
    created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );

  -- Lịch sử cảm biến và trạng thái thiết bị
  CREATE TABLE IF NOT EXISTS telemetry (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    ts       TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    temp     REAL,
    hum      REAL,
    fan      INTEGER,
    mode     TEXT,
    armed    INTEGER,
    alarm    INTEGER,
    ring_on  INTEGER,
    motion   INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_telemetry_ts ON telemetry(ts);

  -- Sự kiện ESP32 gửi lên (RFID, báo động...) + sự kiện hệ thống
  CREATE TABLE IF NOT EXISTS events (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    ts    TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    type  TEXT NOT NULL,
    msg   TEXT NOT NULL
  );

  -- Lịch sử lệnh điều khiển người dùng gửi
  CREATE TABLE IF NOT EXISTS commands (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    ts        TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    username  TEXT NOT NULL,
    topic     TEXT NOT NULL,
    payload   TEXT NOT NULL,
    status    TEXT NOT NULL,
    error     TEXT
  );
`);

// Tạo tài khoản quản trị lần đầu
const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
if (count === 0) {
  db.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)').run(
    config.adminUser,
    bcrypt.hashSync(config.adminPass, 10),
    'admin'
  );
  console.log(`[DB] Đã tạo tài khoản mặc định: ${config.adminUser} / ${config.adminPass}`);
}

const q = {
  findUser: db.prepare('SELECT * FROM users WHERE username = ?'),
  createUser: db.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)'),
  insertTelemetry: db.prepare(
    'INSERT INTO telemetry (temp, hum, fan, mode, armed, alarm, ring_on, motion) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ),
  insertEvent: db.prepare('INSERT INTO events (type, msg) VALUES (?, ?)'),
  insertCommand: db.prepare('INSERT INTO commands (username, topic, payload, status, error) VALUES (?, ?, ?, ?, ?)'),
};

module.exports = { db, q };
