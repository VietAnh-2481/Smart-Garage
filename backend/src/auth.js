// =====================================================================
// auth.js — Đăng nhập bằng JWT. Middleware requireAuth bảo vệ các API.
// Client gửi header:  Authorization: Bearer <token>
// =====================================================================
const jwt = require('jsonwebtoken');
const config = require('./config');

function signToken(user) {
  return jwt.sign({ sub: user.id, username: user.username, role: user.role }, config.jwtSecret, {
    expiresIn: config.jwtExpires,
  });
}

function verifyToken(token) {
  return jwt.verify(token, config.jwtSecret); // ném lỗi nếu sai/hết hạn
}

function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ ok: false, error: 'Thiếu token đăng nhập' });
  try {
    req.user = verifyToken(token);
    next();
  } catch (_) {
    res.status(401).json({ ok: false, error: 'Token không hợp lệ hoặc đã hết hạn' });
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ ok: false, error: 'Chỉ admin được thực hiện' });
  next();
}

module.exports = { signToken, verifyToken, requireAuth, requireAdmin };
