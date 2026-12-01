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
      // Phân quyền 2 vai trò + duyệt đăng ký (thêm cột nếu database tạo từ bản cũ)
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS status    TEXT NOT NULL DEFAULT 'active'`); // pending/active/disabled
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name TEXT`);
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS note      TEXT`); // lời nhắn khi đăng ký
      await db.query(`UPDATE users SET role = 'client' WHERE role = 'user'`);
      // Liên hệ để khôi phục mật khẩu (quên mật khẩu bằng email / SĐT)
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT`);
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT`);
      // Mốc đã đọc thông báo + cài đặt chung (địa chỉ bản đồ...)
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS notif_seen_at TIMESTAMPTZ`);
      await db.query(`CREATE TABLE IF NOT EXISTS app_settings (
        key         TEXT PRIMARY KEY,
        value       JSONB NOT NULL,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now())`);
      // Đặt lịch giữ chỗ đỗ xe
      await db.query(`CREATE TABLE IF NOT EXISTS reservations (
        id          SERIAL PRIMARY KEY,
        user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        slot        TEXT NOT NULL DEFAULT 'P1',
        start_at    TIMESTAMPTZ NOT NULL,
        end_at      TIMESTAMPTZ NOT NULL,
        plate       TEXT,
        note        TEXT,
        status      TEXT NOT NULL DEFAULT 'active',
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now())`);
      await db.query(`CREATE TABLE IF NOT EXISTS password_resets (
        id          SERIAL PRIMARY KEY,
        user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code_hash   TEXT NOT NULL,
        channel     TEXT NOT NULL,
        contact     TEXT NOT NULL,
        delivered   BOOLEAN NOT NULL DEFAULT false,
        attempts    INT NOT NULL DEFAULT 0,
        used        BOOLEAN NOT NULL DEFAULT false,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at  TIMESTAMPTZ NOT NULL)`);    // tên vai trò cũ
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
      await db.query(`ALTER TABLE telemetry ADD COLUMN IF NOT EXISTS door TEXT`); // trạng thái cửa gara
      await db.query(`ALTER TABLE telemetry ADD COLUMN IF NOT EXISTS slot BOOLEAN`); // chỗ đỗ P1 có xe?
      await db.query(`CREATE TABLE IF NOT EXISTS events (
        id   BIGSERIAL PRIMARY KEY,
        ts   TIMESTAMPTZ NOT NULL DEFAULT now(),
        type TEXT NOT NULL,
        msg  TEXT NOT NULL)`);
      await db.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS uid TEXT`); // UID thẻ RFID (nếu sự kiện là quét thẻ)
      // Thẻ RFID ra vào: mỗi thẻ thuộc 1 tài khoản; client đăng ký -> pending, admin duyệt -> active
      await db.query(`CREATE TABLE IF NOT EXISTS cards (
        id          SERIAL PRIMARY KEY,
        uid         TEXT UNIQUE NOT NULL,
        label       TEXT,
        owner_id    INT REFERENCES users(id) ON DELETE CASCADE,
        status      TEXT NOT NULL DEFAULT 'pending',
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        approved_at TIMESTAMPTZ)`);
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
          `INSERT INTO users (username, password_hash, role, status, full_name) VALUES ($1, $2, 'admin', 'active', 'Quản trị viên')
           ON CONFLICT (username) DO NOTHING`,
          [config.adminUser, bcrypt.hashSync(config.adminPass, 10)]
        );
        console.log(`[DB] Đã tạo tài khoản quản trị: ${config.adminUser}`);
      }
      // Thẻ có sẵn trong firmware cũ -> gán cho quản trị viên đầu tiên để vẫn dùng được
      const [{ c }] = await db.query('SELECT COUNT(*)::int AS c FROM cards');
      if (c === 0 && config.seedCardUid) {
        await db.query(
          `INSERT INTO cards (uid, label, owner_id, status, approved_at)
           SELECT $1, 'Thẻ quản trị', id, 'active', now() FROM users WHERE role = 'admin' ORDER BY id LIMIT 1
           ON CONFLICT (uid) DO NOTHING`,
          [config.seedCardUid]
        );
      }
    })().catch((e) => {
      ready = null; // lần sau thử lại
      throw e;
    });
  }
  return ready;
}

module.exports = { query, init, TS };
