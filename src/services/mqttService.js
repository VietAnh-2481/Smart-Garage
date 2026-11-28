// =====================================================================
// mqttService.js — Lớp dịch vụ MQTT (tách riêng khỏi giao diện).
//  - Kết nối Mosquitto qua WebSocket (ws://host:9001) bằng thư viện Paho
//  - Đăng nhập username/password
//  - Subscribe các topic của ESP32, publish lệnh QoS 1
//  - Tự kết nối lại khi mất mạng (chờ tăng dần 2s, 4s, 8s... tối đa 15s)
// Giao diện chỉ gọi: connect(), disconnect(), subscribe(), publish(), onXxx
// =====================================================================
import Paho from 'paho-mqtt';
import { MQTT_OPTIONS } from '../config';

// Bản web chạy trên https (Vercel): trình duyệt chỉ cho mở WebSocket bảo mật (wss),
// nên tự bật TLS. Trên điện thoại / http thì dùng ws thường như cũ.
const PAGE_IS_HTTPS = typeof window !== 'undefined' && window.location?.protocol === 'https:';

export const ConnState = {
  IDLE: 'IDLE',
  CONNECTING: 'CONNECTING',
  CONNECTED: 'CONNECTED',
  RECONNECTING: 'RECONNECTING',
  ERROR: 'ERROR',
};

// Đổi mã lỗi Paho/MQTT thành câu dễ hiểu
function explainError(err) {
  const msg = (err && (err.errorMessage || err.message)) || 'Lỗi không xác định';
  if (/not authori[sz]ed|bad user|code 4|code 5|AMQJS0006/i.test(msg)) return 'Sai tài khoản/mật khẩu MQTT hoặc không được phép';
  if (/timed out|timeout|AMQJS0016/i.test(msg)) return 'Hết thời gian chờ — kiểm tra địa chỉ, cổng, TLS, Internet';
  if (/socket|AMQJS0007|AMQJS0008/i.test(msg)) return 'Không vào được broker: sai tài khoản/mật khẩu MQTT, hoặc sai địa chỉ/cổng/TLS';
  return msg;
}

export class MqttService {
  constructor() {
    this.client = null;
    this.settings = null;
    this.state = ConnState.IDLE;
    this.subscriptions = new Map(); // topic -> qos (để subscribe lại sau khi kết nối lại)
    this.pending = new Map();       // message -> {resolve, reject, timer} chờ PUBACK
    this.retryCount = 0;
    this.retryTimer = null;
    this.manualClose = false;

    // Callback cho tầng giao diện gán vào
    this.onStateChange = () => {};
    this.onMessage = () => {};
    this.onLog = () => {};
  }

  setState(state, detail = '') {
    this.state = state;
    this.onStateChange(state, detail);
  }

  connect(settings) {
    this.disconnect(); // đóng kết nối cũ (nếu có)
    this.settings = { ...settings };
    this.manualClose = false;
    this.retryCount = 0;
    this.openConnection();
  }

  openConnection() {
    const { host, port, username, password } = this.settings;
    const path = this.settings.path || '/mqtt';
    // clientId phải duy nhất trên broker -> thêm số ngẫu nhiên
    const clientId = 'rn-app-' + Math.random().toString(16).slice(2, 10);
    const client = new Paho.Client(host.trim(), Number(port), path, clientId);
    this.client = client;

    client.onConnectionLost = (res) => {
      if (client !== this.client) return; // sự kiện của client cũ
      this.rejectAllPending('Mất kết nối broker');
      if (this.manualClose) return;
      const why = res && res.errorCode !== 0 ? explainError(res) : 'Broker đóng kết nối';
      this.onLog('Mất kết nối broker: ' + why, 'LOI');
      this.scheduleReconnect(why);
    };

    client.onMessageArrived = (m) => {
      this.onMessage(m.destinationName, m.payloadString, m.retained);
    };

    // Broker xác nhận đã nhận lệnh QoS 1 (PUBACK)
    client.onMessageDelivered = (m) => {
      const p = this.pending.get(m);
      if (p) {
        clearTimeout(p.timer);
        this.pending.delete(m);
        p.resolve();
      }
    };

    this.setState(this.retryCount ? ConnState.RECONNECTING : ConnState.CONNECTING);
    client.connect({
      userName: username.trim(),
      password,
      useSSL: this.useTls(),
      timeout: MQTT_OPTIONS.connectTimeoutSec,
      keepAliveInterval: MQTT_OPTIONS.keepAliveSec,
      cleanSession: true,
      onSuccess: () => {
        if (client !== this.client) return;
        this.retryCount = 0;
        this.setState(ConnState.CONNECTED);
        this.onLog(`Đã kết nối broker ${this.useTls() ? 'wss' : 'ws'}://${host}:${port}`, 'KET_NOI');
        // Subscribe (lại) toàn bộ topic
        this.subscriptions.forEach((qos, topic) => this.doSubscribe(topic, qos));
      },
      onFailure: (err) => {
        if (client !== this.client || this.manualClose) return;
        const why = explainError(err);
        this.onLog('Kết nối broker thất bại: ' + why, 'LOI');
        this.scheduleReconnect(why);
      },
    });
  }

  // TLS (wss): khi cấu hình yêu cầu (EMQX Cloud) hoặc trang web đang chạy https
  useTls() {
    return !!this.settings?.tls || PAGE_IS_HTTPS;
  }

  // Tự kết nối lại với thời gian chờ tăng dần (exponential backoff)
  scheduleReconnect(reason) {
    clearTimeout(this.retryTimer);
    const delay = Math.min(MQTT_OPTIONS.reconnectMinMs * 2 ** this.retryCount, MQTT_OPTIONS.reconnectMaxMs);
    this.retryCount += 1;
    this.setState(ConnState.RECONNECTING, `${reason} · thử lại sau ${Math.round(delay / 1000)} giây (lần ${this.retryCount})`);
    this.retryTimer = setTimeout(() => {
      if (!this.manualClose && this.settings) this.openConnection();
    }, delay);
  }

  // Gọi khi app quay lại từ nền: thử kết nối ngay thay vì chờ hết thời gian
  reconnectNow() {
    if (!this.settings || this.manualClose || this.isConnected()) return;
    clearTimeout(this.retryTimer);
    this.openConnection();
  }

  disconnect() {
    this.manualClose = true;
    clearTimeout(this.retryTimer);
    this.rejectAllPending('Đã ngắt kết nối');
    const c = this.client;
    this.client = null;
    if (c) {
      try {
        if (c.isConnected()) c.disconnect();
      } catch (_) {
        // bỏ qua lỗi khi đóng
      }
    }
    this.setState(ConnState.IDLE);
  }

  isConnected() {
    return !!(this.client && this.client.isConnected());
  }

  subscribe(topic, qos = 1) {
    this.subscriptions.set(topic, qos);
    if (this.isConnected()) this.doSubscribe(topic, qos);
  }

  clearSubscriptions() {
    this.subscriptions.clear();
  }

  doSubscribe(topic, qos) {
    this.client.subscribe(topic, {
      qos,
      onSuccess: () => this.onLog(`Đã subscribe ${topic} (QoS ${qos})`, 'MQTT'),
      onFailure: () => this.onLog(`Subscribe thất bại ${topic} — kiểm tra ACL`, 'LOI'),
    });
  }

  // Gửi lệnh. Trả về Promise: xong khi broker xác nhận (QoS 1), lỗi nếu mất kết nối/quá giờ
  publish(topic, payloadObj, qos = MQTT_OPTIONS.commandQos, retained = false) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected()) {
        reject(new Error('Chưa kết nối broker'));
        return;
      }
      const message = new Paho.Message(JSON.stringify(payloadObj));
      message.destinationName = topic;
      message.qos = qos;
      message.retained = retained;
      if (qos === 0) {
        this.client.send(message);
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        this.pending.delete(message);
        reject(new Error('Broker không xác nhận lệnh trong ' + MQTT_OPTIONS.publishTimeoutMs / 1000 + ' giây'));
      }, MQTT_OPTIONS.publishTimeoutMs);
      this.pending.set(message, { resolve, reject, timer });
      try {
        this.client.send(message);
      } catch (e) {
        clearTimeout(timer);
        this.pending.delete(message);
        reject(new Error(explainError(e)));
      }
    });
  }

  rejectAllPending(reason) {
    this.pending.forEach((p) => {
      clearTimeout(p.timer);
      p.reject(new Error(reason));
    });
    this.pending.clear();
  }
}
