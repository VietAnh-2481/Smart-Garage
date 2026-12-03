// /api/v1/parking — Lượt gửi xe, phí, thanh toán (cần đăng nhập)
//
//   Người dùng:
//     GET  /me                      -> lượt đang gửi (chỗ, đúng/sai chỗ, phí, mã QR thanh toán) + lịch sử gần đây
//     POST /me/claim                -> "Tôi đã chuyển khoản" (báo admin kiểm tra khi chưa có xác nhận tự động)
//     GET  /pricing                 -> bảng giá
//   Admin:
//     GET  /sessions                -> xe đang trong bãi + còn nợ + lượt gần đây
//     POST /sessions/:id/confirm    {amount?}           -> xác nhận đã nhận tiền (xe đang chờ ở cổng thì cổng tự mở)
//     POST /sessions/:id/release    {mode:'waive'|'debt', open?:true} -> cho ra: miễn phí / ghi nợ (chặn lần vào sau)
//     PUT  /pricing                 -> sửa bảng giá
//     GET  /payment-config · PUT /payment-config -> tài khoản nhận tiền (VietQR)
const express = require('express');
const { query } = require('../db');
const { requireAuth, requireAdmin } = require('../auth');
const P = require('../parking');

const router = express.Router();
router.use(requireAuth);

const SESSION_COLS = `s.id, s.code, s.card_uid, s.user_id, s.slot, s.slot_status, s.parked_slot, s.entered_at, s.exit_requested_at,
  s.exited_at, s.fee, s.paid_amount, s.paid_at, s.claimed_at, s.vacated_at, s.status, s.wrong_since, s.penalty, s.guest, s.note`;

// Lượt gửi xe -> dữ liệu gửi cho app (kèm phí tính tới hiện tại và mã QR)
function view(s, pricing, pay, role) {
  const b = P.billOf(s, pricing, role);
  const live = s.status === 'parked' || s.status === 'debt';
  const due = s.status === 'debt' ? Math.max(0, s.fee - s.paid_amount) : live ? b.due : 0;
  return {
    id: s.id, code: s.code, cardUid: s.card_uid, slot: s.slot, slotStatus: s.slot_status, parkedSlot: s.parked_slot,
    enteredAt: s.entered_at, exitRequestedAt: s.exit_requested_at, exitedAt: s.exited_at, vacatedAt: s.vacated_at,
    paidAt: s.paid_at, claimedAt: s.claimed_at, status: s.status, wrongSince: s.wrong_since, penalty: s.penalty || 0,
    guest: !!s.guest, note: s.note || null,
    minutes: b.minutes, fee: live ? b.fee : s.fee, paid: s.paid_amount, due, free: b.free,
    content: P.payContent(pay, s.code),
    qr: due > 0 ? P.vietQr(pay, due, P.payContent(pay, s.code)) : null,
    who: s.full_name || s.username || undefined,
  };
}

function payInfo(pay) {
  return { bankLabel: pay.bankLabel, accountName: pay.accountName, accountNo: pay.accountNo, contentPrefix: pay.contentPrefix || '', autoConfirm: P.autoConfirm() };
}

router.get('/pricing', async (req, res) => {
  res.json({ ok: true, data: await P.getPricing() });
});

router.get('/me', async (req, res) => {
  const [pricing, pay] = await Promise.all([P.getPricing(), P.getPayment()]);
  const rows = await query(
    `SELECT ${SESSION_COLS} FROM parking_sessions s WHERE s.user_id = $1 ORDER BY (s.status IN ('parked','debt')) DESC, s.id DESC LIMIT 8`,
    [req.user.id]);
  const active = rows.filter((s) => s.status === 'parked' || s.status === 'debt').map((s) => view(s, pricing, pay, req.user.role));
  const history = rows.filter((s) => s.status === 'closed').slice(0, 5).map((s) => view(s, pricing, pay, req.user.role));
  res.json({ ok: true, active, history, pricing, payment: payInfo(pay) });
});

router.post('/me/claim', async (req, res) => {
  const [s] = await query(
    `UPDATE parking_sessions SET claimed_at = now() WHERE id = (
       SELECT id FROM parking_sessions WHERE user_id = $1 AND status IN ('parked','debt') ORDER BY id DESC LIMIT 1)
     RETURNING id, code`, [req.user.id]);
  if (!s) return res.status(404).json({ ok: false, error: 'Bạn không có lượt gửi xe nào cần thanh toán' });
  await P.notice(null, 'warn', `Kiểm tra chuyển khoản · ${s.code}`,
    `${req.user.username} báo đã chuyển khoản cho lượt ${s.code}. Kiểm tra tài khoản rồi bấm "Xác nhận đã nhận tiền".`);
  res.json({ ok: true });
});

// POST /gate {"code":"123456"} — QUÉT MÃ QR / NHẬP 6 SỐ Ở CỔNG thay cho quẹt thẻ (quên thẻ, thẻ bị khoá)
//   Mã đổi mỗi 30 giây trên màn hình cổng -> chứng minh người dùng đang đứng ở cổng.
//   Vào hay ra do hệ thống tự xét theo lượt gửi xe của tài khoản (giống quẹt thẻ).
router.post('/gate', async (req, res) => {
  const code = String((req.body && req.body.code) || '').replace(/\D/g, '');
  const [{ n: fails }] = await query(
    `SELECT COUNT(*)::int AS n FROM gate_attempts WHERE user_id = $1 AND ok = false AND ts > now() - interval '10 minutes'`, [req.user.id]);
  if (fails >= 5) return res.status(429).json({ ok: false, error: 'Nhập sai quá nhiều lần, thử lại sau 10 phút' });
  if (!P.checkGateCode(code)) {
    await query('INSERT INTO gate_attempts (user_id, ok) VALUES ($1, false)', [req.user.id]);
    return res.status(400).json({ ok: false, error: 'Mã không đúng hoặc đã hết hạn — quét lại mã mới trên màn hình cổng' });
  }
  await query('INSERT INTO gate_attempts (user_id, ok) VALUES ($1, true)', [req.user.id]);
  const [dev] = await query('SELECT updated_at FROM device_state WHERE id = 1');
  if (!dev || Date.now() - new Date(dev.updated_at).getTime() > 120000) {
    return res.status(409).json({ ok: false, error: 'Cổng (ESP32) đang mất kết nối, vui lòng gọi quản trị viên' });
  }

  const u = req.user;
  const [me] = await query('SELECT full_name FROM users WHERE id = $1', [u.id]);
  const r = await P.handleAccess({ userId: u.id, role: u.role, name: (me && me.full_name) || u.username, via: 'qr' });
  const sent = r.act === 'deny' && r.pay
    ? await P.oledPay(r.pay)                                   // còn phí -> cổng hiện mã QR thanh toán
    : await P.oled(r.l1, r.l2, { open: r.act === 'open', alert: r.act === 'deny' });
  if (r.act === 'open' && !sent) {
    // Không gửi được lệnh mở cổng -> hoàn tác để lần quét sau xét lại đúng (vào vẫn là vào, ra vẫn là ra)
    if (r.kind === 'in' && r.sessionId) await query('DELETE FROM parking_sessions WHERE id = $1', [r.sessionId]);
    if (r.kind === 'out' && r.sessionId) await query(`UPDATE parking_sessions SET status = 'parked', exited_at = NULL, via_out = NULL WHERE id = $1`, [r.sessionId]);
    return res.status(502).json({ ok: false, error: 'Không gửi được lệnh mở cổng, thử lại sau vài giây' });
  }
  let session = null;
  if (r.sessionId) {
    const [pricing, pay] = await Promise.all([P.getPricing(), P.getPayment()]);
    const [s] = await query(`SELECT ${SESSION_COLS} FROM parking_sessions s WHERE s.id = $1`, [r.sessionId]);
    if (s) session = view(s, pricing, pay, u.role);
  }
  res.json({ ok: true, act: r.act, kind: r.kind, slot: r.slot || null, minutes: r.minutes || null, l1: r.l1, l2: r.l2, session });
});

// GET /payments/me — lịch sử thanh toán của tôi (phí gửi xe + tiền cọc giữ chỗ)
const PAY_COLS = `p.id, p.amount, p.method, p.content, p.created_at AS "createdAt", p.session_id, p.reservation_id,
  s.code AS s_code, s.slot AS s_slot, r.deposit_code AS r_code, r.slot AS r_slot`;
const payView = (x) => ({
  id: x.id, amount: x.amount, method: x.method, createdAt: x.createdAt,
  kind: x.session_id ? 'parking' : x.reservation_id ? 'deposit' : 'unmatched',
  code: x.s_code || x.r_code || null, slot: x.s_slot || x.r_slot || null,
  content: x.content || null, who: x.full_name || x.username || undefined,
});
router.get('/payments/me', async (req, res) => {
  const rows = await query(
    `SELECT ${PAY_COLS} FROM payments p
     LEFT JOIN parking_sessions s ON s.id = p.session_id LEFT JOIN reservations r ON r.id = p.reservation_id
     WHERE s.user_id = $1 OR r.user_id = $1 ORDER BY p.id DESC LIMIT 100`, [req.user.id]);
  const data = rows.map(payView);
  res.json({ ok: true, data, total: data.reduce((a, x) => a + x.amount, 0) });
});

// ----------------------------- Admin -----------------------------
// GET /stats?days=14 — TỔNG QUAN cho admin: lượt vào/ra + doanh thu theo ngày, giờ cao điểm hôm nay, các con số chính
//   (không tính lượt của tài khoản đã xoá — chủ yếu là dữ liệu kiểm thử)
router.get('/stats', requireAdmin, async (req, res) => {
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 14, 7), 90);
  const TODAY = `(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
  const vnDay = (col) => `(${col} AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
  const [daily, hourly, [t]] = await Promise.all([
    query(
      `WITH d AS (SELECT generate_series(${TODAY} - ($1::int - 1), ${TODAY}, interval '1 day')::date AS day)
       SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
         (SELECT COUNT(*) FROM parking_sessions s WHERE s.user_id IS NOT NULL AND ${vnDay('s.entered_at')} = d.day)::int AS entries,
         (SELECT COUNT(*) FROM parking_sessions s WHERE s.user_id IS NOT NULL AND ${vnDay('s.exited_at')} = d.day)::int AS exits,
         (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE ${vnDay('p.created_at')} = d.day)::int AS revenue
       FROM d ORDER BY d.day`, [days]),
    query(
      `SELECT EXTRACT(HOUR FROM entered_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS h, COUNT(*)::int AS n
       FROM parking_sessions WHERE user_id IS NOT NULL AND ${vnDay('entered_at')} = ${TODAY} GROUP BY 1`),
    query(
      `SELECT
         (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE ${vnDay('created_at')} = ${TODAY})::int AS "revenueToday",
         (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE date_trunc('month', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh') = date_trunc('month', now() AT TIME ZONE 'Asia/Ho_Chi_Minh'))::int AS "revenueMonth",
         (SELECT COALESCE(SUM(amount), 0) FROM payments)::int AS "revenueAll",
         (SELECT COUNT(*) FROM payments)::int AS "paymentsAll",
         (SELECT COUNT(*) FROM parking_sessions WHERE user_id IS NOT NULL AND ${vnDay('entered_at')} = ${TODAY})::int AS "entriesToday",
         (SELECT COUNT(*) FROM parking_sessions WHERE user_id IS NOT NULL AND ${vnDay('exited_at')} = ${TODAY})::int AS "exitsToday",
         (SELECT COUNT(*) FROM parking_sessions WHERE status = 'parked' AND vacated_at IS NULL)::int AS "parkedNow",
         (SELECT COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM exited_at - entered_at) / 60)), 0) FROM parking_sessions
            WHERE status = 'closed' AND user_id IS NOT NULL AND exited_at > now() - interval '30 days')::int AS "avgMinutes",
         (SELECT COALESCE(SUM(fee - paid_amount), 0) FROM parking_sessions WHERE status = 'debt')::int AS "debt",
         (SELECT COUNT(*) FROM parking_sessions WHERE status = 'parked' AND slot_status = 'wrong')::int AS "wrongNow",
         (SELECT COALESCE(SUM(amount) FILTER (WHERE method = 'sepay'), 0) FROM payments WHERE created_at > now() - interval '30 days')::int AS "autoMonth",
         (SELECT COALESCE(SUM(amount) FILTER (WHERE method = 'admin'), 0) FROM payments WHERE created_at > now() - interval '30 days')::int AS "manualMonth"`),
  ]);
  const byHour = Array.from({ length: 24 }, (_, h) => (hourly.find((x) => x.h === h) || { n: 0 }).n);
  res.json({ ok: true, days, daily, byHour, totals: t });
});

// GET /payments?days=30 — lịch sử NHẬN TIỀN (mọi khoản, kể cả khoản chưa khớp mã) + tổng hôm nay / 7 ngày / tháng này
router.get('/payments', requireAdmin, async (req, res) => {
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 30, 1), 365);
  const rows = await query(
    `SELECT ${PAY_COLS}, u.full_name, u.username FROM payments p
     LEFT JOIN parking_sessions s ON s.id = p.session_id LEFT JOIN reservations r ON r.id = p.reservation_id
     LEFT JOIN users u ON u.id = COALESCE(s.user_id, r.user_id)
     WHERE p.created_at > now() - make_interval(days => $1) ORDER BY p.id DESC LIMIT 300`, [days]);
  const VN = `(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')`;
  const [sum] = await query(
    `SELECT COALESCE(SUM(amount) FILTER (WHERE (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = ${VN}::date), 0)::int AS today,
            COALESCE(SUM(amount) FILTER (WHERE created_at > now() - interval '7 days'), 0)::int AS week,
            COALESCE(SUM(amount) FILTER (WHERE date_trunc('month', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh') = date_trunc('month', ${VN})), 0)::int AS month,
            COUNT(*) FILTER (WHERE session_id IS NULL AND reservation_id IS NULL AND created_at > now() - interval '30 days')::int AS unmatched
     FROM payments`);
  res.json({ ok: true, data: rows.map(payView), summary: sum, days });
});

router.get('/sessions', requireAdmin, async (req, res) => {
  const [pricing, pay] = await Promise.all([P.getPricing(), P.getPayment()]);
  const rows = await query(
    `SELECT ${SESSION_COLS}, u.full_name, u.username, u.role FROM parking_sessions s LEFT JOIN users u ON u.id = s.user_id
     WHERE s.status IN ('parked','debt') OR s.id IN (SELECT id FROM parking_sessions WHERE status = 'closed' ORDER BY id DESC LIMIT 15)
     ORDER BY (s.status = 'parked') DESC, (s.status = 'debt') DESC, s.id DESC`);
  const [today] = await query(
    `SELECT COALESCE(SUM(amount),0)::int AS total, COUNT(*)::int AS n FROM payments
     WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh'`);
  res.json({ ok: true, data: rows.map((s) => view(s, pricing, pay, s.role)), today, payment: payInfo(pay) });
});

async function loadSession(id) {
  const [s] = await query('SELECT * FROM parking_sessions WHERE id = $1', [Number(id)]);
  return s;
}

router.post('/sessions/:id/confirm', requireAdmin, async (req, res) => {
  const s = await loadSession(req.params.id);
  if (!s || s.status === 'closed') return res.status(404).json({ ok: false, error: 'Không có lượt gửi xe cần thanh toán' });
  const [u] = s.user_id ? await query('SELECT role FROM users WHERE id = $1', [s.user_id]) : [{}];
  const pricing = await P.getPricing();
  const due = s.status === 'debt' ? s.fee - s.paid_amount : P.billOf(s, pricing, u?.role).due;
  const amount = req.body && req.body.amount !== undefined ? Number(req.body.amount) : due;
  if (!Number.isInteger(amount) || amount <= 0 || amount > 10000000) return res.status(400).json({ ok: false, error: 'Số tiền không hợp lệ' });
  const r = await P.applyPayment(s, amount, 'admin', `admin-${s.id}-${Date.now()}`, req.user.username);
  res.json({ ok: true, ...r });
});

router.post('/sessions/:id/release', requireAdmin, async (req, res) => {
  const s = await loadSession(req.params.id);
  if (!s || s.status !== 'parked') return res.status(404).json({ ok: false, error: 'Xe không còn trong bãi' });
  const mode = req.body && req.body.mode === 'debt' ? 'debt' : 'waive';
  const [u] = s.user_id ? await query('SELECT role FROM users WHERE id = $1', [s.user_id]) : [{}];
  const b = P.billOf(s, await P.getPricing(), u?.role);
  if (mode === 'debt' && b.due > 0) {
    await query(`UPDATE parking_sessions SET status = 'debt', exited_at = now(), fee = $2, note = $3 WHERE id = $1`,
      [s.id, b.fee, 'Ghi nợ bởi ' + req.user.username]);
    await P.notice(s.user_id, 'danger', 'Phí gửi xe được ghi nợ', `Lượt ${s.code} còn ${P.fmtVnd(b.due)}. Bạn cần thanh toán trước lần vào bãi tiếp theo.`);
  } else {
    await query(`UPDATE parking_sessions SET status = 'closed', exited_at = now(), fee = $2, note = $3 WHERE id = $1`,
      [s.id, s.paid_amount, 'Miễn phí bởi ' + req.user.username]);
    await P.notice(s.user_id, 'ok', 'Đã được cho ra miễn phí', `Quản trị viên đã miễn phí lượt ${s.code}.`);
  }
  if (req.body && req.body.open) await P.oled('MOI XE RA', 'Quan tri vien mo cong', { open: true });
  res.json({ ok: true, mode });
});

router.put('/pricing', requireAdmin, async (req, res) => {
  const b = req.body || {};
  const cur = await P.getPricing();
  const intKeys = { freeMinutes: [0, 240], firstPrice: [0, 1000000], nextPrice: [0, 1000000], dailyCap: [0, 5000000], graceMinutes: [5, 120], holdMinutes: [0, 240],
    depositOverHours: [1, 168], depositPercent: [0, 100], depositMinutes: [5, 240], maxDays: [1, 14],
    wrongGraceMinutes: [1, 60], wrongPenalty: [0, 1000000], exitCheckMinutes: [1, 15], noShowMinutes: [15, 240], entryMinutes: [1, 10] };
  const next = { ...cur };
  for (const [k, [lo, hi]] of Object.entries(intKeys)) {
    if (b[k] === undefined) continue;
    const v = Number(b[k]);
    if (!Number.isInteger(v) || v < lo || v > hi) return res.status(400).json({ ok: false, error: `${k} phải là số nguyên ${lo}–${hi}` });
    next[k] = v;
  }
  for (const k of ['enabled', 'adminFree']) {
    if (b[k] === undefined) continue;
    if (typeof b[k] !== 'boolean') return res.status(400).json({ ok: false, error: `${k} phải là true/false` });
    next[k] = b[k];
  }
  await P.saveSetting('pricing', next);
  res.json({ ok: true, data: next });
});

router.get('/payment-config', requireAdmin, async (req, res) => {
  res.json({ ok: true, data: await P.getPayment(), autoConfirm: P.autoConfirm() });
});

router.put('/payment-config', requireAdmin, async (req, res) => {
  const b = req.body || {};
  const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const value = {
    bankLabel: clean(b.bankLabel, 40) || 'Ngân hàng',
    bin: clean(b.bin, 6),
    accountNo: clean(b.accountNo, 30).toUpperCase().replace(/\s+/g, ''),
    accountName: clean(b.accountName, 50).toUpperCase(),
    refLabel: clean(b.refLabel, 25),
    contentPrefix: clean(b.contentPrefix, 10).toUpperCase(),
  };
  if (value.contentPrefix && !/^[A-Z0-9]{1,10}$/.test(value.contentPrefix)) return res.status(400).json({ ok: false, error: 'Tiền tố nội dung chỉ gồm chữ và số (VD: SEVQR)' });
  if (!/^\d{6}$/.test(value.bin)) return res.status(400).json({ ok: false, error: 'Mã ngân hàng (BIN) gồm 6 chữ số' });
  if (!/^[A-Z0-9]{4,30}$/.test(value.accountNo)) return res.status(400).json({ ok: false, error: 'Số tài khoản không hợp lệ' });
  if (value.refLabel && !/^[A-Za-z0-9]{1,25}$/.test(value.refLabel)) return res.status(400).json({ ok: false, error: 'Mã tham chiếu chỉ gồm chữ và số' });
  await P.saveSetting('payment', value);
  res.json({ ok: true, data: value, autoConfirm: P.autoConfirm() });
});

module.exports = router;
