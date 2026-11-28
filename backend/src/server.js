// =====================================================================
// server.js — Chạy backend trên máy để phát triển/thử (bản chính chạy trên Vercel).
//   cd backend && npm start   ->  http://localhost:3000/api/v1
// Cần file backend/.env có DATABASE_URL (chuỗi kết nối Neon) và cấu hình broker.
// =====================================================================
const os = require('os');
const config = require('./config');
const app = require('./app');

app.listen(config.port, '0.0.0.0', () => {
  console.log(`Backend đang chạy cổng ${config.port}:`);
  Object.values(os.networkInterfaces()).flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .forEach((n) => console.log(`   http://${n.address}:${config.port}/api/v1/health`));
});
