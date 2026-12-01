// /api/v1/auth — đăng ký, đăng nhập, tài khoản cá nhân, quản trị người dùng (admin)
//
// Quy trình:
//   Người mới  POST /register        -> tài khoản client, trạng thái "pending" (chưa đăng nhập được)
//   Admin      PATCH /users/:name    {"status":"active"} -> duyệt -> client đăng nhập và điều khiển thiết bị
//   Admin      POST /users           -> tạo thẳng tài khoản admin hoặc client (đã duyệt sẵn)
const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { signToken, requireAuth, requireAdmin } = require('../auth');
const { syncCardsToDevice } = require('../cardSync');
const { parseContact } = require('./recover');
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
router.post('/register', async (req, res) => {
  const b = req.body || {};
  const err = checkNewAccount(b);
  if (err) return res.status(400).json({ ok: false, error: err });
  const fullName = cleanText(b.fullName, 60);
  if (!fullName) return res.status(400).json({ ok: false, error: 'Nhập họ tên để quản trị viên biết bạn là ai' });
  const username = b.username.trim();
  const ct = readContacts(b);
  if (ct.error) return res.status(400).json({ ok: false, error: ct.error });
  if (!ct.email && !ct.phone) return res.status(400).json({ ok: false, error: 'Nhập email hoặc số điện thoại để lấy lại mật khẩu khi quên' });
  if (await findUser(username)) return res.status(409).json({ ok: false, error: 'Tên đăng nhập đã có người dùng' });
  const [{ n }] = await query(`SELECT COUNT(*)::int AS n FROM users WHERE status = 'pending'`);
  if (n >= MAX_PENDING) return res.status(429).json({ ok: false, error: 'Đang có quá nhiều yêu cầu chờ duyệt, thử lại sau' });
  await query(
    `INSERT INTO users (username, password_hash, role, status, full_name, note, email, phone) VALUES ($1, $2, 'client', 'pending', $3, $4, $5, $6)`,
    [username, bcrypt.hashSync(b.password, 10), fullName, cleanText(b.note, 200) || null, ct.email || null, ct.phone || null]
  );
  res.status(201).json({ ok: true, message: 'Đã gửi yêu cầu. Chờ quản trị viên duyệt rồi đăng nhập.' });
});

// POST /api/v1/auth/login  {"username":"admin","password":"Admin@123"}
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
  const [u] = await query('SELECT username, role, full_name, email, phone FROM users WHERE id = $1', [req.user.id]);
  let pendingCount = 0, pendingCards = 0, pendingResets = 0;
  if (u.role === 'admin') {
    pendingCount = (await query(`SELECT COUNT(*)::int AS n FROM users WHERE status = 'pending'`))[0].n;
    pendingCards = (await query(`SELECT COUNT(*)::int AS n FROM cards WHERE status = 'pending'`))[0].n;
    pendingResets = (await query(`SELECT COUNT(*)::int AS n FROM password_resets WHERE used = false AND delivered = false AND expires_at > now()`))[0].n;
  }
  let unreadNotifs = 0;
  try { unreadNotifs = (await buildNotifications({ id: req.user.id, role: u.role })).unread; } catch { /* bảng mới chưa sẵn sàng */ }
  res.json({ ok: true, user: { username: u.username, role: u.role, fullName: u.full_name, email: u.email, phone: u.phone }, pendingCount, pendingCards, pendingResets, unreadNotifs });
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
  await query('DELETE FROM users WHERE id = $1', [target.id]); // thẻ của người này bị xoá theo (ON DELETE CASCADE)
  res.json({ ok: true, device: await syncCardsToDevice() });
});

module.exports = router;
