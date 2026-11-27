// =====================================================================
// config.js — Cấu hình mặc định và danh sách topic MQTT.
// Topic PHẢI trùng với firmware ESP32 (TOPIC_BASE) và file broker/aclfile.
// =====================================================================

export const DEFAULT_SETTINGS = {
  host: '',               // IP máy tính chạy Mosquitto, ví dụ 172.20.10.2
  port: '9001',           // cổng WebSocket của Mosquitto (listener 9001)
  username: 'app',        // tài khoản app trong broker/passwd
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
