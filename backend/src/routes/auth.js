// /api/v1/auth — đăng ký, đăng nhập, tài khoản cá nhân, quản trị người dùng (admin)
//
// Quy trình:
//   Người mới  POST /register/start  -> kiểm tra thông tin, GỬI MÃ 6 SỐ VỀ EMAIL (hết hạn 10 phút)
//              POST /register/verify -> nhập đúng mã mới tạo tài khoản client "pending" (chờ admin duyệt)
//   Admin      PATCH /users/:name    {"status":"active"} -> duyệt -> client đăng nhập và điều khiển thiết bị
//   Admin      POST /users           -> tạo thẳng tài khoản admin hoặc client (đã duyệt sẵn)
const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { signToken, requireAuth, requireAdmin } = require('../auth');
const { syncCardsToDevice } = require('../cardSync');
const crypto = require('crypto');
const { parseContact, sendEmail, mask } = require('./recover');
const { buildNotifications } = require('./notifications');

// Email / SĐT dùng để lấy lại mật khẩu. Trả về { email, phone } đã chuẩn hoá hoặc { error }
function readContacts(b) {
  const out = {};
  if (b.email !== undefined && String(b.email).trim()) {
    const c = parseContact(String(b.email));
    if (!c || c.kind !== 'email') return { error: 'Email không hợp lệ' };
    out.email = c.value;
  }
  if (b.phone !== undefined && String(b.phone).trim()) {
    const c = parseContact(String(b.phone));
    if (!c || c.kind !== 'phone') return { error: 'Số điện thoại không hợp lệ (VD: 0912345678)' };
    out.phone = c.value;
  }
  return out;
}

const router = express.Router();

const ROLES = ['admin', 'client'];
const STATUSES = ['pending', 'active', 'disabled'];
const USERNAME_RE = /^[a-zA-Z0-9_]{3,30}$/;
const MAX_PENDING = 30; // chặn spam đăng ký

const findUser = async (username) => (await query('SELECT * FROM users WHERE username = $1', [username]))[0];
const cleanText = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function checkNewAccount({ username, password }) {
  if (typeof username !== 'string' || !USERNAME_RE.test(username.trim())) return 'Tên đăng nhập 3–30 ký tự, chỉ gồm chữ, số, dấu _';
  if (typeof password !== 'string' || password.length < 6) return 'Mật khẩu tối thiểu 6 ký tự';
  return '';
}

// POST /api/v1/auth/register  {"username","password","fullName","note"} — người mới tự đăng ký
//   Đăng ký bắt buộc qua lớp XÁC THỰC EMAIL: không còn tạo tài khoản thẳng (chống đăng ký ảo / email giả)
router.post('/register', (req, res) => {
  res.status(400).json({ ok: false, code: 'EMAIL_VERIFY_REQUIRED', error: 'Đăng ký cần xác thực email: gửi mã qua /register/start rồi nhập mã ở /register/verify' });
});

// Kiểm tra thông tin đăng ký -> { value } hoặc { status, error }
async function readSignup(b) {
  const err = checkNewAccount(b);
  if (err) return { status: 400, error: err };
  const fullName = cleanText(b.fullName, 60);
  if (!fullName) return { status: 400, error: 'Nhập họ tên để quản trị viên biết bạn là ai' };
  const ct = readContacts(b);
  if (ct.error) return { status: 400, error: ct.error };
  if (!ct.email) return { status: 400, error: 'Nhập email để nhận mã xác thực' };
  const username = b.username.trim();
  if (await findUser(username)) return { status: 409, error: 'Tên đăng nhập đã có người dùng' };
  const [dup] = await query(`SELECT 1 FROM users WHERE lower(email) = $1 LIMIT 1`, [ct.email]);
  if (dup) return { status: 409, error: 'Email này đã được dùng cho tài khoản khác' };
  return { value: { username, fullName, email: ct.email, phone: ct.phone || null, note: cleanText(b.note, 200) || null } };
}

// POST /api/v1/auth/register/start  {"username","password","fullName","email","phone?","note?"}
//   -> gửi mã 6 số về email, trả { verifyId, email (che bớt) }
router.post('/register/start', async (req, res) => {
  const b = req.body || {};
  const r = await readSignup(b);
  if (r.error) return res.status(r.status).json({ ok: false, error: r.error });
  const v = r.value;
  const [{ n }] = await query(`SELECT COUNT(*)::int AS n FROM users WHERE status = 'pending'`);
  if (n >= MAX_PENDING) return res.status(429).json({ ok: false, error: 'Đang có quá nhiều yêu cầu chờ duyệt, thử lại sau' });
  // Mỗi email xin mã tối đa 1 lần / 60 giây, 5 lần / giờ
  const [rate] = await query(
    `SELECT COUNT(*)::int AS hour, COALESCE(MAX(created_at) > now() - interval '60 seconds', false) AS recent
     FROM signup_verifications WHERE email = $1 AND created_at > now() - interval '1 hour'`, [v.email]);
  if (rate.recent) return res.status(429).json({ ok: false, error: 'Vừa gửi mã rồi — đợi 60 giây rồi gửi lại' });
  if (rate.hour >= 5) return res.status(429).json({ ok: false, error: 'Gửi mã quá nhiều lần, thử lại sau 1 giờ' });

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const id = crypto.randomUUID();
  await query(
    `INSERT INTO signup_verifications (id, email, code_hash, payload, expires_at) VALUES ($1, $2, $3, $4, now() + interval '10 minutes')`,
    [id, v.email, bcrypt.hashSync(code, 8), JSON.stringify({ ...v, passwordHash: bcrypt.hashSync(b.password, 10) })]);
  const sent = await sendEmail(v.email, code, v.fullName, 'signup');
  if (!sent) {
    await query('DELETE FROM signup_verifications WHERE id = $1', [id]);
    return res.status(502).json({ ok: false, error: 'Không gửi được email xác thực — kiểm tra lại địa chỉ email hoặc thử lại sau' });
  }
  res.status(201).json({ ok: true, verifyId: id, email: mask({ kind: 'email', value: v.email }), ttlMinutes: 10 });
});

// POST /api/v1/auth/register/verify  {"verifyId","code"} -> đúng mã thì tạo tài khoản (chờ admin duyệt)
router.post('/register/verify', async (req, res) => {
  const { verifyId, code } = req.body || {};
  if (typeof verifyId !== 'string' || !/^\d{6}$/.test(String(code || ''))) return res.status(400).json({ ok: false, error: 'Nhập mã 6 số trong email' });
  const [row] = await query(`SELECT * FROM signup_verifications WHERE id = $1`, [verifyId]);
  if (!row || row.used || new Date(row.expires_at) < new Date()) return res.status(400).json({ ok: false, code: 'EXPIRED', error: 'Mã đã hết hạn — bấm "Gửi lại mã"' });
  if (row.attempts >= 5) return res.status(429).json({ ok: false, code: 'EXPIRED', error: 'Nhập sai quá 5 lần — bấm "Gửi lại mã"' });
  if (!bcrypt.compareSync(String(code), row.code_hash)) {
    await query('UPDATE signup_verifications SET attempts = attempts + 1 WHERE id = $1', [row.id]);
    return res.status(400).json({ ok: false, error: `Mã không đúng (còn ${4 - row.attempts} lần thử)` });
  }
  const v = row.payload;
  if (await findUser(v.username)) return res.status(409).json({ ok: false, error: 'Tên đăng nhập vừa có người khác dùng, hãy đăng ký lại với tên khác' });
  const [dup] = await query(`SELECT 1 FROM users WHERE lower(email) = $1 LIMIT 1`, [v.email]);
  if (dup) return res.status(409).json({ ok: false, error: 'Email này đã được dùng cho tài khoản khác' });
  await query('UPDATE signup_verifications SET used = true WHERE id = $1', [row.id]);
  await query(
    `INSERT INTO users (username, password_hash, role, status, full_name, note, email, phone, email_verified)
     VALUES ($1, $2, 'client', 'pending', $3, $4, $5, $6, true)`,
    [v.username, v.passwordHash, v.fullName, v.note, v.email, v.phone]);
  res.status(201).json({ ok: true, message: 'Đã xác thực email. Tài khoản đang chờ quản trị viên duyệt — duyệt xong bạn đăng nhập được.' });
});

// POST /api/v1/auth/login  {"username":"admin","password":"..."}
router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    return res.status(400).json({ ok: false, error: 'Cần nhập tên đăng nhập và mật khẩu' });
  }
  const user = await findUser(username.trim());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu' });
  }
  if (user.status === 'pending') return res.status(403).json({ ok: false, error: 'Tài khoản đang chờ quản trị viên duyệt', code: 'PENDING' });
  if (user.status === 'disabled') return res.status(403).json({ ok: false, error: 'Tài khoản đã bị khoá. Liên hệ quản trị viên.', code: 'DISABLED' });
  res.json({ ok: true, token: signToken(user), user: { username: user.username, role: user.role, fullName: user.full_name } });
});

// GET /api/v1/auth/me — thông tin người đang đăng nhập (+ số yêu cầu chờ duyệt nếu là admin)
router.get('/me', requireAuth, async (req, res) => {
  const lite = req.query.lite === '1'; // app kiểm tra 30 giây/lần -> không cần gửi lại ảnh đại diện
  const [u] = await query(`SELECT username, role, full_name, email, phone${lite ? '' : ', avatar'} FROM users WHERE id = $1`, [req.user.id]);
  let pendingCount = 0, pendingCards = 0, pendingResets = 0, pendingControls = 0, pendingLate = 0, pendingRefunds = 0, pendingDeposits = 0, pendingDisputes = 0;
  if (u.role === 'admin') {
    pendingCount = (await query(`SELECT COUNT(*)::int AS n FROM users WHERE status = 'pending'`))[0].n;
    pendingCards = (await query(`SELECT COUNT(*)::int AS n FROM cards WHERE status = 'pending'`))[0].n;
    pendingResets = (await query(`SELECT COUNT(*)::int AS n FROM password_resets WHERE used = false AND delivered = false AND expires_at > now()`))[0].n;
    try {
      pendingControls = (await query(`SELECT COUNT(*)::int AS n FROM control_requests WHERE status = 'pending' AND created_at > now() - interval '10 minutes'`))[0].n;
    } catch { /* bảng mới chưa sẵn sàng */ }
    const n = async (sql) => { try { return (await query(sql))[0].n; } catch { return 0; } };
    pendingLate = await n(`SELECT COUNT(*)::int AS n FROM late_requests WHERE status = 'pending'`);
    pendingRefunds = await n(`SELECT COUNT(*)::int AS n FROM refunds WHERE status = 'pending'`);
    pendingDisputes = await n(`SELECT COUNT(*)::int AS n FROM refunds WHERE dispute_status = 'open'`);
    pendingDeposits = await n(`SELECT COUNT(*)::int AS n FROM reservations WHERE status = 'pending' AND deposit_due_at > now()`);
  }
  let unreadNotifs = 0;
  try { unreadNotifs = (await buildNotifications({ id: req.user.id, role: u.role })).unread; } catch { /* bảng mới chưa sẵn sàng */ }
  res.json({ ok: true, user: { username: u.username, role: u.role, fullName: u.full_name, email: u.email, phone: u.phone, ...(lite ? {} : { avatar: u.avatar || null }) }, pendingCount, pendingCards, pendingResets, pendingControls, pendingLate, pendingRefunds, pendingDeposits, pendingDisputes, unreadNotifs });
});

// GET /api/v1/auth/avatar/:username — ảnh đại diện của 1 người (chính mình hoặc admin xem)
router.get('/avatar/:username', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin' && req.user.username !== req.params.username) return res.status(403).json({ ok: false, error: 'Không có quyền' });
  const [u] = await query('SELECT avatar FROM users WHERE username = $1', [req.params.username]);
  res.set('Cache-Control', 'private, max-age=86400');
  res.json({ ok: true, image: (u && u.avatar) || null });
});

// PUT /api/v1/auth/me/avatar  {"image":"data:image/jpeg;base64,..."} — đổi ảnh đại diện (app đã thu nhỏ ~192px)
// DELETE /api/v1/auth/me/avatar — xoá ảnh, dùng hình mặc định
// POST /api/v1/auth/me/push-token {"token":"ExponentPushToken[...]","platform":"android"} — máy này nhận thông báo đẩy
router.post('/me/push-token', requireAuth, async (req, res) => {
  const { TOKEN_RE } = require('../push');
  const token = String((req.body && req.body.token) || '');
  if (!TOKEN_RE.test(token)) return res.status(400).json({ ok: false, error: 'Push token không hợp lệ' });
  const platform = ['android', 'ios'].includes(req.body.platform) ? req.body.platform : null;
  // 1 máy chỉ thuộc 1 tài khoản: đăng nhập tài khoản khác trên cùng máy -> chuyển token sang tài khoản mới
  await query(
    `INSERT INTO push_tokens (token, user_id, platform) VALUES ($1,$2,$3)
     ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = now()`,
    [token, req.user.id, platform]);
  res.json({ ok: true });
});
// DELETE /api/v1/auth/me/push-token {"token"} — đăng xuất: máy này thôi nhận thông báo của tài khoản
router.delete('/me/push-token', requireAuth, async (req, res) => {
  await query('DELETE FROM push_tokens WHERE token = $1 AND user_id = $2', [String((req.body && req.body.token) || ''), req.user.id]);
  res.json({ ok: true });
});

router.put('/me/avatar', requireAuth, async (req, res) => {
  const img = req.body && req.body.image;
  if (typeof img !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img)) {
    return res.status(400).json({ ok: false, error: 'Ảnh không hợp lệ (cần JPG / PNG / WEBP)' });
  }
  if (img.length > 200000) return res.status(413).json({ ok: false, error: 'Ảnh quá lớn (tối đa ~150 KB sau khi thu nhỏ)' });
  await query('UPDATE users SET avatar = $1 WHERE id = $2', [img, req.user.id]);
  res.json({ ok: true, avatar: img });
});
router.delete('/me/avatar', requireAuth, async (req, res) => {
  await query('UPDATE users SET avatar = NULL WHERE id = $1', [req.user.id]);
  res.json({ ok: true });
});

// PATCH /api/v1/auth/me  {"fullName"} — tự sửa họ tên (hiện trên OLED và lịch sử ra vào khi quẹt thẻ)
//   hoặc {"email","phone"} — cập nhật thông tin liên hệ dùng để lấy lại mật khẩu (chuỗi rỗng = xoá)
router.patch('/me', requireAuth, async (req, res) => {
  const b = req.body || {};
  if (b.email !== undefined || b.phone !== undefined) {
    const ct = readContacts(b);
    if (ct.error) return res.status(400).json({ ok: false, error: ct.error });
    await query('UPDATE users SET email = $1, phone = $2 WHERE id = $3', [ct.email || null, ct.phone || null, req.user.id]);
    if (b.fullName === undefined) return res.json({ ok: true, email: ct.email || null, phone: ct.phone || null });
  }
  const fullName = cleanText(b.fullName, 60);
  if (!fullName) return res.status(400).json({ ok: false, error: 'Nhập họ tên' });
  await query('UPDATE users SET full_name = $1 WHERE id = $2', [fullName, req.user.id]);
  res.json({ ok: true, fullName, device: await syncCardsToDevice() }); // tên mới gửi xuống ESP32
});

// POST /api/v1/auth/password  {"oldPassword","newPassword"} — tự đổi mật khẩu
router.post('/password', requireAuth, async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (typeof newPassword !== 'string' || newPassword.length < 6) {
    return res.status(400).json({ ok: false, error: 'Mật khẩu mới tối thiểu 6 ký tự' });
  }
  const user = await findUser(req.user.username);
  if (!user || typeof oldPassword !== 'string' || !bcrypt.compareSync(oldPassword, user.password_hash)) {
    return res.status(401).json({ ok: false, error: 'Mật khẩu cũ không đúng' });
  }
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [bcrypt.hashSync(newPassword, 10), user.id]);
  res.json({ ok: true });
});

// ---------------- Quản trị người dùng (chỉ admin) ----------------

// GET /api/v1/auth/users — danh sách tài khoản (chờ duyệt lên đầu)
router.get('/users', requireAuth, requireAdmin, async (req, res) => {
  const rows = await query(
    `SELECT id, username, role, status, full_name AS "fullName", note, email, phone,
            to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:MI') AS "createdAt"
     FROM users ORDER BY (status = 'pending') DESC, id`
  );
  res.json({ ok: true, data: rows });
});

// POST /api/v1/auth/users  {"username","password","role","fullName"} — admin tạo tài khoản (đã duyệt sẵn)
router.post('/users', requireAuth, requireAdmin, async (req, res) => {
  const b = req.body || {};
  const err = checkNewAccount(b);
  if (err) return res.status(400).json({ ok: false, error: err });
  const role = b.role || 'client';
  if (!ROLES.includes(role)) return res.status(400).json({ ok: false, error: 'Vai trò phải là admin hoặc client' });
  const username = b.username.trim();
  if (await findUser(username)) return res.status(409).json({ ok: false, error: 'Tên đăng nhập đã tồn tại' });
  await query(
    `INSERT INTO users (username, password_hash, role, status, full_name) VALUES ($1, $2, $3, 'active', $4)`,
    [username, bcrypt.hashSync(b.password, 10), role, cleanText(b.fullName, 60) || null]
  );
  res.status(201).json({ ok: true, user: { username, role, status: 'active' } });
});

// Không cho làm mất quản trị viên cuối cùng (hệ thống sẽ không còn ai quản lý)
async function wouldRemoveLastAdmin(target, next) {
  if (target.role !== 'admin' || target.status !== 'active') return false;
  if (next.role === 'admin' && next.status === 'active') return false;
  const [{ n }] = await query(`SELECT COUNT(*)::int AS n FROM users WHERE role = 'admin' AND status = 'active'`);
  return n <= 1;
}

// PATCH /api/v1/auth/users/:username  {"status":"active"|"disabled", "role":"admin"|"client"}
//   duyệt đăng ký (pending -> active), khoá / mở khoá, cấp hoặc thu quyền admin
router.patch('/users/:username', requireAuth, requireAdmin, async (req, res) => {
  const target = await findUser(req.params.username);
  if (!target) return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản' });
  const { status, role, password } = req.body || {};
  // Admin đặt lại mật khẩu cho người dùng (khi họ quên và chưa khai báo email/SĐT)
  if (password !== undefined) {
    if (typeof password !== 'string' || password.length < 6) return res.status(400).json({ ok: false, error: 'Mật khẩu mới tối thiểu 6 ký tự' });
    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [bcrypt.hashSync(password, 10), target.id]);
    await query('UPDATE password_resets SET used = true WHERE user_id = $1', [target.id]);
    if (status === undefined && role === undefined) return res.json({ ok: true, user: { username: target.username } });
  }
  if (status !== undefined && !STATUSES.includes(status)) return res.status(400).json({ ok: false, error: 'status không hợp lệ' });
  if (role !== undefined && !ROLES.includes(role)) return res.status(400).json({ ok: false, error: 'Vai trò phải là admin hoặc client' });
  if (status === undefined && role === undefined) return res.status(400).json({ ok: false, error: 'Không có thay đổi' });
  if (target.id === req.user.id) return res.status(400).json({ ok: false, error: 'Không thể tự đổi quyền/khoá chính mình' });
  const next = { role: role ?? target.role, status: status ?? target.status };
  if (await wouldRemoveLastAdmin(target, next)) return res.status(400).json({ ok: false, error: 'Phải còn ít nhất 1 quản trị viên' });
  await query('UPDATE users SET role = $1, status = $2 WHERE id = $3', [next.role, next.status, target.id]);
  // Khoá / mở khoá tài khoản -> thẻ của người đó mất / có lại hiệu lực trên ESP32
  const device = next.status !== target.status ? await syncCardsToDevice() : undefined;
  res.json({ ok: true, user: { username: target.username, ...next }, device });
});

// DELETE /api/v1/auth/users/:username  (admin) — xoá tài khoản / từ chối đăng ký
router.delete('/users/:username', requireAuth, requireAdmin, async (req, res) => {
  const target = await findUser(req.params.username);
  if (!target) return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản' });
  if (target.id === req.user.id) return res.status(400).json({ ok: false, error: 'Không thể xoá tài khoản đang đăng nhập' });
  if (await wouldRemoveLastAdmin(target, { role: 'none', status: 'none' })) return res.status(400).json({ ok: false, error: 'Phải còn ít nhất 1 quản trị viên' });
  // Tài khoản của bộ kiểm thử (tc_*): xoá luôn lượt gửi thử CHƯA có tiền, không để lại dòng "Khách" vô chủ
  if (target.username.startsWith('tc_')) {
    await query('DELETE FROM parking_sessions s WHERE s.user_id = $1 AND s.paid_amount = 0 AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.session_id = s.id)', [target.id]);
  }
  await query('DELETE FROM users WHERE id = $1', [target.id]); // thẻ của người này bị xoá theo (ON DELETE CASCADE)
  res.json({ ok: true, device: await syncCardsToDevice() });
});

module.exports = router;
