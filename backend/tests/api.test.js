// =====================================================================
// Kiểm thử tự động REST API (node:test, không cần cài thêm).
// Yêu cầu: broker + backend + ESP32 (thật hoặc giả lập) đang chạy.
// Chạy:  npm test        (hoặc BASE_URL=http://172.20.10.2:3000 npm test)
// =====================================================================
const test = require('node:test');
const assert = require('node:assert');

const BASE = (process.env.BASE_URL || 'http://localhost:3000') + '/api/v1';
const USER = process.env.TEST_USER || 'admin';
const PASS = process.env.TEST_PASS || 'Admin@123';
let token;

async function call(path, { method = 'GET', body, auth = true, raw } = {}) {
  const t = Date.now();
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth && token ? { Authorization: 'Bearer ' + token } : {}) },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  return { status: res.status, body: await res.json().catch(() => ({})), ms: Date.now() - t };
}

test('TC-API-001 login with valid credentials returns a token', async () => {
  const r = await call('/auth/login', { method: 'POST', body: { username: USER, password: PASS }, auth: false });
  assert.strictEqual(r.status, 200);
  assert.ok(r.body.token && r.body.token.length > 20);
  assert.ok(r.ms < 1000, 'response time < 1 s');
  token = r.body.token;
});

test('TC-API-002 login with wrong password is rejected', async () => {
  const r = await call('/auth/login', { method: 'POST', body: { username: USER, password: 'WrongPass' }, auth: false });
  assert.strictEqual(r.status, 401);
  assert.strictEqual(r.body.token, undefined);
});

test('TC-API-003 telemetry endpoint requires authentication', async () => {
  const r = await call('/devices/esp32/telemetry', { auth: false });
  assert.strictEqual(r.status, 401);
  assert.strictEqual(r.body.data, undefined);
});

test('TC-API-004 state endpoint returns device state', async () => {
  const r = await call('/devices/esp32/state');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(typeof r.body.brokerOnline, 'boolean');
  assert.ok(r.body.state === null || typeof r.body.state.fan === 'boolean');
});

test('TC-API-005 invalid control command is rejected', async () => {
  const r = await call('/devices/esp32/control', { method: 'POST', body: { fan: 'yes', hack: 1 } });
  assert.strictEqual(r.status, 400);
});

test('TC-API-006 malformed JSON is rejected', async () => {
  const r = await call('/devices/esp32/control', { method: 'POST', raw: '{fan' });
  assert.strictEqual(r.status, 400);
});

test('TC-API-007 valid command is published and stored', async (t) => {
  const st = await call('/devices/esp32/state');
  if (!st.body.deviceOnline) return t.skip('ESP32 offline'); // không có thiết bị thì bỏ qua
  const r = await call('/devices/esp32/control', { method: 'POST', body: { ringMode: 'AUTO' } });
  assert.strictEqual(r.status, 202);
  const h = await call('/devices/esp32/commands?limit=1');
  assert.strictEqual(h.body.data[0].payload, '{"ringMode":"AUTO"}');
  assert.strictEqual(h.body.data[0].status, 'sent');
});

test('TC-API-008 history endpoints return lists', async () => {
  for (const p of ['/devices/esp32/telemetry?limit=5', '/devices/esp32/events?limit=5', '/devices/esp32/commands?limit=5']) {
    const r = await call(p);
    assert.strictEqual(r.status, 200);
    assert.ok(Array.isArray(r.body.data));
  }
});
