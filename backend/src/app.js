// =====================================================================
// app.js — Ứng dụng Express (REST API). Dùng chung cho:
//   - Vercel serverless: api/index.js (thư mục gốc project) export app này
//   - Chạy trên máy:     src/server.js gọi app.listen()
// =====================================================================
const express = require('express');
const cors = require('cors');
const { init } = require('./db');

const app = express();
app.use(cors());
// JSON tối đa 10 KB; riêng đổi ảnh đại diện cho phép 300 KB
const jsonSmall = express.json({ limit: '10kb' });
const jsonAvatar = express.json({ limit: '300kb' });
const jsonPhoto = express.json({ limit: '900kb' });
app.use((req, res, next) => (req.path === '/api/v1/auth/me/avatar' ? jsonAvatar
  : /^\/api\/v1\/reservations\/(\d+\/late|refunds\/\d+\/(done|dispute|reply))$/.test(req.path) ? jsonPhoto : jsonSmall)(req, res, next));

// Ghi log mỗi request API (xem ở Vercel → Logs, hoặc Terminal khi chạy trên máy)
app.use('/api', (req, res, next) => {
  const t = Date.now();
  res.on('finish', () => console.log(`[API] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - t} ms)`));
  next();
});

// GET /api/v1/health — backend + database có hoạt động không
app.get('/api/v1/health', async (req, res) => {
  try {
    await init();
    res.json({ ok: true, db: true, time: new Date().toISOString() });
  } catch (e) {
    res.status(500).json({ ok: false, db: false, error: e.message });
  }
});

app.use('/api/v1/auth', require('./routes/auth'));
app.use('/api/v1/auth', require('./routes/recover')); // quên mật khẩu
app.use('/api/v1/reservations', require('./routes/reservations')); // đặt lịch giữ chỗ
app.use('/api/v1/devices', require('./routes/devices'));
app.use('/api/v1/ingest', require('./routes/ingest'));
app.use('/api/v1/cards', require('./routes/cards'));
app.use('/api/v1/notifications', require('./routes/notifications')); // thông báo
app.use('/api/v1/settings', require('./routes/settings'));           // địa chỉ bản đồ
app.use('/api/v1/parking', require('./routes/parking'));             // lượt gửi xe, phí, thanh toán
app.use('/api/v1/payments', require('./routes/payments'));           // webhook ngân hàng (SePay)
app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'API không tồn tại' }));

// JSON sai cú pháp / lỗi khác
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ ok: false, error: 'JSON không hợp lệ' });
  console.error(err);
  res.status(err.status || 500).json({ ok: false, error: err.status ? err.message : 'Lỗi máy chủ' });
});

module.exports = app;
