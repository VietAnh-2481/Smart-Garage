// =====================================================================
// mqttBridge.js — Cầu nối MQTT <-> Backend.
//  - Subscribe garage/esp32/# : nhận state / status / event từ ESP32
//  - Lưu lịch sử vào SQLite
//  - Đẩy dữ liệu realtime cho website/app qua WebSocket (hàm broadcast)
//  - Publish lệnh điều khiển từ REST API xuống ESP32 (QoS 1)
// =====================================================================
const mqtt = require('mqtt');
const config = require('./config');
const { q } = require('./db');
const { parseState } = require('./validate');

const T = config.topics;

const live = {
  brokerOnline: false,
  deviceStatus: 'unknown', // online / offline (LWT)
  state: null,             // trạng thái mới nhất
  lastStateAt: 0,
};

let broadcast = () => {};
let lastSaved = { at: 0, key: '' };
let lastHealth = '';

function deviceOnline() {
  return live.brokerOnline && live.deviceStatus !== 'offline' && Date.now() - live.lastStateAt < config.deviceStaleMs;
}

function health() {
  return { brokerOnline: live.brokerOnline, deviceOnline: deviceOnline(), deviceStatus: live.deviceStatus, lastStateAt: live.lastStateAt || null };
}

function logEvent(type, msg) {
  q.insertEvent.run(type, msg);
  broadcast({ type: 'event', data: { ts: new Date().toISOString(), type, msg } });
}

// Lưu telemetry: tối đa 10s/lần, hoặc ngay khi quạt/chế độ/bảo vệ/báo động đổi
function maybeSaveTelemetry(s) {
  const key = [s.fan, s.mode, s.armed, s.alarm, s.ringOn].join('|');
  const now = Date.now();
  if (now - lastSaved.at < config.telemetryEveryMs && key === lastSaved.key) return;
  lastSaved = { at: now, key };
  q.insertTelemetry.run(
    typeof s.temp === 'number' ? s.temp : null,
    typeof s.hum === 'number' ? s.hum : null,
    s.fan ? 1 : 0, s.mode, s.armed ? 1 : 0, s.alarm ? 1 : 0, s.ringOn ? 1 : 0, s.motion ? 1 : 0
  );
}

const client = mqtt.connect(config.mqtt.url, {
  clientId: 'backend-' + Math.random().toString(16).slice(2, 8),
  username: config.mqtt.username,
  password: config.mqtt.password,
  reconnectPeriod: 3000, // mất broker -> tự kết nối lại mỗi 3 giây
  connectTimeout: 5000,
});

client.on('connect', () => {
  live.brokerOnline = true;
  console.log('[MQTT] Đã kết nối broker', config.mqtt.url);
  client.subscribe(`${T.base}/#`, { qos: 1 }, (err) => {
    if (err) console.log('[MQTT] Subscribe lỗi (kiểm tra ACL):', err.message);
    else console.log('[MQTT] Đã subscribe', `${T.base}/#`);
  });
  logEvent('HE_THONG', 'Backend đã kết nối MQTT broker');
});
client.on('reconnect', () => console.log('[MQTT] Đang kết nối lại broker...'));
client.on('close', () => {
  if (live.brokerOnline) console.log('[MQTT] Mất kết nối broker');
  live.brokerOnline = false;
});
client.on('error', (e) => console.log('[MQTT] Lỗi:', e.message));

client.on('message', (topic, buf) => {
  const text = buf.toString();
  if (topic === T.state) {
    try {
      const s = parseState(text);
      live.state = s;
      live.lastStateAt = Date.now();
      maybeSaveTelemetry(s);
      broadcast({ type: 'state', data: s });
    } catch (e) {
      console.log('[MQTT] Bỏ qua state không hợp lệ:', e.message);
    }
  } else if (topic === T.status) {
    live.deviceStatus = text === 'online' ? 'online' : 'offline';
    logEvent('THIET_BI', 'ESP32 ' + live.deviceStatus.toUpperCase());
  } else if (topic === T.event) {
    let e;
    try { e = JSON.parse(text); } catch (_) { e = { type: 'SU_KIEN', msg: text }; }
    logEvent(String(e.type || 'SU_KIEN'), String(e.msg || text).slice(0, 300));
  }
});

// Mỗi giây kiểm tra trạng thái kết nối; đổi thì báo cho client
setInterval(() => {
  const h = JSON.stringify(health());
  const key = h.replace(/"lastStateAt":\d+/, '');
  if (key !== lastHealth) {
    lastHealth = key;
    broadcast({ type: 'health', data: health() });
  }
}, 1000);

// Gửi lệnh xuống ESP32. Promise xong khi broker xác nhận (QoS 1).
function publishCommand(topic, payload, username) {
  return new Promise((resolve, reject) => {
    const json = JSON.stringify(payload);
    if (!live.brokerOnline) {
      q.insertCommand.run(username, topic, json, 'failed', 'Backend chưa kết nối broker');
      return reject(Object.assign(new Error('Backend chưa kết nối MQTT broker'), { status: 503 }));
    }
    if (!deviceOnline()) {
      q.insertCommand.run(username, topic, json, 'failed', 'ESP32 offline');
      return reject(Object.assign(new Error('ESP32 đang offline'), { status: 409 }));
    }
    client.publish(topic, json, { qos: 1 }, (err) => {
      if (err) {
        q.insertCommand.run(username, topic, json, 'failed', err.message);
        return reject(Object.assign(new Error('Gửi MQTT thất bại: ' + err.message), { status: 502 }));
      }
      const info = q.insertCommand.run(username, topic, json, 'sent', null);
      logEvent('LENH', `${username} gửi ${json} → ${topic}`);
      resolve({ id: Number(info.lastInsertRowid), topic, payload });
    });
  });
}

module.exports = {
  live,
  health,
  publishCommand,
  setBroadcaster: (fn) => { broadcast = fn; },
  close: () => client.end(true),
};
