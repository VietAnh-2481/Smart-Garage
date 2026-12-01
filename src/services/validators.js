// =====================================================================
// validators.js — Kiểm tra dữ liệu đầu vào:
//   1) Cấu hình người dùng nhập ở tab Cài đặt
//   2) Dữ liệu JSON nhận từ ESP32 qua MQTT (không tin tuyệt đối dữ liệu mạng)
//   3) Giờ hẹn giờ LED
// =====================================================================

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const HOSTNAME = /^(?=.{1,253}$)([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/; // HH:MM, ví dụ 18:00

// Trả về object lỗi theo từng trường; rỗng = hợp lệ
export function validateSettings(s) {
  const errors = {};
  const host = (s.host || '').trim();
  if (!host) errors.host = 'Nhập IP máy tính chạy broker';
  else if (/^[\d.]+$/.test(host) ? !IPV4.test(host) : !HOSTNAME.test(host)) errors.host = 'IP/tên máy không hợp lệ (ví dụ 172.20.10.2)';

  const port = Number(s.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) errors.port = 'Cổng phải là số 1–65535 (mặc định 9001)';

  if (!(s.username || '').trim()) errors.username = 'Nhập tài khoản MQTT';
  if (!s.password) errors.password = 'Nhập mật khẩu MQTT';

  const base = (s.topicBase || '').trim();
  if (!base) errors.topicBase = 'Nhập topic gốc';
  else if (/[#+\s]/.test(base) || base.startsWith('/') || base.endsWith('/')) {
    errors.topicBase = 'Topic không được chứa #, +, dấu cách hoặc / ở đầu/cuối';
  }
  return errors;
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const bool = (v) => v === true;
const str = (v, d = '') => (typeof v === 'string' ? v : d);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);

// Chuyển JSON thô từ ESP32 thành object an toàn cho giao diện.
// Ném lỗi nếu không phải JSON hoặc thiếu trường bắt buộc.
export function parseDeviceState(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (_) {
    throw new Error('Dữ liệu trạng thái không phải JSON hợp lệ');
  }
  if (!raw || typeof raw !== 'object' || typeof raw.fan !== 'boolean' || typeof raw.mode !== 'string') {
    throw new Error('Dữ liệu trạng thái thiếu trường bắt buộc (fan, mode)');
  }
  const temp = num(raw.temp);
  const hum = num(raw.hum);
  return {
    // Nhiệt độ/độ ẩm ngoài dải đo DHT11 coi như lỗi cảm biến
    temp: temp !== null && temp >= -20 && temp <= 80 ? temp : null,
    hum: hum !== null && hum >= 0 && hum <= 100 ? hum : null,
    fan: raw.fan,
    mode: oneOf(raw.mode, ['AUTO', 'MANUAL'], 'AUTO'),
    onTemp: num(raw.onTemp) ?? 40,
    offTemp: num(raw.offTemp) ?? 35,
    sensorError: bool(raw.sensorError) || temp === null,
    armed: bool(raw.armed),
    alarm: bool(raw.alarm),
    motion: bool(raw.motion),
    lightRaw: num(raw.lightRaw) ?? 0,
    dark: bool(raw.dark),
    ringOn: bool(raw.ringOn),
    ringMode: oneOf(raw.ringMode, ['AUTO', 'ON', 'OFF'], 'AUTO'),
    scheduleEnabled: bool(raw.scheduleEnabled),
    scheduleStart: TIME_RE.test(raw.scheduleStart) ? raw.scheduleStart : '18:00',
    scheduleEnd: TIME_RE.test(raw.scheduleEnd) ? raw.scheduleEnd : '23:00',
    cardMessage: str(raw.cardMessage, 'Chưa quét thẻ'),
    invalidCardCount: num(raw.invalidCardCount) ?? 0, // số lần quét thẻ lạ (2 = báo động)
    // Cửa gara (servo): OPEN / CLOSED / OPENING / CLOSING. Firmware cũ không có -> null
    door: oneOf(raw.door, ['OPEN', 'CLOSED', 'OPENING', 'CLOSING'], null),
    doorAngle: num(raw.doorAngle),
    // Chỗ đỗ xe P1 (cảm biến hồng ngoại): true = có xe, false = trống, null = firmware cũ
    slot: typeof raw.slot === 'boolean' ? raw.slot : null,
    // Lối vào (cảm biến IR MH ở khe cửa): true = có xe/vật đang ở cửa
    gate: typeof raw.gate === 'boolean' ? raw.gate : null,
    slotSince: num(raw.slotSince), // giờ xe vào (Unix giây), 0 = chưa đồng bộ giờ
    // Chỗ P2 (tracker thứ 2) + tổng số chỗ trống. Firmware cũ chỉ có 1 chỗ -> slot2 = null
    slot2: typeof raw.slot2 === 'boolean' ? raw.slot2 : null,
    slot2Since: num(raw.slot2Since),
    slotsTotal: num(raw.slotsTotal) ?? (typeof raw.slot2 === 'boolean' ? 2 : 1),
    slotsFree: num(raw.slotsFree) ?? ((raw.slot === false ? 1 : 0) + (raw.slot2 === false ? 1 : 0)),
    fanOffAt: num(raw.fanOffAt) || 0,   // hẹn tắt quạt (Unix giây), 0 = không hẹn
    lightOffAt: num(raw.lightOffAt) || 0, // hẹn tắt đèn
    doorAutoCloseSec: num(raw.doorAutoCloseSec),
    ip: str(raw.ip),
  };
}

export function parseEvent(text) {
  try {
    const e = JSON.parse(text);
    return { type: str(e.type, 'SU_KIEN'), msg: str(e.msg, text) };
  } catch (_) {
    return { type: 'SU_KIEN', msg: String(text).slice(0, 200) };
  }
}

export function validateSchedule(start, end) {
  if (!TIME_RE.test(start) || !TIME_RE.test(end)) return 'Nhập theo dạng HH:MM, ví dụ 18:00';
  if (start === end) return 'Giờ bật và giờ tắt phải khác nhau';
  return '';
}
