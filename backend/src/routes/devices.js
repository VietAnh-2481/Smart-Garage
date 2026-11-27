// /api/v1/devices/esp32 — trạng thái, lịch sử, gửi lệnh (đều cần đăng nhập)
const express = require('express');
const config = require('../config');
const { db } = require('../db');
const { requireAuth } = require('../auth');
const bridge = require('../mqttBridge');
const { validateControl, validateSecurity } = require('../validate');

const router = express.Router();
router.use(requireAuth);

// Đọc tham số limit an toàn (1..max)
const limitOf = (v, def, max) => Math.min(Math.max(parseInt(v, 10) || def, 1), max);

// GET /api/v1/devices/esp32/state — trạng thái mới nhất + tình trạng kết nối
router.get('/esp32/state', (req, res) => {
  res.json({ ok: true, ...bridge.health(), state: bridge.live.state });
});

// GET /api/v1/devices/esp32/telemetry?limit=100 — lịch sử cảm biến (mới nhất trước)
router.get('/esp32/telemetry', (req, res) => {
  const rows = db.prepare('SELECT * FROM telemetry ORDER BY id DESC LIMIT ?').all(limitOf(req.query.limit, 100, 1000));
  res.json({ ok: true, count: rows.length, data: rows });
});

// GET /api/v1/devices/esp32/events?limit=50&type=RFID
router.get('/esp32/events', (req, res) => {
  const limit = limitOf(req.query.limit, 50, 500);
  const rows = req.query.type
    ? db.prepare('SELECT * FROM events WHERE type = ? ORDER BY id DESC LIMIT ?').all(String(req.query.type), limit)
    : db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT ?').all(limit);
  res.json({ ok: true, count: rows.length, data: rows });
});

// GET /api/v1/devices/esp32/commands?limit=50 — lịch sử lệnh
router.get('/esp32/commands', (req, res) => {
  const rows = db.prepare('SELECT * FROM commands ORDER BY id DESC LIMIT ?').all(limitOf(req.query.limit, 50, 500));
  res.json({ ok: true, count: rows.length, data: rows });
});

// GET /api/v1/devices/esp32/stats — thống kê 24 giờ
router.get('/esp32/stats', (req, res) => {
  const s = db
    .prepare(
      `SELECT COUNT(*) n, ROUND(MIN(temp),1) minTemp, ROUND(MAX(temp),1) maxTemp, ROUND(AVG(temp),1) avgTemp, ROUND(AVG(hum),0) avgHum
       FROM telemetry WHERE ts >= datetime('now','localtime','-1 day')`
    )
    .get();
  const alarms = db.prepare(`SELECT COUNT(*) n FROM events WHERE type='BAO_DONG' AND ts >= datetime('now','localtime','-1 day')`).get().n;
  res.json({ ok: true, data: { ...s, alarms } });
});

async function sendCommand(req, res, topic, check) {
  const v = check(req.body);
  if (!v.ok) return res.status(400).json({ ok: false, error: v.error });
  try {
    const cmd = await bridge.publishCommand(topic, v.value, req.user.username);
    res.status(202).json({ ok: true, command: cmd });
  } catch (e) {
    res.status(e.status || 500).json({ ok: false, error: e.message });
  }
}

// POST /api/v1/devices/esp32/control  {"fan":true} | {"mode":"AUTO"} | {"ringMode":"ON"} | hẹn giờ
router.post('/esp32/control', (req, res) => sendCommand(req, res, config.topics.cmdControl, validateControl));

// POST /api/v1/devices/esp32/security  {"armed":true}
router.post('/esp32/security', (req, res) => sendCommand(req, res, config.topics.cmdSecurity, validateSecurity));

module.exports = router;
