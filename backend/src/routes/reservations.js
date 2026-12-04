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
const config = require('../config');
const { sendMail } = require('./recover');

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
  // Không đến: quá hạn giữ chỗ (giờ bắt đầu + noShowMinutes, hoặc hạn đã gia hạn) mà chưa có xe vào theo lượt này
  const p = await P.getPricing();
  const gone = await query(
    `UPDATE reservations r SET status = 'noshow'
     WHERE r.status = 'active' AND COALESCE(r.grace_until, r.start_at + make_interval(mins => $1)) < now()
       AND NOT EXISTS (SELECT 1 FROM parking_sessions s WHERE s.reservation_id = r.id)
     RETURNING r.user_id, r.slot, r.start_at, r.deposit_paid, r.deposit_code`, [p.noShowMinutes || 60]);
  for (const r of gone) {
    const lost = r.deposit_paid > 0 ? ` Tiền cọc ${P.fmtVnd(r.deposit_paid)} không được hoàn.` : '';
    await P.notice(r.user_id, 'danger', `Mất chỗ ${r.slot} do không đến`,
      `Quá ${p.noShowMinutes || 60} phút sau giờ bắt đầu (${fmt(r.start_at)}) xe chưa vào bãi nên chỗ đã trả lại cho người khác.${lost}`, 'booking');
    await P.notice(null, 'info', `Lượt giữ chỗ ${r.slot} bị huỷ (không đến)`, `Lượt lúc ${fmt(r.start_at)}${r.deposit_code ? ' · cọc ' + r.deposit_code : ''} — chỗ đã trống.`, 'booking');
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
            r.deposit_amount, r.deposit_paid, r.deposit_code, r.deposit_due_at, r.grace_until, u.username, u.full_name AS "fullName",
            (SELECT json_build_object('id', l.id, 'status', l.status, 'minutes', l.extend_minutes, 'note', l.admin_note)
               FROM late_requests l WHERE l.reservation_id = r.id ORDER BY l.id DESC LIMIT 1) AS late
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
      holdUntil: r.grace_until || new Date(new Date(r.startAt).getTime() + (pricing.noShowMinutes || 60) * 60000).toISOString(),
      late: showWho ? r.late : null,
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
    rules: { depositOverHours: pricing.depositOverHours, depositPercent: pricing.depositPercent, depositMinutes: pricing.depositMinutes, maxDays: pricing.maxDays,
      depositOn: pricing.enabled && !(admin && pricing.adminFree), noShowMinutes: pricing.noShowMinutes },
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
  // Cọc khi giữ chỗ dài hơn depositOverHours (admin chỉ được miễn khi bật "thẻ quản trị không tính phí")
  const needDeposit = p.enabled && !(admin && p.adminFree) && dur > p.depositOverHours * 3600000;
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
    // Huỷ sớm (trước giờ bắt đầu từ 2 giờ) hoặc ADMIN huỷ lượt của người khác -> hoàn cọc; tự huỷ sát giờ -> mất cọc
    const early = new Date(r.start_at).getTime() - Date.now() >= 2 * 3600000;
    const byAdmin = req.user.role === 'admin' && r.user_id !== req.user.id;
    if (early || byAdmin) {
      await P.createRefund(r, r.deposit_paid, byAdmin ? 'Quản trị viên huỷ lượt giữ chỗ' : 'Huỷ giữ chỗ trước giờ bắt đầu từ 2 giờ');
      const [u] = await query('SELECT refund_account FROM users WHERE id = $1', [r.user_id]);
      message = `Đã huỷ. Tiền cọc ${P.fmtVnd(r.deposit_paid)} sẽ được hoàn` + (u && u.refund_account ? ' vào tài khoản bạn đã lưu.' : ' — hãy nhập tài khoản nhận hoàn cọc.');
    } else {
      message = `Đã huỷ. Huỷ sát giờ (dưới 2 giờ) nên không hoàn cọc ${P.fmtVnd(r.deposit_paid)}.`;
    }
  }
  res.json({ ok: true, message });
});

// ---------------------------------------------------------------------
// HOÀN TIỀN CỌC
//   GET  /refund-account            tài khoản nhận hoàn đã lưu       PUT /refund-account {bin, bank, account, name}
//   GET  /refunds                   người dùng: của mình · admin: chờ hoàn + gần đây (kèm VietQR tới tài khoản người dùng)
//   POST /refunds/:id/done {note}   admin: đã chuyển trả             POST /refunds/:id/reject {note}
// ---------------------------------------------------------------------
const BIN_RE = /^\d{6}$/;
router.get('/refund-account', async (req, res) => {
  const [u] = await query('SELECT refund_bin, refund_bank, refund_account, refund_name FROM users WHERE id = $1', [req.user.id]);
  res.json({ ok: true, data: u && u.refund_account ? { bin: u.refund_bin, bank: u.refund_bank, account: u.refund_account, name: u.refund_name } : null });
});
router.put('/refund-account', async (req, res) => {
  const b = req.body || {};
  const bin = String(b.bin || ''), bank = clean(b.bank, 40), account = String(b.account || '').replace(/\s/g, ''), name = clean(b.name, 60).toUpperCase();
  if (!BIN_RE.test(bin) || !bank) return res.status(400).json({ ok: false, error: 'Chọn ngân hàng nhận tiền' });
  if (!/^\d{6,19}$/.test(account)) return res.status(400).json({ ok: false, error: 'Số tài khoản gồm 6–19 chữ số' });
  if (name.length < 3) return res.status(400).json({ ok: false, error: 'Nhập tên chủ tài khoản' });
  await query('UPDATE users SET refund_bin = $2, refund_bank = $3, refund_account = $4, refund_name = $5 WHERE id = $1', [req.user.id, bin, bank, account, name]);
  const [n] = await query(`SELECT COUNT(*)::int AS n FROM refunds WHERE user_id = $1 AND status = 'pending'`, [req.user.id]);
  if (n.n) await P.notice(null, 'info', 'Người dùng đã nhập tài khoản nhận hoàn cọc', `Có ${n.n} khoản hoàn cọc sẵn sàng chuyển — xem ở Xử lý yêu cầu.`, 'requests');
  res.json({ ok: true });
});
router.get('/refunds', async (req, res) => {
  const admin = req.user.role === 'admin';
  const cols = `f.id, f.amount, f.reason, f.code, f.status, f.admin_note AS "note", f.done_by AS "doneBy",
    f.created_at AS "createdAt", f.done_at AS "doneAt", u.username, u.full_name AS "fullName",
    u.refund_bin AS bin, u.refund_bank AS bank, u.refund_account AS account, u.refund_name AS "accountName",
    (f.proof_image IS NOT NULL) AS "hasProof", f.dispute_status AS "disputeStatus", f.dispute_reason AS "disputeReason", (f.dispute_image IS NOT NULL) AS "hasDispute",
    f.dispute_at AS "disputeAt", f.dispute_count AS "disputeCount", f.reply_note AS "replyNote", (f.reply_image IS NOT NULL) AS "hasReply",
    f.reply_at AS "replyAt", f.reply_by AS "replyBy", f.received_at AS "receivedAt"`;
  const rows = admin
    ? await query(`(SELECT ${cols} FROM refunds f JOIN users u ON u.id = f.user_id WHERE f.status = 'pending' OR f.dispute_status = 'open' ORDER BY f.id)
                   UNION ALL
                   (SELECT ${cols} FROM refunds f JOIN users u ON u.id = f.user_id WHERE f.status <> 'pending' AND f.dispute_status IS DISTINCT FROM 'open' ORDER BY f.id DESC LIMIT 20)`)
    : await query(`SELECT ${cols} FROM refunds f JOIN users u ON u.id = f.user_id WHERE f.user_id = $1 ORDER BY f.id DESC LIMIT 20`, [req.user.id]);
  // Ảnh KHÔNG gửi kèm danh sách (mỗi ảnh tới vài trăm KB, danh sách tải lại 20 giây/lần -> cạn hạn mức truyền dữ liệu Neon).
  // Chỉ gửi đường dẫn có số phiên bản; app tải ảnh 1 lần qua GET /refunds/:id/image/:kind rồi giữ trong bộ nhớ.
  const imgPath = (id, kind, at) => `/reservations/refunds/${id}/image/${kind}?v=${at ? new Date(at).getTime() : 0}`;
  const data = rows.map(({ hasProof, hasDispute, hasReply, ...x }) => ({
    ...x,
    proofImage: hasProof ? imgPath(x.id, 'proof', x.doneAt) : null,
    disputeImage: hasDispute ? imgPath(x.id, 'dispute', x.disputeAt) : null,
    replyImage: hasReply ? imgPath(x.id, 'reply', x.replyAt) : null,
    // Admin quét mã này bằng app ngân hàng -> chuyển đúng số tiền vào tài khoản người dùng
    qr: admin && x.status === 'pending' && x.account ? P.vietQr({ bin: x.bin, accountNo: x.account }, x.amount, `HOAN COC ${x.code}`) : null,
    content: `HOAN COC ${x.code}`,
  }));
  res.json({ ok: true, data });
});
// GET /reservations/refunds/:id/image/:kind (proof | dispute | reply) — 1 ảnh, chủ khoản hoàn hoặc admin
const REFUND_IMG = { proof: 'proof_image', dispute: 'dispute_image', reply: 'reply_image' };
router.get('/refunds/:id/image/:kind', async (req, res) => {
  const col = REFUND_IMG[req.params.kind];
  if (!col) return res.status(404).json({ ok: false, error: 'Không có ảnh' });
  const [f] = await query(`SELECT user_id, ${col} AS image FROM refunds WHERE id = $1`, [Number(req.params.id) || 0]);
  if (!f || (req.user.role !== 'admin' && f.user_id !== req.user.id)) return res.status(404).json({ ok: false, error: 'Không có ảnh' });
  res.set('Cache-Control', 'private, max-age=86400');
  res.json({ ok: true, image: f.image || null });
});
const IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const imgOk = (v) => typeof v === 'string' && IMG_RE.test(v) && v.length <= 800000;
async function decideRefund(req, res, status) {
  if (req.user.role !== 'admin') return res.status(403).json({ ok: false, error: 'Chỉ quản trị viên xử lý hoàn cọc' });
  const note = clean(req.body && req.body.note, 200) || null;
  const proof = req.body && req.body.image;
  // Ảnh biên lai không bắt buộc (người dùng tự xác nhận "đã nhận tiền" hoặc khiếu nại); có gửi thì phải là ảnh hợp lệ
  if (status === 'done' && proof && !imgOk(proof)) return res.status(400).json({ ok: false, error: 'Ảnh biên lai không hợp lệ hoặc quá lớn' });
  const [f] = await query(
    `UPDATE refunds SET status = $2, admin_note = $3, done_by = $4, done_at = now(), proof_image = $5 WHERE id = $1 AND status = 'pending' RETURNING *`,
    [Number(req.params.id), status, note, req.user.username, status === 'done' && proof ? proof : null]);
  if (!f) return res.status(409).json({ ok: false, error: 'Khoản hoàn này đã được xử lý' });
  if (status === 'done') {
    const [u] = await query('SELECT refund_bank, refund_account FROM users WHERE id = $1', [f.user_id]);
    const acc = u && u.refund_account ? ` vào ${u.refund_bank} ···${u.refund_account.slice(-4)}` : '';
    await P.notice(f.user_id, 'ok', `Đã hoàn ${P.fmtVnd(f.amount)} tiền cọc`, `Quản trị viên đã chuyển trả${acc} (nội dung HOAN COC ${f.code}), kèm ảnh biên lai.${note ? ' ' + note : ''} Chưa nhận được tiền? Bấm "Tôi chưa nhận được tiền" ở mục Hoàn tiền cọc.`, 'booking');
  } else {
    await P.notice(f.user_id, 'warn', 'Yêu cầu hoàn cọc không được duyệt', note || `Khoản hoàn ${P.fmtVnd(f.amount)} (${f.code}) bị từ chối.`, 'booking');
  }
  res.json({ ok: true });
}
router.post('/refunds/:id/done', (req, res) => decideRefund(req, res, 'done'));
router.post('/refunds/:id/reject', (req, res) => decideRefund(req, res, 'rejected'));

// KHIẾU NẠI: người dùng báo chưa nhận được tiền hoàn (khoản admin đã bấm "đã chuyển")
//   POST /refunds/:id/dispute {reason, image?}   (chủ khoản hoàn)
//   POST /refunds/:id/reply {note, image}        (admin: trả lời kèm ảnh bằng chứng đã chuyển)
//   POST /refunds/:id/redo {note}                (admin: thừa nhận chưa chuyển -> mở lại để chuyển hoàn)
router.post('/refunds/:id/dispute', async (req, res) => {
  const reason = clean(req.body && req.body.reason, 500);
  const image = req.body && req.body.image;
  if (reason.length < 10) return res.status(400).json({ ok: false, error: 'Ghi rõ lý do (ít nhất 10 ký tự), ví dụ: đã kiểm tra sao kê ngày … không thấy tiền' });
  if (image && !imgOk(image)) return res.status(400).json({ ok: false, error: 'Ảnh không hợp lệ hoặc quá lớn' });
  const [f] = await query(
    `UPDATE refunds SET dispute_status = 'open', dispute_reason = $3, dispute_image = $4, dispute_at = now(), dispute_count = dispute_count + 1
     WHERE id = $1 AND user_id = $2 AND status = 'done' AND received_at IS NULL AND dispute_status IS DISTINCT FROM 'open' AND dispute_count < 3 RETURNING *`,
    [Number(req.params.id), req.user.id, reason, image || null]);
  if (!f) return res.status(409).json({ ok: false, error: 'Không khiếu nại được khoản này (chưa được báo đã chuyển, đang chờ admin trả lời, hoặc đã khiếu nại quá 3 lần — liên hệ trực tiếp quản trị viên)' });
  const [u] = await query('SELECT full_name, username FROM users WHERE id = $1', [req.user.id]);
  await P.notice(null, 'danger', `Khiếu nại: chưa nhận tiền hoàn ${P.fmtVnd(f.amount)}`,
    `${(u && (u.full_name || u.username)) || 'Người dùng'} báo chưa nhận được tiền hoàn cọc (${f.code}): "${reason.slice(0, 120)}". Vào Xử lý yêu cầu → Khiếu nại để trả lời kèm bằng chứng.`, 'requests');
  res.json({ ok: true });
});
router.post('/refunds/:id/reply', async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ ok: false, error: 'Chỉ quản trị viên' });
  const note = clean(req.body && req.body.note, 500);
  const image = req.body && req.body.image;
  if (!imgOk(image)) return res.status(400).json({ ok: false, error: 'Đính kèm ảnh bằng chứng đã chuyển (biên lai / sao kê)' });
  if (note.length < 5) return res.status(400).json({ ok: false, error: 'Ghi nội dung trả lời cho người dùng' });
  const [f] = await query(
    `UPDATE refunds SET dispute_status = 'answered', reply_note = $2, reply_image = $3, reply_at = now(), reply_by = $4
     WHERE id = $1 AND dispute_status = 'open' RETURNING *`, [Number(req.params.id), note, image, req.user.username]);
  if (!f) return res.status(409).json({ ok: false, error: 'Khiếu nại này đã được xử lý' });
  await P.notice(f.user_id, 'info', 'Quản trị viên đã trả lời khiếu nại hoàn cọc',
    `"${note.slice(0, 160)}" — kèm ảnh bằng chứng. Xem ở mục Hoàn tiền cọc; vẫn chưa nhận được thì khiếu nại tiếp.`, 'booking');
  res.json({ ok: true });
});
// POST /refunds/:id/received — người dùng xác nhận ĐÃ NHẬN được tiền hoàn (chốt xong, đóng khiếu nại nếu có)
router.post('/refunds/:id/received', async (req, res) => {
  const [f] = await query(
    `UPDATE refunds SET received_at = now(), dispute_status = CASE WHEN dispute_status = 'open' THEN 'answered' ELSE dispute_status END
     WHERE id = $1 AND user_id = $2 AND status = 'done' AND received_at IS NULL RETURNING *`, [Number(req.params.id), req.user.id]);
  if (!f) return res.status(409).json({ ok: false, error: 'Khoản này chưa được báo đã chuyển hoặc bạn đã xác nhận rồi' });
  const [u] = await query('SELECT full_name, username FROM users WHERE id = $1', [req.user.id]);
  await P.notice(null, 'ok', `Người dùng đã nhận tiền hoàn ${P.fmtVnd(f.amount)}`, `${(u && (u.full_name || u.username)) || 'Người dùng'} xác nhận đã nhận tiền hoàn cọc (${f.code}).`, 'requests');
  res.json({ ok: true });
});

router.post('/refunds/:id/redo', async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ ok: false, error: 'Chỉ quản trị viên' });
  const note = clean(req.body && req.body.note, 300) || 'Quản trị viên kiểm tra lại và sẽ chuyển hoàn lại cho bạn.';
  const [f] = await query(
    `UPDATE refunds SET status = 'pending', dispute_status = 'answered', reply_note = $2, reply_image = NULL, reply_at = now(), reply_by = $3,
       proof_image = NULL, done_at = NULL, done_by = NULL
     WHERE id = $1 AND dispute_status = 'open' RETURNING *`, [Number(req.params.id), note, req.user.username]);
  if (!f) return res.status(409).json({ ok: false, error: 'Khiếu nại này đã được xử lý' });
  await P.notice(f.user_id, 'warn', 'Khoản hoàn cọc được chuyển lại', `${note} Bạn sẽ nhận thông báo khi tiền được chuyển.`, 'booking');
  res.json({ ok: true });
});

// ---------------------------------------------------------------------
// BÁO BẬN / ĐẾN TRỄ: người đặt gửi lý do (+ ảnh), email tới admin; admin duyệt thì gia hạn giữ chỗ
//   POST /:id/late {reason, image?}        GET /late-requests (admin)
//   POST /late-requests/:lid/decide {approve, minutes, note} (admin)
// ---------------------------------------------------------------------
router.post('/:id/late', async (req, res) => {
  await expirePending();
  const [r] = await query(`SELECT r.*, u.full_name, u.username FROM reservations r JOIN users u ON u.id = r.user_id WHERE r.id = $1`, [Number(req.params.id)]);
  if (!r || r.user_id !== req.user.id) return res.status(404).json({ ok: false, error: 'Không tìm thấy lượt giữ chỗ của bạn' });
  if (r.status !== 'active') return res.status(400).json({ ok: false, error: 'Chỉ báo bận được cho lượt giữ chỗ đang hiệu lực' });
  const reason = clean(req.body && req.body.reason, 500);
  if (reason.length < 10) return res.status(400).json({ ok: false, error: 'Ghi rõ lý do (ít nhất 10 ký tự)' });
  const image = req.body && req.body.image;
  if (image && (typeof image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > 800000)) {
    return res.status(400).json({ ok: false, error: 'Ảnh không hợp lệ hoặc quá lớn' });
  }
  const [pend] = await query(`SELECT id FROM late_requests WHERE reservation_id = $1 AND status = 'pending'`, [r.id]);
  if (pend) return res.status(409).json({ ok: false, error: 'Bạn đã gửi báo bận cho lượt này, đang chờ quản trị viên duyệt' });
  const [row] = await query(
    `INSERT INTO late_requests (reservation_id, user_id, reason, image) VALUES ($1,$2,$3,$4) RETURNING id`, [r.id, req.user.id, reason, image || null]);
  const who = r.full_name || r.username;
  await P.notice(null, 'warn', `Báo bận: ${who} xin giữ chỗ ${r.slot}`, `Lượt ${fmt(r.start_at)} — "${reason.slice(0, 120)}". Vào Xử lý yêu cầu để duyệt gia hạn.`, 'requests');
  // Email cho admin kèm ảnh
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const att = image ? [{ filename: 'minh-chung.jpg', content: Buffer.from(image.split(',')[1], 'base64'), contentType: image.slice(5, image.indexOf(';')), cid: 'proof' }] : [];
  // (tài khoản kiểm thử tc_* không gửi email thật)
  if (!/^tc_/.test(r.username)) sendMail({
    to: config.mailReplyTo,
    subject: `SmartGarage — Báo bận giữ chỗ ${r.slot} (${who})`,
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111;max-width:560px">
      <h2 style="margin:0 0 10px">Yêu cầu gia hạn giữ chỗ</h2>
      <p><b>${esc(who)}</b> (@${esc(r.username)}) báo đến trễ cho lượt giữ chỗ <b>${r.slot}</b> lúc <b>${fmt(r.start_at)}</b>, biển số ${esc(r.plate || '-')}.</p>
      <p style="background:#f4f4f4;padding:12px;border-radius:8px">${esc(reason)}</p>
      ${image ? '<p><img src="cid:proof" style="max-width:100%;border-radius:8px"></p>' : '<p><i>Không có ảnh đính kèm.</i></p>'}
      <p>Mở app SmartGarage → Bãi đỗ &amp; đặt chỗ → "Yêu cầu báo bận" để duyệt gia hạn.</p></div>`,
    attachments: att,
  }).catch(() => {});
  await P.notice(req.user.id, 'info', 'Đã gửi báo bận', `Quản trị viên sẽ xem lý do và quyết định gia hạn giữ chỗ ${r.slot}.`, 'booking');
  res.status(201).json({ ok: true, id: row.id });
});

router.get('/late-requests', requireAdmin, async (req, res) => {
  const rows = await query(
    `SELECT l.id, l.reason, (l.image IS NOT NULL) AS "hasImage", l.status, l.extend_minutes AS minutes, l.admin_note AS note, l.created_at AS "createdAt",
            r.id AS "reservationId", r.slot, r.start_at AS "startAt", r.plate, r.grace_until AS "graceUntil", r.status AS "resStatus",
            u.full_name AS "fullName", u.username
     FROM late_requests l JOIN reservations r ON r.id = l.reservation_id JOIN users u ON u.id = l.user_id
     WHERE l.status = 'pending' OR l.created_at > now() - interval '7 days'
     ORDER BY (l.status = 'pending') DESC, l.id DESC LIMIT 30`);
  res.json({ ok: true, data: rows.map(({ hasImage, ...l }) => ({ ...l, image: hasImage ? `/reservations/late-requests/${l.id}/image` : null })) });
});
router.get('/late-requests/:lid/image', requireAdmin, async (req, res) => {
  const [l] = await query(`SELECT image FROM late_requests WHERE id = $1`, [Number(req.params.lid) || 0]);
  if (!l || !l.image) return res.status(404).json({ ok: false, error: 'Không có ảnh' });
  res.set('Cache-Control', 'private, max-age=86400');
  res.json({ ok: true, image: l.image });
});

router.post('/late-requests/:lid/decide', requireAdmin, async (req, res) => {
  const [l] = await query(`SELECT * FROM late_requests WHERE id = $1`, [Number(req.params.lid)]);
  if (!l || l.status !== 'pending') return res.status(404).json({ ok: false, error: 'Yêu cầu không còn chờ duyệt' });
  const approve = !!(req.body && req.body.approve);
  const minutes = Math.min(Math.max(parseInt(req.body && req.body.minutes, 10) || 60, 15), 480);
  const note = clean(req.body && req.body.note, 200) || null;
  const p = await P.getPricing();
  const [r] = await query(`SELECT * FROM reservations WHERE id = $1`, [l.reservation_id]);
  if (approve) {
    // Hạn mới = (hạn hiện tại hoặc bây giờ, lấy mốc muộn hơn) + số phút admin chọn
    const base = Math.max(Date.now(), new Date(r.grace_until || new Date(new Date(r.start_at).getTime() + (p.noShowMinutes || 60) * 60000)).getTime());
    const until = new Date(base + minutes * 60000);
    try {
      await query(`UPDATE reservations SET grace_until = $2, status = CASE WHEN status = 'noshow' THEN 'active' ELSE status END WHERE id = $1`, [r.id, until.toISOString()]);
    } catch (e) {
      return res.status(409).json({ ok: false, error: 'Chỗ này đã có người khác đặt — không gia hạn được' });
    }
    await query(`UPDATE late_requests SET status = 'approved', extend_minutes = $2, admin_note = $3, decided_at = now() WHERE id = $1`, [l.id, minutes, note]);
    await P.notice(l.user_id, 'ok', `Đã được gia hạn giữ chỗ ${r.slot}`, `Quản trị viên đồng ý: giữ chỗ tới ${fmt(until)}.${note ? ' Ghi chú: ' + note : ''}`, 'booking');
    return res.json({ ok: true, approved: true, until });
  }
  await query(`UPDATE late_requests SET status = 'rejected', admin_note = $2, decided_at = now() WHERE id = $1`, [l.id, note]);
  await P.notice(l.user_id, 'warn', 'Báo bận không được duyệt', `Lượt giữ chỗ ${r.slot} vẫn theo hạn cũ.${note ? ' Lý do: ' + note : ''}`, 'booking');
  res.json({ ok: true, approved: false });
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
