// =====================================================================
// useMqttDevice.js — CHẾ ĐỘ "MQTT trực tiếp": app nối thẳng Mosquitto qua WebSocket.
//  - Đọc/lưu cấu hình broker
//  - Subscribe state / status / event của ESP32
//  - Giữ dữ liệu cuối cùng khi mất kết nối, phát hiện thiết bị "im lặng"
//  - Gửi lệnh điều khiển (publish) và ghi nhật ký
// =====================================================================
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { ConnState, MqttService } from '../services/mqttService';
import { loadSettings, saveSettings } from '../services/settingsStorage';
import { parseDeviceState, parseEvent, validateSettings } from '../services/validators';
import { buildTopics, DEVICE_STALE_MS } from '../config';

const MAX_HISTORY = 30;
const MAX_LOGS = 150;

function nowText() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function useMqttDevice() {
  const service = useMemo(() => new MqttService(), []);
  const [settings, setSettings] = useState(null);       // null = đang đọc bộ nhớ
  const [conn, setConn] = useState({ state: ConnState.IDLE, detail: '' });
  const [state, setState] = useState(null);             // trạng thái ESP32 gần nhất
  const [deviceStatus, setDeviceStatus] = useState('unknown'); // online / offline (LWT)
  const [lastUpdate, setLastUpdate] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [history, setHistory] = useState([]);
  const [logs, setLogs] = useState([]);
  const [busy, setBusy] = useState(false);

  const prevRef = useRef(null);
  const topics = useMemo(() => (settings ? buildTopics(settings.topicBase.trim()) : null), [settings]);

  const addLog = useCallback((msg, cat = 'APP') => {
    setLogs((old) => [{ id: Date.now() + Math.random(), time: nowText(), cat, msg }, ...old].slice(0, MAX_LOGS));
  }, []);

  // Ghi nhật ký những gì thay đổi giữa hai bản tin trạng thái
  const diffAndLog = useCallback(
    (s) => {
      const p = prevRef.current;
      prevRef.current = s;
      if (!p) return;
      if (p.fan !== s.fan) addLog('Quạt ' + (s.fan ? 'BẬT' : 'TẮT'), 'QUAT');
      if (p.mode !== s.mode) addLog('Chế độ quạt: ' + s.mode, 'QUAT');
      if (p.ringOn !== s.ringOn) addLog('Vòng LED ' + (s.ringOn ? 'SÁNG' : 'TẮT'), 'LED');
      if (!p.sensorError && s.sensorError) addLog('Lỗi cảm biến DHT11', 'LOI');
      if (p.sensorError && !s.sensorError) addLog('Cảm biến DHT11 hoạt động lại', 'CAM_BIEN');
    },
    [addLog]
  );

  // 1) Đọc cấu hình đã lưu
  useEffect(() => {
    loadSettings().then(setSettings);
  }, []);

  // 2) Gắn callback cho service
  useEffect(() => {
    service.onStateChange = (st, detail) => setConn({ state: st, detail });
    service.onLog = addLog;
    return () => service.disconnect();
  }, [service, addLog]);

  // 3) Xử lý tin nhắn đến theo topic
  useEffect(() => {
    if (!topics) return;
    service.onMessage = (topic, payload) => {
      if (topic === topics.state) {
        try {
          const s = parseDeviceState(payload);
          setState(s);
          setLastUpdate(Date.now());
          // Nhận được state = ESP32 đang chạy (sửa trường hợp LWT "offline" cũ tới muộn)
          setDeviceStatus('online');
          diffAndLog(s);
          if (s.temp !== null) setHistory((h) => [...h, { t: s.temp, h: s.hum }].slice(-MAX_HISTORY));
        } catch (e) {
          addLog(e.message, 'LOI'); // dữ liệu hỏng -> bỏ qua, giữ dữ liệu cũ
        }
      } else if (topic === topics.status) {
        if (!payload) return; // tin rỗng = xoá retained, không phải thiết bị offline
        const st = payload === 'online' ? 'online' : 'offline';
        setDeviceStatus(st);
        addLog('ESP32 ' + (st === 'online' ? 'ONLINE' : 'OFFLINE (mất kết nối broker)'), 'THIET_BI');
      } else if (topic === topics.event) {
        const e = parseEvent(payload);
        addLog(e.msg, e.type);
      }
    };
  }, [service, topics, addLog, diffAndLog]);

  // 4) Kết nối khi có cấu hình hợp lệ
  useEffect(() => {
    if (!settings || !topics) return;
    if (Object.keys(validateSettings(settings)).length) return; // chưa cấu hình xong
    prevRef.current = null;
    service.clearSubscriptions();
    service.subscribe(topics.state, 1);
    service.subscribe(topics.status, 1);
    service.subscribe(topics.event, 1);
    service.connect(settings);
  }, [service, settings, topics]);

  // 5) App quay lại từ nền -> kết nối lại ngay
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') service.reconnectNow();
    });
    return () => sub.remove();
  }, [service]);

  // 6) Đồng hồ 1 giây để phát hiện ESP32 không còn gửi dữ liệu
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const brokerOnline = conn.state === ConnState.CONNECTED;
  const deviceOnline =
    brokerOnline && deviceStatus !== 'offline' && lastUpdate !== null && now - lastUpdate < DEVICE_STALE_MS;

  const updateSettings = useCallback(
    async (next) => {
      await saveSettings(next);
      setHistory([]);
      setState(null);
      setLastUpdate(null);
      setDeviceStatus('unknown');
      setSettings({ ...next });
      addLog(`Đã lưu cấu hình broker ${next.host}:${next.port}`, 'CAI_DAT');
    },
    [addLog]
  );

  // Gửi lệnh: publish JSON lên topic lệnh, chờ broker xác nhận
  const send = useCallback(
    async (topic, body, label, cat) => {
      if (!brokerOnline) throw new Error('Chưa kết nối broker');
      if (!deviceOnline) throw new Error('ESP32 đang offline — lệnh sẽ không được thực hiện');
      setBusy(true);
      try {
        await service.publish(topic, body);
        addLog(`${label} → ${topic}`, cat);
      } catch (e) {
        addLog(`Lỗi khi ${label.toLowerCase()}: ${e.message}`, 'LOI');
        throw e;
      } finally {
        setBusy(false);
      }
    },
    [service, brokerOnline, deviceOnline, addLog]
  );

  const control = useCallback(
    (body, label, cat = 'DIEU_KHIEN') => send(topics.cmdControl, body, label, cat),
    [send, topics]
  );
  const security = useCallback(
    (armed) => send(topics.cmdSecurity, { armed }, armed ? 'Bật bảo vệ từ app' : 'Tắt bảo vệ / tắt còi từ app', 'AN_NINH'),
    [send, topics]
  );

  return {
    mode: 'mqtt',
    endpointLabel: settings?.host ? `MQTT ${settings.tls ? 'wss' : 'ws'}://${settings.host}:${settings.port}` : 'Chưa cấu hình broker',
    configured: !!settings?.host,
    settings, updateSettings, topics,
    conn, brokerOnline, deviceOnline, deviceStatus,
    state, lastUpdate, history,
    logs, clearLogs: () => setLogs([]),
    busy, control, security,
    reconnect: () => service.reconnectNow(),
  };
}
