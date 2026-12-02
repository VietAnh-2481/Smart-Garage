// =====================================================================
// push.js — Thông báo đẩy về điện thoại (expo-notifications + Expo Push Service + FCM)
//   sendPush(userId, { title, body, target, level })
//     userId = số  -> mọi máy của người đó
//     userId = null -> mọi máy của các tài khoản admin
//   Gọi https://exp.host/--/api/v2/push/send (tối đa 100 tin / lần), chờ tối đa 3 giây
//   (Vercel là serverless: phải chờ gửi xong trong request, không "bắn rồi quên").
//   Expo báo DeviceNotRegistered (gỡ app / tắt thông báo) -> xoá token đó.
// =====================================================================
const { query } = require('./db');

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';
const TOKEN_RE = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/;

async function tokensOf(userId) {
  const rows = userId
    ? await query('SELECT token FROM push_tokens WHERE user_id = $1', [userId])
    : await query(`SELECT p.token FROM push_tokens p JOIN users u ON u.id = p.user_id WHERE u.role = 'admin' AND u.status = 'active'`);
  return rows.map((r) => r.token);
}

async function sendPush(userId, { title, body, target, level }) {
  let tokens;
  try { tokens = await tokensOf(userId); } catch { return; } // bảng chưa có -> bỏ qua
  if (!tokens.length) return;
  const alert = level === 'danger' || level === 'warn';
  const messages = tokens.map((to) => ({
    to, title: String(title).slice(0, 120), body: String(body).slice(0, 400),
    data: { target: target || 'notifications' },
    sound: 'default', priority: 'high',
    channelId: alert ? 'alerts' : 'default', // kênh Android tạo sẵn trong app
  }));
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 3000);
    try {
      const res = await fetch(EXPO_URL, {
        method: 'POST', signal: ctl.signal,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(batch),
      });
      const j = await res.json().catch(() => ({}));
      const tickets = Array.isArray(j.data) ? j.data : [];
      const dead = tickets.map((t, k) => (t.status === 'error' && t.details?.error === 'DeviceNotRegistered' ? batch[k].to : null)).filter(Boolean);
      if (dead.length) await query('DELETE FROM push_tokens WHERE token = ANY($1)', [dead]);
    } catch (e) {
      console.error('[PUSH]', e.name === 'AbortError' ? 'hết 3 giây chờ' : e.message);
    } finally { clearTimeout(timer); }
  }
}

module.exports = { sendPush, TOKEN_RE };
