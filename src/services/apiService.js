// =====================================================================
// apiService.js — Gọi REST API của backend Node.js (chế độ "Qua Backend").
//   POST /api/v1/auth/login                 đăng nhập -> JWT
//   GET  /api/v1/devices/esp32/state        trạng thái mới nhất
//   GET  /api/v1/devices/esp32/telemetry    lịch sử cảm biến
//   GET  /api/v1/devices/esp32/events       nhật ký sự kiện
//   GET  /api/v1/devices/esp32/commands     lịch sử lệnh
//   GET  /api/v1/devices/esp32/stats        thống kê 24 giờ
//   POST /api/v1/devices/esp32/control      gửi lệnh quạt / LED / hẹn giờ
//   POST /api/v1/devices/esp32/security     bật / tắt bảo vệ
// =====================================================================

const TIMEOUT_MS = 6000;

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// "172.20.10.2:3000" -> "http://172.20.10.2:3000"
export function normalizeServerUrl(v) {
  let url = (v || '').trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = 'http://' + url;
  return url.replace(/\/+$/, '');
}

export function validateServerUrl(v) {
  const url = normalizeServerUrl(v);
  if (!url) return 'Nhập địa chỉ backend, ví dụ 172.20.10.2:3000';
  if (!/^https?:\/\/[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(url)) return 'Địa chỉ không hợp lệ (dạng IP:cổng, ví dụ 172.20.10.2:3000)';
  return '';
}

export async function request(baseUrl, path, { method = 'GET', body, token } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(baseUrl + '/api/v1' + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (e) {
    throw new ApiError(
      e.name === 'AbortError' ? 'Backend không phản hồi (quá 6 giây)' : 'Không kết nối được backend — kiểm tra IP, cổng 3000, cùng Wi-Fi',
      0
    );
  } finally {
    clearTimeout(timer);
  }
  let data = {};
  try {
    data = await res.json();
  } catch (_) {
    // không phải JSON
  }
  if (!res.ok || data.ok === false) throw new ApiError(data.error || 'Lỗi HTTP ' + res.status, res.status);
  return data;
}

export const login = (baseUrl, username, password) =>
  request(baseUrl, '/auth/login', { method: 'POST', body: { username, password } });
