// /api/v1/auth — đăng nhập, xem thông tin, tạo người dùng (admin)
const express = require('express');
const bcrypt = require('bcryptjs');
const { q } = require('../db');
const { signToken, requireAuth, requireAdmin } = require('../auth');

const router = express.Router();

// POST /api/v1/auth/login  {"username":"admin","password":"Admin@123"}
router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    return res.status(400).json({ ok: false, error: 'Cần nhập username và password' });
  }
  const user = q.findUser.get(username.trim());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu' });
  }
  res.json({ ok: true, token: signToken(user), user: { username: user.username, role: user.role } });
});

// GET /api/v1/auth/me
router.get('/me', requireAuth, (req, res) => {
  res.json({ ok: true, user: { username: req.user.username, role: req.user.role } });
});

// POST /api/v1/auth/users  (chỉ admin) {"username":"sv01","password":"123456","role":"user"}
router.post('/users', requireAuth, requireAdmin, (req, res) => {
  const { username, password, role = 'user' } = req.body || {};
  if (typeof username !== 'string' || !/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
    return res.status(400).json({ ok: false, error: 'username 3–30 ký tự chữ/số/_' });
  }
  if (typeof password !== 'string' || password.length < 6) return res.status(400).json({ ok: false, error: 'password tối thiểu 6 ký tự' });
  if (!['user', 'admin'].includes(role)) return res.status(400).json({ ok: false, error: 'role là user hoặc admin' });
  if (q.findUser.get(username)) return res.status(409).json({ ok: false, error: 'username đã tồn tại' });
  q.createUser.run(username, bcrypt.hashSync(password, 10), role);
  res.status(201).json({ ok: true, user: { username, role } });
});

module.exports = router;
