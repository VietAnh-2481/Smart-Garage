// =====================================================================
// mqttPublish.js — Gửi lệnh lên broker (EMQX Cloud hoặc Mosquitto).
// Vercel serverless không giữ được kết nối lâu dài, nên mỗi lệnh:
//   kết nối -> publish QoS 1 -> chờ PUBACK (broker xác nhận) -> ngắt.
// Mất khoảng 0,5–1,5 giây.
// =====================================================================
const mqtt = require('mqtt');
const config = require('./config');

const TIMEOUT_MS = 8000;

// payload: object (gửi dạng JSON) hoặc chuỗi; retain = broker giữ lại bản tin mới nhất cho client kết nối sau
function publishOnce(topic, payload, { retain = false } = {}) {
  return new Promise((resolve, reject) => {
    const client = mqtt.connect(config.mqtt.url, {
      username: config.mqtt.username,
      password: config.mqtt.password,
      clientId: 'backend-' + Math.random().toString(16).slice(2, 10),
      connectTimeout: 5000,
      reconnectPeriod: 0, // không tự kết nối lại: lỗi thì báo ngay
      clean: true,
    });
    let done = false;
    const finish = (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      client.end(true);
      if (err) reject(Object.assign(new Error('Không gửi được lên MQTT broker: ' + err.message), { status: 502 }));
      else resolve();
    };
    const timer = setTimeout(() => finish(new Error('quá thời gian chờ broker')), TIMEOUT_MS);
    client.on('connect', () => {
      const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
      client.publish(topic, body, { qos: 1, retain }, (err) => finish(err));
    });
    client.on('error', (err) => finish(err));
  });
}

module.exports = { publishOnce };
