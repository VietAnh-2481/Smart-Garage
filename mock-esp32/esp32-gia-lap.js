// =====================================================================
// ESP32 GIẢ LẬP qua MQTT — thay mạch thật khi test app / quay video / chạy test case.
// Hành vi giống firmware esp32_SmartGarage_MQTT.ino: cùng topic, cùng JSON, LWT "offline".
// Chạy:  node mock-esp32/esp32-gia-lap.js [IP_broker]      (mặc định localhost)
// =====================================================================
const mqtt = require('mqtt');

const HOST = process.argv[2] || 'localhost';
const BASE = 'garage/esp32';
const T = {
  state: `${BASE}/state`, status: `${BASE}/status`, event: `${BASE}/event`,
  cmdControl: `${BASE}/cmd/control`, cmdSecurity: `${BASE}/cmd/security`,
};
const ON_TEMP = 40, OFF_TEMP = 35;

const st = {
  temp: 33.0, hum: 65, fan: false, mode: 'AUTO', onTemp: ON_TEMP, offTemp: OFF_TEMP, sensorError: false,
  armed: false, alarm: false, motion: false, lightRaw: 0, dark: false,
  ringOn: false, ringMode: 'AUTO', scheduleEnabled: false,
  scheduleStart: '18:00', scheduleEnd: '23:00', cardMessage: 'Chua quet the', ip: '192.168.1.99 (gia lap)',
};
let armedAt = 0;

const client = mqtt.connect(`mqtt://${HOST}:1883`, {
  clientId: 'esp32-gia-lap-' + Math.random().toString(16).slice(2, 6),
  username: 'esp32',
  password: 'esp32pass',
  keepalive: 15,
  reconnectPeriod: 3000,
  will: { topic: T.status, payload: 'offline', qos: 1, retain: true }, // giống LWT của firmware
});

const publishState = () => client.connected && client.publish(T.state, JSON.stringify(st), { retain: true });
const event = (type, msg) => {
  console.log(`[${type}] ${msg}`);
  client.connected && client.publish(T.event, JSON.stringify({ type, msg }));
};

client.on('connect', () => {
  console.log(`Da ket noi broker mqtt://${HOST}:1883 voi tai khoan esp32`);
  client.publish(T.status, 'online', { retain: true, qos: 1 });
  client.subscribe([T.cmdControl, T.cmdSecurity], { qos: 1 });
  event('HE_THONG', 'ESP32 (gia lap) da ket noi broker');
  publishState();
});
client.on('reconnect', () => console.log('Dang ket noi lai broker...'));
client.on('error', (e) => console.log('Loi MQTT:', e.message));

client.on('message', (topic, buf) => {
  const text = buf.toString();
  console.log('Nhan lenh', topic, text);
  let j;
  try { j = JSON.parse(text); } catch (_) { return event('LOI', 'Bo qua lenh khong hop le tren ' + topic); }
  if (topic === T.cmdControl) {
    if (j.scheduleStart && j.scheduleEnd) { st.scheduleStart = j.scheduleStart; st.scheduleEnd = j.scheduleEnd; }
    if (typeof j.scheduleEnabled === 'boolean') st.scheduleEnabled = j.scheduleEnabled;
    if (j.ringMode) st.ringMode = j.ringMode;
    if (j.mode) st.mode = j.mode;
    if (typeof j.fan === 'boolean') { st.mode = 'MANUAL'; st.fan = j.fan; }
  } else if (topic === T.cmdSecurity) {
    st.armed = !!j.armed; st.alarm = false; armedAt = Date.now();
    event('AN_NINH', st.armed ? 'Bat bao ve tu xa' : 'Tat bao ve / tat coi tu xa');
  }
  event('LENH', 'Da thuc hien lenh tu ' + topic);
  tick(false);
  publishState();
});

// Mô phỏng cảm biến: nhiệt độ dao động 32–42°C, thỉnh thoảng có chuyển động
function tick(updateSensors = true) {
  if (updateSensors) {
    st.temp = Math.round((37 + 5 * Math.sin(Date.now() / 20000) + Math.random() * 0.4) * 10) / 10;
    st.hum = Math.round(60 + 8 * Math.cos(Date.now() / 30000));
    st.motion = Math.random() < 0.08;
    const h = new Date().getHours();
    st.lightRaw = h >= 18 || h < 6 ? 1 : 0;
    st.dark = st.lightRaw === 1;
  }
  if (st.mode === 'AUTO') {
    if (!st.fan && st.temp >= ON_TEMP) st.fan = true;
    else if (st.fan && st.temp <= OFF_TEMP) st.fan = false;
  }
  if (st.armed && !st.alarm && Date.now() - armedAt > 10000 && st.motion) {
    st.alarm = true;
    event('BAO_DONG', 'PHAT HIEN CHUYEN DONG khi dang bat bao ve!');
  }
  st.ringOn = st.ringMode === 'ON' || (st.ringMode === 'AUTO' && (st.dark || st.alarm));
}

setInterval(() => { tick(true); publishState(); }, 2000);
