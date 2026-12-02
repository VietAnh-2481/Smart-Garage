// /api/v1/cards — Thẻ RFID ra vào nhà xe
//
//   Client: quét thẻ mới 1 lần ở đầu đọc (thẻ lạ -> cảnh báo), mở app chọn "Đây là thẻ của tôi"
//           -> POST /cards  -> thẻ "pending" chờ duyệt
//   Admin : PATCH /cards/:id {"status":"active"} để duyệt, hoặc POST /cards để thêm thẻ cho ai đó
//   Mỗi khi danh sách thẻ hợp lệ đổi -> gửi xuống ESP32 qua MQTT (cardSync.js)
const express = require('express');
const { query, TS } = require('../db');
const { requireAuth, requireAdmin } = require('../auth');
const { syncCardsToDevice, MAX_CARDS } = require('../cardSync');

const router = express.Router();
router.use(requireAuth);

const UID_RE = /^[0-9A-F]{2}( [0-9A-F]{2}){3,9}$/; // "1D 34 E9 00" (4–10 byte)
const STATUSES = ['pending', 'active', 'disabled'];
const MAX_PENDING_PER_USER = 3;

// "1d34e900" / "1D:34:E9:00" -> "1D 34 E9 00"
function normalizeUid(v) {
  const hex = String(v || '').toUpperCase().replace(/[^0-9A-F]/g, '');
  if (hex.length < 8 || hex.length > 20 || hex.length % 2) return null;
  const uid = hex.match(/../g).join(' ');
  return UID_RE.test(uid) ? uid : null;
}
const cleanLabel = (v) => (typeof v === 'string' ? v.trim().slice(0, 40) : '') || null;
const isAdmin = (req) => req.user.role === 'admin';

const CARD_COLUMNS = `c.id, c.uid, c.label, c.status, c.locked,
  u.username AS "ownerUsername", u.full_name AS "ownerName", u.status AS "ownerStatus", u.email AS "ownerEmail", u.phone AS "ownerPhone",
  (SELECT COUNT(*)::int FROM events e WHERE e.uid = c.uid AND e.ts > now() - interval '7 days') AS "gateScans",
  (SELECT to_char(MAX(e.ts) AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:MI') FROM events e WHERE e.uid = c.uid) AS "lastSeen",
  to_char(c.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:MI') AS "createdAt",
  (SELECT to_char(MAX(e.ts) AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:MI') FROM events e WHERE e.uid = c.uid AND e.type = 'RFID') AS "lastUsed"`;

// GET /api/v1/cards — admin: tất cả thẻ ; client: thẻ của mình
router.get('/', async (req, res) => {
  const rows = isAdmin(req)
    ? await query(`SELECT ${CARD_COLUMNS} FROM cards c LEFT JOIN users u ON u.id = c.owner_id ORDER BY (c.status = 'pending') DESC, c.id`)
    : await query(`SELECT ${CARD_COLUMNS} FROM cards c LEFT JOIN users u ON u.id = c.owner_id WHERE c.owner_id = $1 ORDER BY c.id`, [req.user.id]);
  res.json({ ok: true, data: rows });
});

// GET /api/v1/cards/unknown — thẻ lạ vừa quét trong 24 giờ (chưa đăng ký) để chọn khi đăng ký thẻ
router.get('/unknown', async (req, res) => {
  const rows = await query(
    `SELECT e.uid, COUNT(*)::int AS scans,
            to_char(MAX(e.ts) AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:MI:SS') AS "lastSeen"
     FROM events e
     WHERE e.uid IS NOT NULL AND e.ts >= now() - interval '1 day'
       AND NOT EXISTS (SELECT 1 FROM cards c WHERE c.uid = e.uid)
     GROUP BY e.uid ORDER BY MAX(e.ts) DESC LIMIT 10`
  );
  res.json({ ok: true, data: rows });
});

// GET /api/v1/cards/access?limit=50 — lịch sử ra vào kèm thông tin chủ thẻ
//   admin xem tất cả (cả thẻ lạ) ; client chỉ xem lượt quét thẻ của mình
router.get('/access', async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
  const where = isAdmin(req) ? '' : 'AND c.owner_id = $2';
  const params = isAdmin(req) ? [limit] : [limit, req.user.id];
  const rows = await query(
    `SELECT e.id, ${TS.replace('ts AT', 'e.ts AT')}, e.type, e.msg, e.uid, c.label,
            u.username AS "ownerUsername", u.full_name AS "ownerName"
     FROM events e
     LEFT JOIN cards c ON c.uid = e.uid
     LEFT JOIN users u ON u.id = c.owner_id
     WHERE e.uid IS NOT NULL AND e.type IN ('RFID', 'CANH_BAO', 'BAO_DONG') ${where}
     ORDER BY e.id DESC LIMIT $1`,
    params
  );
  res.json({ ok: true, data: rows });
});

// POST /api/v1/cards  {"uid":"1D 34 E9 00","label":"Thẻ xe máy","ownerUsername":"(admin chọn)"}
router.post('/', async (req, res) => {
  const uid = normalizeUid(req.body?.uid);
  if (!uid) return res.status(400).json({ ok: false, error: 'Mã thẻ không hợp lệ (ví dụ 1D 34 E9 00)' });
  // Mỗi thẻ chỉ xin duyệt 1 lần: đã có yêu cầu / đã có chủ -> báo rõ, không tạo yêu cầu lặp
  const [ex] = await query('SELECT status, owner_id FROM cards WHERE uid = $1', [uid]);
  if (ex) {
    const mine = ex.owner_id === req.user.id;
    const error = ex.status === 'pending'
      ? (mine ? 'Bạn đã gửi yêu cầu cho thẻ này rồi — đang chờ quản trị viên duyệt' : 'Thẻ này đang được một tài khoản khác xin duyệt')
      : (mine ? 'Thẻ này đã là thẻ của bạn' : 'Thẻ này đã thuộc tài khoản khác');
    return res.status(409).json({ ok: false, error });
  }
  const label = cleanLabel(req.body?.label);

  if (!isAdmin(req)) {
    // Chỉ xin duyệt THẺ LẠ: thẻ phải được quẹt ở đầu đọc cổng (trong 7 ngày) mà chưa thuộc ai
    //   -> chặn gõ bừa mã thẻ không có thật; admin thấy rõ thẻ đã quẹt ở cổng lúc nào, ai xin
    const [{ n: seen }] = await query(`SELECT COUNT(*)::int AS n FROM events WHERE uid = $1 AND ts > now() - interval '7 days'`, [uid]);
    if (!seen) {
      return res.status(400).json({ ok: false, error: 'Chỉ xin duyệt được thẻ lạ đã quẹt ở cổng — hãy quẹt thẻ ở đầu đọc 1 lần rồi chọn trong danh sách "Thẻ lạ vừa quét"' });
    }
    // Client đăng ký thẻ của chính mình -> chờ admin duyệt
    const [{ n }] = await query(`SELECT COUNT(*)::int AS n FROM cards WHERE owner_id = $1 AND status = 'pending'`, [req.user.id]);
    if (n >= MAX_PENDING_PER_USER) return res.status(429).json({ ok: false, error: 'Bạn đang có quá nhiều thẻ chờ duyệt' });
    await query(`INSERT INTO cards (uid, label, owner_id, status) VALUES ($1, $2, $3, 'pending')`, [uid, label, req.user.id]);
    return res.status(201).json({ ok: true, message: 'Đã gửi yêu cầu đăng ký thẻ, chờ quản trị viên duyệt.' });
  }

  // Admin thêm thẻ (đã duyệt sẵn) cho chính mình hoặc cho tài khoản khác
  let ownerId = req.user.id;
  if (req.body?.ownerUsername) {
    const [o] = await query('SELECT id FROM users WHERE username = $1', [String(req.body.ownerUsername)]);
    if (!o) return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản chủ thẻ' });
    ownerId = o.id;
  }
  const [{ n }] = await query(`SELECT COUNT(*)::int AS n FROM cards WHERE status = 'active'`);
  if (n >= MAX_CARDS) return res.status(400).json({ ok: false, error: `Tối đa ${MAX_CARDS} thẻ hợp lệ` });
  await query(`INSERT INTO cards (uid, label, owner_id, status, approved_at) VALUES ($1, $2, $3, 'active', now())`, [uid, label, ownerId]);
  res.status(201).json({ ok: true, message: 'Đã thêm thẻ', device: await syncCardsToDevice() });
});

// PATCH /api/v1/cards/:id  (admin) {"status":"active"|"disabled", "label", "ownerUsername"}
router.patch('/:id', requireAdmin, async (req, res) => {
  const [card] = await query('SELECT * FROM cards WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!card) return res.status(404).json({ ok: false, error: 'Không tìm thấy thẻ' });
  const { status, label, ownerUsername } = req.body || {};
  if (status !== undefined && !STATUSES.includes(status)) return res.status(400).json({ ok: false, error: 'status không hợp lệ' });
  let ownerId = card.owner_id;
  if (ownerUsername !== undefined) {
    const [o] = await query('SELECT id FROM users WHERE username = $1', [String(ownerUsername)]);
    if (!o) return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản chủ thẻ' });
    ownerId = o.id;
  }
  const next = status ?? card.status;
  if (next === 'active' && card.status !== 'active') {
    const [{ n }] = await query(`SELECT COUNT(*)::int AS n FROM cards WHERE status = 'active'`);
    if (n >= MAX_CARDS) return res.status(400).json({ ok: false, error: `Tối đa ${MAX_CARDS} thẻ hợp lệ` });
  }
  await query(
    `UPDATE cards SET status = $1, label = $2, owner_id = $3,
       approved_at = CASE WHEN $1 = 'active' AND status <> 'active' THEN now() ELSE approved_at END
     WHERE id = $4`,
    [next, label !== undefined ? cleanLabel(label) : card.label, ownerId, card.id]
  );
  res.json({ ok: true, device: await syncCardsToDevice() });
});

// DELETE /api/v1/cards/:id — admin xoá bất kỳ thẻ nào; client chỉ huỷ yêu cầu đang chờ của mình
router.delete('/:id', async (req, res) => {
  const [card] = await query('SELECT * FROM cards WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!card) return res.status(404).json({ ok: false, error: 'Không tìm thấy thẻ' });
  if (!isAdmin(req) && !(card.owner_id === req.user.id && card.status === 'pending')) {
    return res.status(403).json({ ok: false, error: 'Chỉ huỷ được yêu cầu đang chờ của chính bạn' });
  }
  await query('DELETE FROM cards WHERE id = $1', [card.id]);
  res.json({ ok: true, device: card.status === 'active' ? await syncCardsToDevice() : undefined });
});

// POST /api/v1/cards/:id/lock  {"locked":true|false} — CHỦ THẺ (hoặc admin) khoá / mở khoá thẻ
//   Quên thẻ, mất thẻ -> khoá ngay: ai nhặt được cũng không quẹt mở cổng được; chủ thẻ ra vào bằng mã QR.
router.post('/:id/lock', async (req, res) => {
  const [card] = await query('SELECT * FROM cards WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!card) return res.status(404).json({ ok: false, error: 'Không tìm thấy thẻ' });
  if (!isAdmin(req) && card.owner_id !== req.user.id) return res.status(403).json({ ok: false, error: 'Bạn chỉ khoá được thẻ của mình' });
  const locked = !!(req.body && req.body.locked);
  await query('UPDATE cards SET locked = $2 WHERE id = $1', [card.id, locked]);
  await query('INSERT INTO events (type, msg, uid) VALUES ($1, $2, $3)',
    ['RFID', `${req.user.username} ${locked ? 'KHOÁ' : 'mở khoá'} thẻ ${card.label || card.uid}`, card.uid]);
  res.json({ ok: true, locked, device: card.status === 'active' ? await syncCardsToDevice() : undefined });
});

// POST /api/v1/cards/sync  (admin) — gửi lại danh sách thẻ xuống ESP32
router.post('/sync', requireAdmin, async (req, res) => {
  const r = await syncCardsToDevice();
  res.status(r.synced ? 200 : 502).json({ ok: r.synced, ...r });
});

module.exports = router;
