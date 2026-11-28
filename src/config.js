// =====================================================================
// config.js — Cấu hình mặc định và danh sách topic MQTT.
// Topic PHẢI trùng với firmware ESP32 (TOPIC_BASE) và file broker/aclfile.
// =====================================================================

// ---------------------------------------------------------------------
// MÁY CHỦ CLOUD (Vercel): app và API cùng một địa chỉ.
// Người dùng chỉ cần đăng nhập tài khoản/mật khẩu, không phải nhập địa chỉ.
// ---------------------------------------------------------------------
export const CLOUD_SERVER_URL = 'https://smart-garage-app.vercel.app';

// Bản web đang chạy trên chính máy chủ (Vercel, hoặc tên miền riêng) -> gọi API cùng địa chỉ trang.
// Bản điện thoại (Expo Go) hoặc web chạy thử trên máy (localhost) -> dùng CLOUD_SERVER_URL.
export function defaultServerUrl() {
  if (typeof window !== 'undefined' && window.location?.protocol === 'https:') return window.location.origin;
  return CLOUD_SERVER_URL;
}

// Cấu hình cho chế độ "MQTT trực tiếp" (trình bày tiêu chí A2: app tự subscribe/publish)
export const DEFAULT_SETTINGS = {
  host: '',               // Mosquitto: IP máy tính (172.20.10.2) · HiveMQ: xxxx.s1.eu.hivemq.cloud
  port: '9001',           // Mosquitto ws: 9001 · HiveMQ wss: 8884
  tls: false,             // HiveMQ Cloud bắt buộc bật TLS (wss)
  username: 'app',        // tài khoản trong broker/passwd (Mosquitto) hoặc Access Management (HiveMQ)
  password: 'app123',
  topicBase: 'garage/esp32',
};

// Sinh tên các topic từ topicBase
export function buildTopics(base) {
  return {
    state: `${base}/state`,               // ESP32 -> app: JSON trạng thái (retain)
    status: `${base}/status`,             // ESP32 -> app: "online" / "offline" (LWT)
    event: `${base}/event`,               // ESP32 -> app: sự kiện (RFID, báo động...)
    cmdControl: `${base}/cmd/control`,    // app -> ESP32: quạt, chế độ, LED, hẹn giờ
    cmdSecurity: `${base}/cmd/security`,  // app -> ESP32: bật/tắt bảo vệ
  };
}

export const MQTT_OPTIONS = {
  keepAliveSec: 20,        // ping broker mỗi 20 giây để biết còn kết nối
  connectTimeoutSec: 5,    // quá 5 giây không kết nối được thì báo lỗi
  reconnectMinMs: 2000,    // tự kết nối lại: chờ 2s, 4s, 8s... tối đa 15s
  reconnectMaxMs: 15000,
  publishTimeoutMs: 5000,  // gửi lệnh QoS 1 mà 5s không có xác nhận -> báo lỗi
  commandQos: 1,           // lệnh điều khiển: QoS 1 (đảm bảo tới broker)
};

// ESP32 gửi trạng thái mỗi 2 giây; quá 8 giây không nhận được -> coi như thiết bị mất kết nối
export const DEVICE_STALE_MS = 8000;
