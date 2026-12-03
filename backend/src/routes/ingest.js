// /api/v1/ingest — ESP32 gửi dữ liệu lên để LƯU LỊCH SỬ (HTTPS).
// Xác thực bằng header  X-Device-Key: <DEVICE_KEY>  (không dùng tài khoản người dùng).
//   POST /api/v1/ingest/state  <JSON trạng thái>   — 30 giây/lần và ngay khi trạng thái quan trọng đổi
//   POST /api/v1/ingest/event  {"type","msg"}        — quét thẻ, báo động... gửi ngay
//   POST /api/v1/ingest/scan   {"uid"}               — quét thẻ: hỏi được mở cổng không (thu phí, chỉ định chỗ)
const express = require('express');
const crypto = require('crypto');
const config = require('../config');
const { query } = require('../db');
const { parseState } = require('../validate');
const parking = require('../parking');

const router = express.Router();

// So sánh khoá an toàn (không lộ thông tin qua thời gian so sánh)
function keyOk(given) {
  if (!config.deviceKey || typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(config.deviceKey);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.use((req, res, next) => {
  if (!keyOk(req.get('X-Device-Key'))) return res.status(401).json({ ok: false, error: 'Sai hoặc thiếu X-Device-Key' });
  next();
});

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const bool = (v) => (typeof v === 'boolean' ? v : null);

router.post('/state', async (req, res) => {
  let s;
  try {
    s = parseState(JSON.stringify(req.body));
  } catch (e) {
    return res.status(400).json({ ok: false, error: 'Trạng thái không hợp lệ: ' + e.message });
  }
  const [old] = await query('SELECT state FROM device_state WHERE id = 1');
  await query(
    `INSERT INTO device_state (id, state, updated_at) VALUES (1, $1, now())
     ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
    [JSON.stringify(s)]
  );
  await query(
    `INSERT INTO telemetry (temp, hum, fan, mode, armed, alarm, ring_on, motion, door, slot, slot2, dark) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [num(s.temp), num(s.hum), bool(s.fan), String(s.mode), bool(s.armed), bool(s.alarm), bool(s.ringOn), bool(s.motion),
     typeof s.door === 'string' ? s.door.slice(0, 10) : null, bool(s.slot), bool(s.slot2), bool(s.dark)]
  );
  // Chỗ đỗ đổi trạng thái -> kiểm tra xe đỗ đúng chỗ được chỉ định (lỗi ở đây không làm hỏng việc lưu trạng thái)
  try { await parking.checkSlots(old && old.state, s); } catch (e) { console.error('[PARKING] checkSlots', e); }
  try { await parking.enforceWrongSlots(s); } catch (e) { console.error('[PARKING] enforceWrongSlots', e); }
  // Huỷ lượt chờ cọc quá hạn + lượt giữ chỗ không đến (theo nhịp ESP32 gửi trạng thái ~30 giây)
  try { await require('./reservations').expirePending(); } catch (e) { console.error('[PARKING] expirePending', e); }
  res.json({ ok: true });
});

// POST /api/v1/ingest/scan  {"uid":"1D 34 E9 00"} — ESP32 hỏi khi quét thẻ hợp lệ lúc cổng đóng
//   -> {"act":"open"|"deny","l1":"...","l2":"..."}  (ESP32 mở cổng hoặc giữ đóng, hiện 2 dòng lên OLED)
router.post('/scan', async (req, res) => {
  const uid = req.body && req.body.uid;
  if (typeof uid !== 'string' || !/^[0-9A-F]{2}( [0-9A-F]{2}){3,9}$/.test(uid)) {
    return res.status(400).json({ ok: false, error: 'Cần {"uid":"1D 34 E9 00"}' });
  }
  const r = await parking.handleScan(uid);
  // OLED không có dấu tiếng Việt -> bỏ dấu, bỏ ký tự làm hỏng JSON đơn giản của ESP32
  const plain = (v) => parking.ascii(v).replace(/["\|]/g, ' ').slice(0, 40);
  // Quẹt thẻ ra mà chưa trả -> ESP32 hiện mã VietQR (đủ số tiền + nội dung) để quét bằng app ngân hàng
  const ps = r.act === 'deny' && r.pay ? await parking.payScreen(r.pay).catch(() => null) : null;
  res.json({ ok: true, act: r.act, l1: plain(r.l1), l2: plain(r.l2), slot: r.slot || null,
    ...(ps ? { qr: ps.qr, amt: ps.amt, code: ps.code } : {}) });
});

router.post('/event', async (req, res) => {
  const { type, msg, uid } = req.body || {};
  if (typeof type !== 'string' || !/^[A-Z_]{2,20}$/.test(type) || typeof msg !== 'string' || !msg.trim()) {
    return res.status(400).json({ ok: false, error: 'Cần {"type":"RFID","msg":"...","uid":"(tuỳ chọn)"}' });
  }
  // uid: mã thẻ RFID dạng "1D 34 E9 00" (sự kiện quét thẻ) -> dùng cho lịch sử ra vào theo chủ thẻ
  const cardUid = typeof uid === 'string' && /^[0-9A-F]{2}( [0-9A-F]{2}){3,9}$/.test(uid) ? uid : null;
  await query('INSERT INTO events (type, msg, uid) VALUES ($1, $2, $3)', [type, msg.slice(0, 300), cardUid]);
  res.json({ ok: true });
});

module.exports = router;
