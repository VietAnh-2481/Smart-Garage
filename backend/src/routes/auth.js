// /api/v1/auth — đăng nhập, xem thông tin, quản lý người dùng (admin)
const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { signToken, requireAuth, requireAdmin } = require('../auth');

const router = express.Router();

const findUser = async (username) => (await query('SELECT * FROM users WHERE username = $1', [username]))[0];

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
  res.json({ ok: true, token: signToken(user), user: { username: user.username, role: user.role } });
});

// GET /api/v1/auth/me
router.get('/me', requireAuth, (req, res) => {
  res.json({ ok: true, user: { username: req.user.username, role: req.user.role } });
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

// GET /api/v1/auth/users  (admin) — danh sách tài khoản
router.get('/users', requireAuth, requireAdmin, async (req, res) => {
  const rows = await query(
    `SELECT id, username, role, to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:MI') AS created_at
     FROM users ORDER BY id`
  );
  res.json({ ok: true, data: rows });
});

// POST /api/v1/auth/users  (admin) {"username":"sv01","password":"123456","role":"user"}
router.post('/users', requireAuth, requireAdmin, async (req, res) => {
  const { username, password, role = 'user' } = req.body || {};
  if (typeof username !== 'string' || !/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
    return res.status(400).json({ ok: false, error: 'Tên đăng nhập 3–30 ký tự chữ/số/_' });
  }
  if (typeof password !== 'string' || password.length < 6) return res.status(400).json({ ok: false, error: 'Mật khẩu tối thiểu 6 ký tự' });
  if (!['user', 'admin'].includes(role)) return res.status(400).json({ ok: false, error: 'role là user hoặc admin' });
  if (await findUser(username)) return res.status(409).json({ ok: false, error: 'Tên đăng nhập đã tồn tại' });
  await query('INSERT INTO users (username, password_hash, role) VALUES ($1, $2, $3)', [username, bcrypt.hashSync(password, 10), role]);
  res.status(201).json({ ok: true, user: { username, role } });
});

// DELETE /api/v1/auth/users/:username  (admin) — không tự xoá chính mình
router.delete('/users/:username', requireAuth, requireAdmin, async (req, res) => {
  if (req.params.username === req.user.username) return res.status(400).json({ ok: false, error: 'Không thể xoá tài khoản đang đăng nhập' });
  const rows = await query('DELETE FROM users WHERE username = $1 RETURNING id', [req.params.username]);
  if (!rows.length) return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản' });
  res.json({ ok: true });
});

module.exports = router;
