// =====================================================================
// apiService.js — Gọi REST API của backend (Vercel serverless, chế độ Cloud).
//   POST /api/v1/auth/login                 đăng nhập -> JWT
//   GET  /api/v1/devices/esp32/state        trạng thái mới nhất
//   GET  /api/v1/devices/esp32/telemetry    lịch sử cảm biến
//   GET  /api/v1/devices/esp32/events       nhật ký sự kiện
//   GET  /api/v1/devices/esp32/commands     lịch sử lệnh
//   GET  /api/v1/devices/esp32/stats        thống kê 24 giờ
//   POST /api/v1/devices/esp32/control      gửi lệnh quạt / LED / hẹn giờ
//   POST /api/v1/devices/esp32/security     bật / tắt bảo vệ
// =====================================================================

const TIMEOUT_MS = 12000; // Vercel lần gọi đầu (khởi động lạnh) có thể mất vài giây

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// "172.20.10.2:3000" -> "http://172.20.10.2:3000"   (đổi máy chủ trong phần Nâng cao)
export function normalizeServerUrl(v) {
  let url = (v || '').trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = 'http://' + url;
  return url.replace(/\/+$/, '');
}

export function validateServerUrl(v) {
  const url = normalizeServerUrl(v);
  if (!url) return 'Nhập địa chỉ máy chủ, ví dụ https://smart-garage-app.vercel.app';
  if (!/^https?:\/\/[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(url)) return 'Địa chỉ không hợp lệ, ví dụ https://smart-garage-app.vercel.app';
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
      e.name === 'AbortError' ? 'Máy chủ không phản hồi (quá 12 giây)' : 'Không kết nối được máy chủ — kiểm tra Internet',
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

// Người mới tự đăng ký -> tài khoản chờ quản trị viên duyệt
// Đăng ký 2 bước: gửi mã xác thực về email -> nhập mã mới tạo tài khoản (chờ admin duyệt)
export const registerStart = (baseUrl, { username, password, fullName, note, email, phone }) =>
  request(baseUrl, '/auth/register/start', { method: 'POST', body: { username, password, fullName, note, email, phone } });
export const registerVerify = (baseUrl, { verifyId, code }) =>
  request(baseUrl, '/auth/register/verify', { method: 'POST', body: { verifyId, code } });

// Quên mật khẩu: xin mã 6 số (gửi email, hoặc admin nhắn qua SĐT) rồi đặt mật khẩu mới
export const forgotPassword = (baseUrl, contact) =>
  request(baseUrl, '/auth/forgot', { method: 'POST', body: { contact } });
export const resetPassword = (baseUrl, { contact, code, newPassword }) =>
  request(baseUrl, '/auth/reset', { method: 'POST', body: { contact, code, newPassword } });
