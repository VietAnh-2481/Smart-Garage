// /api/v1/devices/esp32 — trạng thái, cấu hình realtime, lịch sử, gửi lệnh (đều cần đăng nhập)
const express = require('express');
const config = require('../config');
const { query, TS } = require('../db');
const { requireAuth } = require('../auth');
const { publishOnce } = require('../mqttPublish');
const { validateControl, validateSecurity } = require('../validate');
const parking = require('../parking');

const router = express.Router();
router.use(requireAuth);

// Đọc tham số limit an toàn (1..max)
const limitOf = (v, def, max) => Math.min(Math.max(parseInt(v, 10) || def, 1), max);

async function readDevice() {
  const row = (await query('SELECT state, updated_at FROM device_state WHERE id = 1'))[0];
  if (!row) return { state: null, lastStateAt: null, deviceOnline: false };
  const t = new Date(row.updated_at).getTime();
  return { state: row.state, lastStateAt: t, deviceOnline: Date.now() - t < config.deviceStaleMs };
}

// GET /api/v1/devices/esp32/state — trạng thái mới nhất (ESP32 gửi lên 30 giây/lần)
router.get('/esp32/state', async (req, res) => {
  res.json({ ok: true, ...(await readDevice()) });
});

// GET /api/v1/devices/esp32/mqtt-config — thông tin để app nhận REALTIME thẳng từ broker
// Tài khoản trả về chỉ có quyền ĐỌC (subscribe); chỉ cấp cho người đã đăng nhập.
router.get('/esp32/mqtt-config', (req, res) => {
  const u = new URL(config.mqttWeb.url);
  res.json({
    ok: true,
    host: u.hostname,
    port: Number(u.port) || (u.protocol === 'wss:' ? 443 : 80),
    path: u.pathname || '/mqtt',
    tls: u.protocol === 'wss:',
    username: config.mqttWeb.username,
    password: config.mqttWeb.password,
    topics: config.topics,
  });
});

// GET /api/v1/devices/esp32/telemetry?limit=100 — lịch sử cảm biến (mới nhất trước)
router.get('/esp32/telemetry', async (req, res) => {
  const rows = await query(
    `SELECT id, ${TS}, temp, hum, fan, mode, armed, alarm, ring_on, motion, door, slot FROM telemetry ORDER BY id DESC LIMIT $1`,
    [limitOf(req.query.limit, 100, 1000)]
  );
  res.json({ ok: true, count: rows.length, data: rows });
});

// GET /api/v1/devices/esp32/events?limit=50&type=RFID
//   Admin: xem toàn bộ nhật ký. Người dùng (client): chỉ thấy lượt quẹt thẻ của THẺ MÌNH.
router.get('/esp32/events', async (req, res) => {
  const limit = limitOf(req.query.limit, 50, 500);
  const where = [];
  const args = [];
  if (req.query.type) { args.push(String(req.query.type)); where.push(`type = $${args.length}`); }
  if (req.user.role !== 'admin') {
    args.push(req.user.id);
    where.push(`uid IS NOT NULL AND uid IN (SELECT uid FROM cards WHERE owner_id = $${args.length})`);
  }
  args.push(limit);
  const rows = await query(
    `SELECT id, ${TS}, type, msg FROM events ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT $${args.length}`,
    args
  );
  res.json({ ok: true, count: rows.length, data: rows, scope: req.user.role === 'admin' ? 'all' : 'mine' });
});

// GET /api/v1/devices/esp32/commands?limit=50 — lịch sử lệnh
//   Admin: lệnh của mọi người. Người dùng: chỉ lệnh do chính mình gửi.
router.get('/esp32/commands', async (req, res) => {
  const limit = limitOf(req.query.limit, 50, 500);
  const rows = req.user.role === 'admin'
    ? await query(`SELECT id, ${TS}, username, topic, payload, status, error FROM commands ORDER BY id DESC LIMIT $1`, [limit])
    : await query(`SELECT id, ${TS}, username, topic, payload, status, error FROM commands WHERE username = $1 ORDER BY id DESC LIMIT $2`,
        [req.user.username, limit]);
  res.json({ ok: true, count: rows.length, data: rows, scope: req.user.role === 'admin' ? 'all' : 'mine' });
});

// GET /api/v1/devices/esp32/stats — thống kê 24 giờ
router.get('/esp32/stats', async (req, res) => {
  const [s] = await query(
    `SELECT COUNT(*)::int AS n, ROUND(MIN(temp)::numeric,1)::float AS "minTemp", ROUND(MAX(temp)::numeric,1)::float AS "maxTemp",
            ROUND(AVG(temp)::numeric,1)::float AS "avgTemp", ROUND(AVG(hum)::numeric,0)::float AS "avgHum"
     FROM telemetry WHERE ts >= now() - interval '1 day'`
  );
  const [a] = await query(`SELECT COUNT(*)::int AS n FROM events WHERE type = 'BAO_DONG' AND ts >= now() - interval '1 day'`);
  res.json({ ok: true, data: { ...s, alarms: a.n } });
});

// Kiểm tra lệnh -> kiểm tra ESP32 online -> publish QoS 1 -> ghi lịch sử lệnh
async function sendCommand(req, res, topic, check) {
  const v = check(req.body);
  if (!v.ok) return res.status(400).json({ ok: false, error: v.error });
  const payload = JSON.stringify(v.value);
  const log = (status, error = null) =>
    query('INSERT INTO commands (username, topic, payload, status, error) VALUES ($1,$2,$3,$4,$5) RETURNING id', [
      req.user.username, topic, payload, status, error,
    ]);

  const dev = await readDevice();
  if (!dev.deviceOnline) {
    await log('failed', 'ESP32 offline');
    return res.status(409).json({ ok: false, error: 'ESP32 đang offline' });
  }
  try {
    await publishOnce(topic, v.value);
  } catch (e) {
    await log('failed', e.message);
    return res.status(e.status || 502).json({ ok: false, error: e.message });
  }
  const [row] = await log('sent');
  res.status(202).json({ ok: true, command: { id: row.id, topic, payload: v.value } });
}

// POST /api/v1/devices/esp32/control  {"fan":true} | {"mode":"AUTO"} | {"ringMode":"ON"} | {"door":"OPEN"} | hẹn giờ
router.post('/esp32/control', async (req, res) => {
  // Chống ra không trả tiền: người dùng còn xe trong bãi chưa thanh toán thì không được mở cổng từ app
  if (req.user.role !== 'admin' && req.body && req.body.door === 'OPEN') {
    const pricing = await parking.getPricing();
    const [s] = await query(
      `SELECT * FROM parking_sessions WHERE user_id = $1 AND status IN ('parked','debt') ORDER BY id DESC LIMIT 1`, [req.user.id]);
    const due = !s ? 0 : s.status === 'debt' ? s.fee - s.paid_amount : parking.billOf(s, pricing, req.user.role).due;
    if (due > 0) {
      return res.status(402).json({ ok: false, error: `Bạn cần thanh toán ${parking.fmtVnd(due)} phí gửi xe (mã ${s.code}) trước khi mở cổng` });
    }
  }
  return sendCommand(req, res, config.topics.cmdControl, validateControl);
});

// POST /api/v1/devices/esp32/security  {"armed":true}
router.post('/esp32/security', (req, res) => sendCommand(req, res, config.topics.cmdSecurity, validateSecurity));

module.exports = router;
