// =====================================================================
// parking.js — Thu phí gửi xe + chỉ định chỗ đỗ + chống chiếm chỗ đã đặt.
//
// Luồng chính:
//   1. Quét thẻ VÀO  -> chọn chỗ trống (ưu tiên chỗ mình đã đặt, né chỗ người khác sắp tới giờ)
//                    -> mở cổng, OLED báo "ĐỖ Ở P1", tạo lượt gửi xe có mã thanh toán SGxxxxxx
//   2. Cảm biến chỗ đỗ đổi -> kiểm tra xe đỗ ĐÚNG chỗ được chỉ định chưa, báo về app (sai chỗ: báo động nhẹ)
//   3. Quét thẻ RA   -> tính phí theo thời gian. Chưa trả: KHÔNG mở cổng, OLED hiện số tiền + mã
//   4. Chuyển khoản (QR VietQR có sẵn số tiền + nội dung mã) -> ngân hàng báo về (webhook SePay)
//      hoặc admin bấm xác nhận -> nếu xe đang chờ ở cổng thì MỞ CỔNG luôn
// =====================================================================
const crypto = require('crypto');
const config = require('./config');
const { query } = require('./db');
const { publishOnce } = require('./mqttPublish');

const SLOTS = ['P1', 'P2'];
const SENSOR_KEY = { P1: 'slot', P2: 'slot2' };

// Bảng giá mặc định (admin sửa trong app) — VND
const DEFAULT_PRICING = {
  enabled: true,        // bật thu phí
  freeMinutes: 10,      // vào rồi ra trong 10 phút: miễn phí
  firstPrice: 10000,    // giờ đầu
  nextPrice: 5000,      // mỗi giờ tiếp theo
  dailyCap: 100000,     // tối đa mỗi 24 giờ
  graceMinutes: 15,     // trả xong có 15 phút để ra cổng
  holdMinutes: 30,      // giữ chỗ đã đặt trước giờ bắt đầu 30 phút (không xếp xe khác vào)
  adminFree: true,      // thẻ quản trị viên không tính phí
  depositOverHours: 5,  // giữ chỗ dài hơn 5 giờ phải đặt cọc (trả cọc xong mới nhận chỗ)
  depositPercent: 30,   // cọc = 30% phí ước tính của cả khoảng giữ chỗ
  depositMinutes: 30,   // có 30 phút để chuyển cọc, quá hạn tự huỷ lượt đặt
  maxDays: 7,           // giữ chỗ tối đa 7 ngày
  noShowMinutes: 60,    // quá giờ bắt đầu 60 phút chưa tới -> mất chỗ (và mất cọc), chỗ trả lại cho người khác
  wrongGraceMinutes: 5, // đỗ sai vào chỗ người khác cần: có 5 phút để chuyển
  wrongPenalty: 20000,  // quá hạn vẫn sai chỗ -> cộng phạt vào phí gửi xe
  exitCheckMinutes: 3,  // quẹt ra rồi mà sau 3 phút ô đỗ vẫn có xe -> mở lại lượt gửi (chống quẹt ra để lại xe)
  entryMinutes: 2,      // cổng mở cho xe vào: có 2 phút để đỗ vào chỗ (trong lúc đó xe sau phải đợi)
};

// Tài khoản nhận tiền mặc định: ví MoMo của chủ bãi (đọc từ mã QR VietQR của MoMo)
const DEFAULT_PAYMENT = {
  bankLabel: 'Ví MoMo',
  bin: '971025',                    // mã định danh ngân hàng/ví theo NAPAS
  accountNo: 'PSP2601418000000511',
  accountName: 'NGUYEN VIET ANH',
  refLabel: 'MOMOW2W77106277',      // trường tham chiếu có sẵn trong QR MoMo
  contentPrefix: '',                // tiền tố nội dung CK (VietinBank qua SePay bắt buộc "SEVQR")
};
// Nội dung chuyển khoản đầy đủ: "SEVQR SGAB12CD" (có tiền tố) hoặc "SGAB12CD"
const payContent = (pay, code) => (pay.contentPrefix ? `${pay.contentPrefix} ${code}` : code);

async function getSetting(key, defaults) {
  const [row] = await query('SELECT value FROM app_settings WHERE key = $1', [key]);
  return { ...defaults, ...(row ? row.value : {}) };
}
async function saveSetting(key, value) {
  await query(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [key, JSON.stringify(value)]);
}
const getPricing = () => getSetting('pricing', DEFAULT_PRICING);
const getPayment = () => getSetting('payment', DEFAULT_PAYMENT);
const autoConfirm = () => !!config.sepayApiKey;

// ---------------------------------------------------------------------
// Tính phí theo số phút gửi
// ---------------------------------------------------------------------
function feeForMinutes(minutes, p) {
  if (minutes <= p.freeMinutes) return 0;
  const block = (m) => (m <= 0 ? 0 : p.firstPrice + Math.max(0, Math.ceil(m / 60) - 1) * p.nextPrice);
  if (!(p.dailyCap > 0)) return block(minutes);
  const days = Math.floor(minutes / 1440);
  return days * p.dailyCap + Math.min(block(minutes - days * 1440), p.dailyCap);
}

const fmtVnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const ascii = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

// Phí của 1 lượt tại thời điểm `at` (mặc định bây giờ)
//   free: không tính phí (tắt thu phí / thẻ admin)
//   due : số tiền CÒN PHẢI TRẢ để được ra
function billOf(s, p, role, at = Date.now()) {
  const end = s.vacated_at ? Math.min(at, new Date(s.vacated_at).getTime()) : at;
  const minutes = Math.max(0, Math.ceil((end - new Date(s.entered_at).getTime()) / 60000));
  if (!p.enabled || (role === 'admin' && p.adminFree)) return { minutes, fee: 0, paid: s.paid_amount, due: 0, free: true };
  const fee = feeForMinutes(minutes, p) + (s.penalty || 0); // cộng tiền phạt đỗ sai chỗ (nếu có)
  // Đã trả đủ: được ra trong graceMinutes, quá giờ thì tính thêm phần chênh
  if (s.paid_at && at - new Date(s.paid_at).getTime() <= p.graceMinutes * 60000) {
    return { minutes, fee: Math.max(fee, s.paid_amount), paid: s.paid_amount, due: 0, free: false };
  }
  return { minutes, fee, paid: s.paid_amount, due: Math.max(0, fee - s.paid_amount), free: false };
}

// ---------------------------------------------------------------------
// Mã QR chuyển khoản VietQR (chuẩn EMVCo của NAPAS) — app ngân hàng nào cũng quét được,
// điền sẵn số tiền + nội dung. Không cần dịch vụ ngoài.
// ---------------------------------------------------------------------
const tlv = (id, v) => id + String(v.length).padStart(2, '0') + v;
function crc16(s) {
  let crc = 0xffff;
  for (const b of Buffer.from(s, 'utf8')) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
function vietQr(pay, amount, content) {
  const merchant = tlv('00', 'A000000727') + tlv('01', tlv('00', pay.bin) + tlv('01', pay.accountNo)) + tlv('02', 'QRIBFTTA');
  let extra = '';
  if (pay.refLabel) extra += tlv('05', pay.refLabel);
  if (content) extra += tlv('08', content);
  const s = tlv('00', '01') + tlv('01', amount ? '12' : '11') + tlv('38', merchant) + tlv('53', '704')
    + (amount ? tlv('54', String(Math.round(amount))) : '') + tlv('58', 'VN') + (extra ? tlv('62', extra) : '') + '6304';
  return s + crc16(s);
}

// Mã thanh toán: SG + 6 ký tự dễ đọc (bỏ 0/O/1/I)
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => 'SG' + Array.from({ length: 6 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
const CODE_RE = /SG[A-HJ-NP-Z2-9]{6}/;

// ---------------------------------------------------------------------
// Thông báo + lệnh xuống ESP32
// ---------------------------------------------------------------------
async function notice(userId, level, title, body, target = 'booking') {
  await query('INSERT INTO notices (user_id, level, title, body, target) VALUES ($1,$2,$3,$4,$5)',
    [userId || null, level, title.slice(0, 120), body.slice(0, 400), target]);
  // Đẩy thêm về điện thoại (app tắt vẫn nhận); lỗi gửi không làm hỏng luồng chính
  await require('./push').sendPush(userId || null, { title, body, target, level }).catch(() => {});
}
async function logEvent(type, msg, uid = null) {
  await query('INSERT INTO events (type, msg, uid) VALUES ($1, $2, $3)', [type, msg.slice(0, 300), uid]);
}
// Hiện 2 dòng chữ trên OLED ở cổng (alert = nền đảo màu + bíp). Lỗi gửi không làm hỏng luồng chính.
async function oled(l1, l2 = '', { alert = false, open = false } = {}) {
  const cmd = { notice: `${ascii(l1)}|${ascii(l2)}`.slice(0, 90) };
  if (alert) cmd.noticeAlert = true;
  if (open) cmd.door = 'OPEN';
  try { await publishOnce(config.topics.cmdControl, cmd); return true; } catch (e) { console.error('[PARKING] MQTT', e.message); return false; }
}

// Màn hình cổng hiện MÃ QR THANH TOÁN (VietQR) để quét bằng app ngân hàng ngay tại cổng.
//   payload toàn chữ HOA + số -> mã QR chế độ chữ-số, ~37x37 ô, vừa màn 128x64.
async function payScreen(pay) {
  if (!pay || !(pay.amount > 0)) return null;
  const cfg = await getPayment();
  const qr = vietQr(cfg, pay.amount, payContent(cfg, pay.code));
  return { qr: qr.replace(/"/g, ''), amt: ascii(fmtVnd(pay.amount)), code: pay.code }; // giữ nguyên từng ký tự (CRC đã tính trên chuỗi gốc)
}
async function oledPay(pay, title = 'QUET DE TRA') {
  const ps = await payScreen(pay);
  if (!ps) return false;
  try {
    await publishOnce(config.topics.cmdControl, { payQr: ps.qr, payAmt: ps.amt, payCode: ps.code, payTitle: title });
    return true;
  } catch (e) { console.error('[PARKING] MQTT', e.message); return false; }
}

async function readState() {
  const [row] = await query('SELECT state FROM device_state WHERE id = 1');
  return row ? row.state : {};
}

// ---------------------------------------------------------------------
// Chọn chỗ đỗ khi xe vào
// ---------------------------------------------------------------------
async function chooseSlot(userId, p, state, now = Date.now()) {
  const busy = await query(
    `SELECT id, slot, parked_slot, slot_status FROM parking_sessions
     WHERE status = 'parked' AND vacated_at IS NULL AND slot_status IN ('pending', 'wrong') AND slot IS NOT NULL`);
  const pendingSlots = new Set(busy.map((r) => r.slot));
  const resv = await query(
    `SELECT id, user_id, slot, start_at, end_at, status, deposit_paid, deposit_used FROM reservations
     WHERE (status = 'active' OR (status = 'pending' AND deposit_due_at > now()))
       AND end_at > now() AND start_at < now() + interval '12 hours' ORDER BY start_at`);
  const isFree = (sl) => state[SENSOR_KEY[sl]] !== true && !pendingSlots.has(sl);

  // 1. Chỗ mình đã đặt (từ holdMinutes trước giờ bắt đầu đến hết giờ)
  const mine = resv.find((r) => r.user_id === userId && r.status === 'active' && new Date(r.start_at).getTime() - p.holdMinutes * 60000 <= now);
  if (mine && isFree(mine.slot)) return { slot: mine.slot, reservation: mine, own: mine, note: `Chỗ ${mine.slot} bạn đã đặt` };
  // Chỗ mình đặt đang bị một xe ĐỖ SAI chiếm -> lấy chỗ được xếp cho xe đó (đổi chỗ), xe kia ở lại chỗ đang đỗ
  if (mine) {
    const intruder = busy.find((b) => b.slot_status === 'wrong' && b.parked_slot === mine.slot && state[SENSOR_KEY[b.slot]] !== true);
    if (intruder) return { slot: intruder.slot, reservation: null, own: mine, swapFrom: intruder, reservedConflict: true,
      note: `Chỗ ${mine.slot} bạn đặt bị xe khác đỗ nhầm — mời bạn đỗ vào ${intruder.slot}` };
  }

  // 2. Chỗ trống không bị người khác giữ; ưu tiên chỗ có lượt đặt kế tiếp xa nhất
  let best = null;
  for (const sl of SLOTS) {
    if (!isFree(sl)) continue;
    const next = resv.find((r) => r.slot === sl && r.user_id !== userId);
    const startMs = next ? new Date(next.start_at).getTime() : Infinity;
    if (next && startMs - p.holdMinutes * 60000 <= now) continue; // đang/ sắp tới giờ của người khác -> giữ chỗ cho họ
    if (!best || startMs > best.startMs) best = { slot: sl, startMs, next };
  }
  if (best) {
    const note = mine ? `Chỗ ${mine.slot} bạn đặt đang có xe — chuyển sang ${best.slot}`
      : best.next ? `Chỗ ${best.slot} có người đặt lúc ${new Date(best.startMs).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })}` : '';
    return { slot: best.slot, reservation: null, own: mine || null, note, reservedConflict: !!mine };
  }
  const anyFree = SLOTS.some(isFree);
  return { slot: null, reason: anyFree ? 'CHO TRONG DA DUOC DAT' : 'BAI DAY' };
}

// ---------------------------------------------------------------------
// ESP32 / app hỏi khi có người muốn VÀO hoặc RA (quẹt thẻ hoặc quét mã QR ở cổng)
//   Lượt gửi xe gắn với CHỦ TÀI KHOẢN: vào bằng thẻ, ra bằng QR (hoặc ngược lại) vẫn là một lượt.
//   -> { act: 'open'|'deny', l1, l2, kind: 'in'|'out', sessionId } (l1/l2: chữ không dấu cho OLED)
// ---------------------------------------------------------------------
async function handleAccess({ userId, role, name, uid = null, via = 'card' }) {
  const p = await getPricing();
  const how = via === 'qr' ? 'quét QR' : 'quẹt thẻ';
  const evUid = uid || null;

  // Lượt đang mở của chủ tài khoản (thẻ không có chủ thì theo mã thẻ)
  let [open] = userId
    ? await query(`SELECT * FROM parking_sessions WHERE user_id = $1 AND status = 'parked' AND guest = false ORDER BY id DESC LIMIT 1`, [userId])
    : await query(`SELECT * FROM parking_sessions WHERE card_uid = $1 AND status = 'parked' ORDER BY id DESC LIMIT 1`, [uid]);

  // Lượt cũ mà xe đã rời chỗ (theo đuôi xe khác ra ngoài) -> trả nốt rồi mới được vào lại
  if (open && open.vacated_at) {
    const b = billOf(open, p, role);
    if (b.due > 0) {
      await query('UPDATE parking_sessions SET exit_requested_at = now() WHERE id = $1', [open.id]);
      await notice(userId, 'danger', 'Còn nợ phí gửi xe', `Lượt trước (mã ${open.code}) còn ${fmtVnd(b.due)} chưa thanh toán. Thanh toán trong app để mở cổng.`);
      await logEvent('XE_RA', `${name} (${how}): chưa thanh toán lượt trước ${fmtVnd(b.due)} (${open.code}) - không mở cổng`, evUid);
      return { act: 'deny', kind: 'out', sessionId: open.id, l1: `CON NO ${fmtVnd(b.due)}`, l2: `CK noi dung ${open.code}`, pay: { amount: b.due, code: open.code } };
    }
    await query(`UPDATE parking_sessions SET status = 'closed', exited_at = vacated_at, fee = $2 WHERE id = $1`, [open.id, b.fee]);
    open = null;
  }

  // ----- XE RA -----
  if (open) {
    const b = billOf(open, p, role);
    const dur = `${Math.floor(b.minutes / 60)} giờ ${b.minutes % 60} phút`;
    if (b.due > 0) {
      await query('UPDATE parking_sessions SET exit_requested_at = now(), fee = $2 WHERE id = $1', [open.id, b.fee]);
      await notice(userId, 'danger', `Thanh toán ${fmtVnd(b.due)} để ra`,
        `Đã gửi ${dur}. Quét mã QR thanh toán trên màn hình cổng hoặc trong app (nội dung ${open.code}) — chuyển xong cổng tự mở.`);
      await logEvent('XE_RA', `${name} ${how} ra: chưa thanh toán ${fmtVnd(b.due)} (${open.code}) - giữ cổng đóng`, evUid);
      return { act: 'deny', kind: 'out', sessionId: open.id, l1: `PHI ${fmtVnd(b.due)}`, l2: `Quet QR - ND ${open.code}`, pay: { amount: b.due, code: open.code } };
    }
    await query(
      `UPDATE parking_sessions SET status = 'closed', exited_at = now(), fee = $2, via_out = $3,
         exit_check_until = now() + make_interval(mins => $4), exit_confirmed = false WHERE id = $1`, [open.id, b.fee, via, p.exitCheckMinutes || 3]);
    await logEvent('XE_RA', `${name} ${how} ra khỏi bãi (${open.slot || '-'}) · ${dur} · ${b.free ? 'miễn phí' : 'đã thanh toán ' + fmtVnd(b.paid)}`, evUid);
    const xm = p.exitCheckMinutes || 3;
    await notice(userId, 'ok', `Cổng đã mở — bạn có ${xm} phút để đưa xe ra`,
      `Lượt ${open.code}: ${dur} · ${b.free ? 'miễn phí' : fmtVnd(b.paid)}. Sau ${xm} phút mà xe vẫn còn trong chỗ, lượt gửi được mở lại và tính phí tiếp.`);
    return { act: 'open', kind: 'out', sessionId: open.id, minutes: xm, l1: 'TAM BIET', l2: `Moi ra trong ${xm} phut` };
  }

  // ----- XE VÀO -----
  if (userId) {
    const [debt] = await query(
      `SELECT code, fee - paid_amount AS due FROM parking_sessions WHERE user_id = $1 AND status = 'debt' ORDER BY id DESC LIMIT 1`, [userId]);
    if (debt && debt.due > 0) {
      await notice(userId, 'danger', 'Còn nợ phí gửi xe', `Bạn còn nợ ${fmtVnd(debt.due)} (mã ${debt.code}). Thanh toán trong app để được vào bãi.`);
      return { act: 'deny', kind: 'in', l1: `CON NO ${fmtVnd(debt.due)}`, l2: `CK noi dung ${debt.code}`, pay: { amount: debt.due, code: debt.code } };
    }
  }
  const [ahead] = await query(
    `SELECT id FROM parking_sessions WHERE status = 'parked' AND slot_status = 'pending' AND vacated_at IS NULL
       AND entered_at > now() - make_interval(mins => $2) AND user_id IS DISTINCT FROM $1 LIMIT 1`, [userId, p.entryMinutes || 2]);
  if (ahead) {
    await logEvent('XE_VAO', `${name} (${how}) phải đợi: xe trước chưa vào chỗ`, evUid);
    return { act: 'deny', kind: 'in', l1: 'VUI LONG DOI', l2: 'Xe truoc chua vao cho - thu lai sau it giay' };
  }
  const state = await readState();
  const pick = await chooseSlot(userId, p, state);
  if (!pick.slot) {
    await notice(userId, 'warn', 'Chưa vào được bãi', pick.reason === 'BAI DAY' ? 'Bãi đang đầy, vui lòng quay lại sau.' : 'Chỗ còn trống đã có người đặt trước. Hãy đặt chỗ trong app.');
    await logEvent('XE_VAO', `${name} (${how}) không vào được: ${pick.reason}`, evUid);
    return { act: 'deny', kind: 'in', l1: pick.reason, l2: 'Dat cho truoc tren app' };
  }
  // Tiền cọc của lượt đặt chỗ được trừ vào phí gửi xe (chỉ dùng 1 lần)
  let credit = 0;
  if (pick.own && pick.own.deposit_paid > 0 && !pick.own.deposit_used) {
    const used = await query(`UPDATE reservations SET deposit_used = true WHERE id = $1 AND deposit_used = false RETURNING deposit_paid`, [pick.own.id]);
    if (used.length) credit = used[0].deposit_paid;
  }
  let code = newCode();
  let sessionId = null;
  for (let i = 0; i < 3 && !sessionId; i++) {
    const rows = await query(
      `INSERT INTO parking_sessions (code, card_uid, user_id, slot, reservation_id, via_in, paid_amount, note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (code) DO NOTHING RETURNING id`,
      [code, uid, userId, pick.slot, pick.own ? pick.own.id : null, via, credit, credit ? `Trừ cọc ${fmtVnd(credit)}` : null]);
    if (rows.length) sessionId = rows[0].id; else code = newCode();
  }
  if (pick.swapFrom) {
    // Xe đỗ nhầm vào chỗ của người đặt: ghi nhận xe đó ở chỗ đang đỗ + phạt ngay (đã làm người khác mất chỗ)
    const pp = p.wrongPenalty || 0;
    const [sw] = await query(
      `UPDATE parking_sessions SET slot = parked_slot, slot_status = 'ok', wrong_since = NULL,
         penalty = CASE WHEN penalty = 0 THEN $2 ELSE penalty END, paid_at = NULL WHERE id = $1 RETURNING user_id, code, slot`, [pick.swapFrom.id, pp]);
    if (sw) {
      await notice(sw.user_id, 'danger', `Phạt ${fmtVnd(pp)}: đỗ vào chỗ người khác đã đặt`, `Lượt ${sw.code} đỗ ở ${sw.slot} (chỗ đã được đặt trước) — chủ lượt đặt đã phải đổi chỗ. Tiền phạt cộng vào phí khi ra.`);
      await notice(null, 'warn', 'Đổi chỗ do xe đỗ nhầm', `${name} (chủ lượt đặt) được xếp sang ${pick.slot}; xe lượt ${sw.code} bị phạt ${fmtVnd(pp)}.`);
    }
  }
  if (credit) await notice(userId, 'ok', `Đã trừ tiền cọc ${fmtVnd(credit)}`, `Tiền cọc lượt giữ chỗ được tính vào phí gửi xe lần này (mã ${code}).`);
  await logEvent('XE_VAO', `${name} ${how} vào bãi · chỉ định chỗ ${pick.slot}${pick.note ? ' (' + pick.note + ')' : ''}`, evUid);
  const em = p.entryMinutes || 2;
  await notice(userId, pick.reservedConflict ? 'warn' : 'info', `Cổng đã mở — bạn có ${em} phút để đỗ vào chỗ ${pick.slot}`,
    `${pick.note ? pick.note + '. ' : ''}Bắt đầu tính giờ (mã ${code}): ${feeSummary(p)}. Đỗ sai chỗ quá ${p.wrongGraceMinutes} phút bị phạt ${fmtVnd(p.wrongPenalty)}.`);
  if (pick.reservedConflict) await notice(null, 'warn', 'Chỗ đã đặt bị chiếm', `${name} đặt chỗ nhưng chỗ đang có xe khác — đã chuyển sang ${pick.slot}.`);
  return { act: 'open', kind: 'in', sessionId, slot: pick.slot, minutes: em, l1: `MOI DO VAO ${pick.slot}`, l2: `Co ${em} phut de vao cho` };
}

// Quẹt thẻ RFID (ESP32 gọi /ingest/scan)
async function handleScan(uid) {
  const [card] = await query(
    `SELECT c.uid, c.label, c.locked, u.id AS user_id, u.role, u.username, u.full_name, u.status AS user_status
     FROM cards c LEFT JOIN users u ON u.id = c.owner_id WHERE c.uid = $1 AND c.status = 'active'`, [uid]);
  if (!card) return { act: 'open', l1: 'XIN CHAO', l2: 'Moi vao' }; // thẻ chỉ có trong firmware -> giữ cách cũ
  const name = card.full_name || card.username || card.label || uid;
  if (card.locked || (card.user_id && card.user_status !== 'active')) {
    await logEvent('CANH_BAO', `Thẻ ${card.label || uid} của ${name} đang bị KHOÁ - không mở cổng`, uid);
    await notice(card.user_id, 'danger', 'Thẻ bị khoá vừa được quẹt',
      `Có người vừa quẹt thẻ ${card.label || uid} (đang khoá) ở cổng. Nếu là bạn, mở khoá thẻ hoặc quét mã QR ở cổng.`, 'cards');
    return { act: 'deny', l1: 'THE DANG BI KHOA', l2: 'Dung ma QR tren app' };
  }
  return handleAccess({ userId: card.user_id, role: card.role, name, uid, via: 'card' });
}

// ---------------------------------------------------------------------
// MÃ QR Ở CỔNG (thay thẻ khi quên thẻ)
//   OLED hiện QR + 6 số, đổi mỗi 30 giây = TOTP (RFC 6238, HMAC-SHA1) với khoá bí mật DEVICE_KEY.
//   Chỉ ai đứng trước cổng mới thấy mã đúng -> không mở cổng từ xa được.
// ---------------------------------------------------------------------
const GATE_STEP = 30;
function gateCode(counter, key = config.deviceKey) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', Buffer.from(key, 'utf8')).update(buf).digest();
  const o = h[h.length - 1] & 0x0f;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1000000).padStart(6, '0');
}
// Chấp nhận mã của 30 giây hiện tại, 2 khung trước và 1 khung sau (lệch giờ / người dùng gõ chậm)
function checkGateCode(code, now = Date.now()) {
  if (!config.deviceKey || !/^\d{6}$/.test(String(code))) return false;
  const c = Math.floor(now / 1000 / GATE_STEP);
  return [0, -1, -2, 1].some((d) => gateCode(c + d) === String(code));
}

// ---------------------------------------------------------------------
// Ghi nhận tiền (webhook ngân hàng hoặc admin xác nhận)
// ---------------------------------------------------------------------
async function applyPayment(session, amount, method, ref, by = null, content = null) {
  const ins = await query(
    `INSERT INTO payments (session_id, amount, method, ref, content, created_by) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (ref) DO NOTHING RETURNING id`, [session.id, amount, method, ref, content, by]);
  if (!ins.length) return { duplicate: true };

  const p = await getPricing();
  const [u] = session.user_id ? await query('SELECT role, full_name, username FROM users WHERE id = $1', [session.user_id]) : [{}];
  const paid = session.paid_amount + amount;
  // Cho phép lệch 5 phút (đang quét QR thì sang giờ mới) -> vẫn tính là đủ
  const need = billOf({ ...session, paid_amount: 0, paid_at: null }, p, u?.role, Date.now() - 5 * 60000).fee;
  const enough = paid >= need;
  await query(
    `UPDATE parking_sessions SET paid_amount = $2, paid_at = CASE WHEN $3 THEN now() ELSE paid_at END,
       status = CASE WHEN $3 AND status = 'debt' THEN 'closed' ELSE status END WHERE id = $1`, [session.id, paid, enough]);
  const who = u?.full_name || u?.username || 'Khách';
  await notice(null, 'ok', `Nhận ${fmtVnd(amount)} · ${session.code}`, `${who} — ${method === 'sepay' ? 'ngân hàng báo có tự động' : 'xác nhận bởi ' + (by || 'admin')}.`, 'booking');

  if (!enough) {
    await notice(session.user_id, 'warn', 'Chưa đủ tiền', `Đã nhận ${fmtVnd(amount)}, còn thiếu ${fmtVnd(need - paid)} cho lượt ${session.code}.`);
    // Xe đang đợi ở cổng -> màn hình cổng hiện mã QR cho phần còn thiếu
    if (session.exit_requested_at && Date.now() - new Date(session.exit_requested_at).getTime() < 10 * 60000) {
      oledPay({ amount: need - paid, code: session.code }, 'CON THIEU').catch(() => {});
    }
    return { paid: false, remaining: need - paid };
  }
  // Xe đang đợi ở cổng (quét thẻ ra trong 10 phút qua) -> mở cổng luôn
  const waiting = session.status === 'parked' && !session.vacated_at && session.exit_requested_at
    && Date.now() - new Date(session.exit_requested_at).getTime() < 10 * 60000;
  if (waiting) {
    const xm = p.exitCheckMinutes || 3;
    const ok = await oled('THANH CONG', `Moi ra trong ${xm} phut`, { open: true });
    if (ok) {
      await query(
        `UPDATE parking_sessions SET status = 'closed', exited_at = now(), fee = $2,
           exit_check_until = now() + make_interval(mins => $3), exit_confirmed = false WHERE id = $1`, [session.id, paid, xm]);
      await logEvent('XE_RA', `${who} đã thanh toán ${fmtVnd(paid)} (${session.code}) · cổng tự mở`, session.card_uid);
      await notice(session.user_id, 'ok', `Thanh toán thành công — bạn có ${xm} phút để ra`,
        `Đã nhận ${fmtVnd(amount)} cho lượt ${session.code}, cổng đã mở. Sau ${xm} phút mà xe vẫn trong chỗ, lượt gửi được mở lại và tính phí tiếp.`);
      return { paid: true, opened: true };
    }
  }
  await notice(session.user_id, 'ok', 'Đã nhận thanh toán', `Đã nhận ${fmtVnd(amount)} cho lượt ${session.code}. Quét thẻ ở cổng trong ${p.graceMinutes} phút để ra.`);
  return { paid: true, opened: false };
}

// ---------------------------------------------------------------------
// HOÀN TIỀN CỌC: tạo yêu cầu cho admin chuyển trả (mỗi lượt giữ chỗ hoàn tối đa 1 lần)
//   Người dùng chưa lưu tài khoản nhận hoàn -> nhắc nhập trong trang Bãi đỗ & đặt chỗ
// ---------------------------------------------------------------------
async function createRefund(r, amount, reason) {
  if (!(amount > 0)) return null;
  const rows = await query(
    `INSERT INTO refunds (reservation_id, user_id, amount, reason, code) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (reservation_id) WHERE reservation_id IS NOT NULL DO NOTHING RETURNING id`,
    [r.id, r.user_id, amount, reason, r.deposit_code || ('R' + r.id)]);
  if (!rows.length) return null;
  const [u] = await query('SELECT refund_account, full_name, username FROM users WHERE id = $1', [r.user_id]);
  await notice(r.user_id, 'info', `Sẽ hoàn ${fmtVnd(amount)} tiền cọc`,
    u && u.refund_account ? `${reason}. Quản trị viên sẽ chuyển trả vào tài khoản bạn đã lưu.`
      : `${reason}. Hãy nhập tài khoản nhận hoàn cọc ở trang Bãi đỗ & đặt chỗ để được chuyển trả.`, 'booking');
  await notice(null, 'warn', `Cần hoàn cọc ${fmtVnd(amount)} · ${r.deposit_code || ''}`,
    `${(u && (u.full_name || u.username)) || 'Người dùng'} — ${reason}. Vào Xử lý yêu cầu → Hoàn cọc để chuyển trả.`, 'requests');
  return rows[0].id;
}

// ---------------------------------------------------------------------
// Ghi nhận TIỀN CỌC của lượt giữ chỗ dài (webhook ngân hàng hoặc admin)
// ---------------------------------------------------------------------
async function applyDeposit(r, amount, method, ref, by = null, content = null) {
  const ins = await query(
    `INSERT INTO payments (reservation_id, amount, method, ref, content, created_by) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (ref) DO NOTHING RETURNING id`, [r.id, amount, method, ref, content, by]);
  if (!ins.length) return { duplicate: true };
  const paid = r.deposit_paid + amount;
  const enough = paid >= r.deposit_amount;
  let status = r.status;
  if (enough && r.status === 'pending') status = 'active';
  if (enough && r.status === 'expired') {
    // Cọc tới sau khi đã quá hạn: còn trống thì giữ chỗ lại, đã có người khác đặt thì báo admin hoàn tiền
    const clash = await query(
      `SELECT 1 FROM reservations WHERE id <> $1 AND slot = $2 AND start_at < $4 AND end_at > $3
         AND (status = 'active' OR (status = 'pending' AND deposit_due_at > now())) LIMIT 1`, [r.id, r.slot, r.start_at, r.end_at]);
    status = clash.length ? 'expired' : 'active';
  }
  try {
    await query(`UPDATE reservations SET deposit_paid = $2, status = $3, deposit_paid_at = CASE WHEN $4 THEN now() ELSE deposit_paid_at END WHERE id = $1`,
      [r.id, paid, status, enough]);
  } catch (e) { // ràng buộc chống trùng giờ chặn việc giữ lại chỗ
    status = 'expired';
    await query(`UPDATE reservations SET deposit_paid = $2 WHERE id = $1`, [r.id, paid]);
  }
  const t = new Date(r.start_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  await notice(null, 'ok', `Nhận cọc ${fmtVnd(amount)} · ${r.deposit_code}`, `Lượt giữ chỗ ${r.slot} lúc ${t} — ${method === 'sepay' ? 'ngân hàng báo có tự động' : 'xác nhận bởi ' + (by || 'admin')}.`, 'booking');
  if (status === 'active' && enough) {
    await notice(r.user_id, 'ok', `Đã nhận cọc — giữ chỗ ${r.slot} thành công`, `Chỗ ${r.slot} được giữ cho bạn từ ${t}. Tiền cọc ${fmtVnd(paid)} sẽ trừ vào phí khi xe tới.`, 'booking');
  } else if (!enough) {
    await notice(r.user_id, 'warn', 'Tiền cọc chưa đủ', `Đã nhận ${fmtVnd(paid)}/${fmtVnd(r.deposit_amount)} cho lượt ${r.deposit_code}.`, 'booking');
  } else {
    await notice(r.user_id, 'danger', 'Lượt giữ chỗ đã hết hạn', `Tiền cọc tới sau khi lượt đặt đã huỷ và chỗ đã có người khác giữ.`, 'booking');
    await createRefund({ ...r, deposit_paid: paid }, paid, 'Cọc tới sau khi lượt đặt đã hết hạn, chỗ đã có người khác giữ');
  }
  return { status, paid, enough };
}

// ---------------------------------------------------------------------
// Cảm biến chỗ đỗ đổi trạng thái -> kiểm tra đỗ đúng chỗ / chiếm chỗ đã đặt
// (gọi từ /ingest/state với trạng thái cũ và mới)
// ---------------------------------------------------------------------
async function checkSlots(prev, next) {
  if (!prev || !next) return;
  const changed = SLOTS.filter((sl) => typeof prev[SENSOR_KEY[sl]] === 'boolean' && typeof next[SENSOR_KEY[sl]] === 'boolean'
    && prev[SENSOR_KEY[sl]] !== next[SENSOR_KEY[sl]]);
  if (!changed.length) return;

  for (const sl of changed) {
    const occupied = next[SENSOR_KEY[sl]];
    if (!occupied) {
      // Xe rời chỗ -> ghi mốc để tính phí tới đây. Xe đang đỗ SAI chỗ thì coi là đang chuyển chỗ.
      await query(`UPDATE parking_sessions SET parked_slot = NULL WHERE status = 'parked' AND parked_slot = $1 AND slot_status = 'wrong'`, [sl]);
      await query(`UPDATE parking_sessions SET vacated_at = now() WHERE status = 'parked' AND parked_slot = $1 AND slot_status = 'ok' AND vacated_at IS NULL`, [sl]);
      await query(`UPDATE parking_sessions SET exit_confirmed = true WHERE status = 'closed' AND parked_slot = $1 AND exit_confirmed = false AND exit_check_until IS NOT NULL`, [sl]);
      continue;
    }
    // Cảm biến chập chờn: xe vừa "rời" < 3 phút lại có xe -> coi như chưa rời
    const back = await query(
      `UPDATE parking_sessions SET vacated_at = NULL WHERE status = 'parked' AND parked_slot = $1 AND vacated_at > now() - interval '3 minutes' RETURNING id`, [sl]);
    if (back.length) continue;

    const sessions = await query(
      `SELECT s.*, u.full_name, u.username FROM parking_sessions s LEFT JOIN users u ON u.id = s.user_id
       WHERE s.status = 'parked' AND s.vacated_at IS NULL AND (s.slot_status = 'pending' OR s.slot_status = 'wrong')
         AND s.entered_at > now() - interval '12 hours' ORDER BY s.entered_at`);
    const who = (s) => s.full_name || s.username || 'Khách';
    const right = sessions.find((s) => s.slot === sl);
    if (right) {
      const fixed = right.slot_status === 'wrong';
      await query(`UPDATE parking_sessions SET slot_status = 'ok', parked_slot = $2, wrong_since = NULL WHERE id = $1`, [right.id, sl]);
      await notice(right.user_id, 'ok', fixed ? `Đã chuyển đúng chỗ ${sl}` : `Đã đỗ đúng chỗ ${sl}`, `Xe của bạn đã vào đúng chỗ ${sl}. Cảm ơn bạn!`);
      await logEvent('BAI_XE', `${who(right)} đỗ đúng chỗ ${sl}`, right.card_uid);
      if (fixed) await oled(`DUNG CHO ${sl}`, 'Cam on ban!');
      continue;
    }
    const wrong = sessions.find((s) => s.slot_status === 'pending');
    if (wrong) {
      // Chỗ xe vừa đỗ có ai cần không? (người khác đã đặt trong 3 giờ tới / đang giữ chỗ)
      const [resv] = await query(
        `SELECT u.full_name, u.username, r.start_at FROM reservations r JOIN users u ON u.id = r.user_id
         WHERE r.slot = $1 AND (r.status = 'active' OR (r.status = 'pending' AND r.deposit_due_at > now()))
           AND r.end_at > now() AND r.start_at < now() + interval '3 hours' AND r.user_id <> $2
         ORDER BY r.start_at LIMIT 1`, [sl, wrong.user_id || 0]);
      const p = await getPricing();
      const why = resv ? ` — chỗ này đã có người đặt lúc ${new Date(resv.start_at).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })}` : '';
      await query(`UPDATE parking_sessions SET slot_status = 'wrong', parked_slot = $2, wrong_since = now(), wrong_reminded = false WHERE id = $1`, [wrong.id, sl]);
      const fine = p.enabled && p.wrongPenalty ? ` Sau ${p.wrongGraceMinutes} phút chưa chuyển sẽ bị phạt ${fmtVnd(p.wrongPenalty)}.` : '';
      await notice(wrong.user_id, 'danger', `Đỗ sai chỗ! Chuyển sang ${wrong.slot} ngay`, `Xe của bạn đang ở ${sl}${why}. Chỗ được chỉ định cho bạn là ${wrong.slot}.${fine}`);
      await notice(null, 'warn', `Xe đỗ sai chỗ ${sl}`, `${who(wrong)} được xếp ${wrong.slot} nhưng đỗ vào ${sl}${why}.`);
      await logEvent('BAI_XE', `${who(wrong)} đỗ SAI chỗ: ở ${sl}, được xếp ${wrong.slot}`, wrong.card_uid);
      await oled('DO SAI CHO!', `Chuyen sang ${wrong.slot} trong ${p.wrongGraceMinutes || 5} phut`, { alert: true });
      continue;
    }
    // Có xe nhưng không có lượt gửi nào (cổng mở bằng app / xe theo đuôi)
    await notice(null, 'warn', `Xe không quét thẻ ở ${sl}`, `Cảm biến thấy xe đỗ vào ${sl} nhưng không có lượt quét thẻ vào tương ứng.`);
    await logEvent('BAI_XE', `Xe đỗ vào ${sl} không có lượt quét thẻ`);
    // Chỗ này đang có người đặt -> báo cho họ (1 lần)
    const [r] = await query(
      `UPDATE reservations SET conflict_notified = true WHERE id = (
         SELECT id FROM reservations WHERE slot = $1 AND status = 'active' AND conflict_notified = false
           AND start_at < now() + interval '30 minutes' AND end_at > now() ORDER BY start_at LIMIT 1)
       RETURNING user_id`, [sl]);
    if (r) await notice(r.user_id, 'warn', `Chỗ ${sl} bạn đặt đang có xe`, 'Quản trị viên đã được báo. Khi tới, hệ thống sẽ xếp bạn sang chỗ trống khác nếu có.');
  }
}

// Xe vẫn đỗ sai chỗ quá hạn -> cộng tiền phạt (1 lần), báo app + còi OLED.
// Gọi mỗi lần ESP32 gửi trạng thái lên (khoảng 30 giây một lần).
async function enforceWrongSlots(state) {
  const p = await getPricing();
  // --- CẢNH BÁO TRỘM: xe rời chỗ đỗ > 3 phút (không quay lại) mà lượt gửi còn nợ phí -> nghi ra không trả tiền ---
  const gone = await query(
    `SELECT s.*, u.full_name, u.username, u.role FROM parking_sessions s LEFT JOIN users u ON u.id = s.user_id
     WHERE s.status = 'parked' AND s.theft_at IS NULL AND s.vacated_at IS NOT NULL
       AND s.vacated_at < now() - interval '3 minutes' AND s.vacated_at > now() - interval '2 hours'
       AND (u.username IS NULL OR u.username NOT LIKE 'tc\\_%')`); // tài khoản kiểm thử tự động không bật cảnh báo thật
  for (const s of gone) {
    const b = billOf(s, p, s.role);
    if (!(b.due > 0)) continue;
    const marked = await query(`UPDATE parking_sessions SET theft_at = now(), theft_due = $2 WHERE id = $1 AND theft_at IS NULL RETURNING id`, [s.id, b.due]);
    if (!marked.length) continue;
    const who = s.guest ? `Khách của ${s.full_name || s.username}` : (s.full_name || s.username || 'Thẻ ' + (s.card_uid || '?'));
    await logEvent('BAO_DONG', `CẢNH BÁO TRỘM: ${who} rời chỗ ${s.parked_slot || s.slot} khi chưa thanh toán ${fmtVnd(b.due)} (lượt ${s.code})`, s.card_uid);
    await notice(null, 'danger', `Cảnh báo trộm: xe chưa thanh toán rời bãi`,
      `${who} · lượt ${s.code} · chỗ ${s.parked_slot || s.slot} · còn nợ ${fmtVnd(b.due)}. Kiểm tra camera / cổng.`, 'parking');
    await notice(s.user_id, 'danger', `Xe rời bãi khi chưa thanh toán ${fmtVnd(b.due)}`,
      `Lượt ${s.code} chưa trả phí. Thanh toán ngay trong app (nội dung ${s.code}) để tránh bị ghi nợ và chặn lần vào sau.`, 'parking');
    oled('CANH BAO', 'Xe chua thanh toan roi bai', { alert: true }).catch(() => {});
  }
  // --- Quẹt ra rồi mà xe vẫn nằm ở ô đỗ sau exitCheckMinutes -> mở lại lượt gửi, phí tính tiếp từ giờ vào ---
  if (state) {
    const due = await query(
      `SELECT id, user_id, code, parked_slot, card_uid, guest FROM parking_sessions
       WHERE status = 'closed' AND exit_confirmed = false AND exit_check_until IS NOT NULL AND exit_check_until < now()
         AND exit_check_until > now() - interval '1 hour' AND parked_slot IS NOT NULL`);
    for (const s of due) {
      if (state[SENSOR_KEY[s.parked_slot]] === true) {
        await query(`UPDATE parking_sessions SET status = 'parked', exited_at = NULL, exit_check_until = NULL, paid_at = NULL,
          note = 'Quẹt ra nhưng xe chưa rời bãi - mở lại lượt' WHERE id = $1`, [s.id]);
        await notice(s.user_id, 'danger', 'Xe chưa rời bãi — lượt gửi tiếp tục tính phí',
          `Bạn đã quẹt ra (lượt ${s.code}) nhưng xe vẫn đỗ ở ${s.parked_slot}. Lượt gửi được mở lại, phí tính từ giờ vào ban đầu.`);
        await notice(null, 'warn', `Quẹt ra nhưng xe vẫn ở ${s.parked_slot}`, `Lượt ${s.code} đã được mở lại để tính phí tiếp.`);
        await logEvent('XE_RA', `Lượt ${s.code}: quẹt ra nhưng xe vẫn ở ${s.parked_slot} - mở lại lượt gửi`, s.card_uid);
        await oled('XE CHUA ROI BAI', `Luot ${s.code} tiep tuc tinh phi`, { alert: true });
      } else {
        await query(`UPDATE parking_sessions SET exit_confirmed = true WHERE id = $1`, [s.id]);
      }
    }
  }
  if (!p.enabled || !p.wrongPenalty) return;
  // --- Nhắc lần 2 khi đã qua nửa thời gian cho phép mà vẫn đỗ sai chỗ ---
  const remind = await query(
    `UPDATE parking_sessions SET wrong_reminded = true
     WHERE status = 'parked' AND slot_status = 'wrong' AND penalty = 0 AND wrong_reminded = false AND vacated_at IS NULL
       AND wrong_since < now() - make_interval(secs => $1)
     RETURNING user_id, code, slot, parked_slot`, [Math.round(p.wrongGraceMinutes * 30)]);
  for (const r of remind) {
    const left = Math.max(1, Math.ceil(p.wrongGraceMinutes / 2));
    await notice(r.user_id, 'danger', `Nhắc lần 2: chuyển xe sang ${r.slot}`, `Xe lượt ${r.code} vẫn ở ${r.parked_slot || '?'}. Còn khoảng ${left} phút trước khi bị phạt ${fmtVnd(p.wrongPenalty)}.`);
    await oled('DO SAI CHO!', `Con ${left} phut truoc khi bi phat`, { alert: true });
  }
  const rows = await query(
    `UPDATE parking_sessions SET penalty = $1, paid_at = NULL
     WHERE status = 'parked' AND slot_status = 'wrong' AND penalty = 0 AND vacated_at IS NULL
       AND wrong_since < now() - make_interval(mins => $2)
     RETURNING id, user_id, code, slot, parked_slot, card_uid`, [p.wrongPenalty, p.wrongGraceMinutes]);
  for (const r of rows) {
    await notice(r.user_id, 'danger', `Phạt ${fmtVnd(p.wrongPenalty)}: đỗ sai chỗ`, `Lượt ${r.code} vẫn đỗ ở ${r.parked_slot || '?'} (chỗ của người khác) sau ${p.wrongGraceMinutes} phút. Tiền phạt cộng vào phí — phải thanh toán mới ra được.`);
    await notice(null, 'warn', `Đã phạt đỗ sai chỗ · ${r.code}`, `Xe lượt ${r.code} không chuyển về ${r.slot}, cộng phạt ${fmtVnd(p.wrongPenalty)}.`);
    await logEvent('BAI_XE', `Phạt ${fmtVnd(p.wrongPenalty)} lượt ${r.code}: đỗ sai chỗ quá ${p.wrongGraceMinutes} phút`, r.card_uid);
    await oled('PHAT DO SAI CHO', `Cong ${fmtVnd(p.wrongPenalty)} vao phi gui xe`, { alert: true });
  }
}

// Tóm tắt bảng giá để ghi vào thông báo
function feeSummary(p) {
  if (!p.enabled) return 'đang miễn phí';
  return `${p.freeMinutes} phút đầu miễn phí, giờ đầu ${fmtVnd(p.firstPrice)}, mỗi giờ sau ${fmtVnd(p.nextPrice)}${p.dailyCap ? `, tối đa ${fmtVnd(p.dailyCap)}/ngày` : ''}`;
}

// ---------------------------------------------------------------------
// NGƯỜI DÙNG MỞ CỔNG TỪ APP (cho người quen / khách)
//   - Chưa có khách trong bãi -> tạo lượt gửi "khách" tính phí vào tài khoản người mở, chỉ định chỗ đỗ
//   - Đang có khách trong bãi -> coi là mở cho khách ra: còn phí thì KHÔNG mở, trả xong mới mở
//   Xe của chính chủ vẫn ra vào bằng thẻ hoặc mã QR ở cổng.
// ---------------------------------------------------------------------
async function handleAppDoor(user, name) {
  const p = await getPricing();
  const [g] = await query(
    `SELECT * FROM parking_sessions WHERE user_id = $1 AND guest = true AND status = 'parked' ORDER BY id DESC LIMIT 1`, [user.id]);
  if (g) {
    const b = billOf(g, p, user.role);
    if (b.due > 0) {
      await query('UPDATE parking_sessions SET exit_requested_at = now(), fee = $2 WHERE id = $1', [g.id, b.fee]);
      return { ok: false, status: 402, error: `Khách của bạn cần thanh toán ${fmtVnd(b.due)} (mã ${g.code}) trước khi mở cổng — thanh toán trong trang Gửi xe & thanh toán` };
    }
    await query(
      `UPDATE parking_sessions SET status = 'closed', exited_at = now(), fee = $2, via_out = 'app',
         exit_check_until = now() + make_interval(mins => $3), exit_confirmed = false WHERE id = $1`, [g.id, b.fee, p.exitCheckMinutes || 3]);
    await logEvent('XE_RA', `${name} mở cổng từ app cho khách ra (lượt ${g.code}) · ${b.free ? 'miễn phí' : 'đã thanh toán ' + fmtVnd(b.paid)}`);
    await notice(user.id, 'ok', `Cổng đã mở cho khách ra — có ${p.exitCheckMinutes || 3} phút`, `Lượt khách ${g.code} đã kết thúc. Khách có ${p.exitCheckMinutes || 3} phút để đưa xe ra khỏi chỗ.`);
    return { ok: true, kind: 'out', l1: 'TAM BIET', l2: 'Khach cua ' + ascii(name) };
  }
  // Khách vào
  const [ahead] = await query(
    `SELECT id FROM parking_sessions WHERE status = 'parked' AND slot_status = 'pending' AND vacated_at IS NULL AND entered_at > now() - make_interval(mins => $1) LIMIT 1`, [p.entryMinutes || 2]);
  if (ahead) return { ok: false, status: 409, error: 'Đang có xe khác vừa vào chưa đỗ — đợi ít giây rồi mở lại' };
  const pick = await chooseSlot(null, p, await readState());
  if (!pick.slot) return { ok: false, status: 409, error: pick.reason === 'BAI DAY' ? 'Bãi đang đầy, không mở cổng cho khách được' : 'Chỗ còn trống đã có người đặt trước' };
  let code = newCode();
  for (let i = 0; i < 3; i++) {
    const rows = await query(
      `INSERT INTO parking_sessions (code, user_id, slot, via_in, guest, note) VALUES ($1,$2,$3,'app',true,$4) ON CONFLICT (code) DO NOTHING RETURNING id`,
      [code, user.id, pick.slot, 'Khách của ' + name]);
    if (rows.length) break;
    code = newCode();
  }
  await logEvent('XE_VAO', `${name} mở cổng từ app cho KHÁCH vào · chỉ định ${pick.slot} (lượt ${code})`);
  await notice(user.id, 'warn', `Cổng đã mở cho khách — có ${p.entryMinutes || 2} phút để vào chỗ ${pick.slot}`,
    `Lượt gửi xe của khách (mã ${code}) tính phí vào tài khoản của bạn: ${feeSummary(p)}. Khi khách ra, bấm mở cổng lại trong app.`);
  await notice(null, 'info', `Khách của ${name} vào bãi`, `Mở cổng từ app, lượt ${code}, chỗ ${pick.slot}.`);
  return { ok: true, kind: 'in', slot: pick.slot, code, l1: `MOI KHACH VAO ${pick.slot}`, l2: 'Khach cua ' + ascii(name) };
}

module.exports = {
  enforceWrongSlots, handleAppDoor, feeSummary, payScreen, oledPay, createRefund,
  SLOTS, DEFAULT_PRICING, DEFAULT_PAYMENT, CODE_RE, newCode, applyDeposit, payContent,
  getPricing, getPayment, saveSetting, autoConfirm,
  feeForMinutes, billOf, vietQr, crc16, fmtVnd, ascii,
  handleScan, handleAccess, applyPayment, checkSlots, notice, oled, gateCode, checkGateCode, readState,
};
