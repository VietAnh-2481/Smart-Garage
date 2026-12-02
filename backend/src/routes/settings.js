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

// ---------------------------------------------------------------------
// GET /nearby?cat=cafe — TIỆN ÍCH GẦN BÃI XE (dữ liệu mở OpenStreetMap qua Nominatim, không cần API key)
//   -> danh sách địa điểm thật: tên, toạ độ, khoảng cách, địa chỉ — app bấm "Chỉ đường" là vẽ đường đi.
//   Lưu đệm 12 giờ trong app_settings để không gọi dịch vụ ngoài liên tục.
// ---------------------------------------------------------------------
// Từ khoá danh mục của Nominatim (tìm trong khung ~1,6 km quanh nhà xe), tối đa 2 từ khoá / loại
const NEARBY = {
  market: [['supermarket', 'convenience'], 'Siêu thị'],
  cafe: [['cafe'], 'Quán cà phê'],
  food: [['restaurant', 'fast food'], 'Quán ăn'],
  gas: [['fuel'], 'Cây xăng'],
  wash: [['car wash'], 'Rửa xe'],
  repair: [['car repair', 'motorcycle repair'], 'Sửa xe'],
  ev: [['charging station'], 'Trạm sạc'],
  atm: [['atm', 'bank'], 'ATM'],
  pharmacy: [['pharmacy'], 'Nhà thuốc'],
};
const UA = { 'User-Agent': 'SmartGarage-App/1.0 (student IoT project)', Accept: 'application/json' };
const distM = (a, b) => {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
};
async function fetchJson(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(url, { ...opts, signal: ctrl.signal, headers: { ...UA, ...(opts.headers || {}) } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
async function getSetting(key) {
  const [row] = await query('SELECT value, updated_at FROM app_settings WHERE key = $1', [key]);
  return row || null;
}
async function putSetting(key, value) {
  await query(`INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2, now())
               ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [key, JSON.stringify(value)]);
}

// Toạ độ nhà xe: admin nhập sẵn thì dùng; không thì tra từ địa chỉ (lưu lại, đổi địa chỉ mới tra lại)
async function garagePoint(loc) {
  if (loc.lat !== null && loc.lat !== undefined && loc.lng !== null && loc.lng !== undefined) return { lat: Number(loc.lat), lng: Number(loc.lng) };
  if (!loc.address) return null;
  const cached = await getSetting('geo');
  if (cached && cached.value.address === loc.address) return cached.value.point;
  // Thử nguyên địa chỉ, rồi bỏ dần số nhà / mã bưu chính cho dễ tìm
  const tries = [loc.address, loc.address.replace(/^\s*[\d/]+[a-zA-Z]?\s*/, ''), loc.address.replace(/^\s*[\d/]+[a-zA-Z]?\s*/, '').replace(/\s*\d{5,6}\s*$/, '')];
  for (const q of [...new Set(tries)]) {
    try {
      const r = await fetchJson(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=vn&q=${encodeURIComponent(q)}`);
      if (r[0]) {
        const point = { lat: Number(r[0].lat), lng: Number(r[0].lon) };
        await putSetting('geo', { address: loc.address, point });
        return point;
      }
    } catch { /* thử cách khác */ }
  }
  return null;
}

// GET /maps — cấu hình bản đồ: Google Maps API key (nếu admin đã nhập) -> app dùng Google Maps thay OpenFreeMap
// PUT /maps {"googleKey": "AIza..." | ""} — admin. Key Maps JavaScript là key phía trình duyệt (công khai theo thiết kế),
//   bảo vệ bằng cách giới hạn tên miền smart-garage-app.vercel.app trong Google Cloud.
router.get('/maps', async (req, res) => {
  const [row] = await query(`SELECT value FROM app_settings WHERE key = 'maps'`);
  res.json({ ok: true, data: { googleKey: (row && row.value.googleKey) || '' } });
});
router.put('/maps', requireAdmin, async (req, res) => {
  const k = typeof req.body?.googleKey === 'string' ? req.body.googleKey.trim() : '';
  if (k && !/^AIza[0-9A-Za-z_-]{30,45}$/.test(k)) return res.status(400).json({ ok: false, error: 'API key Google Maps không hợp lệ (bắt đầu bằng AIza...)' });
  await query(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('maps', $1, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify({ googleKey: k })]);
  res.json({ ok: true, data: { googleKey: k } });
});

// GET /point — toạ độ nhà xe (admin nhập sẵn hoặc tra từ địa chỉ, có lưu đệm) để vẽ bản đồ
router.get('/point', async (req, res) => {
  const [row] = await query(`SELECT value FROM app_settings WHERE key = 'location'`);
  const loc = { ...DEFAULT_LOCATION, ...(row ? row.value : {}) };
  const point = await garagePoint(loc);
  if (!point) return res.status(404).json({ ok: false, error: 'Chưa xác định được toạ độ nhà xe' });
  res.json({ ok: true, point });
});

// GET /geocode?q=... — tìm địa chỉ / địa điểm (ưu tiên quanh nhà xe), tối đa 5 kết quả
router.get('/geocode', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 120);
  if (q.length < 2) return res.status(400).json({ ok: false, error: 'Nhập địa chỉ cần tìm' });
  const [row] = await query(`SELECT value FROM app_settings WHERE key = 'location'`);
  const c = await garagePoint({ ...DEFAULT_LOCATION, ...(row ? row.value : {}) });
  const box = c ? `&viewbox=${c.lng - 0.15},${c.lat + 0.15},${c.lng + 0.15},${c.lat - 0.15}` : '';
  try {
    const r = await fetchJson(`https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=vn&accept-language=vi&addressdetails=1${box}&q=${encodeURIComponent(q)}`);
    const data = r.map((e) => {
      const a = e.address || {};
      const name = e.name || [a.house_number, a.road].filter(Boolean).join(' ') || e.display_name.split(',')[0];
      return { name, addr: e.display_name.split(',').slice(0, 4).join(',').trim(), lat: Number(e.lat), lng: Number(e.lon) };
    });
    res.json({ ok: true, data });
  } catch {
    res.status(502).json({ ok: false, error: 'Không tìm được địa chỉ lúc này, thử lại sau' });
  }
});

// GET /route?from=lat,lng&to=lat,lng&mode=car|foot|bike — tìm đường (OSRM, dữ liệu OpenStreetMap)
//   -> { distance (m), duration (giây), coords: [[lat,lng],...] } để app vẽ tuyến đường
const ROUTERS = {
  car: 'https://router.project-osrm.org/route/v1/driving/',
  foot: 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/',
  bike: 'https://routing.openstreetmap.de/routed-bike/route/v1/driving/',
};
router.get('/route', async (req, res) => {
  const pt = (v) => {
    const [la, ln] = String(v || '').split(',').map(Number);
    return Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180 ? { la, ln } : null;
  };
  const a = pt(req.query.from), b = pt(req.query.to);
  const base = ROUTERS[req.query.mode] || ROUTERS.car;
  if (!a || !b) return res.status(400).json({ ok: false, error: 'Thiếu điểm đi hoặc điểm đến' });
  try {
    const r = await fetchJson(`${base}${a.ln},${a.la};${b.ln},${b.la}?overview=full&geometries=geojson`);
    const route = r.routes && r.routes[0];
    if (!route) return res.status(404).json({ ok: false, error: 'Không tìm thấy đường đi giữa 2 điểm này' });
    res.json({ ok: true, distance: Math.round(route.distance), duration: Math.round(route.duration),
      coords: route.geometry.coordinates.map(([ln, la]) => [Number(la.toFixed(6)), Number(ln.toFixed(6))]) });
  } catch {
    res.status(502).json({ ok: false, error: 'Dịch vụ tìm đường đang bận, thử lại sau' });
  }
});

router.get('/nearby', async (req, res) => {
  const cat = String(req.query.cat || '');
  if (!NEARBY[cat]) return res.status(400).json({ ok: false, error: 'Loại tiện ích không hợp lệ' });
  const [row] = await query(`SELECT value FROM app_settings WHERE key = 'location'`);
  const loc = { ...DEFAULT_LOCATION, ...(row ? row.value : {}) };
  const key = 'nearby:' + cat;
  const cached = await getSetting(key);
  if (cached && cached.value.address === loc.address && cached.value.lat === loc.lat && Date.now() - new Date(cached.updated_at).getTime() < 12 * 3600000) {
    return res.json({ ok: true, data: cached.value.items, center: cached.value.center, cached: true });
  }
  const center = await garagePoint(loc);
  if (!center) return res.status(404).json({ ok: false, error: 'Chưa xác định được toạ độ nhà xe — admin hãy nhập toạ độ trong trang Bản đồ' });
  const [terms, label] = NEARBY[cat];
  const d = 0.015; // ~1,6 km
  const box = [center.lng - d, center.lat + d, center.lng + d, center.lat - d].join(',');
  const seen = new Set();
  let items = [];
  let failed = 0;
  for (let i = 0; i < terms.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1100)); // quy định của OSM: tối đa 1 yêu cầu / giây
    try {
      const r = await fetchJson(`https://nominatim.openstreetmap.org/search?format=json&limit=15&bounded=1&accept-language=vi&addressdetails=1`
        + `&viewbox=${box}&q=${encodeURIComponent(terms[i])}`);
      for (const e of r) {
        const id = (e.osm_type || 'x')[0] + e.osm_id;
        if (seen.has(id)) continue;
        seen.add(id);
        const lat = Number(e.lat), lng = Number(e.lon);
        const a = e.address || {};
        const street = [a.house_number, a.road].filter(Boolean).join(' ');
        items.push({
          id, lat, lng,
          name: e.name || `${label}${street ? ' · ' + street : ''}`,
          addr: street || [a.suburb || a.quarter, a.city_district].filter(Boolean).join(', '),
          open: '',
          dist: distM(center, { lat, lng }),
        });
      }
    } catch { failed++; }
  }
  if (failed === terms.length) {
    if (cached) return res.json({ ok: true, data: cached.value.items, center: cached.value.center, cached: true, stale: true });
    return res.status(502).json({ ok: false, error: 'Không tải được danh sách tiện ích, thử lại sau' });
  }
  items = items.filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng)).sort((a, b) => a.dist - b.dist).slice(0, 15);
  await putSetting(key, { address: loc.address, lat: loc.lat, center, items });
  res.json({ ok: true, data: items, center });
});

module.exports = router;
