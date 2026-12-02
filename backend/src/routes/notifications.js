// /api/v1/notifications — Thông báo trong app (tổng hợp từ sự kiện thiết bị, lịch giữ chỗ, yêu cầu chờ duyệt)
//
//   GET  /        -> { data: [...], unread, scope: 'admin'|'user' }
//   POST /read    -> đánh dấu đã đọc hết (lưu mốc thời gian đọc của từng tài khoản)
//
// Phân quyền rõ ràng:
//   Người dùng: cảnh báo an ninh chung (báo động), lượt quẹt thẻ CỦA MÌNH, thẻ của mình được duyệt/chờ duyệt,
//               nhắc lịch giữ chỗ của mình, hẹn giờ tắt quạt/đèn đã chạy.
//   Admin:      thêm "Cần xử lý" (tài khoản / thẻ / quên mật khẩu chờ duyệt), thẻ lạ, mọi lượt ra vào,
//               lượt đặt chỗ mới của mọi người, sự kiện hệ thống (khởi động, lỗi).
const express = require('express');
const { query } = require('../db');
const { requireAuth } = require('../auth');

const router = express.Router();
router.use(requireAuth);

const DAYS = 7; // chỉ lấy thông báo 7 ngày gần nhất

const EVENT_META = {
  BAO_DONG: { category: 'alert', level: 'danger', title: 'Báo động an ninh', target: 'security' },
  CANH_BAO: { category: 'alert', level: 'warn', title: 'Thẻ lạ bị cảnh báo', target: 'cards' },
  RFID: { category: 'access', level: 'ok', title: 'Quẹt thẻ ra vào', target: 'history' },
  XE_VAO: { category: 'access', level: 'ok', title: 'Xe vào bãi', target: 'booking' },
  XE_RA: { category: 'access', level: 'info', title: 'Xe ra khỏi bãi', target: 'booking' },
  BAI_XE: { category: 'access', level: 'info', title: 'Chỗ đỗ thay đổi', target: 'booking' },
  HEN_GIO: { category: 'system', level: 'info', title: 'Hẹn giờ đã chạy', target: 'control' },
  HE_THONG: { category: 'system', level: 'info', title: 'Hệ thống', target: 'overview' },
  LOI: { category: 'system', level: 'danger', title: 'Lỗi thiết bị', target: 'overview' },
};

async function buildNotifications(user) {
  const admin = user.role === 'admin';
  const items = [];

  // 1. Sự kiện từ ESP32
  const types = admin ? Object.keys(EVENT_META) : ['BAO_DONG', 'RFID', 'HEN_GIO'];
  const evs = admin
    ? await query(
      `SELECT id, ts, type, msg FROM events WHERE type = ANY($1) AND ts > now() - interval '${DAYS} days' ORDER BY id DESC LIMIT 60`, [types])
    : await query(
      `SELECT id, ts, type, msg FROM events
       WHERE ts > now() - interval '${DAYS} days' AND (
         type IN ('BAO_DONG', 'HEN_GIO')
         OR (type IN ('RFID', 'CANH_BAO') AND uid IN (SELECT uid FROM cards WHERE owner_id = $1)))
       ORDER BY id DESC LIMIT 40`, [user.id]);
  for (const e of evs) {
    const m = EVENT_META[e.type] || EVENT_META.HE_THONG;
    // Người dùng thường không cần chi tiết kỹ thuật của sự kiện hệ thống
    items.push({ id: 'ev-' + e.id, ts: e.ts, category: m.category, level: m.level, title: m.title, body: e.msg, target: m.target });
  }

  // 1b. Thông báo bãi xe do hệ thống tạo (chỉ định chỗ, đỗ sai chỗ, thanh toán...)
  const nts = admin
    ? await query(`SELECT id, ts, level, title, body, target FROM notices WHERE user_id IS NULL AND ts > now() - interval '${DAYS} days' ORDER BY id DESC LIMIT 40`)
    : await query(`SELECT id, ts, level, title, body, target FROM notices WHERE user_id = $1 AND ts > now() - interval '${DAYS} days' ORDER BY id DESC LIMIT 40`, [user.id]);
  for (const n of nts) {
    items.push({ id: 'nt-' + n.id, ts: n.ts, category: n.level === 'danger' || n.level === 'warn' ? 'alert' : 'access', level: n.level, title: n.title, body: n.body, target: n.target });
  }
  // Xe của tôi đang đỗ ở chỗ người khác sắp tới giờ đặt -> nhắc ra trước giờ đó
  const over = await query(
    `SELECT s.code, s.parked_slot, r.start_at FROM parking_sessions s
     JOIN reservations r ON r.slot = s.parked_slot AND r.status = 'active' AND r.user_id <> s.user_id
       AND r.start_at > now() AND r.start_at < now() + interval '45 minutes'
     WHERE s.status = 'parked' AND s.vacated_at IS NULL AND ${admin ? 'true' : 's.user_id = $1'} LIMIT 5`, admin ? [] : [user.id]);
  for (const o of over) {
    const t = new Date(o.start_at).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' });
    items.push({ id: 'ov-' + o.code, ts: new Date().toISOString(), category: 'booking', level: 'warn', target: 'booking', sticky: true,
      title: admin ? `Chỗ ${o.parked_slot} sắp tới giờ đặt` : `Vui lòng lấy xe trước ${t}`,
      body: admin ? `Lượt ${o.code} vẫn đang đỗ ở ${o.parked_slot}, có người đặt lúc ${t}.` : `Chỗ ${o.parked_slot} bạn đang đỗ đã có người đặt lúc ${t}.` });
  }

  // 2. Lịch giữ chỗ
  const res = admin
    ? await query(
      `SELECT r.id, r.slot, r.start_at, r.end_at, r.created_at, r.user_id, u.username, u.full_name FROM reservations r JOIN users u ON u.id = r.user_id
       WHERE r.status = 'active' AND r.created_at > now() - interval '${DAYS} days' ORDER BY r.id DESC LIMIT 20`)
    : await query(
      `SELECT r.id, r.slot, r.start_at, r.end_at, r.created_at, r.user_id FROM reservations r
       WHERE r.user_id = $1 AND r.status = 'active' AND r.end_at > now() - interval '1 day' ORDER BY r.start_at LIMIT 20`, [user.id]);
  // Lượt chờ đặt cọc của tôi -> nhắc chuyển cọc trước hạn
  if (!admin) {
    const pend = await query(
      `SELECT id, slot, deposit_amount - deposit_paid AS due, deposit_code, deposit_due_at FROM reservations
       WHERE user_id = $1 AND status = 'pending' AND deposit_due_at > now()`, [user.id]);
    for (const r of pend) {
      items.push({ id: 'dp-' + r.id, ts: new Date().toISOString(), category: 'booking', level: 'danger', target: 'booking', sticky: true,
        title: `Đặt cọc để giữ chỗ ${r.slot}`, body: `Chuyển ${Number(r.due).toLocaleString('vi-VN')}đ (nội dung ${r.deposit_code}) trước ${new Date(r.deposit_due_at).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })}, quá hạn lượt đặt tự huỷ.` });
    }
  }
  const fmt = (d) => new Date(d).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  const now = Date.now();
  for (const r of res) {
    const mine = r.user_id === user.id;
    items.push({
      id: 'rs-' + r.id, ts: r.created_at, category: 'booking', level: 'info', target: 'booking',
      title: mine ? `Đã giữ chỗ ${r.slot}` : `Lượt giữ chỗ mới · ${r.slot}`,
      body: `${mine ? 'Bạn' : (r.full_name || r.username)} giữ chỗ ${r.slot} từ ${fmt(r.start_at)} đến ${fmt(r.end_at)}`,
    });
    const startIn = new Date(r.start_at).getTime() - now;
    if (mine && startIn > 0 && startIn < 2 * 3600000) {
      items.push({
        id: 'rm-' + r.id, ts: new Date(now - 1000).toISOString(), category: 'booking', level: 'warn', target: 'booking', sticky: true,
        title: `Sắp tới giờ giữ chỗ ${r.slot}`, body: `Còn ${Math.max(1, Math.round(startIn / 60000))} phút nữa là tới lượt giữ chỗ của bạn (${fmt(r.start_at)}).`,
      });
    }
  }

  // 3. Thẻ của tôi (người dùng) / thẻ chờ duyệt (admin)
  if (!admin) {
    const cards = await query(
      `SELECT id, uid, label, status, created_at, approved_at FROM cards WHERE owner_id = $1 AND (created_at > now() - interval '${DAYS} days' OR approved_at > now() - interval '${DAYS} days')`, [user.id]);
    for (const c of cards) {
      if (c.status === 'pending') items.push({ id: 'cp-' + c.id, ts: c.created_at, category: 'account', level: 'warn', target: 'cards', title: 'Thẻ đang chờ duyệt', body: `Thẻ ${c.label || c.uid} đã gửi, chờ quản trị viên duyệt.` });
      else if (c.status === 'active' && c.approved_at) items.push({ id: 'ca-' + c.id, ts: c.approved_at, category: 'account', level: 'ok', target: 'cards', title: 'Thẻ đã được duyệt', body: `Thẻ ${c.label || c.uid} đã dùng được để ra vào.` });
    }
  }

  // 4. Cần xử lý (chỉ admin) — luôn nằm trên cùng
  if (admin) {
    const [[pu], [pc], [pr]] = await Promise.all([
      query(`SELECT COUNT(*)::int AS n, MAX(created_at) AS t FROM users WHERE status = 'pending'`),
      query(`SELECT COUNT(*)::int AS n, MAX(created_at) AS t FROM cards WHERE status = 'pending'`),
      query(`SELECT COUNT(*)::int AS n, MAX(created_at) AS t FROM password_resets WHERE used = false AND delivered = false AND expires_at > now()`),
    ]);
    if (pu.n) items.push({ id: 'ad-users', ts: pu.t, category: 'action', level: 'warn', target: 'settings', sticky: true, title: `${pu.n} tài khoản chờ duyệt`, body: 'Vào Cài đặt → Yêu cầu đăng ký để duyệt hoặc từ chối.' });
    if (pc.n) items.push({ id: 'ad-cards', ts: pc.t, category: 'action', level: 'warn', target: 'cards', sticky: true, title: `${pc.n} thẻ chờ duyệt`, body: 'Vào Thẻ ra vào để duyệt thẻ người dùng đã đăng ký.' });
    if (pr.n) items.push({ id: 'ad-resets', ts: pr.t, category: 'action', level: 'danger', target: 'settings', sticky: true, title: `${pr.n} yêu cầu quên mật khẩu`, body: 'Người dùng chờ mã khôi phục — vào Cài đặt để tạo mã và nhắn cho họ.' });
  }

  items.sort((a, b) => (b.sticky ? 1 : 0) - (a.sticky ? 1 : 0) || new Date(b.ts) - new Date(a.ts));
  const [{ notif_seen_at: seen }] = await query('SELECT notif_seen_at FROM users WHERE id = $1', [user.id]);
  const seenMs = seen ? new Date(seen).getTime() : 0;
  for (const it of items) it.unread = new Date(it.ts).getTime() > seenMs;
  return { data: items.slice(0, 80), unread: items.filter((i) => i.unread).length, scope: admin ? 'admin' : 'user' };
}

router.get('/', async (req, res) => {
  res.json({ ok: true, ...(await buildNotifications(req.user)) });
});

router.post('/read', async (req, res) => {
  await query('UPDATE users SET notif_seen_at = now() WHERE id = $1', [req.user.id]);
  res.json({ ok: true });
});

module.exports = router;
module.exports.buildNotifications = buildNotifications;
