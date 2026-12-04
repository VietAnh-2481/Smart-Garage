// =====================================================================
// useBackendDevice.js — CHẾ ĐỘ "Cloud" (mặc định):
//   - Đăng nhập tài khoản/mật khẩu với máy chủ Vercel -> nhận JWT
//   - Lấy cấu hình broker (tài khoản CHỈ ĐỌC) -> nhận REALTIME thẳng từ EMQX Cloud (wss)
//   - Gửi lệnh qua REST: app -> Vercel -> EMQX (QoS 1) -> ESP32
//   - Đọc lịch sử (cảm biến, sự kiện, lệnh) từ database Postgres (Neon)
// Trả về cùng "giao diện" với useMqttDevice để các màn hình dùng chung.
// =====================================================================
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { login as apiLogin, normalizeServerUrl, request } from '../services/apiService';
import { ConnState, MqttService } from '../services/mqttService';
import { loadBackend, saveBackend } from '../services/backendStorage';
import { parseDeviceState, parseEvent } from '../services/validators';
import { DEVICE_STALE_MS, defaultServerUrl } from '../config';
import { registerPush, unregisterPush } from '../services/push';

const MAX_HISTORY = 30;
const MAX_LOGS = 150;
const API_CHECK_MS = 30000; // 30 giây kiểm tra máy chủ một lần

function nowText(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function useBackendDevice() {
  const mq = useMemo(() => new MqttService(), []);
  const [cfg, setCfg] = useState(null); // { serverUrl, username, token } — null = đang đọc bộ nhớ
  const [user, setUser] = useState(null);
  const [pendingCount, setPendingCount] = useState(0); // admin: số yêu cầu đăng ký chờ duyệt
  const [pendingCards, setPendingCards] = useState(0); // admin: số thẻ chờ duyệt
  const [pendingResets, setPendingResets] = useState(0);
  const [pendingControls, setPendingControls] = useState(0); // admin: số lệnh điều khiển chờ duyệt
  const [pendingMore, setPendingMore] = useState({ late: 0, refunds: 0, deposits: 0, disputes: 0 }); // admin: báo bận / hoàn cọc / cọc chờ
  const [requestNotice, setRequestNotice] = useState(null); // người dùng: yêu cầu vừa gửi tới admin
  const [requestTick, setRequestTick] = useState(0);         // tăng mỗi lần gửi/duyệt -> danh sách yêu cầu tải lại
  const [unreadNotifs, setUnreadNotifs] = useState(0); // số thông báo chưa đọc // admin: số yêu cầu quên mật khẩu chờ gửi mã
  const [apiOk, setApiOk] = useState(false);
  const [apiDetail, setApiDetail] = useState('');
  const [conn, setConn] = useState({ state: ConnState.IDLE, detail: '' });
  const [topics, setTopics] = useState(null);
  const [deviceStatus, setDeviceStatus] = useState('unknown');
  const [state, setState] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [history, setHistory] = useState([]);
  const [logs, setLogs] = useState([]);
  const [busy, setBusy] = useState(false);
  const cfgRef = useRef(null);
  cfgRef.current = cfg;

  const addLog = useCallback((msg, cat = 'APP') => {
    setLogs((old) => [{ id: Date.now() + Math.random(), time: nowText(), cat, msg }, ...old].slice(0, MAX_LOGS));
  }, []);

  const applyState = useCallback((s) => {
    setState(s);
    setLastUpdate(Date.now());
    if (s.temp !== null) setHistory((h) => [...h, { t: s.temp, h: s.hum }].slice(-MAX_HISTORY));
  }, []);

  // Gọi API có token. Lỗi 401 (token hết hạn) -> đăng xuất.
  const api = useCallback(async (path, opts = {}) => {
    const c = cfgRef.current;
    try {
      const r = await request(c.serverUrl, path, { ...opts, token: c.token });
      setApiOk(true);
      setApiDetail('');
      return r;
    } catch (e) {
      if (e.status === 401) logoutRef.current?.('Phiên đăng nhập hết hạn — đăng nhập lại');
      else if (e.status === 0) {
        setApiOk(false);
        setApiDetail(e.message);
      }
      throw e;
    }
  }, []);

  const logout = useCallback(async (reason) => {
    if (!reason) await unregisterPush(api).catch(() => {}); // tự đăng xuất: máy này thôi nhận thông báo đẩy
    mq.disconnect();
    setUser(null);
    setApiOk(false);
    setState(null);
    setLastUpdate(null);
    setHistory([]);
    if (reason) addLog(reason, 'LOI');
    const c = cfgRef.current || {};
    const next = { serverUrl: c.serverUrl || defaultServerUrl(), username: c.username || '', token: null };
    await saveBackend(next);
    setCfg(next);
  }, [mq, addLog, api]);
  const logoutRef = useRef(null);
  logoutRef.current = logout;

  // 1) Đọc phiên đăng nhập đã lưu
  useEffect(() => {
    loadBackend().then((b) => setCfg({ ...b, serverUrl: b.serverUrl || defaultServerUrl() }));
  }, []);

  // 2) Tin nhắn realtime từ broker
  useEffect(() => {
    mq.onStateChange = (st, detail) => setConn({ state: st, detail });
    mq.onLog = (msg, cat) => addLog(msg, cat);
    return () => mq.disconnect();
  }, [mq, addLog]);

  useEffect(() => {
    if (!topics) return;
    mq.onMessage = (topic, payload) => {
      if (topic === topics.state) {
        try {
          applyState(parseDeviceState(payload));
          setDeviceStatus('online'); // có dữ liệu = ESP32 đang chạy
        } catch (e) {
          addLog(e.message, 'LOI'); // dữ liệu hỏng -> bỏ qua, giữ dữ liệu cũ
        }
      } else if (topic === topics.status) {
        if (!payload) return; // tin rỗng = xoá retained, không phải offline
        const st = payload === 'online' ? 'online' : 'offline';
        setDeviceStatus(st);
        addLog('ESP32 ' + (st === 'online' ? 'ONLINE' : 'OFFLINE (mất kết nối broker)'), 'THIET_BI');
      } else if (topic === topics.event) {
        const e = parseEvent(payload);
        addLog(e.msg, e.type);
      }
    };
  }, [mq, topics, applyState, addLog]);

  // 3) Có token -> kiểm tra token, lấy cấu hình broker, mở kết nối realtime
  useEffect(() => {
    if (!cfg?.token) return;
    let cancelled = false;
    (async () => {
      try {
        const me = await api('/auth/me');
        if (cancelled) return;
        setUser(me.user);
        setPendingCount(me.pendingCount || 0);
        setPendingCards(me.pendingCards || 0);
        setPendingControls(me.pendingControls || 0);
        setPendingMore({ late: me.pendingLate || 0, refunds: me.pendingRefunds || 0, deposits: me.pendingDeposits || 0, disputes: me.pendingDisputes || 0 });
        registerPush(api); // app điện thoại: đăng ký nhận thông báo đẩy (web bỏ qua)
        // Trạng thái cuối cùng lưu trong database (hiện ngay, trước khi realtime kịp về)
        api('/devices/esp32/state')
          .then((r) => { if (!cancelled && r.state) setState((old) => old || r.state); })
          .catch(() => {});
        const m = await api('/devices/esp32/mqtt-config');
        if (cancelled) return;
        setTopics(m.topics);
        mq.clearSubscriptions();
        mq.subscribe(m.topics.state, 1);
        mq.subscribe(m.topics.status, 1);
        mq.subscribe(m.topics.event, 1);
        mq.connect({ host: m.host, port: m.port, path: m.path, tls: m.tls, username: m.username, password: m.password });
      } catch (e) {
        if (!cancelled && e.status !== 401) {
          setUser({ username: cfg.username, role: '?' });
          addLog(e.message, 'LOI');
        }
      }
    })();
    return () => { cancelled = true; };
  }, [cfg, api, mq, addLog]);

  // 4) Kiểm tra máy chủ định kỳ + đồng hồ 1 giây (phát hiện ESP32 im lặng)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!cfg?.token) return;
    // Kiểm tra định kỳ: máy chủ còn sống, tài khoản còn hiệu lực (bị khoá -> đăng xuất), số yêu cầu chờ duyệt
    const id = setInterval(() => {
      api('/auth/me?lite=1').then((r) => { setUser((u) => ({ ...r.user, avatar: u ? u.avatar : null })); setPendingCount(r.pendingCount || 0); setPendingCards(r.pendingCards || 0); setPendingResets(r.pendingResets || 0); setPendingControls(r.pendingControls || 0); setPendingMore({ late: r.pendingLate || 0, refunds: r.pendingRefunds || 0, deposits: r.pendingDeposits || 0, disputes: r.pendingDisputes || 0 }); setUnreadNotifs(r.unreadNotifs || 0); }).catch(() => {});
    }, API_CHECK_MS);
    return () => clearInterval(id);
  }, [cfg, api]);

  // 5) Quay lại từ nền -> kết nối lại ngay
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && mq.reconnectNow());
    return () => sub.remove();
  }, [mq]);

  const login = useCallback(async (username, password, serverUrl) => {
    const url = normalizeServerUrl(serverUrl || cfgRef.current?.serverUrl || defaultServerUrl());
    const r = await apiLogin(url, username.trim(), password);
    const next = { serverUrl: url, username: username.trim(), token: r.token };
    await saveBackend(next);
    setState(null);
    setHistory([]);
    setApiOk(true);
    setCfg(next);
    addLog(`Đăng nhập ${username.trim()}`, 'CAI_DAT');
  }, [addLog]);

  const brokerOnline = conn.state === ConnState.CONNECTED;
  const deviceOnline =
    brokerOnline && deviceStatus !== 'offline' && lastUpdate !== null && now - lastUpdate < DEVICE_STALE_MS;

  const send = useCallback(async (path, body, label, cat) => {
    if (!deviceOnline) throw new Error('ESP32 đang offline — lệnh sẽ không được thực hiện');
    setBusy(true);
    try {
      const r = await api('/devices/esp32/' + path, { method: 'POST', body });
      if (r && r.pending) {
        // Người dùng chỉ được xem: lệnh thành yêu cầu, admin duyệt mới gửi xuống ESP32
        addLog(`Đã gửi yêu cầu "${r.request?.label || label}" — chờ admin duyệt`, cat);
        setRequestNotice({ id: r.request?.id, label: r.request?.label || label, duplicate: !!r.duplicate, at: Date.now() });
        setRequestTick((t) => t + 1);
      } else {
        addLog(`${label} (app → máy chủ → MQTT)`, cat);
      }
      return r;
    } catch (e) {
      addLog(`Lỗi khi ${label.toLowerCase()}: ${e.message}`, 'LOI');
      throw e;
    } finally {
      setBusy(false);
    }
  }, [deviceOnline, api, addLog]);

  const control = useCallback((body, label, cat = 'DIEU_KHIEN') => send('control', body, label, cat), [send]);
  const security = useCallback(
    (armed) => send('security', { armed }, armed ? 'Bật bảo vệ từ app' : 'Tắt bảo vệ / tắt còi từ app', 'AN_NINH'),
    [send]
  );

  return {
    mode: 'backend',
    endpointLabel: cfg?.serverUrl || '',
    configured: !!cfg?.token,
    backend: cfg, user, pendingCount, setPendingCount, pendingCards, pendingResets, unreadNotifs,
    pendingControls, setPendingControls, pendingMore, requestNotice,
    // Làm mới mọi số yêu cầu chờ xử lý (trang Xử lý yêu cầu gọi sau mỗi thao tác)
    refreshCounts: () => api('/auth/me?lite=1').then((r) => { setPendingCount(r.pendingCount || 0); setPendingCards(r.pendingCards || 0); setPendingResets(r.pendingResets || 0);
      setPendingControls(r.pendingControls || 0); setPendingMore({ late: r.pendingLate || 0, refunds: r.pendingRefunds || 0, deposits: r.pendingDeposits || 0, disputes: r.pendingDisputes || 0 }); }).catch(() => {}), clearRequestNotice: () => setRequestNotice(null),
    requestTick, bumpRequests: () => setRequestTick((t) => t + 1), setUnreadNotifs, login, logout: () => logout(), api,
    refreshMe: () => api('/auth/me').then((r) => { setUser(r.user); setUnreadNotifs(r.unreadNotifs || 0); }).catch(() => {}),
    apiOnline: apiOk, apiDetail,
    conn, brokerOnline, deviceOnline, deviceStatus,
    topics, settings: null,
    state, lastUpdate, history,
    logs, clearLogs: () => setLogs([]),
    busy, control, security,
    reconnect: () => {
      mq.reconnectNow();
      if (cfgRef.current?.token) {
        api('/auth/me?lite=1').then((r) => { setUser((u) => ({ ...r.user, avatar: u ? u.avatar : null })); setPendingCount(r.pendingCount || 0); setPendingCards(r.pendingCards || 0); setPendingResets(r.pendingResets || 0); setPendingControls(r.pendingControls || 0); setPendingMore({ late: r.pendingLate || 0, refunds: r.pendingRefunds || 0, deposits: r.pendingDeposits || 0, disputes: r.pendingDisputes || 0 }); setUnreadNotifs(r.unreadNotifs || 0); }).catch(() => {});
      }
    },
  };
}
