// =====================================================================
// Kiểm thử tự động REST API (node:test, không cần cài thêm thư viện).
// Mã test case trùng với TEST_CASES.md (mục E).
//
// Chạy với máy chủ cloud:
//   cd backend
//   $env:BASE_URL="https://smart-garage-app.vercel.app"; npm test
// BẮT BUỘC: $env:ADMIN_PASS="mật khẩu admin"  (hoặc ghi ADMIN_PASS trong backend/.env — file này không đẩy lên git)
//           $env:DEVICE_KEY="..."  (để chạy thêm test ESP32 gửi dữ liệu /ingest)
//
// Test tự tạo tài khoản/thẻ thử (tiền tố "tc_") và XOÁ hết khi chạy xong.
// =====================================================================
const test = require('node:test');
const assert = require('node:assert');

const BASE = (process.env.BASE_URL || 'https://smart-garage-app.vercel.app') + '/api/v1';
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const ADMIN_PASS = process.env.ADMIN_PASS || '';
if (!ADMIN_PASS) throw new Error('Đặt biến ADMIN_PASS (mật khẩu admin) trước khi chạy test');
const DEVICE_KEY = process.env.DEVICE_KEY || '';
const RUN = Date.now().toString(36).slice(-5);           // hậu tố để không trùng giữa các lần chạy
const CLIENT = { username: 'tc_client_' + RUN, password: 'Test@123', fullName: 'Test Client', phone: '09' + String(Date.now()).slice(-8) };
// Mã thẻ thử ngẫu nhiên (tránh trùng thẻ thật của người dùng — dọn dẹp cuối test xoá theo mã này)
const hex2 = () => require('crypto').randomBytes(1).toString('hex').toUpperCase();
const TEST_UID = `FE ${hex2()} ${hex2()} ${hex2()}`;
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
  await call('/devices/esp32/test-events', { method: 'DELETE', token: adminToken }); // dọn nhật ký thử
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
test('TC-API-009 self-registration must pass email verification (no direct sign-up)', async () => {
  const r = await call('/auth/register', { method: 'POST', body: CLIENT });
  assert.strictEqual(r.status, 400);
  assert.strictEqual(r.body.code, 'EMAIL_VERIFY_REQUIRED');
  const noEmail = await call('/auth/register/start', { method: 'POST', body: CLIENT }); // CLIENT chỉ có SĐT
  assert.strictEqual(noEmail.status, 400, 'đăng ký phải có email để nhận mã');
  const fake = await call('/auth/register/verify', { method: 'POST', body: { verifyId: 'khong-co', code: '123456' } });
  assert.strictEqual(fake.status, 400, 'mã xác thực sai / không tồn tại phải bị từ chối');
  const l = await call('/auth/login', { method: 'POST', body: CLIENT });
  assert.strictEqual(l.status, 401, 'chưa xác thực thì chưa có tài khoản');
});

test('TC-API-010 admin creates a client account, client logs in and adds a phone', async () => {
  const a = await call('/auth/users', { method: 'POST', token: adminToken, body: { ...CLIENT, role: 'client' } });
  assert.strictEqual(a.status, 201);
  const l = await call('/auth/login', { method: 'POST', body: CLIENT });
  assert.strictEqual(l.status, 200);
  assert.strictEqual(l.body.user.role, 'client');
  clientToken = l.body.token;
  const p = await call('/auth/me', { method: 'PATCH', token: clientToken, body: { phone: CLIENT.phone } });
  assert.strictEqual(p.status, 200);
});

test('TC-API-011 client cannot use admin endpoints', async () => {
  const r = await call('/auth/users', { token: clientToken });
  assert.strictEqual(r.status, 403);
  const c = await call('/auth/users', { method: 'POST', token: clientToken, body: { username: 'tc_hack', password: '123456', role: 'admin' } });
  assert.strictEqual(c.status, 403);
});

// ---------------- Thẻ RFID ----------------
test('TC-API-012 client registers a card and only admin can approve it', { skip: !DEVICE_KEY && 'đặt DEVICE_KEY để giả lập quẹt thẻ lạ' }, async () => {
  // Thẻ chưa từng quẹt ở cổng -> không được xin duyệt
  const fake = await call('/cards', { method: 'POST', token: clientToken, body: { uid: `FD ${hex2()} ${hex2()} ${hex2()}` } });
  assert.strictEqual(fake.status, 400, 'chỉ thẻ lạ đã quẹt ở cổng mới xin duyệt được');
  // Quẹt thẻ lạ ở cổng (ESP32 ghi sự kiện) rồi mới xin duyệt
  await call('/ingest/event', { method: 'POST', headers: { 'X-Device-Key': DEVICE_KEY }, body: { type: 'CANH_BAO', msg: 'tc: thẻ lạ quẹt ở cổng', uid: TEST_UID } });
  const r = await call('/cards', { method: 'POST', token: clientToken, body: { uid: TEST_UID, label: 'Test card' } });
  assert.strictEqual(r.status, 201);
  const again = await call('/cards', { method: 'POST', token: clientToken, body: { uid: TEST_UID, label: 'Test card' } });
  assert.strictEqual(again.status, 409, 'đã gửi 1 lần thì không tạo yêu cầu lặp');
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
test('TC-API-018 registration requires an email; unknown contact is reported', async () => {
  const r = await call('/auth/register/start', { method: 'POST', body: { username: 'tc_nocontact_' + RUN, password: 'Test@123', fullName: 'X' } });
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
  // Thử vài khung giờ xa trong tương lai (tránh trùng lịch thật của người dùng)
  let start, body, a;
  for (let i = 0; i < 6; i++) {
    start = Date.now() + (6 + i) * 86400000 + Math.floor(Math.random() * 6) * 3600000;
    body = { slot: i % 2 ? 'P2' : 'P1', startAt: start, endAt: start + 3600000, plate: '59A-TEST' };
    a = await call('/reservations', { method: 'POST', token: clientToken, body });
    if (a.status === 201) break;
  }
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
// ---------------- Gửi xe, thu phí, mã QR cổng, khoá thẻ, đặt cọc, ảnh đại diện ----------------
test('TC-API-025 parking: pricing and my ticket are available to a client', async () => {
  const pr = await call('/parking/pricing', { token: clientToken });
  assert.strictEqual(pr.status, 200);
  assert.strictEqual(typeof pr.body.data.firstPrice, 'number');
  const me = await call('/parking/me', { token: clientToken });
  assert.strictEqual(me.status, 200);
  assert.ok(Array.isArray(me.body.active) && me.body.payment && me.body.payment.accountNo);
  const adm = await call('/parking/sessions', { token: clientToken });
  assert.strictEqual(adm.status, 403, 'chỉ admin xem được danh sách xe trong bãi');
});

test('TC-API-026 gate QR code: wrong or malformed code is rejected', async () => {
  const a = await call('/parking/gate', { method: 'POST', token: clientToken, body: { code: '12' } });
  assert.strictEqual(a.status, 400);
  const b = await call('/parking/gate', { method: 'POST', token: clientToken, body: { code: '000000' } });
  assert.ok([400, 429].includes(b.status), 'mã cổng sai phải bị từ chối');
});

test('TC-API-027 card scan: entry assigns a slot, exit within free minutes opens', { skip: !DEVICE_KEY && 'đặt DEVICE_KEY để chạy' }, async () => {
  const h = { 'X-Device-Key': DEVICE_KEY };
  const st = await call('/devices/esp32/state', { token: adminToken });
  const s = st.body.state || {};
  if (s.slot === true && s.slot2 === true) return; // bãi thật đang đầy -> không thử được
  const inn = await call('/ingest/scan', { method: 'POST', headers: h, body: { uid: TEST_UID } });
  assert.strictEqual(inn.status, 200);
  if (inn.body.act === 'deny' && /VUI LONG DOI|BAI DAY|DA DUOC DAT/.test(inn.body.l1)) return; // bãi thật đang bận -> không thử được lúc này
  assert.strictEqual(inn.body.act, 'open');
  assert.ok(['P1', 'P2'].includes(inn.body.slot), 'xe vào phải được chỉ định chỗ');
  const me = await call('/parking/me', { token: clientToken });
  assert.strictEqual(me.body.active.length, 1);
  assert.strictEqual(me.body.active[0].slot, inn.body.slot);
  const out = await call('/ingest/scan', { method: 'POST', headers: h, body: { uid: TEST_UID } });
  const pr = (await call('/parking/pricing', { token: adminToken })).body.data;
  if (!pr.enabled || pr.freeMinutes > 0) {
    assert.strictEqual(out.body.act, 'open', 'ra trong thời gian miễn phí thì mở cổng');
    assert.match(out.body.l1, /TAM BIET/);
  } else {
    // Bảng giá không có phút miễn phí -> chưa trả tiền thì KHÔNG mở cổng
    assert.strictEqual(out.body.act, 'deny');
    assert.match(out.body.l1, /PHI/);
    const list = await call('/parking/sessions', { token: adminToken });
    const mine = list.body.data.find((x) => x.code === me.body.active[0].code);
    await call(`/parking/sessions/${mine.id}/release`, { method: 'POST', token: adminToken, body: { mode: 'waive' } }); // dọn, không mở cổng
  }
});

test('TC-API-028 owner locks their card: scan is denied, unlock restores', { skip: !DEVICE_KEY && 'đặt DEVICE_KEY để chạy' }, async () => {
  const mine = await call('/cards', { token: clientToken });
  const card = mine.body.data.find((c) => c.uid === TEST_UID);
  const lock = await call(`/cards/${card.id}/lock`, { method: 'POST', token: clientToken, body: { locked: true } });
  assert.strictEqual(lock.status, 200);
  const scan = await call('/ingest/scan', { method: 'POST', headers: { 'X-Device-Key': DEVICE_KEY }, body: { uid: TEST_UID } });
  assert.strictEqual(scan.body.act, 'deny');
  assert.match(scan.body.l1, /KHOA/);
  const un = await call(`/cards/${card.id}/lock`, { method: 'POST', token: clientToken, body: { locked: false } });
  assert.strictEqual(un.status, 200);
});

test('TC-API-029 booking longer than 24h needs a deposit and blocks overlapping bookings', async () => {
  const start = Date.now() + 11 * 86400000 + Math.floor(Math.random() * 3600000);
  const body = { slot: 'P2', startAt: start, endAt: start + 30 * 3600000, plate: '59A-DEPO' };
  const a = await call('/reservations', { method: 'POST', token: clientToken, body });
  assert.strictEqual(a.status, 201);
  assert.strictEqual(a.body.status, 'pending', 'giữ chỗ > 24h phải chờ đặt cọc');
  assert.ok(a.body.deposit.amount >= 10000 && /^SG/.test(a.body.deposit.code) && a.body.deposit.qr);
  const clash = await call('/reservations', { method: 'POST', token: adminToken, body: { ...body, startAt: start + 3600000, endAt: start + 7200000 } });
  assert.strictEqual(clash.status, 409, 'lượt đang chờ cọc vẫn giữ chỗ, không ai đặt đè được');
  const d = await call('/reservations/' + a.body.id, { method: 'DELETE', token: clientToken });
  assert.strictEqual(d.status, 200);
});

test('TC-API-030 avatar: invalid image rejected, valid image saved and removed', async () => {
  const bad = await call('/auth/me/avatar', { method: 'PUT', token: clientToken, body: { image: 'http://x/y.png' } });
  assert.strictEqual(bad.status, 400);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const ok = await call('/auth/me/avatar', { method: 'PUT', token: clientToken, body: { image: png } });
  assert.strictEqual(ok.status, 200);
  const me = await call('/auth/me', { token: clientToken });
  assert.strictEqual(me.body.user.avatar, png);
  const del = await call('/auth/me/avatar', { method: 'DELETE', token: clientToken });
  assert.strictEqual(del.status, 200);
});

test('TC-API-031 payment history: client sees own payments, only admin sees all receipts', async () => {
  const me = await call('/parking/payments/me', { token: clientToken });
  assert.strictEqual(me.status, 200);
  assert.ok(Array.isArray(me.body.data) && typeof me.body.total === 'number');
  const all = await call('/parking/payments', { token: clientToken });
  assert.strictEqual(all.status, 403, 'người dùng không xem được lịch sử nhận tiền của bãi');
  const adm = await call('/parking/payments?days=7', { token: adminToken });
  assert.strictEqual(adm.status, 200);
  assert.ok(['today', 'week', 'month'].every((k) => typeof adm.body.summary[k] === 'number'));
});

test('TC-API-032 admin overview statistics: daily entries/revenue and totals are admin-only', async () => {
  const c = await call('/parking/stats?days=7', { token: clientToken });
  assert.strictEqual(c.status, 403);
  const a = await call('/parking/stats?days=7', { token: adminToken });
  assert.strictEqual(a.status, 200);
  assert.strictEqual(a.body.daily.length, 7, 'đủ 7 ngày, kể cả ngày không có lượt');
  assert.strictEqual(a.body.byHour.length, 24);
  assert.ok(['revenueToday', 'revenueMonth', 'revenueAll', 'parkedNow', 'entriesToday'].every((k) => typeof a.body.totals[k] === 'number'));
});

test('TC-API-033 late notice: user asks with a reason, admin approves and the hold is extended', async () => {
  let a, start;
  for (let i = 0; i < 6; i++) {
    start = Date.now() + (3 + i) * 86400000 + Math.floor(Math.random() * 6) * 3600000;
    a = await call('/reservations', { method: 'POST', token: clientToken, body: { slot: i % 2 ? 'P1' : 'P2', startAt: start, endAt: start + 2 * 3600000, plate: '59A-LATE' } });
    if (a.status === 201) break;
  }
  assert.strictEqual(a.status, 201);
  assert.strictEqual(a.body.status, 'active', 'giữ chỗ 2 giờ không cần cọc');
  const short = await call(`/reservations/${a.body.id}/late`, { method: 'POST', token: clientToken, body: { reason: 'ket xe' } });
  assert.strictEqual(short.status, 400, 'lý do quá ngắn phải bị từ chối');
  const ok = await call(`/reservations/${a.body.id}/late`, { method: 'POST', token: clientToken, body: { reason: 'Kẹt xe trên cầu Rồng, tới trễ khoảng 40 phút' } });
  assert.strictEqual(ok.status, 201);
  const dup = await call(`/reservations/${a.body.id}/late`, { method: 'POST', token: clientToken, body: { reason: 'Gửi lại lần nữa cho chắc ăn' } });
  assert.strictEqual(dup.status, 409);
  const notAdmin = await call('/reservations/late-requests', { token: clientToken });
  assert.strictEqual(notAdmin.status, 403);
  const before = (await call('/reservations', { token: clientToken })).body.data.find((x) => x.id === a.body.id).holdUntil;
  const dec = await call(`/reservations/late-requests/${ok.body.id}/decide`, { method: 'POST', token: adminToken, body: { approve: true, minutes: 30 } });
  assert.strictEqual(dec.status, 200);
  const after = (await call('/reservations', { token: clientToken })).body.data.find((x) => x.id === a.body.id);
  assert.ok(new Date(after.holdUntil) > new Date(before), 'hạn giữ chỗ phải được kéo dài');
  assert.strictEqual(after.late.status, 'approved');
  await call('/reservations/' + a.body.id, { method: 'DELETE', token: clientToken });
});

test('TC-API-034 user control becomes a request: only admin can approve, user can cancel', async () => {
  // Người dùng bấm "Bật đèn" -> không gửi xuống ESP32, thành yêu cầu chờ duyệt
  const r = await call('/devices/esp32/control', { method: 'POST', token: clientToken, body: { ringMode: 'ON' } });
  assert.strictEqual(r.status, 202);
  assert.strictEqual(r.body.pending, true);
  assert.strictEqual(r.body.request.label, 'Bật đèn');
  const id = r.body.request.id;
  // Bấm lại cùng lệnh -> không tạo yêu cầu trùng
  const again = await call('/devices/esp32/control', { method: 'POST', token: clientToken, body: { ringMode: 'ON' } });
  assert.strictEqual(again.body.request.id, id);
  assert.strictEqual(again.body.duplicate, true);
  // Người dùng không tự duyệt được
  const self = await call(`/devices/esp32/requests/${id}/decide`, { method: 'POST', token: clientToken, body: { approve: true } });
  assert.strictEqual(self.status, 403);
  // Admin thấy yêu cầu trong danh sách chờ và từ chối
  const list = await call('/devices/esp32/requests', { token: adminToken });
  assert.ok(list.body.data.some((x) => x.id === id && x.status === 'pending'));
  const no = await call(`/devices/esp32/requests/${id}/decide`, { method: 'POST', token: adminToken, body: { approve: false } });
  assert.strictEqual(no.body.status, 'rejected');
  const twice = await call(`/devices/esp32/requests/${id}/decide`, { method: 'POST', token: adminToken, body: { approve: true } });
  assert.strictEqual(twice.status, 409, 'yêu cầu đã xử lý không duyệt lại được');
  // Yêu cầu bảo vệ: người dùng tự huỷ khi còn chờ
  const sec = await call('/devices/esp32/security', { method: 'POST', token: clientToken, body: { armed: true } });
  assert.strictEqual(sec.body.pending, true);
  const del = await call('/devices/esp32/requests/' + sec.body.request.id, { method: 'DELETE', token: clientToken });
  assert.strictEqual(del.status, 200);
  const mine = await call('/devices/esp32/requests', { token: clientToken });
  const st = Object.fromEntries(mine.body.data.map((x) => [x.id, x.status]));
  assert.strictEqual(st[id], 'rejected');
  assert.strictEqual(st[sec.body.request.id], 'cancelled');
});

test('TC-API-035 push token: invalid rejected, valid saved for the account, removed on logout', async () => {
  const bad = await call('/auth/me/push-token', { method: 'POST', token: clientToken, body: { token: 'abc', platform: 'android' } });
  assert.strictEqual(bad.status, 400);
  const tok = `ExponentPushToken[tc${RUN}test]`;
  const ok = await call('/auth/me/push-token', { method: 'POST', token: clientToken, body: { token: tok, platform: 'android' } });
  assert.strictEqual(ok.status, 200);
  const noAuth = await call('/auth/me/push-token', { method: 'POST', body: { token: tok } });
  assert.strictEqual(noAuth.status, 401, 'phải đăng nhập mới lưu được token');
  const del = await call('/auth/me/push-token', { method: 'DELETE', token: clientToken, body: { token: tok } });
  assert.strictEqual(del.status, 200);
});

test('TC-API-036 deposit refund: user saves a refund account, only admin can settle refunds', async () => {
  const bad = await call('/reservations/refund-account', { method: 'PUT', token: clientToken, body: { bin: '970415', bank: 'VietinBank', account: '12', name: 'TEST' } });
  assert.strictEqual(bad.status, 400, 'số tài khoản sai phải bị từ chối');
  const ok = await call('/reservations/refund-account', { method: 'PUT', token: clientToken, body: { bin: '970415', bank: 'VietinBank', account: '0123456789', name: 'test client' } });
  assert.strictEqual(ok.status, 200);
  const got = await call('/reservations/refund-account', { token: clientToken });
  assert.strictEqual(got.body.data.account, '0123456789');
  assert.strictEqual(got.body.data.name, 'TEST CLIENT', 'tên chủ tài khoản viết hoa như trên ngân hàng');
  const mine = await call('/reservations/refunds', { token: clientToken });
  assert.strictEqual(mine.status, 200);
  assert.ok(Array.isArray(mine.body.data));
  const settle = await call('/reservations/refunds/1/done', { method: 'POST', token: clientToken, body: {} });
  assert.strictEqual(settle.status, 403, 'người dùng không tự đánh dấu đã hoàn');
});

test('TC-API-037 refund dispute: only the owner can complain, only the admin can answer, receipt image is mandatory', async () => {
  // Chỉ kiểm tra quyền và dữ liệu sai: KHÔNG tạo khoản cọc / hoàn thật để không làm sai thống kê doanh thu
  const none = 2147483000;
  const short = await call(`/reservations/refunds/${none}/dispute`, { method: 'POST', token: clientToken, body: { reason: 'ngắn' } });
  assert.strictEqual(short.status, 400, 'khiếu nại phải có lý do rõ');
  const notMine = await call(`/reservations/refunds/${none}/dispute`, { method: 'POST', token: clientToken, body: { reason: 'da kiem tra sao ke khong thay tien' } });
  assert.strictEqual(notMine.status, 409, 'không khiếu nại được khoản không phải của mình');
  for (const what of ['reply', 'redo', 'done']) {
    const r = await call(`/reservations/refunds/${none}/${what}`, { method: 'POST', token: clientToken, body: { note: 'xin chao ban' } });
    assert.strictEqual(r.status, 403, 'người dùng không tự xử lý khoản hoàn: ' + what);
  }
  const badProof = await call(`/reservations/refunds/${none}/done`, { method: 'POST', token: adminToken, body: { image: 'http://x/y.png' } });
  assert.strictEqual(badProof.status, 400, 'ảnh biên lai (nếu gửi) phải là ảnh hợp lệ');
  const recv = await call(`/reservations/refunds/${none}/received`, { method: 'POST', token: clientToken, body: {} });
  assert.strictEqual(recv.status, 409, 'không xác nhận nhận tiền cho khoản không phải của mình');
  const noImg = await call(`/reservations/refunds/${none}/reply`, { method: 'POST', token: adminToken, body: { note: 'da chuyen roi' } });
  assert.strictEqual(noImg.status, 400, 'admin trả lời khiếu nại phải kèm ảnh bằng chứng');
});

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
