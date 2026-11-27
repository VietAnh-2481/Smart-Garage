// =====================================================================
// useBackendDevice.js — CHẾ ĐỘ "Qua Backend":
//   ESP32 → MQTT → Backend Node.js → (REST + WebSocket) → App
//  - Đăng nhập lấy JWT
//  - Nhận realtime qua WebSocket, gửi lệnh qua REST
//  - Đọc lịch sử (telemetry, sự kiện, lệnh) từ database của backend
// Trả về cùng "giao diện" với useMqttDevice để các màn hình dùng chung.
// =====================================================================
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { login as apiLogin, normalizeServerUrl, request } from '../services/apiService';
import { RealtimeService } from '../services/realtimeService';
import { loadBackend, saveBackend } from '../services/backendStorage';
import { parseDeviceState } from '../services/validators';
import { DEVICE_STALE_MS } from '../config';

const MAX_HISTORY = 30;
const MAX_LOGS = 150;

function nowText(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function useBackendDevice() {
  const rt = useMemo(() => new RealtimeService(), []);
  const [cfg, setCfg] = useState(null); // { serverUrl, username, token }
  const [user, setUser] = useState(null);
  const [wsOk, setWsOk] = useState(false);
  const [wsDetail, setWsDetail] = useState('');
  const [health, setHealth] = useState({ brokerOnline: false, deviceOnline: false, deviceStatus: 'unknown' });
  const [state, setState] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [history, setHistory] = useState([]);
  const [logs, setLogs] = useState([]);
  const [busy, setBusy] = useState(false);
  const cfgRef = useRef(null);
  cfgRef.current = cfg;

  const addLog = useCallback((msg, cat = 'APP', time = nowText()) => {
    setLogs((old) => [{ id: Date.now() + Math.random(), time, cat, msg }, ...old].slice(0, MAX_LOGS));
  }, []);

  const applyState = useCallback((raw) => {
    if (!raw) return;
    try {
      const s = parseDeviceState(JSON.stringify(raw));
      setState(s);
      setLastUpdate(Date.now());
      if (s.temp !== null) setHistory((h) => [...h, { t: s.temp, h: s.hum }].slice(-MAX_HISTORY));
    } catch (e) {
      addLog(e.message, 'LOI');
    }
  }, [addLog]);

  const logout = useCallback(async () => {
    rt.disconnect();
    setUser(null);
    setWsOk(false);
    const c = cfgRef.current || {};
    const next = { serverUrl: c.serverUrl || '', username: c.username || 'admin', token: null };
    await saveBackend(next);
    setCfg(next);
  }, [rt]);

  // 1) Đọc cấu hình đã lưu
  useEffect(() => {
    loadBackend().then(setCfg);
  }, []);

  // 2) Callback realtime
  useEffect(() => {
    rt.onStatus = (ok, detail) => {
      setWsOk(ok);
      setWsDetail(detail);
      addLog(ok ? 'Đã kết nối realtime backend' : detail, ok ? 'KET_NOI' : 'LOI');
    };
    rt.onUnauthorized = () => {
      addLog('Phiên đăng nhập hết hạn — đăng nhập lại', 'LOI');
      logout();
    };
    rt.onMessage = (msg) => {
      if (msg.type === 'snapshot') {
        setHealth(msg.data);
        applyState(msg.data.state);
      } else if (msg.type === 'state') applyState(msg.data);
      else if (msg.type === 'health') setHealth((h) => ({ ...h, ...msg.data }));
      else if (msg.type === 'event') addLog(msg.data.msg, msg.data.type, nowText(new Date(msg.data.ts)));
    };
    return () => rt.disconnect();
  }, [rt, addLog, applyState, logout]);

  // 3) Có token -> kiểm tra token, mở WebSocket
  useEffect(() => {
    if (!cfg?.token || !cfg.serverUrl) return;
    let cancelled = false;
    request(cfg.serverUrl, '/auth/me', { token: cfg.token })
      .then((r) => {
        if (cancelled) return;
        setUser(r.user);
        rt.connect(cfg.serverUrl, cfg.token);
      })
      .catch((e) => {
        if (cancelled) return;
        if (e.status === 401) logout();
        else {
          // Backend tắt: vẫn giữ đăng nhập, WebSocket sẽ tự thử lại
          setUser({ username: cfg.username, role: '?' });
          addLog(e.message, 'LOI');
          rt.connect(cfg.serverUrl, cfg.token);
        }
      });
    return () => { cancelled = true; };
  }, [cfg, rt, logout, addLog]);

  // 4) Quay lại từ nền -> kết nối lại ngay
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && rt.reconnectNow());
    return () => sub.remove();
  }, [rt]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const login = useCallback(async (serverUrl, username, password) => {
    const url = normalizeServerUrl(serverUrl);
    const r = await apiLogin(url, username.trim(), password);
    const next = { serverUrl: url, username: username.trim(), token: r.token };
    await saveBackend(next);
    setState(null);
    setHistory([]);
    setCfg(next);
    addLog(`Đăng nhập ${username} tại ${url}`, 'CAI_DAT');
  }, [addLog]);

  const brokerOnline = wsOk && health.brokerOnline;
  const deviceOnline = brokerOnline && health.deviceOnline && lastUpdate !== null && now - lastUpdate < DEVICE_STALE_MS;

  // Gọi API có token (dùng cho màn Lịch sử)
  const api = useCallback((path) => request(cfgRef.current.serverUrl, path, { token: cfgRef.current.token }), []);

  const send = useCallback(async (path, body, label, cat) => {
    if (!wsOk) throw new Error('Chưa kết nối backend');
    if (!deviceOnline) throw new Error('ESP32 đang offline — lệnh sẽ không được thực hiện');
    setBusy(true);
    try {
      await request(cfgRef.current.serverUrl, '/devices/esp32/' + path, { method: 'POST', body, token: cfgRef.current.token });
      addLog(`${label} (REST → backend → MQTT)`, cat);
    } catch (e) {
      if (e.status === 401) logout();
      addLog(`Lỗi khi ${label.toLowerCase()}: ${e.message}`, 'LOI');
      throw e;
    } finally {
      setBusy(false);
    }
  }, [wsOk, deviceOnline, addLog, logout]);

  const control = useCallback((body, label, cat = 'DIEU_KHIEN') => send('control', body, label, cat), [send]);
  const security = useCallback(
    (armed) => send('security', { armed }, armed ? 'Bật bảo vệ từ app' : 'Tắt bảo vệ / tắt còi từ app', 'AN_NINH'),
    [send]
  );

  return {
    mode: 'backend',
    endpointLabel: cfg?.serverUrl ? `Backend ${cfg.serverUrl}` : 'Chưa cấu hình backend',
    configured: !!(cfg?.serverUrl && cfg?.token),
    backend: cfg, user, login, logout, api,
    conn: { state: wsOk ? 'CONNECTED' : 'RECONNECTING', detail: wsDetail },
    wsOnline: wsOk, brokerOnline, deviceOnline, deviceStatus: health.deviceStatus,
    topics: null, settings: null,
    state, lastUpdate, history,
    logs, clearLogs: () => setLogs([]),
    busy, control, security,
    reconnect: () => rt.reconnectNow(),
  };
}
