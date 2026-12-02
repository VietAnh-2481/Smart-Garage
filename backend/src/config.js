// =====================================================================
// config.js — Cấu hình backend, đọc từ biến môi trường.
//  - Trên Vercel: Project → Settings → Environment Variables
//  - Chạy trên máy: file backend/.env (copy từ .env.example)
// =====================================================================
require('dotenv').config();

const base = process.env.TOPIC_BASE || 'garage/esp32';

module.exports = {
  // Gửi mã quên mật khẩu qua email (tuỳ chọn): tạo API key miễn phí tại resend.com
  resendKey: process.env.RESEND_API_KEY || '',
  // Hoặc Gmail: SMTP_USER = địa chỉ Gmail, SMTP_PASS = mật khẩu ứng dụng 16 ký tự (myaccount.google.com/apppasswords)
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: (process.env.SMTP_PASS || '').replace(/\s+/g, ''),
  smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',
  mailReplyTo: process.env.MAIL_REPLY_TO || 'smartgarage247@gmail.com', // email chính của app
  mailFrom: process.env.MAIL_FROM || 'SmartGarage <onboarding@resend.dev>',

  port: Number(process.env.PORT || 3000),
  // Không để khoá mặc định trong mã nguồn: thiếu JWT_SECRET (chạy thử trên máy) thì sinh khoá ngẫu nhiên mỗi lần chạy
  jwtSecret: process.env.JWT_SECRET || require('crypto').randomBytes(32).toString('hex'),
  jwtExpires: process.env.JWT_EXPIRES || '7d',

  // Postgres (Neon). Vercel tự thêm DATABASE_URL khi gắn database Neon vào project.
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || '',

  // Tài khoản quản trị, tạo tự động lần đầu khi database trống
  adminUser: process.env.ADMIN_USER || 'admin',
  adminPass: process.env.ADMIN_PASS || '', // bắt buộc đặt qua biến môi trường (không ghi mật khẩu trong mã nguồn)

  // Thẻ RFID có sẵn từ firmware cũ, tự gán cho admin khi bảng thẻ còn trống
  seedCardUid: process.env.SEED_CARD_UID || '1D 34 E9 00',

  // Khoá bí mật ESP32 gửi kèm header X-Device-Key khi POST /api/v1/ingest/*
  deviceKey: process.env.DEVICE_KEY || '',

  // Webhook SePay (báo có tiền vào tài khoản ngân hàng) — header "Authorization: Apikey <SEPAY_API_KEY>"
  sepayApiKey: process.env.SEPAY_API_KEY || '',

  // Broker MQTT: backend chỉ dùng để PUBLISH lệnh (QoS 1)
  mqtt: {
    url: process.env.MQTT_URL || 'mqtt://localhost:1883',   // EMQX: mqtts://<address>:8883
    username: process.env.MQTT_USER || 'backend',
    password: process.env.MQTT_PASS || 'backend123',
  },

  // Broker cho app/website nhận realtime (WebSocket). Tài khoản CHỈ ĐỌC,
  // chỉ cấp cho người đã đăng nhập qua GET /api/v1/devices/esp32/mqtt-config
  mqttWeb: {
    url: process.env.MQTT_WS_URL || 'ws://localhost:9001/mqtt', // EMQX: wss://<address>:8084/mqtt
    username: process.env.MQTT_WEB_USER || 'app',
    password: process.env.MQTT_WEB_PASS || 'app123',
  },

  topics: {
    base,
    state: `${base}/state`,
    status: `${base}/status`,
    event: `${base}/event`,
    cmdControl: `${base}/cmd/control`,
    cmdSecurity: `${base}/cmd/security`,
    cmdCards: `${base}/cmd/cards`, // backend -> ESP32: danh sách thẻ hợp lệ (retain)
  },

  // ESP32 gửi trạng thái lên /ingest 30 giây/lần -> quá 90 giây không có = offline
  deviceStaleMs: 90000,
};
