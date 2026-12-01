// /api/v1/reservations — ĐẶT LỊCH GIỮ CHỖ ĐỖ XE (P1, P2)
//
//   GET    /                    -> lịch giữ chỗ từ hôm nay trở đi (+ lượt đang diễn ra, lượt chờ cọc)
//                                 người dùng thấy giờ đã kín của người khác nhưng KHÔNG thấy tên/biển số họ
//   POST   /                    {"slot","startAt","endAt","plate","note"} -> đặt chỗ
//   DELETE /:id                 -> huỷ (chủ lượt đặt hoặc admin)
//   POST   /:id/deposit-confirm -> admin xác nhận đã nhận tiền cọc
//
// Quy tắc:
//   - KHÔNG ĐẶT ĐÈ: một chỗ không thể có 2 lượt giữ chồng giờ nhau (kiểm tra + ràng buộc EXCLUDE trong Postgres,
//     nên kể cả 2 người bấm cùng lúc cũng chỉ 1 người được).
//   - Giữ chỗ dài hơn 24 giờ (admin chỉnh được) PHẢI ĐẶT CỌC: lượt đặt ở trạng thái "chờ cọc", vẫn giữ chỗ
//     trong 30 phút để chuyển khoản. Quá hạn chưa cọc -> tự huỷ, trả chỗ cho người khác.
//     Đã cọc -> chỗ bị khoá suốt khoảng thời gian đó; tiền cọc được TRỪ vào phí khi xe tới.
//   - Đặt chỗ bắt đầu ngay mà chỗ đang có xe đỗ -> không cho đặt (chọn chỗ / giờ khác).
//   - Bắt đầu trong 14 ngày tới, dài 15 phút – 7 ngày, mỗi người tối đa 3 lượt sắp tới.
const express = require('express');
const { query } = require('../db');
const { requireAuth, requireAdmin } = require('../auth');
const P = require('../parking');

const router = express.Router();
router.use(requireAuth);

const SLOTS = P.SLOTS;
const MAX_UPCOMING = 3;
const MIN_MS = 15 * 60000;
const AHEAD_MS = 14 * 86400000;
// Lượt còn hiệu lực (giữ chỗ): đã xác nhận, hoặc đang chờ cọc mà chưa quá hạn
const LIVE = `(status = 'active' OR (status = 'pending' AND deposit_due_at > now()))`;

const toDate = (v) => {
  const d = typeof v === 'number' ? new Date(v) : typeof v === 'string' ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};
const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const fmt = (d) => new Date(d).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

// Huỷ các lượt chờ cọc đã quá hạn (gọi trước mỗi lần đọc / đặt)
async function expirePending() {
  const rows = await query(
    `UPDATE reservations SET status = 'expired' WHERE status = 'pending' AND deposit_due_at <= now() RETURNING user_id, slot, start_at`);
  for (const r of rows) {
    await P.notice(r.user_id, 'warn', `Lượt giữ chỗ ${r.slot} đã huỷ`, `Bạn chưa đặt cọc đúng hạn nên lượt giữ chỗ ${r.slot} lúc ${fmt(r.start_at)} đã được trả lại.`, 'booking');
  }
}

// Tiền cọc: % phí ước tính của cả khoảng giữ chỗ, làm tròn nghìn, tối thiểu 10.000đ
function depositFor(minutes, p) {
  const est = P.feeForMinutes(minutes, p);
  return Math.max(10000, Math.round((est * p.depositPercent) / 100 / 1000) * 1000);
}

router.get('/', async (req, res) => {
  await expirePending();
  const admin = req.user.role === 'admin';
  const [pricing, pay] = await Promise.all([P.getPricing(), P.getPayment()]);
  const rows = await query(
    `SELECT r.id, r.slot, r.start_at AS "startAt", r.end_at AS "endAt", r.plate, r.note, r.user_id, r.status,
            r.deposit_amount, r.deposit_paid, r.deposit_code, r.deposit_due_at, u.username, u.full_name AS "fullName"
     FROM reservations r JOIN users u ON u.id = r.user_id
     WHERE ${LIVE.replace(/status/g, 'r.status').replace('deposit_due_at', 'r.deposit_due_at')} AND r.end_at > now()
     ORDER BY r.start_at LIMIT 50`);
  const now = Date.now();
  const data = rows.map((r) => {
    const mine = r.user_id === req.user.id;
    const showWho = admin || mine;
    const pending = r.status === 'pending';
    const remain = Math.max(0, r.deposit_amount - r.deposit_paid);
    return {
      id: r.id, slot: r.slot, startAt: r.startAt, endAt: r.endAt, mine, status: r.status,
      ongoing: new Date(r.startAt).getTime() <= now,
      plate: showWho ? r.plate : null, note: showWho ? r.note : null,
      who: showWho ? r.fullName || r.username : 'Người dùng khác',
      username: admin ? r.username : undefined,
      deposit: r.deposit_amount > 0 && showWho ? {
        amount: r.deposit_amount, paid: r.deposit_paid, code: r.deposit_code, dueAt: r.deposit_due_at,
        content: P.payContent(pay, r.deposit_code),
        qr: pending && remain > 0 ? P.vietQr(pay, remain, P.payContent(pay, r.deposit_code)) : null,
      } : null,
    };
  });
  const currentBySlot = Object.fromEntries(SLOTS.map((sl) => [sl, data.find((r) => r.ongoing && r.slot === sl && r.status === 'active') || null]));
  res.json({
    ok: true, data, slots: SLOTS, current: data.find((r) => r.ongoing) || null, currentBySlot,
    rules: { depositOverHours: pricing.depositOverHours, depositPercent: pricing.depositPercent, depositMinutes: pricing.depositMinutes, maxDays: pricing.maxDays, depositOn: pricing.enabled },
    payment: { bankLabel: pay.bankLabel, accountName: pay.accountName, accountNo: pay.accountNo, contentPrefix: pay.contentPrefix || '', autoConfirm: P.autoConfirm() },
  });
});

router.post('/', async (req, res) => {
  await expirePending();
  const b = req.body || {};
  const p = await P.getPricing();
  const start = toDate(b.startAt);
  const end = toDate(b.endAt);
  if (!start || !end) return res.status(400).json({ ok: false, error: 'Chọn giờ bắt đầu và kết thúc' });
  const now = Date.now();
  if (start.getTime() < now - 5 * 60000) return res.status(400).json({ ok: false, error: 'Giờ bắt đầu đã qua' });
  if (start.getTime() > now + AHEAD_MS) return res.status(400).json({ ok: false, error: 'Chỉ đặt trước tối đa 14 ngày' });
  const dur = end - start;
  if (dur < MIN_MS) return res.status(400).json({ ok: false, error: 'Thời gian giữ chỗ tối thiểu 15 phút' });
  if (dur > p.maxDays * 86400000) return res.status(400).json({ ok: false, error: `Thời gian giữ chỗ tối đa ${p.maxDays} ngày` });
  const slot = b.slot === undefined ? 'P1' : b.slot;
  if (!SLOTS.includes(slot)) return res.status(400).json({ ok: false, error: 'Chỗ đỗ phải là P1 hoặc P2' });
  const plate = clean(b.plate, 15).toUpperCase();
  if (!plate) return res.status(400).json({ ok: false, error: 'Nhập biển số xe' });

  const admin = req.user.role === 'admin';
  const [{ n }] = await query(`SELECT COUNT(*)::int AS n FROM reservations WHERE user_id = $1 AND ${LIVE} AND end_at > now()`, [req.user.id]);
  if (n >= MAX_UPCOMING && !admin) return res.status(429).json({ ok: false, error: `Mỗi người tối đa ${MAX_UPCOMING} lượt giữ chỗ sắp tới` });

  // Đặt chỗ bắt đầu ngay (trong thời gian giữ chỗ) mà chỗ đang có xe của người khác -> không cho
  if (start.getTime() < now + p.holdMinutes * 60000) {
    const st = await P.readState();
    const sensorBusy = st[slot === 'P1' ? 'slot' : 'slot2'] === true;
    const [occ] = await query(
      `SELECT user_id FROM parking_sessions WHERE status = 'parked' AND vacated_at IS NULL AND (parked_slot = $1 OR (slot = $1 AND slot_status = 'pending')) LIMIT 1`, [slot]);
    if ((sensorBusy || occ) && !(occ && occ.user_id === req.user.id)) {
      return res.status(409).json({ ok: false, error: `Chỗ ${slot} đang có xe đỗ — chọn chỗ khác hoặc đặt giờ muộn hơn` });
    }
  }

  const minutes = Math.round(dur / 60000);
  const needDeposit = p.enabled && !admin && dur > p.depositOverHours * 3600000;
  const deposit = needDeposit ? depositFor(minutes, p) : 0;
  const code = needDeposit ? P.newCode() : null;

  let rows;
  try {
    // Chèn có điều kiện: chỉ thêm khi không trùng giờ với lượt nào còn hiệu lực (kể cả lượt đang chờ cọc)
    rows = await query(
      `INSERT INTO reservations (user_id, slot, start_at, end_at, plate, note, status, deposit_amount, deposit_code, deposit_due_at)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $8 > 0 THEN now() + make_interval(mins => $10) ELSE NULL END
       WHERE NOT EXISTS (
         SELECT 1 FROM reservations WHERE slot = $2 AND ${LIVE} AND start_at < $4 AND end_at > $3)
       RETURNING id, deposit_due_at`,
      [req.user.id, slot, start.toISOString(), end.toISOString(), plate, clean(b.note, 120) || null,
        needDeposit ? 'pending' : 'active', deposit, code, p.depositMinutes]);
  } catch (e) {
    if (e.code === '23P01' || /exclu|overlap/i.test(e.message)) rows = []; // ràng buộc chống trùng giờ chặn lại
    else throw e;
  }
  if (!rows.length) return res.status(409).json({ ok: false, error: `Chỗ ${slot} đã có người giữ trong khung giờ này, hãy chọn giờ hoặc chỗ khác` });

  if (!needDeposit) return res.status(201).json({ ok: true, id: rows[0].id, slot, status: 'active' });
  const pay = await P.getPayment();
  await P.notice(req.user.id, 'warn', `Đặt cọc ${P.fmtVnd(deposit)} để giữ chỗ ${slot}`,
    `Giữ chỗ trên ${p.depositOverHours} giờ cần đặt cọc trong ${p.depositMinutes} phút (nội dung ${code}). Quá hạn lượt đặt sẽ tự huỷ.`, 'booking');
  res.status(201).json({
    ok: true, id: rows[0].id, slot, status: 'pending',
    deposit: { amount: deposit, code, content: P.payContent(pay, code), dueAt: rows[0].deposit_due_at, qr: P.vietQr(pay, deposit, P.payContent(pay, code)) },
  });
});

router.delete('/:id', async (req, res) => {
  const [r] = await query(`SELECT * FROM reservations WHERE id = $1 AND status IN ('active','pending')`, [Number(req.params.id)]);
  if (!r) return res.status(404).json({ ok: false, error: 'Không tìm thấy lượt giữ chỗ' });
  if (r.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ ok: false, error: 'Bạn chỉ huỷ được lượt của mình' });
  await query(`UPDATE reservations SET status = 'cancelled' WHERE id = $1`, [r.id]);
  let message = 'Đã huỷ lượt giữ chỗ';
  if (r.deposit_paid > 0 && !r.deposit_used) {
    // Huỷ sớm (trước giờ bắt đầu từ 2 giờ) -> hoàn cọc; huỷ sát giờ -> mất cọc
    const early = new Date(r.start_at).getTime() - Date.now() >= 2 * 3600000;
    message = early ? `Đã huỷ. Tiền cọc ${P.fmtVnd(r.deposit_paid)} sẽ được quản trị viên hoàn lại.` : `Đã huỷ. Huỷ sát giờ (dưới 2 giờ) nên không hoàn cọc ${P.fmtVnd(r.deposit_paid)}.`;
    if (early) await P.notice(null, 'warn', `Hoàn cọc ${P.fmtVnd(r.deposit_paid)}`, `Lượt giữ chỗ ${r.slot} (${r.deposit_code}) đã huỷ sớm — cần hoàn tiền cọc cho người dùng.`, 'booking');
  }
  res.json({ ok: true, message });
});

router.post('/:id/deposit-confirm', requireAdmin, async (req, res) => {
  const [r] = await query(`SELECT * FROM reservations WHERE id = $1`, [Number(req.params.id)]);
  if (!r || !r.deposit_amount) return res.status(404).json({ ok: false, error: 'Lượt này không cần đặt cọc' });
  const amount = req.body && req.body.amount !== undefined ? Number(req.body.amount) : r.deposit_amount - r.deposit_paid;
  if (!Number.isInteger(amount) || amount <= 0) return res.status(400).json({ ok: false, error: 'Số tiền không hợp lệ' });
  const out = await P.applyDeposit(r, amount, 'admin', `admin-dep-${r.id}-${Date.now()}`, req.user.username);
  res.json({ ok: true, ...out });
});

module.exports = router;
module.exports.expirePending = expirePending;
