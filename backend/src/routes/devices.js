// /api/v1/devices/esp32 — trạng thái, cấu hình realtime, lịch sử, gửi lệnh (đều cần đăng nhập)
const express = require('express');
const config = require('../config');
const { query, TS } = require('../db');
const { requireAuth } = require('../auth');
const { publishOnce } = require('../mqttPublish');
const { validateControl, validateSecurity } = require('../validate');
const parking = require('../parking');

const router = express.Router();
router.use(requireAuth);

// Đọc tham số limit an toàn (1..max)
const limitOf = (v, def, max) => Math.min(Math.max(parseInt(v, 10) || def, 1), max);

async function readDevice() {
  const row = (await query('SELECT state, updated_at FROM device_state WHERE id = 1'))[0];
  if (!row) return { state: null, lastStateAt: null, deviceOnline: false };
  const t = new Date(row.updated_at).getTime();
  return { state: row.state, lastStateAt: t, deviceOnline: Date.now() - t < config.deviceStaleMs };
}

// GET /api/v1/devices/esp32/state — trạng thái mới nhất (ESP32 gửi lên 30 giây/lần)
router.get('/esp32/state', async (req, res) => {
  res.json({ ok: true, ...(await readDevice()) });
});

// GET /api/v1/devices/esp32/mqtt-config — thông tin để app nhận REALTIME thẳng từ broker
// Tài khoản trả về chỉ có quyền ĐỌC (subscribe); chỉ cấp cho người đã đăng nhập.
router.get('/esp32/mqtt-config', (req, res) => {
  const u = new URL(config.mqttWeb.url);
  res.json({
    ok: true,
    host: u.hostname,
    port: Number(u.port) || (u.protocol === 'wss:' ? 443 : 80),
    path: u.pathname || '/mqtt',
    tls: u.protocol === 'wss:',
    username: config.mqttWeb.username,
    password: config.mqttWeb.password,
    topics: config.topics,
  });
});

// GET /api/v1/devices/esp32/telemetry?limit=100 — lịch sử cảm biến (mới nhất trước)
router.get('/esp32/telemetry', async (req, res) => {
  const rows = await query(
    `SELECT id, ${TS}, temp, hum, fan, mode, armed, alarm, ring_on, motion, door, slot FROM telemetry ORDER BY id DESC LIMIT $1`,
    [limitOf(req.query.limit, 100, 1000)]
  );
  res.json({ ok: true, count: rows.length, data: rows });
});

// GET /api/v1/devices/esp32/telemetry/series?hours=24 — số liệu cảm biến gom theo khung (biểu đồ sóng)
//   ~48 khung: nhiệt độ / độ ẩm trung bình; quạt, đèn, cửa mở, trời tối, có chuyển động = % thời gian; xe trong bãi trung bình
router.get('/esp32/telemetry/series', async (req, res) => {
  const hours = [6, 24, 168].includes(parseInt(req.query.hours, 10)) ? parseInt(req.query.hours, 10) : 24;
  const step = Math.round((hours * 3600) / 48); // giây mỗi khung
  const rows = await query(
    `SELECT (floor(extract(epoch FROM ts) / $2) * $2)::bigint AS t, COUNT(*)::int AS n,
            ROUND(AVG(temp)::numeric, 1)::float AS temp, ROUND(AVG(hum)::numeric, 0)::float AS hum,
            ROUND(AVG(fan::int) * 100)::int AS fan, ROUND(AVG(ring_on::int) * 100)::int AS light,
            ROUND(AVG((door IS NOT NULL AND door <> 'CLOSED')::int) * 100)::int AS door,
            ROUND(AVG(motion::int) * 100)::int AS motion, ROUND(AVG(dark::int) * 100)::int AS dark,
            ROUND(AVG(COALESCE(slot::int, 0) + COALESCE(slot2::int, 0))::numeric, 1)::float AS cars
     FROM telemetry WHERE ts > now() - make_interval(hours => $1) GROUP BY 1 ORDER BY 1`, [hours, step]);
  res.json({ ok: true, hours, step, now: Math.floor(Date.now() / 1000), data: rows.map((r) => ({ ...r, t: Number(r.t) })) });
});

// GET /api/v1/devices/esp32/events?limit=50&type=RFID
//   Admin: xem toàn bộ nhật ký. Người dùng (client): chỉ thấy lượt quẹt thẻ của THẺ MÌNH.
router.get('/esp32/events', async (req, res) => {
  const limit = limitOf(req.query.limit, 50, 500);
  const where = [];
  const args = [];
  if (req.query.type) { args.push(String(req.query.type)); where.push(`type = $${args.length}`); }
  if (req.user.role !== 'admin') {
    args.push(req.user.id);
    where.push(`uid IS NOT NULL AND uid IN (SELECT uid FROM cards WHERE owner_id = $${args.length})`);
  }
  args.push(limit);
  const rows = await query(
    `SELECT id, ${TS}, type, msg FROM events ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT $${args.length}`,
    args
  );
  res.json({ ok: true, count: rows.length, data: rows, scope: req.user.role === 'admin' ? 'all' : 'mine' });
});

// DELETE /api/v1/devices/esp32/test-events — admin: xoá sự kiện / lệnh do bộ kiểm thử tự động tạo (tài khoản tc_*)
//   để nhật ký và tab Cảnh báo chỉ còn dữ liệu thật
router.delete('/esp32/test-events', async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ ok: false, error: 'Chỉ quản trị viên' });
  const ev = await query(
    // chỉ đúng câu do bộ test tạo ra (không dò chữ chung chung -> không xoá nhầm nhật ký thật)
    `DELETE FROM events WHERE msg LIKE 'tc:%' OR msg LIKE 'tc\\_client\\_%' OR msg LIKE '%Test card của Test Client%' OR msg LIKE 'Test Client qu%' RETURNING id`);
  const cm = await query(`DELETE FROM commands WHERE username LIKE 'tc\\_%' RETURNING id`);
  res.json({ ok: true, events: ev.length, commands: cm.length });
});

// GET /api/v1/devices/esp32/commands?limit=50 — lịch sử lệnh
//   Admin: lệnh của mọi người. Người dùng: chỉ lệnh do chính mình gửi.
router.get('/esp32/commands', async (req, res) => {
  const limit = limitOf(req.query.limit, 50, 500);
  const rows = req.user.role === 'admin'
    ? await query(`SELECT id, ${TS}, username, topic, payload, status, error FROM commands ORDER BY id DESC LIMIT $1`, [limit])
    : await query(`SELECT id, ${TS}, username, topic, payload, status, error FROM commands WHERE username = $1 ORDER BY id DESC LIMIT $2`,
        [req.user.username, limit]);
  res.json({ ok: true, count: rows.length, data: rows, scope: req.user.role === 'admin' ? 'all' : 'mine' });
});

// GET /api/v1/devices/esp32/stats — thống kê 24 giờ (số báo động: admin = toàn hệ thống, người dùng = liên quan tới mình)
router.get('/esp32/stats', async (req, res) => {
  const [s] = await query(
    `SELECT COUNT(*)::int AS n, ROUND(MIN(temp)::numeric,1)::float AS "minTemp", ROUND(MAX(temp)::numeric,1)::float AS "maxTemp",
            ROUND(AVG(temp)::numeric,1)::float AS "avgTemp", ROUND(AVG(hum)::numeric,0)::float AS "avgHum"
     FROM telemetry WHERE ts >= now() - interval '1 day'`
  );
  const [a] = req.user.role === 'admin'
    ? await query(`SELECT COUNT(*)::int AS n FROM events WHERE type = 'BAO_DONG' AND ts >= now() - interval '1 day'`)
    : await query(`SELECT COUNT(*)::int AS n FROM events e WHERE e.type = 'BAO_DONG' AND e.ts >= now() - interval '1 day' AND (e.uid IN (SELECT uid FROM cards WHERE owner_id = $1)
           OR EXISTS (SELECT 1 FROM parking_sessions s WHERE s.user_id = $1 AND s.entered_at <= e.ts
                      AND (s.exited_at IS NULL OR s.exited_at >= e.ts)))`, [req.user.id]);
  res.json({ ok: true, data: { ...s, alarms: a.n } });
});

// Gửi 1 lệnh đã kiểm tra: ESP32 online -> publish QoS 1 -> ghi lịch sử lệnh (đứng tên `username`)
async function execCommand(username, topic, value) {
  const payload = JSON.stringify(value);
  const log = (status, error = null) =>
    query('INSERT INTO commands (username, topic, payload, status, error) VALUES ($1,$2,$3,$4,$5) RETURNING id', [
      username, topic, payload, status, error,
    ]);
  const dev = await readDevice();
  if (!dev.deviceOnline) {
    await log('failed', 'ESP32 offline');
    return { ok: false, status: 409, error: 'ESP32 đang offline' };
  }
  try {
    await publishOnce(topic, value);
  } catch (e) {
    await log('failed', e.message);
    return { ok: false, status: e.status || 502, error: e.message };
  }
  const [row] = await log('sent');
  return { ok: true, id: row.id };
}

const KINDS = {
  control: { topic: () => config.topics.cmdControl, check: validateControl },
  security: { topic: () => config.topics.cmdSecurity, check: validateSecurity },
};

// Tên dễ đọc của một lệnh (hiện cho admin duyệt / người dùng theo dõi)
function labelOf(v) {
  const t = [];
  if (v.door) t.push(v.door === 'OPEN' ? 'Mở cổng (cho khách)' : 'Đóng cổng');
  if ('fan' in v) t.push(v.fan ? 'Bật quạt' : 'Tắt quạt');
  else if (v.mode) t.push(v.mode === 'AUTO' ? 'Quạt tự động' : 'Quạt thủ công');
  if (v.ringMode) t.push({ ON: 'Bật đèn', OFF: 'Tắt đèn', AUTO: 'Đèn tự động' }[v.ringMode]);
  if ('scheduleEnabled' in v || v.scheduleStart) {
    t.push(v.scheduleEnabled === false ? 'Tắt lịch đèn' : v.scheduleStart ? `Lịch đèn ${v.scheduleStart}–${v.scheduleEnd}` : 'Bật lịch đèn');
  }
  const at = (x) => new Date(x * 1000).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
  if ('fanOffAt' in v) t.push(v.fanOffAt ? `Hẹn tắt quạt lúc ${at(v.fanOffAt)}` : 'Huỷ hẹn tắt quạt');
  if ('lightOffAt' in v) t.push(v.lightOffAt ? `Hẹn tắt đèn lúc ${at(v.lightOffAt)}` : 'Huỷ hẹn tắt đèn');
  if ('armed' in v) t.push(v.armed ? 'Bật bảo vệ' : 'Tắt bảo vệ / tắt còi');
  return t.join(' · ') || 'Lệnh điều khiển';
}

// Phí gửi xe còn nợ của chính người dùng (không được mở cổng từ app khi còn nợ)
async function dueOf(user) {
  const pricing = await parking.getPricing();
  const [s] = await query(
    `SELECT * FROM parking_sessions WHERE user_id = $1 AND status IN ('parked','debt') ORDER BY id DESC LIMIT 1`, [user.id]);
  const due = !s ? 0 : s.status === 'debt' ? s.fee - s.paid_amount : parking.billOf(s, pricing, user.role).due;
  return due > 0 ? `Bạn cần thanh toán ${parking.fmtVnd(due)} phí gửi xe (mã ${s.code}) trước khi mở cổng` : null;
}

const REQUEST_TTL_MIN = 10; // chờ quá 10 phút -> hết hạn (lệnh cổng/quạt không còn đúng lúc nữa)
const expireRequests = () => query(
  `UPDATE control_requests SET status = 'expired', decided_at = now()
   WHERE status = 'pending' AND created_at < now() - make_interval(mins => $1)`, [REQUEST_TTL_MIN]).catch(() => {});

// Admin: gửi lệnh ngay. Người dùng: chỉ được XEM — thao tác thành yêu cầu chờ admin duyệt.
async function handle(req, res, kind) {
  const k = KINDS[kind];
  const v = k.check(req.body);
  if (!v.ok) return res.status(400).json({ ok: false, error: v.error });
  if (req.user.role === 'admin') {
    const r = await execCommand(req.user.username, k.topic(), v.value);
    if (!r.ok) return res.status(r.status).json({ ok: false, error: r.error });
    return res.status(202).json({ ok: true, command: { id: r.id, topic: k.topic(), payload: v.value } });
  }
  if (v.value.door === 'OPEN') {
    const owe = await dueOf(req.user);
    if (owe) return res.status(402).json({ ok: false, error: owe });
  }
  await expireRequests();
  const label = labelOf(v.value);
  const payload = JSON.stringify(v.value);
  // Bấm lại cùng một lệnh khi đang chờ -> không tạo yêu cầu trùng
  const [dup] = await query(
    `SELECT id, label FROM control_requests WHERE user_id = $1 AND kind = $2 AND payload = $3::jsonb AND status = 'pending' LIMIT 1`,
    [req.user.id, kind, payload]);
  if (dup) return res.status(202).json({ ok: true, pending: true, duplicate: true, request: { id: dup.id, label: dup.label, status: 'pending' } });
  const [pend] = await query(`SELECT COUNT(*)::int AS n FROM control_requests WHERE user_id = $1 AND status = 'pending'`, [req.user.id]);
  if (pend.n >= 5) return res.status(429).json({ ok: false, error: 'Bạn đang có 5 yêu cầu chờ admin duyệt — hãy chờ hoặc huỷ bớt' });
  const [row] = await query(
    `INSERT INTO control_requests (user_id, kind, payload, label) VALUES ($1,$2,$3::jsonb,$4) RETURNING id`,
    [req.user.id, kind, payload, label]);
  const [me] = await query('SELECT full_name FROM users WHERE id = $1', [req.user.id]);
  const who = (me && me.full_name) || req.user.username;
  if (!req.user.username.startsWith('tc_')) await parking.notice(null, 'warn', `Yêu cầu điều khiển: ${label}`, `${who} muốn "${label}". Duyệt hoặc từ chối ở trang Xử lý yêu cầu.`, 'requests').catch(() => {});
  res.status(202).json({ ok: true, pending: true, request: { id: row.id, label, status: 'pending' } });
}

// POST /api/v1/devices/esp32/control  {"fan":true} | {"mode":"AUTO"} | {"ringMode":"ON"} | {"door":"OPEN"} | hẹn giờ
router.post('/esp32/control', (req, res) => handle(req, res, 'control'));

// POST /api/v1/devices/esp32/security  {"armed":true}
router.post('/esp32/security', (req, res) => handle(req, res, 'security'));

// GET /api/v1/devices/esp32/requests — admin: yêu cầu đang chờ + 15 đã xử lý gần nhất; người dùng: của mình (24 giờ)
router.get('/esp32/requests', async (req, res) => {
  await expireRequests();
  const admin = req.user.role === 'admin';
  const cols = `r.id, r.kind, r.payload, r.label, r.status, r.error, r.decided_by AS "decidedBy",
    to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "createdAt",
    to_char(r.decided_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "decidedAt",
    u.username, u.full_name AS "fullName", left(md5(u.avatar), 10) AS "avatarV"`;
  const rows = admin
    ? await query(`(SELECT ${cols} FROM control_requests r JOIN users u ON u.id = r.user_id WHERE r.status = 'pending' ORDER BY r.id)
                   UNION ALL
                   (SELECT ${cols} FROM control_requests r JOIN users u ON u.id = r.user_id WHERE r.status <> 'pending' ORDER BY r.id DESC LIMIT 15)`)
    : await query(`SELECT ${cols} FROM control_requests r JOIN users u ON u.id = r.user_id
                   WHERE r.user_id = $1 AND r.created_at > now() - interval '1 day' ORDER BY r.id DESC LIMIT 10`, [req.user.id]);
  // Ảnh đại diện: chỉ gửi đường dẫn (kèm mã phiên bản) — app tải 1 lần qua GET /auth/avatar/:username
  const data = rows.map(({ avatarV, ...r }) => ({ ...r, avatar: avatarV ? `/auth/avatar/${encodeURIComponent(r.username)}?v=${avatarV}` : null }));
  res.json({ ok: true, ttlMinutes: REQUEST_TTL_MIN, data, pending: data.filter((r) => r.status === 'pending').length });
});

// POST /api/v1/devices/esp32/requests/:id/decide {approve} — admin duyệt: gửi lệnh thay người dùng
router.post('/esp32/requests/:id/decide', async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ ok: false, error: 'Chỉ quản trị viên được duyệt lệnh điều khiển' });
  await expireRequests();
  const approve = req.body && req.body.approve === true;
  // Khoá yêu cầu trước (2 admin bấm cùng lúc cũng chỉ gửi 1 lần)
  const [r] = await query(
    `UPDATE control_requests SET status = 'running', decided_by = $2, decided_at = now()
     WHERE id = $1 AND status = 'pending' RETURNING *`, [parseInt(req.params.id, 10) || 0, req.user.username]);
  if (!r) return res.status(409).json({ ok: false, error: 'Yêu cầu không còn chờ duyệt (đã xử lý, hết hạn hoặc bị huỷ)' });
  const [u] = await query('SELECT id, username, role, full_name FROM users WHERE id = $1', [r.user_id]);
  const finish = (status, error = null) => query('UPDATE control_requests SET status = $2, error = $3 WHERE id = $1', [r.id, status, error]);
  if (!approve) {
    await finish('rejected');
    await parking.notice(r.user_id, 'warn', 'Yêu cầu bị từ chối', `Admin không duyệt "${r.label}".`, 'overview').catch(() => {});
    return res.json({ ok: true, status: 'rejected' });
  }
  const k = KINDS[r.kind];
  const v = k ? k.check(r.payload) : { ok: false, error: 'Loại lệnh không hợp lệ' };
  let out = v.ok ? null : { ok: false, status: 400, error: v.error };
  if (!out && v.value.door === 'OPEN' && u && u.role !== 'admin') {
    // Mở cổng theo yêu cầu người dùng = mở cho khách của họ -> lượt của khách tính phí vào tài khoản người đó
    const owe = await dueOf(u);
    if (owe) out = { ok: false, status: 402, error: owe };
    else if (!(await readDevice()).deviceOnline) out = { ok: false, status: 409, error: 'ESP32 đang offline' };
    else {
      const g = await parking.handleAppDoor(u, u.full_name || u.username);
      if (!g.ok) out = { ok: false, status: g.status, error: g.error };
      else parking.oled(g.l1, g.l2).catch(() => {});
    }
  }
  if (!out) out = await execCommand(u ? u.username : req.user.username, k.topic(), v.value);
  if (!out.ok) {
    await finish('failed', out.error);
    await parking.notice(r.user_id, 'warn', 'Không thực hiện được yêu cầu', `"${r.label}": ${out.error}`, 'overview').catch(() => {});
    return res.status(out.status || 409).json({ ok: false, error: out.error });
  }
  await finish('done');
  await parking.notice(r.user_id, 'info', 'Admin đã duyệt yêu cầu', `Đã thực hiện "${r.label}".`, 'overview').catch(() => {});
  res.json({ ok: true, status: 'done' });
});

// DELETE /api/v1/devices/esp32/requests/:id — người dùng huỷ yêu cầu đang chờ của mình
router.delete('/esp32/requests/:id', async (req, res) => {
  const rows = await query(
    `UPDATE control_requests SET status = 'cancelled', decided_at = now() WHERE id = $1 AND user_id = $2 AND status = 'pending' RETURNING id`,
    [parseInt(req.params.id, 10) || 0, req.user.id]);
  if (!rows.length) return res.status(404).json({ ok: false, error: 'Không có yêu cầu đang chờ này' });
  res.json({ ok: true });
});

module.exports = router;
