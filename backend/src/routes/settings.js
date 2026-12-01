// /api/v1/settings — Cài đặt chung của nhà xe (lưu trong bảng app_settings)
//   GET /location   -> { address, name, note, lat, lng }   (mọi người đã đăng nhập)
//   PUT /location   -> admin cập nhật địa chỉ hiển thị trên trang Bản đồ
const express = require('express');
const { query } = require('../db');
const { requireAuth, requireAdmin } = require('../auth');

const router = express.Router();
router.use(requireAuth);

const DEFAULT_LOCATION = { name: 'Nhà xe N7-ST23A', address: '', note: '', lat: null, lng: null, hours: 'Mở cửa 24/7' };
const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v) => (v === '' || v === null || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : NaN);

router.get('/location', async (req, res) => {
  const [row] = await query(`SELECT value FROM app_settings WHERE key = 'location'`);
  res.json({ ok: true, data: { ...DEFAULT_LOCATION, ...(row ? row.value : {}) } });
});

router.put('/location', requireAdmin, async (req, res) => {
  const b = req.body || {};
  const lat = num(b.lat), lng = num(b.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng) || (lat !== null && Math.abs(lat) > 90) || (lng !== null && Math.abs(lng) > 180)) {
    return res.status(400).json({ ok: false, error: 'Toạ độ không hợp lệ (vĩ độ -90..90, kinh độ -180..180)' });
  }
  const value = {
    name: clean(b.name, 80) || DEFAULT_LOCATION.name,
    address: clean(b.address, 200),
    note: clean(b.note, 200),
    hours: clean(b.hours, 60) || DEFAULT_LOCATION.hours,
    lat, lng,
  };
  if (!value.address && value.lat === null) return res.status(400).json({ ok: false, error: 'Nhập địa chỉ hoặc toạ độ' });
  await query(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('location', $1, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(value)]);
  res.json({ ok: true, data: value });
});

module.exports = router;
