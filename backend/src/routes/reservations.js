// /api/v1/reservations — ĐẶT LỊCH GIỮ CHỖ ĐỖ XE (chỗ P1)
//
//   GET    /            -> lịch giữ chỗ từ hôm nay trở đi (+ lượt đang diễn ra)
//                         người dùng thấy giờ đã kín của người khác nhưng KHÔNG thấy tên/biển số họ
//   POST   /            {"slot":"P1"|"P2","startAt","endAt","plate","note"} -> đặt chỗ (thời gian dạng ISO hoặc mili-giây)
//   DELETE /:id         -> huỷ (chủ lượt đặt hoặc admin)
//
// Quy tắc: bắt đầu trong 14 ngày tới, dài 15 phút – 24 giờ, không trùng giờ với lượt khác,
// mỗi người tối đa 3 lượt sắp tới.
const express = require('express');
const { query } = require('../db');
const { requireAuth } = require('../auth');

const router = express.Router();
router.use(requireAuth);

const SLOTS = ['P1', 'P2']; // 2 chỗ đỗ (2 cảm biến tracker)
const MAX_UPCOMING = 3;
const MIN_MS = 15 * 60000;
const MAX_MS = 24 * 3600000;
const AHEAD_MS = 14 * 86400000;

const toDate = (v) => {
  const d = typeof v === 'number' ? new Date(v) : typeof v === 'string' ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};
const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

router.get('/', async (req, res) => {
  const admin = req.user.role === 'admin';
  const rows = await query(
    `SELECT r.id, r.slot, r.start_at AS "startAt", r.end_at AS "endAt", r.plate, r.note, r.user_id,
            u.username, u.full_name AS "fullName"
     FROM reservations r JOIN users u ON u.id = r.user_id
     WHERE r.status = 'active' AND r.end_at > now()
     ORDER BY r.start_at LIMIT 50`);
  const now = Date.now();
  const data = rows.map((r) => {
    const mine = r.user_id === req.user.id;
    const showWho = admin || mine;
    return {
      id: r.id, slot: r.slot, startAt: r.startAt, endAt: r.endAt, mine,
      ongoing: new Date(r.startAt).getTime() <= now,
      plate: showWho ? r.plate : null, note: showWho ? r.note : null,
      who: showWho ? r.fullName || r.username : 'Người dùng khác',
      username: admin ? r.username : undefined,
    };
  });
  const currentBySlot = Object.fromEntries(SLOTS.map((sl) => [sl, data.find((r) => r.ongoing && r.slot === sl) || null]));
  res.json({ ok: true, data, slots: SLOTS, current: data.find((r) => r.ongoing) || null, currentBySlot });
});

router.post('/', async (req, res) => {
  const b = req.body || {};
  const start = toDate(b.startAt);
  const end = toDate(b.endAt);
  if (!start || !end) return res.status(400).json({ ok: false, error: 'Chọn giờ bắt đầu và kết thúc' });
  const now = Date.now();
  if (start.getTime() < now - 5 * 60000) return res.status(400).json({ ok: false, error: 'Giờ bắt đầu đã qua' });
  if (start.getTime() > now + AHEAD_MS) return res.status(400).json({ ok: false, error: 'Chỉ đặt trước tối đa 14 ngày' });
  const dur = end - start;
  if (dur < MIN_MS) return res.status(400).json({ ok: false, error: 'Thời gian giữ chỗ tối thiểu 15 phút' });
  if (dur > MAX_MS) return res.status(400).json({ ok: false, error: 'Thời gian giữ chỗ tối đa 24 giờ' });
  const slot = b.slot === undefined ? 'P1' : b.slot;
  if (!SLOTS.includes(slot)) return res.status(400).json({ ok: false, error: 'Chỗ đỗ phải là P1 hoặc P2' });
  const plate = clean(b.plate, 15).toUpperCase();
  if (!plate) return res.status(400).json({ ok: false, error: 'Nhập biển số xe' });

  const [{ n }] = await query(
    `SELECT COUNT(*)::int AS n FROM reservations WHERE user_id = $1 AND status = 'active' AND end_at > now()`, [req.user.id]);
  if (n >= MAX_UPCOMING && req.user.role !== 'admin') {
    return res.status(429).json({ ok: false, error: `Mỗi người tối đa ${MAX_UPCOMING} lượt giữ chỗ sắp tới` });
  }
  // Chèn có điều kiện: chỉ thêm khi không trùng giờ với lượt nào đang hiệu lực
  const rows = await query(
    `INSERT INTO reservations (user_id, slot, start_at, end_at, plate, note)
     SELECT $1, $2, $3, $4, $5, $6
     WHERE NOT EXISTS (
       SELECT 1 FROM reservations WHERE slot = $2 AND status = 'active' AND start_at < $4 AND end_at > $3)
     RETURNING id`,
    [req.user.id, slot, start.toISOString(), end.toISOString(), plate, clean(b.note, 120) || null]);
  if (!rows.length) return res.status(409).json({ ok: false, error: `Chỗ ${slot} đã có người giữ trong khung giờ này, hãy chọn giờ hoặc chỗ khác` });
  res.status(201).json({ ok: true, id: rows[0].id, slot });
});

router.delete('/:id', async (req, res) => {
  const [r] = await query(`SELECT id, user_id FROM reservations WHERE id = $1 AND status = 'active'`, [Number(req.params.id)]);
  if (!r) return res.status(404).json({ ok: false, error: 'Không tìm thấy lượt giữ chỗ' });
  if (r.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ ok: false, error: 'Bạn chỉ huỷ được lượt của mình' });
  await query(`UPDATE reservations SET status = 'cancelled' WHERE id = $1`, [r.id]);
  res.json({ ok: true });
});

module.exports = router;
