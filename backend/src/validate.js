// =====================================================================
// validate.js — Kiểm tra dữ liệu: lệnh từ người dùng (chỉ cho phép trường hợp lệ)
// và JSON trạng thái từ ESP32.
// =====================================================================
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// Lệnh điều khiển: trả về { ok, value, error }
function validateControl(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'Body phải là JSON object' };
  const allowed = ['mode', 'fan', 'ringMode', 'scheduleStart', 'scheduleEnd', 'scheduleEnabled', 'door', 'fanOffAt', 'lightOffAt'];
  const keys = Object.keys(body);
  if (!keys.length) return { ok: false, error: 'Lệnh rỗng' };
  const unknown = keys.filter((k) => !allowed.includes(k));
  if (unknown.length) return { ok: false, error: 'Trường không hợp lệ: ' + unknown.join(', ') };

  if ('mode' in body && !['AUTO', 'MANUAL'].includes(body.mode)) return { ok: false, error: 'mode phải là AUTO hoặc MANUAL' };
  if ('door' in body && !['OPEN', 'CLOSE'].includes(body.door)) return { ok: false, error: 'door phải là OPEN hoặc CLOSE' };
  if ('fan' in body && typeof body.fan !== 'boolean') return { ok: false, error: 'fan phải là true/false' };
  if ('ringMode' in body && !['AUTO', 'ON', 'OFF'].includes(body.ringMode)) return { ok: false, error: 'ringMode phải là AUTO, ON hoặc OFF' };
  // Hẹn giờ tắt: giây Unix trong 7 ngày tới, hoặc 0 = huỷ hẹn
  for (const k of ['fanOffAt', 'lightOffAt']) {
    if (!(k in body)) continue;
    const v = body[k];
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isInteger(v) || (v !== 0 && (v < now - 60 || v > now + 7 * 86400))) {
      return { ok: false, error: k + ' phải là thời điểm trong 7 ngày tới (giây Unix) hoặc 0 để huỷ' };
    }
  }
  if ('scheduleEnabled' in body && typeof body.scheduleEnabled !== 'boolean') return { ok: false, error: 'scheduleEnabled phải là true/false' };
  if ('scheduleStart' in body || 'scheduleEnd' in body) {
    if (!TIME_RE.test(body.scheduleStart) || !TIME_RE.test(body.scheduleEnd)) return { ok: false, error: 'scheduleStart/scheduleEnd phải dạng HH:MM' };
    if (body.scheduleStart === body.scheduleEnd) return { ok: false, error: 'Giờ bật và giờ tắt phải khác nhau' };
  }
  return { ok: true, value: body };
}

function validateSecurity(body) {
  if (!body || typeof body.armed !== 'boolean' || Object.keys(body).length !== 1) {
    return { ok: false, error: 'Body phải là {"armed": true|false}' };
  }
  return { ok: true, value: { armed: body.armed } };
}

function parseState(text) {
  const s = JSON.parse(text); // ném lỗi nếu không phải JSON
  if (typeof s !== 'object' || typeof s.fan !== 'boolean' || typeof s.mode !== 'string') throw new Error('Thiếu trường fan/mode');
  return s;
}

module.exports = { validateControl, validateSecurity, parseState };
