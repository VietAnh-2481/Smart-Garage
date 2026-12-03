// /api/v1/auth — QUÊN MẬT KHẨU (lấy lại bằng email hoặc số điện thoại)
//
// Quy trình:
//   1. Người dùng  POST /forgot {"contact":"email hoặc SĐT"}
//        -> tạo mã 6 số (hết hạn 15 phút).
//        -> Có cấu hình RESEND_API_KEY và người dùng có email: mã gửi thẳng vào email.
//        -> Còn lại (SĐT, hoặc chưa cấu hình email): yêu cầu hiện cho quản trị viên,
//           admin bấm "Tạo mã" rồi nhắn mã cho người dùng qua SMS/Zalo theo SĐT đã đăng ký.
//   2. Người dùng  POST /reset {"contact","code","newPassword"} -> đặt mật khẩu mới.
//   Admin          GET  /resets               -> danh sách yêu cầu đang chờ
//                  POST /resets/:id/code      -> tạo mã mới để gửi thủ công
//                  DELETE /resets/:id         -> bỏ qua yêu cầu
//
// An toàn: mã chỉ lưu dạng băm (bcrypt), nhập sai quá 5 lần là huỷ, mỗi tài khoản
// chỉ xin mã 1 lần / 60 giây; câu trả lời /forgot luôn giống nhau dù có tài khoản hay không.
const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { query } = require('../db');
const { requireAuth, requireAdmin } = require('../auth');
const config = require('../config');

const router = express.Router();

const CODE_TTL_MIN = 15;
const MAX_ATTEMPTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Chuẩn hoá: email viết thường; SĐT chỉ giữ chữ số, +84xxx -> 0xxx
function parseContact(raw) {
  const v = typeof raw === 'string' ? raw.trim() : '';
  if (EMAIL_RE.test(v)) return { kind: 'email', value: v.toLowerCase() };
  let d = v.replace(/[^\d+]/g, '');
  if (d.startsWith('+84')) d = '0' + d.slice(3);
  else if (d.startsWith('84') && d.length === 11) d = '0' + d.slice(2);
  d = d.replace(/\D/g, '');
  if (/^0\d{9,10}$/.test(d)) return { kind: 'phone', value: d };
  return null;
}

async function findByContact(c) {
  const col = c.kind === 'email' ? 'lower(email)' : 'phone';
  return (await query(`SELECT * FROM users WHERE ${col} = $1 ORDER BY id LIMIT 1`, [c.value]))[0];
}

const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

const MAIL_TEXT = {
  reset: { subject: 'mã khôi phục mật khẩu', line: 'Mã khôi phục mật khẩu của bạn là:', ttl: CODE_TTL_MIN },
  signup: { subject: 'mã xác thực đăng ký', line: 'Mã xác thực email để hoàn tất đăng ký tài khoản SmartGarage:', ttl: 10 },
};
function mailHtml(code, name, purpose = 'reset') {
  const t = MAIL_TEXT[purpose] || MAIL_TEXT.reset;
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111;max-width:480px">
    <h2 style="margin:0 0 12px">SmartGarage N7-ST23A</h2>
    <p>Xin chào ${name || ''},</p>
    <p>${t.line}</p>
    <p style="font-size:34px;font-weight:700;letter-spacing:10px;margin:16px 0">${code}</p>
    <p>Mã có hiệu lực trong ${t.ttl} phút. Nếu bạn không yêu cầu, hãy bỏ qua email này.</p></div>`;
}

// Gửi email bất kỳ (tiêu đề, nội dung HTML, ảnh đính kèm). Ưu tiên Gmail, sau đó Resend.
//   attachments: [{ filename, content: Buffer, contentType, cid? }]
async function sendMail({ to, subject, html, attachments = [] }) {
  if (!to) return false;
  if (config.smtpUser && config.smtpPass) {
    try {
      const nodemailer = require('nodemailer');
      const tr = nodemailer.createTransport({ host: config.smtpHost, port: 465, secure: true, auth: { user: config.smtpUser, pass: config.smtpPass } });
      await tr.sendMail({ from: `"SmartGarage" <${config.smtpUser}>`, replyTo: config.mailReplyTo, to, subject, html, attachments });
      return true;
    } catch (e) { console.error('[MAIL] Gmail lỗi:', e.message); }
  }
  if (config.resendKey) {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + config.resendKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: config.mailFrom, to: [to], subject, html,
          attachments: attachments.map((a) => ({ filename: a.filename, content: a.content.toString('base64') })) }),
      });
      return r.ok;
    } catch { return false; }
  }
  return false;
}

// Gửi mã qua email. Ưu tiên Gmail (SMTP_USER + SMTP_PASS = mật khẩu ứng dụng), sau đó Resend.
async function sendEmail(to, code, name, purpose = 'reset') {
  if (!to) return false;
  const subject = `SmartGarage — ${(MAIL_TEXT[purpose] || MAIL_TEXT.reset).subject}: ${code}`;
  if (config.smtpUser && config.smtpPass) {
    try {
      const nodemailer = require('nodemailer');
      const tr = nodemailer.createTransport({
        host: config.smtpHost, port: 465, secure: true,
        auth: { user: config.smtpUser, pass: config.smtpPass },
      });
      await tr.sendMail({ from: `"SmartGarage" <${config.smtpUser}>`, replyTo: config.mailReplyTo, to, subject, html: mailHtml(code, name, purpose) });
      return true;
    } catch (e) {
      console.error('[MAIL] Gmail lỗi:', e.message);
    }
  }
  if (config.resendKey) {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + config.resendKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: config.mailFrom, to: [to], subject, html: mailHtml(code, name, purpose) }),
      });
      return r.ok;
    } catch {
      return false;
    }
  }
  return false;
}

// a***@gmail.com · 0867***104
function mask(c) {
  if (c.kind === 'email') { const [u, d] = c.value.split('@'); return u.slice(0, 2) + '***@' + d; }
  return c.value.slice(0, 4) + '***' + c.value.slice(-3);
}

// POST /api/v1/auth/forgot  {"contact"}
//   Trả lời rõ ràng để người dùng biết bước tiếp theo:
//   delivery = "email"  -> mã đã vào hộp thư
//   delivery = "admin"  -> chưa gửi tự động được, quản trị viên sẽ nhắn mã qua SĐT/Zalo
router.post('/forgot', async (req, res) => {
  const c = parseContact(req.body?.contact);
  if (!c) return res.status(400).json({ ok: false, error: 'Nhập email hoặc số điện thoại hợp lệ' });
  const user = await findByContact(c);
  if (!user) {
    return res.status(404).json({ ok: false, code: 'NOT_FOUND',
      error: 'Không có tài khoản nào dùng ' + (c.kind === 'email' ? 'email' : 'số điện thoại') + ' này. Tài khoản cũ chưa khai báo email/SĐT — hãy liên hệ quản trị viên để đặt lại mật khẩu.' });
  }
  if (user.status === 'disabled') return res.status(403).json({ ok: false, error: 'Tài khoản đã bị khoá. Liên hệ quản trị viên.' });

  const [recent] = await query(
    `SELECT id FROM password_resets WHERE user_id = $1 AND created_at > now() - interval '60 seconds'`, [user.id]);
  if (recent) return res.status(429).json({ ok: false, error: 'Vừa gửi yêu cầu, đợi 1 phút rồi thử lại' });

  await query(`UPDATE password_resets SET used = true WHERE user_id = $1 AND used = false`, [user.id]);
  const code = newCode();
  const target = c.kind === 'email' ? c.value : user.email;
  const delivered = await sendEmail(target, code, user.full_name);
  await query(
    `INSERT INTO password_resets (user_id, code_hash, channel, contact, delivered, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + interval '${CODE_TTL_MIN} minutes')`,
    [user.id, bcrypt.hashSync(code, 8), c.kind, c.value, delivered]
  );
  if (delivered) {
    return res.json({ ok: true, delivery: 'email', message: `Đã gửi mã 6 số tới ${mask({ kind: 'email', value: target })}. Kiểm tra cả thư mục Spam.` });
  }
  res.json({ ok: true, delivery: 'admin',
    message: 'Đã gửi yêu cầu tới quản trị viên. Quản trị viên sẽ nhắn mã 6 số cho bạn qua SMS/Zalo — có thể liên hệ trực tiếp để được hỗ trợ nhanh.' });
});

// POST /api/v1/auth/reset  {"contact","code","newPassword"}
router.post('/reset', async (req, res) => {
  const { code, newPassword } = req.body || {};
  const c = parseContact(req.body?.contact);
  if (!c || typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
    return res.status(400).json({ ok: false, error: 'Nhập đúng email/SĐT và mã 6 số' });
  }
  if (typeof newPassword !== 'string' || newPassword.length < 6) {
    return res.status(400).json({ ok: false, error: 'Mật khẩu mới tối thiểu 6 ký tự' });
  }
  const BAD = { ok: false, error: 'Mã không đúng hoặc đã hết hạn' };
  const user = await findByContact(c);
  if (!user) return res.status(400).json(BAD);
  const [r] = await query(
    `SELECT * FROM password_resets WHERE user_id = $1 AND used = false AND expires_at > now() ORDER BY id DESC LIMIT 1`, [user.id]);
  if (!r) return res.status(400).json(BAD);
  if (!bcrypt.compareSync(code.trim(), r.code_hash)) {
    const attempts = r.attempts + 1;
    await query(`UPDATE password_resets SET attempts = $1, used = $2 WHERE id = $3`, [attempts, attempts >= MAX_ATTEMPTS, r.id]);
    return res.status(400).json(attempts >= MAX_ATTEMPTS ? { ok: false, error: 'Nhập sai quá nhiều lần, hãy xin mã mới' } : BAD);
  }
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [bcrypt.hashSync(newPassword, 10), user.id]);
  await query(`UPDATE password_resets SET used = true WHERE user_id = $1`, [user.id]);
  res.json({
    ok: true,
    username: user.username,
    message: user.status === 'pending' ? 'Đã đổi mật khẩu. Tài khoản vẫn đang chờ duyệt.' : 'Đã đổi mật khẩu, hãy đăng nhập lại.',
  });
});

// ---------------- Admin hỗ trợ khôi phục ----------------

// GET /api/v1/auth/resets — yêu cầu còn hạn, chưa gửi được tự động
router.get('/resets', requireAuth, requireAdmin, async (req, res) => {
  const rows = await query(
    `SELECT r.id, r.channel, r.contact, r.delivered, u.username, u.full_name AS "fullName", u.phone, u.email,
            to_char(r.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh','HH24:MI DD/MM') AS "createdAt"
     FROM password_resets r JOIN users u ON u.id = r.user_id
     WHERE r.used = false AND r.expires_at > now() AND r.delivered = false
     ORDER BY r.id DESC`);
  res.json({ ok: true, data: rows });
});

// POST /api/v1/auth/resets/:id/code — tạo mã mới cho admin nhắn thủ công (mã chỉ hiện 1 lần)
router.post('/resets/:id/code', requireAuth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const [r] = await query(`SELECT * FROM password_resets WHERE id = $1 AND used = false`, [id]);
  if (!r) return res.status(404).json({ ok: false, error: 'Yêu cầu không còn hiệu lực' });
  const code = newCode();
  await query(
    `UPDATE password_resets SET code_hash = $1, attempts = 0, delivered = true, expires_at = now() + interval '${CODE_TTL_MIN} minutes' WHERE id = $2`,
    [bcrypt.hashSync(code, 8), id]);
  res.json({ ok: true, code, expiresInMin: CODE_TTL_MIN });
});

// DELETE /api/v1/auth/resets/:id — bỏ qua yêu cầu (ví dụ nghi ngờ không phải chủ tài khoản)
router.delete('/resets/:id', requireAuth, requireAdmin, async (req, res) => {
  await query(`UPDATE password_resets SET used = true WHERE id = $1`, [Number(req.params.id)]);
  res.json({ ok: true });
});

module.exports = router;
module.exports.parseContact = parseContact;
module.exports.sendEmail = sendEmail;
module.exports.sendMail = sendMail;
module.exports.mask = mask;
