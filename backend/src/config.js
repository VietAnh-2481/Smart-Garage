// =====================================================================
// config.js — Cấu hình backend. Sửa trong file .env (copy từ .env.example).
// =====================================================================
require('dotenv').config();

const base = process.env.TOPIC_BASE || 'garage/esp32';

module.exports = {
  port: Number(process.env.PORT || 3000),
  jwtSecret: process.env.JWT_SECRET || 'doi-chuoi-bi-mat-nay-truoc-khi-nop',
  jwtExpires: process.env.JWT_EXPIRES || '7d',
  dbFile: process.env.DB_FILE || './data/smartgarage.db',

  // Tài khoản đăng nhập mặc định, tạo lần đầu khi database trống
  adminUser: process.env.ADMIN_USER || 'admin',
  adminPass: process.env.ADMIN_PASS || 'Admin@123',

  mqtt: {
    url: process.env.MQTT_URL || 'mqtt://localhost:1883', // backend chạy cùng máy broker
    username: process.env.MQTT_USER || 'backend',
    password: process.env.MQTT_PASS || 'backend123',
  },

  topics: {
    base,
    state: `${base}/state`,
    status: `${base}/status`,
    event: `${base}/event`,
    cmdControl: `${base}/cmd/control`,
    cmdSecurity: `${base}/cmd/security`,
  },

  telemetryEveryMs: 10000, // lưu nhiệt độ/độ ẩm vào DB tối đa 10 giây/lần (và ngay khi trạng thái quan trọng đổi)
  deviceStaleMs: 8000,     // quá 8 giây không có state -> ESP32 offline
};
