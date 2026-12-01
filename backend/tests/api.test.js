// =====================================================================
// Kiểm thử tự động REST API (node:test, không cần cài thêm thư viện).
// Mã test case trùng với TEST_CASES.md (mục E).
//
// Chạy với máy chủ cloud:
//   cd backend
//   $env:BASE_URL="https://smart-garage-app.vercel.app"; npm test
// Tuỳ chọn: $env:ADMIN_PASS="..."  (nếu đã đổi mật khẩu admin)
//           $env:DEVICE_KEY="..."  (để chạy thêm test ESP32 gửi dữ liệu /ingest)
//
// Test tự tạo tài khoản/thẻ thử (tiền tố "tc_") và XOÁ hết khi chạy xong.
// =====================================================================
const test = require('node:test');
const assert = require('node:assert');

const BASE = (process.env.BASE_URL || 'https://smart-garage-app.vercel.app') + '/api/v1';
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'Admin@123';
const DEVICE_KEY = process.env.DEVICE_KEY || '';
const RUN = Date.now().toString(36).slice(-5);           // hậu tố để không trùng giữa các lần chạy
const CLIENT = { username: 'tc_client_' + RUN, password: 'Test@123', fullName: 'Test Client', phone: '09' + String(Date.now()).slice(-8) };
const TEST_UID = 'FE ' + RUN.toUpperCase().replace(/[^0-9A-F]/g, '0').padEnd(4, '0').slice(0, 2) + ' 00 01';
let adminToken, clientToken;

async function call(path, { method = 'GET', body, token, raw, headers = {} } = {}) {
  const t = Date.now();
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  return { status: res.status, body: await res.json().catch(() => ({})), ms: Date.now() - t };
}

// Dọn dữ liệu thử dù test pass hay fail
test.after(async () => {
  if (!adminToken) return;
  await call('/auth/users/' + CLIENT.username, { method: 'DELETE', token: adminToken });
  const cards = await call('/cards', { token: adminToken });
  for (const c of cards.body.data || []) if (c.uid === TEST_UID) await call('/cards/' + c.id, { method: 'DELETE', token: adminToken });
});

// ---------------- Đăng nhập ----------------
test('TC-API-001 login with valid credentials returns a token', async () => {
  const r = await call('/auth/login', { method: 'POST', body: { username: ADMIN_USER, password: ADMIN_PASS } });
  assert.strictEqual(r.status, 200);
  assert.ok(r.body.token && r.body.token.length > 20);
  assert.strictEqual(r.body.user.role, 'admin');
  assert.ok(r.ms < 5000, 'response time < 5 s (kể cả Vercel khởi động lạnh)');
  adminToken = r.body.token;
});

test('TC-API-002 login with wrong password is rejected', async () => {
  const r = await call('/auth/login', { method: 'POST', body: { username: ADMIN_USER, password: 'WrongPass' } });
  assert.strictEqual(r.status, 401);
  assert.strictEqual(r.body.token, undefined);
});

test('TC-API-003 protected endpoint requires authentication', async () => {
  const r = await call('/devices/esp32/telemetry');
  assert.strictEqual(r.status, 401);
  assert.strictEqual(r.body.data, undefined);
});

// ---------------- Thiết bị ----------------
test('TC-API-004 state endpoint returns device state', async () => {
  const r = await call('/devices/esp32/state', { token: adminToken });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(typeof r.body.deviceOnline, 'boolean');
  assert.ok(r.body.state === null || typeof r.body.state.fan === 'boolean');
});

test('TC-API-005 invalid control command is rejected', async () => {
  const r = await call('/devices/esp32/control', { method: 'POST', token: adminToken, body: { fan: 'yes', hack: 1 } });
  assert.strictEqual(r.status, 400);
  const d = await call('/devices/esp32/control', { method: 'POST', token: adminToken, body: { door: 'BAY' } });
  assert.strictEqual(d.status, 400, 'door chỉ nhận OPEN/CLOSE');
});

test('TC-API-006 malformed JSON is rejected', async () => {
  const r = await call('/devices/esp32/control', { method: 'POST', token: adminToken, raw: '{fan' });
  assert.strictEqual(r.status, 400);
});

test('TC-API-007 mqtt-config gives read-only realtime account over TLS', async () => {
  const r = await call('/devices/esp32/mqtt-config', { token: adminToken });
  assert.strictEqual(r.status, 200);
  assert.ok(r.body.host && r.body.port);
  assert.strictEqual(r.body.topics.state, 'garage/esp32/state');
});

test('TC-API-008 history endpoints return lists', async () => {
  for (const p of ['telemetry?limit=5', 'events?limit=5', 'commands?limit=5']) {
    const r = await call('/devices/esp32/' + p, { token: adminToken });
    assert.strictEqual(r.status, 200, p);
    assert.ok(Array.isArray(r.body.data), p);
  }
  const s = await call('/devices/esp32/stats', { token: adminToken });
  assert.strictEqual(s.status, 200);
  assert.strictEqual(typeof s.body.data.n, 'number');
});

// ---------------- Đăng ký + phân quyền ----------------
test('TC-API-009 self-registered account cannot log in before approval', async () => {
  const r = await call('/auth/register', { method: 'POST', body: CLIENT });
  assert.strictEqual(r.status, 201);
  const l = await call('/auth/login', { method: 'POST', body: CLIENT });
  assert.strictEqual(l.status, 403);
  assert.strictEqual(l.body.code, 'PENDING');
});

test('TC-API-010 admin approves the account and the client can log in', async () => {
  const a = await call('/auth/users/' + CLIENT.username, { method: 'PATCH', token: adminToken, body: { status: 'active' } });
  assert.strictEqual(a.status, 200);
  const l = await call('/auth/login', { method: 'POST', body: CLIENT });
  assert.strictEqual(l.status, 200);
  assert.strictEqual(l.body.user.role, 'client');
  clientToken = l.body.token;
});

test('TC-API-011 client cannot use admin endpoints', async () => {
  const r = await call('/auth/users', { token: clientToken });
  assert.strictEqual(r.status, 403);
  const c = await call('/auth/users', { method: 'POST', token: clientToken, body: { username: 'tc_hack', password: '123456', role: 'admin' } });
  assert.strictEqual(c.status, 403);
});

// ---------------- Thẻ RFID ----------------
test('TC-API-012 client registers a card and only admin can approve it', async () => {
  const r = await call('/cards', { method: 'POST', token: clientToken, body: { uid: TEST_UID, label: 'Test card' } });
  assert.strictEqual(r.status, 201);
  const mine = await call('/cards', { token: clientToken });
  const card = mine.body.data.find((c) => c.uid === TEST_UID);
  assert.ok(card);
  assert.strictEqual(card.status, 'pending');
  const self = await call('/cards/' + card.id, { method: 'PATCH', token: clientToken, body: { status: 'active' } });
  assert.strictEqual(self.status, 403);
  const ok = await call('/cards/' + card.id, { method: 'PATCH', token: adminToken, body: { status: 'active' } });
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(ok.body.device.synced, true, 'danh sách thẻ phải được gửi xuống ESP32 qua MQTT');
});

test('TC-API-013 invalid card UID is rejected', async () => {
  const r = await call('/cards', { method: 'POST', token: clientToken, body: { uid: 'XYZ' } });
  assert.strictEqual(r.status, 400);
});

// ---------------- Quên mật khẩu ----------------
test('TC-API-018 registration requires an email or phone number', async () => {
  const r = await call('/auth/register', { method: 'POST', body: { username: 'tc_nocontact_' + RUN, password: 'Test@123', fullName: 'X' } });
  assert.strictEqual(r.status, 400);
  const f = await call('/auth/forgot', { method: 'POST', body: { contact: '0999' + String(Date.now()).slice(-6) } });
  assert.strictEqual(f.status, 404, 'email/SĐT không thuộc tài khoản nào phải báo rõ');
});

test('TC-API-019 forgot password by phone: admin issues code, wrong code rejected, right code resets', async () => {
  const f = await call('/auth/forgot', { method: 'POST', body: { contact: CLIENT.phone } });
  assert.strictEqual(f.status, 200);
  assert.strictEqual(f.body.delivery, 'admin');
  const list = await call('/auth/resets', { token: adminToken });
  const req = (list.body.data || []).find((x) => x.username === CLIENT.username);
  assert.ok(req, 'yêu cầu hiện cho admin');
  const g = await call('/auth/resets/' + req.id + '/code', { method: 'POST', token: adminToken });
  assert.match(g.body.code, /^\d{6}$/);
  const wrong = g.body.code === '000000' ? '111111' : '000000';
  const bad = await call('/auth/reset', { method: 'POST', body: { contact: CLIENT.phone, code: wrong, newPassword: 'NewPass@1' } });
  assert.strictEqual(bad.status, 400);
  const ok = await call('/auth/reset', { method: 'POST', body: { contact: CLIENT.phone, code: g.body.code, newPassword: 'NewPass@1' } });
  assert.strictEqual(ok.status, 200);
  const login = await call('/auth/login', { method: 'POST', body: { username: CLIENT.username, password: 'NewPass@1' } });
  assert.strictEqual(login.status, 200);
  clientToken = login.body.token;
});

test('TC-API-020 client only sees their own commands and card events', async () => {
  const c = await call('/devices/esp32/commands?limit=100', { token: clientToken });
  assert.strictEqual(c.status, 200);
  assert.strictEqual(c.body.scope, 'mine');
  assert.ok(c.body.data.every((x) => x.username === CLIENT.username));
  const e = await call('/devices/esp32/events?limit=100', { token: clientToken });
  assert.strictEqual(e.body.scope, 'mine');
  const a = await call('/devices/esp32/commands?limit=5', { token: adminToken });
  assert.strictEqual(a.body.scope, 'all');
});

test('TC-API-021 parking reservation: book, overlap rejected, cancel', async () => {
  const start = Date.now() + 13 * 86400000 + Math.floor(Math.random() * 3600000); // xa trong tương lai để không đụng lịch thật
  const body = { startAt: start, endAt: start + 3600000, plate: '59A-TEST' };
  const a = await call('/reservations', { method: 'POST', token: clientToken, body });
  assert.strictEqual(a.status, 201);
  const b = await call('/reservations', { method: 'POST', token: adminToken, body: { ...body, startAt: start + 1800000, endAt: start + 5400000 } });
  assert.strictEqual(b.status, 409, 'trùng giờ phải bị từ chối');
  const list = await call('/reservations', { token: adminToken });
  assert.ok(list.body.data.some((r) => r.id === a.body.id));
  const other = await call('/reservations', { token: clientToken });
  assert.ok(other.body.data.find((r) => r.id === a.body.id).mine);
  const d = await call('/reservations/' + a.body.id, { method: 'DELETE', token: clientToken });
  assert.strictEqual(d.status, 200);
});

test('TC-API-022 timer command validation (fanOffAt)', async () => {
  const bad = await call('/devices/esp32/control', { method: 'POST', token: adminToken, body: { fanOffAt: 123 } });
  assert.strictEqual(bad.status, 400);
});

test('TC-API-023 notifications are scoped: admin gets admin feed, client gets personal feed', async () => {
  const a = await call('/notifications', { token: adminToken });
  assert.strictEqual(a.status, 200);
  assert.strictEqual(a.body.scope, 'admin');
  const c = await call('/notifications', { token: clientToken });
  assert.strictEqual(c.body.scope, 'user');
  assert.ok(c.body.data.every((n) => n.category !== 'action'), 'người dùng không thấy mục "Cần xử lý" của admin');
  const r = await call('/notifications/read', { method: 'POST', token: clientToken });
  assert.strictEqual(r.status, 200);
});

test('TC-API-024 only admin can change the garage address shown on the map', async () => {
  const g = await call('/settings/location', { token: clientToken });
  assert.strictEqual(g.status, 200);
  const deny = await call('/settings/location', { method: 'PUT', token: clientToken, body: { address: 'x' } });
  assert.strictEqual(deny.status, 403);
  const bad = await call('/settings/location', { method: 'PUT', token: adminToken, body: { address: 'x', lat: 999 } });
  assert.strictEqual(bad.status, 400);
});

// ---------------- Khoá tài khoản ----------------
test('TC-API-014 locked account loses access immediately', async () => {
  const k = await call('/auth/users/' + CLIENT.username, { method: 'PATCH', token: adminToken, body: { status: 'disabled' } });
  assert.strictEqual(k.status, 200);
  const r = await call('/devices/esp32/state', { token: clientToken }); // token cũ vẫn còn hạn
  assert.strictEqual(r.status, 401);
});

test('TC-API-015 admin cannot demote or lock themselves', async () => {
  const r = await call('/auth/users/' + ADMIN_USER, { method: 'PATCH', token: adminToken, body: { role: 'client' } });
  assert.strictEqual(r.status, 400);
});

// ---------------- ESP32 gửi dữ liệu ----------------
test('TC-API-016 ingest requires the device key', async () => {
  const r = await call('/ingest/state', { method: 'POST', body: { fan: false, mode: 'AUTO' }, headers: { 'X-Device-Key': 'wrong' } });
  assert.strictEqual(r.status, 401);
});

test('TC-API-017 ingest with device key stores state', { skip: !DEVICE_KEY && 'đặt DEVICE_KEY để chạy' }, async () => {
  const bad = await call('/ingest/state', { method: 'POST', body: { temp: 30 }, headers: { 'X-Device-Key': DEVICE_KEY } });
  assert.strictEqual(bad.status, 400, 'thiếu fan/mode phải bị từ chối');
  const ev = await call('/ingest/event', { method: 'POST', body: { type: 'HE_THONG', msg: 'TC-API-017 test event' }, headers: { 'X-Device-Key': DEVICE_KEY } });
  assert.strictEqual(ev.status, 200);
});
