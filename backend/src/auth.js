// =====================================================================
// auth.js — Đăng nhập bằng JWT + phân quyền 2 vai trò:
//   admin  : quản trị — điều khiển thiết bị + duyệt/tạo/khoá tài khoản
//   client : người dùng — điều khiển thiết bị (sau khi admin duyệt)
// Trạng thái tài khoản: pending (chờ duyệt) / active (đang dùng) / disabled (bị khoá)
// Client gửi header:  Authorization: Bearer <token>
// =====================================================================
const jwt = require('jsonwebtoken');
const config = require('./config');
const { query } = require('./db');

function signToken(user) {
  return jwt.sign({ sub: user.id, username: user.username, role: user.role }, config.jwtSecret, {
    expiresIn: config.jwtExpires,
  });
}

function verifyToken(token) {
  return jwt.verify(token, config.jwtSecret); // ném lỗi nếu sai/hết hạn
}

// Kiểm tra token, rồi đọc lại tài khoản trong database ở MỖI request:
// admin khoá / đổi quyền / xoá tài khoản là có hiệu lực ngay, không chờ token hết hạn.
async function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ ok: false, error: 'Thiếu token đăng nhập' });
  let payload;
  try {
    payload = verifyToken(token);
  } catch (_) {
    return res.status(401).json({ ok: false, error: 'Token không hợp lệ hoặc đã hết hạn' });
  }
  const user = (await query('SELECT id, username, role, status FROM users WHERE id = $1', [payload.sub]))[0];
  if (!user) return res.status(401).json({ ok: false, error: 'Tài khoản không còn tồn tại' });
  if (user.status !== 'active') return res.status(401).json({ ok: false, error: 'Tài khoản đã bị khoá' });
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ ok: false, error: 'Chỉ quản trị viên được thực hiện' });
  next();
}

module.exports = { signToken, verifyToken, requireAuth, requireAdmin };
