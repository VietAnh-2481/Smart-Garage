// =====================================================================
// server.js — Điểm khởi động backend.
//   npm start  ->  http://<IP>:3000        (website dashboard)
//                  http://<IP>:3000/api/v1 (REST API)
//                  ws://<IP>:3000/ws       (realtime)
// =====================================================================
const http = require('http');
const os = require('os');
const path = require('path');
const express = require('express');
const cors = require('cors');
const config = require('./config');
require('./db');
const bridge = require('./mqttBridge');
const { attachRealtime } = require('./realtime');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10kb' }));

// Ghi log mỗi request API
app.use('/api', (req, res, next) => {
  const t = Date.now();
  res.on('finish', () => console.log(`[API] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - t} ms)`));
  next();
});

app.get('/api/v1/health', (req, res) => res.json({ ok: true, uptime: Math.round(process.uptime()), ...bridge.health() }));
app.use('/api/v1/auth', require('./routes/auth'));
app.use('/api/v1/devices', require('./routes/devices'));
app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'API không tồn tại' }));

// Website dashboard (frontend web)
app.use(express.static(path.join(__dirname, '..', 'public')));

// JSON sai cú pháp / lỗi khác
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ ok: false, error: 'JSON không hợp lệ' });
  console.error(err);
  res.status(500).json({ ok: false, error: 'Lỗi máy chủ' });
});

const server = http.createServer(app);
attachRealtime(server);

server.listen(config.port, '0.0.0.0', () => {
  console.log(`Backend đang chạy cổng ${config.port}. Mở trên trình duyệt / nhập vào app:`);
  Object.values(os.networkInterfaces()).flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .forEach((n) => console.log(`   http://${n.address}:${config.port}`));
});

module.exports = { app, server };
