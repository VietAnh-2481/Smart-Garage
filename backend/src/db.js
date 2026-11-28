// =====================================================================
// db.js — Cơ sở dữ liệu Postgres trên Neon (miễn phí, gắn sẵn vào Vercel).
// Dùng driver HTTP @neondatabase/serverless: hợp với Vercel serverless
// (mỗi request chạy một hàm ngắn, không giữ kết nối lâu dài).
// Bảng và tài khoản admin được tạo TỰ ĐỘNG ở lần gọi đầu tiên.
// =====================================================================
const { neon } = require('@neondatabase/serverless');
const bcrypt = require('bcryptjs');
const config = require('./config');

let sql = null;
function client() {
  if (!config.databaseUrl) {
    throw Object.assign(new Error('Chưa cấu hình DATABASE_URL (Vercel → Storage → Neon)'), { status: 500 });
  }
  if (!sql) sql = neon(config.databaseUrl);
  return sql;
}

// Chạy câu SQL có tham số $1, $2... -> trả về mảng dòng
async function query(text, params = []) {
  await init();
  return client().query(text, params);
}

// Giờ Việt Nam dạng "2026-11-28 21:39:42" (giống bản SQLite cũ, app hiển thị trực tiếp)
const TS = `to_char(ts AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS ts`;

let ready = null;
function init() {
  if (!ready) {
    ready = (async () => {
      const db = client();
      await db.query(`CREATE TABLE IF NOT EXISTS users (
        id            SERIAL PRIMARY KEY,
        username      TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role          TEXT NOT NULL DEFAULT 'user',
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now())`);
      // 1 dòng duy nhất: trạng thái mới nhất của ESP32
      await db.query(`CREATE TABLE IF NOT EXISTS device_state (
        id         INT PRIMARY KEY DEFAULT 1,
        state      JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
      await db.query(`CREATE TABLE IF NOT EXISTS telemetry (
        id      BIGSERIAL PRIMARY KEY,
        ts      TIMESTAMPTZ NOT NULL DEFAULT now(),
        temp    REAL, hum REAL,
        fan     BOOLEAN, mode TEXT,
        armed   BOOLEAN, alarm BOOLEAN,
        ring_on BOOLEAN, motion BOOLEAN)`);
      await db.query(`CREATE INDEX IF NOT EXISTS idx_telemetry_ts ON telemetry(ts)`);
      await db.query(`CREATE TABLE IF NOT EXISTS events (
        id   BIGSERIAL PRIMARY KEY,
        ts   TIMESTAMPTZ NOT NULL DEFAULT now(),
        type TEXT NOT NULL,
        msg  TEXT NOT NULL)`);
      await db.query(`CREATE TABLE IF NOT EXISTS commands (
        id       BIGSERIAL PRIMARY KEY,
        ts       TIMESTAMPTZ NOT NULL DEFAULT now(),
        username TEXT NOT NULL,
        topic    TEXT NOT NULL,
        payload  TEXT NOT NULL,
        status   TEXT NOT NULL,
        error    TEXT)`);
      const [{ n }] = await db.query('SELECT COUNT(*)::int AS n FROM users');
      if (n === 0) {
        await db.query(
          `INSERT INTO users (username, password_hash, role) VALUES ($1, $2, 'admin') ON CONFLICT (username) DO NOTHING`,
          [config.adminUser, bcrypt.hashSync(config.adminPass, 10)]
        );
        console.log(`[DB] Đã tạo tài khoản quản trị: ${config.adminUser}`);
      }
    })().catch((e) => {
      ready = null; // lần sau thử lại
      throw e;
    });
  }
  return ready;
}

module.exports = { query, init, TS };
