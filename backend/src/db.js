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
      await db.query(`ALTER TABLE telemetry ADD COLUMN IF NOT EXISTS slot2 BOOLEAN`); // chỗ đỗ P2 có xe?
      await db.query(`ALTER TABLE telemetry ADD COLUMN IF NOT EXISTS dark BOOLEAN`);  // cảm biến ánh sáng: trời tối?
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
      // Lượt gửi xe (quét thẻ vào -> chỉ định chỗ -> thanh toán -> quét thẻ ra)
      await db.query(`CREATE TABLE IF NOT EXISTS parking_sessions (
        id                SERIAL PRIMARY KEY,
        code              TEXT UNIQUE NOT NULL,          -- mã thanh toán, ghi trong nội dung chuyển khoản (SGxxxxxx)
        card_uid          TEXT NOT NULL,
        user_id           INT REFERENCES users(id) ON DELETE SET NULL,
        slot              TEXT,                          -- chỗ được chỉ định P1/P2
        slot_status       TEXT NOT NULL DEFAULT 'pending', -- pending: chưa đỗ · ok: đúng chỗ · wrong: sai chỗ
        parked_slot       TEXT,                          -- chỗ thực tế cảm biến thấy xe
        reservation_id    INT,
        entered_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        exit_requested_at TIMESTAMPTZ,                   -- lần quét thẻ ra gần nhất (chưa trả tiền)
        exited_at         TIMESTAMPTZ,
        fee               INT NOT NULL DEFAULT 0,        -- phí lúc ra (VND)
        paid_amount       INT NOT NULL DEFAULT 0,
        paid_at           TIMESTAMPTZ,
        claimed_at        TIMESTAMPTZ,                   -- người dùng bấm "Tôi đã chuyển khoản" (chờ admin xác nhận)
        vacated_at        TIMESTAMPTZ,                   -- cảm biến thấy xe đã rời chỗ (tính phí tới lúc này)
        status            TEXT NOT NULL DEFAULT 'parked', -- parked · closed · debt (admin cho ra khi chưa trả)
        note              TEXT)`);
      await db.query(`CREATE INDEX IF NOT EXISTS idx_parking_open ON parking_sessions(card_uid) WHERE status = 'parked'`);
      await db.query(`CREATE TABLE IF NOT EXISTS payments (
        id          SERIAL PRIMARY KEY,
        session_id  INT REFERENCES parking_sessions(id) ON DELETE SET NULL,
        amount      INT NOT NULL,
        method      TEXT NOT NULL,                       -- sepay · admin
        ref         TEXT UNIQUE,                         -- mã giao dịch ngân hàng (chống ghi trùng)
        content     TEXT,
        created_by  TEXT,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now())`);
      // Thông báo do hệ thống tạo (đỗ sai chỗ, đã thanh toán...). user_id NULL = gửi cho admin
      await db.query(`CREATE TABLE IF NOT EXISTS notices (
        id       BIGSERIAL PRIMARY KEY,
        ts       TIMESTAMPTZ NOT NULL DEFAULT now(),
        user_id  INT REFERENCES users(id) ON DELETE CASCADE,
        level    TEXT NOT NULL DEFAULT 'info',
        title    TEXT NOT NULL,
        body     TEXT NOT NULL,
        target   TEXT NOT NULL DEFAULT 'booking')`);
      await db.query(`ALTER TABLE reservations ADD COLUMN IF NOT EXISTS conflict_notified BOOLEAN NOT NULL DEFAULT false`);
      // Chủ thẻ tự KHOÁ thẻ khi quên / mất thẻ (thẻ khoá không mở được cổng, vẫn ra vào bằng mã QR)
      await db.query(`ALTER TABLE cards ADD COLUMN IF NOT EXISTS locked BOOLEAN NOT NULL DEFAULT false`);
      // Lượt gửi xe bắt đầu bằng mã QR (không có thẻ) + cách vào/ra
      await db.query(`ALTER TABLE parking_sessions ALTER COLUMN card_uid DROP NOT NULL`);
      await db.query(`ALTER TABLE parking_sessions ADD COLUMN IF NOT EXISTS via_in TEXT`);
      await db.query(`ALTER TABLE parking_sessions ADD COLUMN IF NOT EXISTS via_out TEXT`);
      // Đặt cọc cho lượt giữ chỗ dài (> 24 giờ)
      await db.query(`ALTER TABLE reservations ADD COLUMN IF NOT EXISTS deposit_amount INT NOT NULL DEFAULT 0`);
      await db.query(`ALTER TABLE reservations ADD COLUMN IF NOT EXISTS deposit_paid INT NOT NULL DEFAULT 0`);
      await db.query(`ALTER TABLE reservations ADD COLUMN IF NOT EXISTS deposit_code TEXT UNIQUE`);
      await db.query(`ALTER TABLE reservations ADD COLUMN IF NOT EXISTS deposit_due_at TIMESTAMPTZ`);
      await db.query(`ALTER TABLE reservations ADD COLUMN IF NOT EXISTS deposit_paid_at TIMESTAMPTZ`);
      await db.query(`ALTER TABLE reservations ADD COLUMN IF NOT EXISTS deposit_used BOOLEAN NOT NULL DEFAULT false`);
      await db.query(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS reservation_id INT REFERENCES reservations(id) ON DELETE SET NULL`);
      // CHỐNG ĐẶT ĐÈ ở mức database: 2 lượt còn hiệu lực của cùng 1 chỗ không được chồng giờ
      // (kể cả 2 người bấm "Giữ chỗ" cùng lúc). Lượt chờ cọc quá hạn được đổi sang 'expired' trước khi đặt mới.
      try {
        await db.query(`CREATE EXTENSION IF NOT EXISTS btree_gist`);
        const [{ has }] = await db.query(`SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reservations_no_overlap') AS has`);
        if (!has) {
          await db.query(`ALTER TABLE reservations ADD CONSTRAINT reservations_no_overlap
            EXCLUDE USING gist (slot WITH =, tstzrange(start_at, end_at) WITH &&) WHERE (status IN ('active', 'pending'))`);
        }
      } catch (e) {
        console.error('[DB] Không tạo được ràng buộc chống trùng giờ (vẫn kiểm tra trong code):', e.message);
      }
      // Ảnh đại diện (data URI đã thu nhỏ) + email đã xác thực
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT`);
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT false`);
      // Đăng ký chờ xác thực email: thông tin tạm + mã băm, hết hạn 10 phút
      await db.query(`CREATE TABLE IF NOT EXISTS signup_verifications (
        id          TEXT PRIMARY KEY,
        email       TEXT NOT NULL,
        code_hash   TEXT NOT NULL,
        payload     JSONB NOT NULL,
        attempts    INT NOT NULL DEFAULT 0,
        used        BOOLEAN NOT NULL DEFAULT false,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at  TIMESTAMPTZ NOT NULL)`);
      // Đỗ sai chỗ: mốc bắt đầu sai chỗ + tiền phạt (cộng vào phí khi ra)
      await db.query(`ALTER TABLE parking_sessions ADD COLUMN IF NOT EXISTS wrong_since TIMESTAMPTZ`);
      await db.query(`ALTER TABLE parking_sessions ADD COLUMN IF NOT EXISTS penalty INT NOT NULL DEFAULT 0`);
      // Khách do người dùng mở cổng từ app (tính phí vào tài khoản người mở)
      await db.query(`ALTER TABLE parking_sessions ADD COLUMN IF NOT EXISTS guest BOOLEAN NOT NULL DEFAULT false`);
      // Quẹt ra rồi: theo dõi ô đỗ vài phút, xe chưa rời -> mở lại lượt gửi
      await db.query(`ALTER TABLE parking_sessions ADD COLUMN IF NOT EXISTS exit_check_until TIMESTAMPTZ`);
      await db.query(`ALTER TABLE parking_sessions ADD COLUMN IF NOT EXISTS exit_confirmed BOOLEAN NOT NULL DEFAULT false`);
      // Đã nhắc lần 2 về việc đỗ sai chỗ chưa
      await db.query(`ALTER TABLE parking_sessions ADD COLUMN IF NOT EXISTS wrong_reminded BOOLEAN NOT NULL DEFAULT false`);
      // Hạn giữ chỗ (mặc định giờ bắt đầu + 60 phút; admin duyệt báo bận thì kéo dài)
      await db.query(`ALTER TABLE reservations ADD COLUMN IF NOT EXISTS grace_until TIMESTAMPTZ`);
      // Báo bận / đến trễ: lý do + ảnh, admin duyệt -> gia hạn
      await db.query(`CREATE TABLE IF NOT EXISTS late_requests (
        id              SERIAL PRIMARY KEY,
        reservation_id  INT NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
        user_id         INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reason          TEXT NOT NULL,
        image           TEXT,
        status          TEXT NOT NULL DEFAULT 'pending',   -- pending · approved · rejected
        extend_minutes  INT,
        admin_note      TEXT,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        decided_at      TIMESTAMPTZ)`);
      // Cảnh báo trộm: xe rời chỗ khi lượt gửi còn nợ phí (ghi lúc phát hiện + số tiền còn nợ)
      await db.query(`ALTER TABLE parking_sessions ADD COLUMN IF NOT EXISTS theft_at TIMESTAMPTZ`);
      await db.query(`ALTER TABLE parking_sessions ADD COLUMN IF NOT EXISTS theft_due INT`);
      // Hoàn tiền cọc: huỷ sớm / admin huỷ / cọc tới muộn -> admin chuyển trả vào tài khoản người dùng
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS refund_bin TEXT`);
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS refund_bank TEXT`);
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS refund_account TEXT`);
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS refund_name TEXT`);
      await db.query(`CREATE TABLE IF NOT EXISTS refunds (
        id              SERIAL PRIMARY KEY,
        reservation_id  INT REFERENCES reservations(id) ON DELETE SET NULL,
        user_id         INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        amount          INT NOT NULL,
        reason          TEXT NOT NULL,
        code            TEXT NOT NULL,                     -- mã lượt cọc (nội dung chuyển khoản hoàn)
        status          TEXT NOT NULL DEFAULT 'pending',   -- pending (chờ admin chuyển) · done · rejected
        admin_note      TEXT,
        done_by         TEXT,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        done_at         TIMESTAMPTZ)`);
      await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS refunds_one_per_res ON refunds (reservation_id) WHERE reservation_id IS NOT NULL`);
      // Chống gian lận hoàn cọc: biên lai của admin + khiếu nại của người dùng + trả lời kèm bằng chứng
      await db.query(`ALTER TABLE refunds ADD COLUMN IF NOT EXISTS proof_image TEXT`);        // ảnh biên lai khi admin bấm đã chuyển
      await db.query(`ALTER TABLE refunds ADD COLUMN IF NOT EXISTS dispute_status TEXT`);     // open (chờ admin) · answered (admin đã trả lời)
      await db.query(`ALTER TABLE refunds ADD COLUMN IF NOT EXISTS dispute_reason TEXT`);
      await db.query(`ALTER TABLE refunds ADD COLUMN IF NOT EXISTS dispute_image TEXT`);
      await db.query(`ALTER TABLE refunds ADD COLUMN IF NOT EXISTS dispute_at TIMESTAMPTZ`);
      await db.query(`ALTER TABLE refunds ADD COLUMN IF NOT EXISTS dispute_count INT NOT NULL DEFAULT 0`);
      await db.query(`ALTER TABLE refunds ADD COLUMN IF NOT EXISTS reply_note TEXT`);
      await db.query(`ALTER TABLE refunds ADD COLUMN IF NOT EXISTS reply_image TEXT`);
      await db.query(`ALTER TABLE refunds ADD COLUMN IF NOT EXISTS reply_at TIMESTAMPTZ`);
      await db.query(`ALTER TABLE refunds ADD COLUMN IF NOT EXISTS reply_by TEXT`);
      await db.query(`ALTER TABLE refunds ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ`); // người dùng xác nhận đã nhận tiền
      // Thông báo đẩy: mỗi máy cài app = 1 push token (1 người có thể nhiều máy)
      await db.query(`CREATE TABLE IF NOT EXISTS push_tokens (
        token       TEXT PRIMARY KEY,
        user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform    TEXT,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now())`);
      await db.query(`CREATE INDEX IF NOT EXISTS push_tokens_user ON push_tokens (user_id)`);
      // Người dùng thao tác điều khiển -> thành YÊU CẦU, admin duyệt mới gửi lệnh xuống ESP32
      await db.query(`CREATE TABLE IF NOT EXISTS control_requests (
        id          SERIAL PRIMARY KEY,
        user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind        TEXT NOT NULL,                       -- control · security
        payload     JSONB NOT NULL,
        label       TEXT NOT NULL,
        status      TEXT NOT NULL DEFAULT 'pending',     -- pending · done · failed · rejected · expired · cancelled
        error       TEXT,
        decided_by  TEXT,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        decided_at  TIMESTAMPTZ)`);
      await db.query(`CREATE INDEX IF NOT EXISTS control_requests_status ON control_requests (status, id)`);
      // Nhập sai mã cổng -> giới hạn số lần thử (chống dò mã 6 số)
      await db.query(`CREATE TABLE IF NOT EXISTS gate_attempts (
        id BIGSERIAL PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE CASCADE,
        ok BOOLEAN NOT NULL, ts TIMESTAMPTZ NOT NULL DEFAULT now())`);
      const [{ n }] = await db.query('SELECT COUNT(*)::int AS n FROM users');
      if (n === 0) {
        // Chưa đặt ADMIN_PASS -> tạo mật khẩu ngẫu nhiên, in ra log máy chủ 1 lần (đăng nhập xong đổi ngay)
        if (!config.adminPass) {
          config.adminPass = require('crypto').randomBytes(9).toString('base64url');
          console.log(`[DB] Mật khẩu admin tạm thời: ${config.adminPass} — đổi ngay sau khi đăng nhập`);
        }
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
