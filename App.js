// =====================================================================
// App.js — Khung chính của app: thanh menu đen trên cùng (nằm ngang trên máy tính,
// nút ☰ mở menu trượt trên điện thoại), tiêu đề trang in hoa, nội dung màn hình.
// Hai chế độ kết nối:
//   - "Cloud" (mặc định): đăng nhập tài khoản → realtime từ EMQX Cloud,
//                         lệnh/lịch sử qua máy chủ Vercel. Dùng được ở bất kỳ đâu.
//   - "MQTT trực tiếp":   app tự kết nối broker (Mosquitto ws 9001 / EMQX wss 8084)
// =====================================================================
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, BackHandler, Easing, PanResponder, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useMqttDevice } from './src/hooks/useMqttDevice';
import { useBackendDevice } from './src/hooks/useBackendDevice';
import { loadMode, saveMode } from './src/services/backendStorage';
import { colors } from './src/theme';
import { FadeIn, isAdmin } from './src/components/ui';
import OverviewScreen from './src/screens/OverviewScreen';
import ControlScreen from './src/screens/ControlScreen';
import LightScreen from './src/screens/LightScreen';
import SecurityScreen from './src/screens/SecurityScreen';
import AboutScreen from './src/screens/AboutScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import LoginScreen from './src/screens/LoginScreen';
import CardsScreen from './src/screens/CardsScreen';
import BookingScreen from './src/screens/BookingScreen';
import NotificationsScreen from './src/screens/NotificationsScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import AccountScreen from './src/screens/AccountScreen';
import ParkingScreen from './src/screens/ParkingScreen';
import MapScreen from './src/screens/MapScreen';
import RequestsScreen from './src/screens/RequestsScreen';
import { tr } from './src/i18n';
import Logo from './src/components/Logo';
import { UserAvatar } from './src/components/Avatar';
import { RequestToast } from './src/components/ControlRequests';
import AlertCenter from './src/components/AlertCenter';
import { onPushOpen } from './src/services/push';
import { BellIcon, GearIcon, HomeIcon, ParkingIcon, PinIcon, ScanQrIcon, UserIcon } from './src/components/Icons';

// Bản web: Alert.alert của react-native-web không hiển thị gì -> dùng hộp thoại của trình duyệt
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  Alert.alert = (title, message, buttons) => {
    const text = [title, message].filter(Boolean).join('\n\n');
    const actions = (buttons || []).filter((b) => b.style !== 'cancel' && b.text !== 'Huỷ');
    if (buttons && buttons.length > 1) {
      if (window.confirm(text)) actions[actions.length - 1]?.onPress?.();
    } else {
      window.alert(text);
      buttons?.[0]?.onPress?.();
    }
  };
}

const TABS = [
  { key: 'overview', label: tr('Tổng quan'), Screen: OverviewScreen },
  { key: 'control', label: tr('Quạt thông gió'), Screen: ControlScreen },
  { key: 'light', label: tr('Chiếu sáng'), Screen: LightScreen },
  { key: 'security', label: tr('An ninh'), Screen: SecurityScreen },
  { key: 'parking', label: tr('Gửi xe & thanh toán'), Screen: ParkingScreen },
  { key: 'booking', label: tr('Bãi đỗ & đặt chỗ'), Screen: BookingScreen },
  { key: 'cards', label: tr('Thẻ ra vào'), Screen: CardsScreen },
  { key: 'history', label: tr('Lịch sử'), Screen: HistoryScreen },
  { key: 'map', label: tr('Bản đồ & địa chỉ'), Screen: MapScreen },
  { key: 'profile', label: tr('Hồ sơ'), Screen: ProfileScreen },
  { key: 'account', label: tr('Tài khoản của tôi'), Screen: AccountScreen },
  { key: 'requests', label: tr('Xử lý yêu cầu'), Screen: RequestsScreen, admin: true },
  { key: 'notifications', label: tr('Thông báo'), Screen: NotificationsScreen },
  { key: 'settings', label: tr('Cài đặt'), Screen: SettingsScreen },
  { key: 'about', label: tr('Giới thiệu & liên hệ'), Screen: AboutScreen },
];

export default function App() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}

// Đọc chế độ đã lưu, rồi dựng đúng component (mỗi chế độ dùng một hook riêng)
function Root() {
  const [mode, setMode] = useState(null);
  useEffect(() => {
    loadMode().then(setMode);
  }, []);
  if (!mode) return <View style={s.safe} />;
  const changeMode = async (m) => {
    await saveMode(m);
    setMode(m);
  };
  return mode === 'backend' ? <BackendMain onModeChange={changeMode} /> : <MqttMain onModeChange={changeMode} />;
}

function BackendMain({ onModeChange }) {
  const device = useBackendDevice();
  if (!device.backend) return <View style={s.safe} />; // đang đọc phiên đăng nhập đã lưu
  if (!device.configured) return <LoginScreen device={device} onModeChange={onModeChange} />;
  return <Shell device={device} onModeChange={onModeChange} />;
}

function MqttMain({ onModeChange }) {
  return <Shell device={useMqttDevice()} onModeChange={onModeChange} />;
}

// Menu chia nhóm cho gọn (dùng cho menu trượt trên điện thoại)
const NAV_GROUPS = [
  { title: null, keys: ['overview'] },
  { title: tr('Điều khiển'), keys: ['control', 'light', 'security'] },
  { title: tr('Ra vào'), keys: ['parking', 'booking', 'cards', 'history', 'map'] },
  { title: tr('Tài khoản'), keys: ['profile', 'requests', 'notifications', 'settings', 'about'] }, // requests: chỉ admin
];
const WIDE = 900;         // từ 900px trở lên: thanh bên cố định bên trái
const DRAWER_W = 290;     // độ rộng menu trượt trên điện thoại

// Link trong mã QR ở cổng: https://.../G/123456 -> mở trang Gửi xe và tự gửi mã
const GATE_FROM_URL = Platform.OS === 'web' && typeof window !== 'undefined'
  ? ((window.location.pathname || '').match(/^\/g\/(\d{6})/i) || [])[1] || null : null;

function Shell({ device, onModeChange }) {
  const [tab, setTab] = useState(device.configured ? (GATE_FROM_URL ? 'parking' : 'overview') : 'settings');
  const [gateCode, setGateCode] = useState(GATE_FROM_URL);
  const [scanTick, setScanTick] = useState(0); // bấm nút Quét QR ở thanh dưới -> mở máy quét ở trang Gửi xe & thanh toán
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const slide = useRef(new Animated.Value(0)).current; // 0 = đóng, 1 = mở

  // Lần đầu mở app chưa cấu hình -> đưa thẳng vào Cài đặt (chờ đọc xong bộ nhớ)
  const firstLoad = useRef(true);
  const loaded = device.mode === 'backend' ? device.backend !== null : device.settings !== null;
  useEffect(() => {
    if (loaded && firstLoad.current) {
      firstLoad.current = false;
      setTab(device.configured ? (GATE_FROM_URL ? 'parking' : 'overview') : 'settings');
      if (GATE_FROM_URL) window.history.replaceState({ sgTab: 'parking' }, '', '/');
    }
  }, [loaded, device.configured]);

  // Hiệu ứng trượt menu (điện thoại)
  useEffect(() => {
    Animated.timing(slide, { toValue: menuOpen ? 1 : 0, duration: 220, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [menuOpen, slide]);
  useEffect(() => { if (wide) setMenuOpen(false); }, [wide]);

  const current = TABS.find((t) => t.key === tab);
  const Screen = current.Screen;
  // ===== Lịch sử điều hướng: vào trang nào thì nhớ trang trước để quay lại =====
  const [stack, setStackState] = useState([]);   // các trang đã đi qua (tối đa 30)
  const stackRef = useRef([]);
  const setStack = (st) => { stackRef.current = st; setStackState(st); };
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';
  const ND = Platform.OS !== 'web';
  const go = (key) => {
    setMenuOpen(false);
    setBellOpen(false);
    if (key === tabRef.current) return;
    // Về Tổng quan (trang chủ) = về gốc: xoá lịch sử -> mất nút ‹, không lùi tiếp được.
    // Nút ‹ chỉ có khi đang ở trong các trang chức năng.
    setStack(key === 'overview' ? [] : [...stackRef.current, tabRef.current].slice(-30));
    setTab(key);
    if (isWeb) window.history.pushState({ sgTab: key }, '');   // để nút Back của trình duyệt cũng quay lại được
  };
  // Lùi ĐÚNG 1 trang (đọc ngăn xếp từ ref -> không bao giờ lùi 2 lần một lúc)
  const popBack = () => {
    const st = stackRef.current;
    if (!st.length) return false;
    setStack(st.slice(0, -1));
    setTab(st[st.length - 1]);
    return true;
  };
  const canBack = stack.length > 0;
  const prevTab = canBack ? TABS.find((t) => t.key === stack[stack.length - 1]) : null;

  // Quay lại CÓ HIỆU ỨNG: trang hiện tại trượt dần sang phải, lộ ra trang trước nằm bên dưới, rồi mới đổi trang.
  // Mọi cách quay lại (nút ‹, vuốt mép, phím Back Android, Alt+←) đều đi qua đây.
  const dragX = useRef(new Animated.Value(0)).current;
  const pageW = wide ? Math.max(320, width - 256) : width;
  const lastBackAt = useRef(0);     // chống lùi 2 lần (vd. cử chỉ vuốt của trình duyệt + của app cùng lúc)
  const skipPop = useRef(0);        // số sự kiện popstate do chính app gọi history.back() -> bỏ qua
  const animating = useRef(false);
  const back = () => {
    if (!stackRef.current.length || animating.current) return;
    const now = Date.now();
    if (now - lastBackAt.current < 600) return;
    lastBackAt.current = now;
    animating.current = true;
    Animated.timing(dragX, { toValue: pageW, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: ND }).start(() => {
      popBack();
      if (isWeb) { skipPop.current += 1; window.history.back(); }   // giữ đồng bộ với nút Back của trình duyệt
      requestAnimationFrame(() => { dragX.setValue(0); animating.current = false; });
    });
  };
  const backRef = useRef(back);
  backRef.current = back;

  // Bấm vào thông báo đẩy trên điện thoại -> mở đúng trang (vd. Gửi xe & thanh toán)
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => onPushOpen((target) => { if (TABS.some((t) => t.key === target)) goRef.current(target); }), []);

  useEffect(() => {
    if (!isWeb) return undefined;
    // Nút Back / cử chỉ vuốt CỦA TRÌNH DUYỆT (trình duyệt đã tự làm hiệu ứng) -> chỉ lùi 1 trang
    const onPop = () => {
      if (skipPop.current > 0) { skipPop.current -= 1; return; }
      const now = Date.now();
      if (now - lastBackAt.current < 600 || animating.current) return;
      lastBackAt.current = now;
      popBack();
    };
    const onKey = (e) => { if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); backRef.current(); } };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('keydown', onKey); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Android: phím Back cứng -> về trang trước (hết lịch sử thì để hệ thống xử lý)
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (menuOpen) { setMenuOpen(false); return true; }
      if (stackRef.current.length) { back(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, menuOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Vuốt từ mép trái sang phải để quay lại: trang đi theo ngón tay, thả quá 1/3 màn hình (hoặc vuốt nhanh) thì lùi.
  // Safari trên iPhone đã có cử chỉ vuốt lùi riêng -> không bắt thêm để khỏi lùi 2 trang.
  const iosSafari = isWeb && /iPhone|iPad|iPod/.test(navigator.userAgent || '') && !window.navigator.standalone;
  const canBackRef = useRef(false);
  canBackRef.current = canBack && !iosSafari;
  const pageWRef = useRef(pageW);
  pageWRef.current = pageW;
  const edge = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (e, g) => canBackRef.current && !animating.current && g.x0 < 22 && g.dx > 10 && Math.abs(g.dy) < Math.abs(g.dx),
    onPanResponderMove: (e, g) => dragX.setValue(Math.max(0, Math.min(g.dx, pageWRef.current))),
    onPanResponderRelease: (e, g) => {
      if (g.dx > pageWRef.current / 3 || g.vx > 0.5) backRef.current();
      else Animated.spring(dragX, { toValue: 0, bounciness: 0, speed: 16, useNativeDriver: ND }).start();
    },
    onPanResponderTerminate: () => Animated.spring(dragX, { toValue: 0, bounciness: 0, speed: 16, useNativeDriver: ND }).start(),
  })).current;

  // Kéo xuống: thử kết nối lại broker ngay (dữ liệu MQTT tự đẩy về, không cần tải lại)
  const onRefresh = () => {
    setRefreshing(true);
    device.reconnect();
    setTimeout(() => setRefreshing(false), 800);
  };

  const configured = device.configured;
  const admin = isAdmin(device);
  let banner = '';
  if (configured && device.mode === 'backend' && !device.apiOnline && device.apiDetail) banner = admin ? 'Mất kết nối máy chủ — đang thử lại.' : tr('Mất kết nối — đang thử lại...');
  else if (configured && !device.brokerOnline) banner = admin ? 'Mất kết nối MQTT Broker — đang tự kết nối lại.' : tr('Mất kết nối — đang thử lại...');
  else if (configured && !device.deviceOnline) banner = admin ? 'ESP32 không gửi dữ liệu (offline).' : tr('Thiết bị đang offline.');

  // Số yêu cầu chờ duyệt (chỉ admin) hiện cạnh mục menu
  const badgeOf = (key) => {
    if (key === 'notifications') return device.unreadNotifs || 0;
    if (device.user?.role !== 'admin') return 0;
    if (key === 'requests') { // mọi yêu cầu người dùng gửi lên admin
      const m = device.pendingMore || {};
      return (device.pendingCount || 0) + (device.pendingResets || 0) + (device.pendingCards || 0) + (device.pendingControls || 0)
        + (m.late || 0) + (m.refunds || 0) + (m.deposits || 0) + (m.disputes || 0);
    }
    return 0;
  };
  const totalBadge = badgeOf('requests') + badgeOf('notifications');
  const online = device.deviceOnline && device.brokerOnline;

  const menu = <NavMenu device={device} tab={tab} onSelect={go} badgeOf={badgeOf} online={online} />;

  return (
    <SafeAreaView style={[s.safe, wide && { flexDirection: 'row' }]} edges={['left', 'right', 'bottom']}>
      <StatusBar style={colors.statusBar || 'dark'} />

      {/* Máy tính: thanh bên cố định */}
      {wide ? (
        <SafeAreaView edges={['top']} style={s.sidebar}>{menu}</SafeAreaView>
      ) : (
        /* Điện thoại: thanh trên gọn + nút 3 gạch */
        <SafeAreaView edges={['top']} style={s.topbar}>
          <View style={s.topbarRow}>
            {canBack ? (
              <Pressable onPress={back} hitSlop={10} accessibilityLabel="Quay lại" style={({ pressed }) => [s.backBtn, pressed && { opacity: 0.7 }]}>
                <Text style={s.backIcon}>‹</Text>
              </Pressable>
            ) : null}
            <MenuButton onPress={() => setMenuOpen(true)} badge={totalBadge} />
            <Pressable onPress={() => go('overview')} hitSlop={6} accessibilityLabel="Về trang chủ" style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <Logo size={32} />
            </Pressable>
            <Text style={s.topTitle} numberOfLines={1}>{current.label}</Text>
            <View style={[s.connDot, { backgroundColor: online ? colors.green : colors.red }]} />
            {device.mode === 'backend' ? <BellButton count={device.unreadNotifs || 0} onPress={() => setBellOpen((v) => !v)} /> : null}
            <GearButton active={tab === 'settings'} onPress={() => go('settings')} />
          </View>
        </SafeAreaView>
      )}

      <View style={{ flex: 1, overflow: 'hidden' }}>
      {/* Trang trước nằm bên dưới (hiện ra khi đang vuốt / bấm quay lại) */}
      {prevTab ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.under,
          { transform: [{ translateX: dragX.interpolate({ inputRange: [0, pageW], outputRange: [-pageW * 0.3, 0], extrapolate: 'clamp' }) }] }]}>
          <Text style={s.underKicker}>‹ {tr('Quay lại')}</Text>
          <Text style={s.underTitle}>{prevTab.label}</Text>
          <View style={[s.underBlock, { height: 120 }]} />
          <View style={s.underBlock} />
          <View style={[s.underBlock, { width: '70%' }]} />
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: dragX.interpolate({ inputRange: [0, pageW], outputRange: [0.16, 0], extrapolate: 'clamp' }) }]} />
        </Animated.View>
      ) : null}
      <Animated.View style={[{ flex: 1, backgroundColor: colors.bg, transform: [{ translateX: dragX }] }, canBack && s.pageShadow]} {...edge.panHandlers}>
      {wide ? (
        <View style={s.deskBar}>
          {canBack ? (
            <Pressable onPress={back} accessibilityLabel="Quay lại" style={({ hovered }) => [s.backDesk, hovered && { backgroundColor: colors.hover }]}>
              <Text style={s.backDeskIcon}>‹</Text>
              <Text style={s.backDeskText}>Quay lại</Text>
            </Pressable>
          ) : null}
          <Text style={s.crumb}>SmartGarage <Text style={{ color: colors.faint }}>/</Text> <Text style={{ color: colors.text, fontWeight: '700' }}>{current.label}</Text></Text>
          <View style={{ flex: 1 }} />
          <View style={[s.pill, { backgroundColor: online ? colors.greenSoft : colors.redSoft }]}>
            <View style={[s.dot, { backgroundColor: online ? colors.green : colors.red }]} />
            <Text style={[s.pillText, { color: online ? colors.green : colors.red }]}>{online ? tr('Trực tuyến') : tr('Mất kết nối')}</Text>
          </View>
          {device.mode === 'backend' ? <BellButton count={device.unreadNotifs || 0} onPress={() => setBellOpen((v) => !v)} /> : null}
            <GearButton active={tab === 'settings'} onPress={() => go('settings')} />
          {device.mode === 'backend' ? (
            <Pressable onPress={() => go('profile')} style={[s.deskAvatar, device.user?.avatar && { backgroundColor: 'transparent' }]} accessibilityLabel="Hồ sơ">
              {device.user?.avatar ? <UserAvatar user={device.user} size={36} /> : (
                <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{(device.user?.fullName || device.user?.username || '?').trim().split(/\s+/).pop().slice(0, 1).toUpperCase()}</Text>
              )}
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[s.content, { paddingHorizontal: wide ? 40 : 16, paddingTop: wide ? 28 : 16, paddingBottom: wide ? 48 : 120 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        {/* Tiêu đề trang (máy tính); trang Tổng quan tự có lời chào riêng */}
        {wide && tab !== 'overview' ? (
          <View style={s.pageHead}>
            <Text style={s.pageTitle}>{current.label}</Text>
            {admin ? (
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {device.mode === 'backend' ? <StatusPill ok={device.apiOnline} label={tr('Máy chủ')} /> : null}
                <StatusPill ok={device.brokerOnline} label="Broker" />
                <StatusPill ok={device.deviceOnline} label="ESP32" />
              </View>
            ) : null}
          </View>
        ) : null}

        {banner ? (
          <FadeIn style={s.offline}>
            <View style={s.offlineDot} />
            <View style={{ flex: 1 }}>
              <Text style={s.offlineText}>{banner}</Text>
              {admin && !device.brokerOnline && device.conn.detail ? <Text style={[s.offlineText, { opacity: 0.75, fontWeight: '400' }]}>{device.conn.detail}</Text> : null}
            </View>
          </FadeIn>
        ) : null}

        <FadeIn key={tab}>
          <Screen device={device} onModeChange={onModeChange} go={go} wide={wide} gateCode={gateCode} clearGate={() => setGateCode(null)} scanTick={scanTick} />
        </FadeIn>
      </ScrollView>
      </Animated.View>
      </View>

      {/* Điện thoại: thanh điều hướng nổi dưới đáy (5 mục chính) */}
      {!wide && device.mode === 'backend' ? <BottomBar tab={tab} go={go} badge={badgeOf('notifications')} onScan={() => { go('parking'); setScanTick((t) => t + 1); }} /> : null}

      {/* Người dùng bấm điều khiển -> báo "đã gửi yêu cầu, chờ admin duyệt" */}
      {device.mode === 'backend' ? <RequestToast device={device} /> : null}
      {/* Cửa sổ cảnh báo đỏ: cảnh báo trộm (xe chưa trả tiền rời bãi), báo động an ninh */}
      {device.mode === 'backend' && device.user ? <AlertCenter device={device} go={go} /> : null}

      {/* Bảng thông báo xem nhanh (mở từ chuông) */}
      {bellOpen ? <BellPanel device={device} go={go} onClose={() => setBellOpen(false)} top={wide ? 62 : 64} /> : null}

      {!wide ? (
        <View style={StyleSheet.absoluteFill} pointerEvents={menuOpen ? 'auto' : 'none'}>
          <Animated.View style={[StyleSheet.absoluteFill, s.backdrop, { opacity: slide }]}>
            <Pressable style={{ flex: 1 }} onPress={() => setMenuOpen(false)} accessibilityLabel="Đóng menu" />
          </Animated.View>
          <Animated.View
            style={[s.drawer, { transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [-DRAWER_W - 20, 0] }) }] }]}
          >
            <SafeAreaView edges={['top', 'bottom', 'left']} style={{ flex: 1 }}>{menu}</SafeAreaView>
          </Animated.View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

// Nút mở menu (điện thoại): nền chuyển màu liên tục xanh dương → xanh ngọc → tím,
// 3 vạch so le nhau "thở" nhẹ; bấm thì nhún xuống.

function MenuButton({ onPress, badge }) {
  const hue = useRef(new Animated.Value(0)).current;
  const wave = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.timing(hue, { toValue: 3, duration: 6000, useNativeDriver: false }));
    const b = Animated.loop(Animated.sequence([
      Animated.timing(wave, { toValue: 1, duration: 900, useNativeDriver: false }),
      Animated.timing(wave, { toValue: 0, duration: 900, useNativeDriver: false }),
    ]));
    a.start(); b.start();
    return () => { a.stop(); b.stop(); };
  }, [hue, wave]);
  const bg = hue.interpolate({ inputRange: [0, 1, 2, 3], outputRange: [colors.accent, colors.fn.door[0], colors.gold, colors.accent] });
  const w2 = wave.interpolate({ inputRange: [0, 1], outputRange: [12, 18] });
  const w3 = wave.interpolate({ inputRange: [0, 1], outputRange: [16, 9] });
  const to = (x) => Animated.spring(press, { toValue: x, speed: 40, bounciness: 10, useNativeDriver: false }).start();
  return (
    <Pressable onPress={onPress} onPressIn={() => to(0.9)} onPressOut={() => to(1)} hitSlop={10} accessibilityLabel="Mở menu">
      <Animated.View style={[s.burger, { backgroundColor: bg, transform: [{ scale: press }] }]}>
        <View style={s.burgerGloss} />
        <View style={[s.burgerLine, { width: 18 }]} />
        <Animated.View style={[s.burgerLine, { width: w2 }]} />
        <Animated.View style={[s.burgerLine, { width: w3 }]} />
      </Animated.View>
      {badge > 0 ? <View style={[s.badge, { top: -4, right: -4 }]}><Text style={s.badgeText}>{badge}</Text></View> : null}
    </Pressable>
  );
}

// Nút chuông thông báo ở góc: số chưa đọc + chuông rung khi có thông báo mới
// Nút bánh răng cạnh chuông -> trang Cài đặt (rê chuột / bấm: bánh răng xoay nhẹ)
function GearButton({ onPress, active }) {
  const spin = useRef(new Animated.Value(0)).current;
  const turn = () => {
    spin.setValue(0);
    Animated.timing(spin, { toValue: 1, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  };
  return (
    <Pressable onPress={() => { turn(); onPress(); }} onHoverIn={turn} hitSlop={8} accessibilityLabel="Cài đặt"
      style={({ hovered }) => [s.bell, active && { backgroundColor: colors.accent, borderColor: colors.accent }, hovered && { opacity: 0.85 }]}>
      <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) }] }}>
        <GearIcon size={20} color={active ? '#FFFFFF' : colors.text} />
      </Animated.View>
    </Pressable>
  );
}

function BellButton({ count, onPress, dark }) {
  const rot = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!count) return undefined;
    const ring = () => Animated.sequence([
      Animated.timing(rot, { toValue: 1, duration: 90, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(rot, { toValue: -1, duration: 120, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(rot, { toValue: 0.6, duration: 110, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(rot, { toValue: -0.4, duration: 100, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(rot, { toValue: 0, duration: 90, useNativeDriver: Platform.OS !== 'web' }),
    ]).start();
    ring();
    const id = setInterval(ring, 6000);
    return () => clearInterval(id);
  }, [count, rot]);
  const c = dark ? colors.onDark : colors.text;
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityLabel="Thông báo"
      style={({ hovered }) => [s.bell, dark && { backgroundColor: colors.dark2 }, hovered && { opacity: 0.85 }]}>
      <Animated.View style={{ transform: [{ rotate: rot.interpolate({ inputRange: [-1, 1], outputRange: ['-18deg', '18deg'] }) }] }}>
        <BellIcon size={20} color={c} />
      </Animated.View>
      {count > 0 ? <View style={[s.badge, { top: -3, right: -3 }]}><Text style={s.badgeText}>{count > 9 ? '9+' : count}</Text></View> : null}
    </Pressable>
  );
}

const LVL = { danger: colors.red, warn: colors.orange, ok: colors.green, info: colors.accent };
// Bảng xem nhanh thông báo (mở từ nút chuông)
function BellPanel({ device, onClose, go, top }) {
  const [items, setItems] = useState(null);
  useEffect(() => {
    if (!device.api) { setItems([]); return; }
    device.api('/notifications').then((r) => setItems(r.data || [])).catch(() => setItems([]));
  }, [device.api]);
  const markRead = () => device.api?.('/notifications/read', { method: 'POST' }).then(() => {
    device.setUnreadNotifs?.(0);
    setItems((l) => (l || []).map((x) => ({ ...x, unread: false })));
  }).catch(() => {});
  const ago = (ts) => {
    const m = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
    return m < 1 ? 'vừa xong' : m < 60 ? m + ' phút' : m < 1440 ? Math.floor(m / 60) + ' giờ' : Math.floor(m / 1440) + ' ngày';
  };
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Đóng thông báo" />
      <FadeIn style={[s.panel, { top }]}>
        <View style={s.panelHead}>
          <Text style={s.panelTitle}>{tr('Thông báo')}</Text>
          {device.unreadNotifs ? <Pressable onPress={markRead}><Text style={s.panelLink}>Đã đọc hết</Text></Pressable> : null}
        </View>
        {items === null ? <Text style={s.panelEmpty}>Đang tải...</Text> : items.length === 0 ? <Text style={s.panelEmpty}>Không có thông báo</Text> : null}
        {(items || []).slice(0, 6).map((n) => (
          <Pressable key={n.id} onPress={() => { onClose(); n.target && go(n.target); }}
            style={({ hovered }) => [s.panelItem, n.unread && { backgroundColor: colors.accentSoft }, hovered && { backgroundColor: colors.hover }]}>
            <View style={[s.panelDot, { backgroundColor: LVL[n.level] || colors.accent }]} />
            <View style={{ flex: 1 }}>
              <Text style={[s.panelItemTitle, n.unread && { fontWeight: '800' }]} numberOfLines={1}>{n.title}</Text>
              <Text style={s.panelItemBody} numberOfLines={2}>{n.body}</Text>
            </View>
            <Text style={s.panelTime}>{ago(n.ts)}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => { onClose(); go('notifications'); }} style={({ hovered }) => [s.panelAll, hovered && { backgroundColor: colors.hover }]}>
          <Text style={s.panelAllText}>Xem tất cả thông báo ›</Text>
        </Pressable>
      </FadeIn>
    </View>
  );
}

// Thanh dưới đáy kiểu viên thuốc tối: mục đang chọn nở ra nền trắng kèm chữ
const BOTTOM = [
  { key: 'overview', Icon: HomeIcon, label: tr('Tổng quan') },
  { key: 'booking', Icon: ParkingIcon, label: tr('Bãi đỗ') },
  { key: 'parking', Icon: ScanQrIcon, label: tr('Quét QR'), scan: true }, // ra/vào cổng bằng QR + thanh toán
  { key: 'map', Icon: PinIcon, label: tr('Bản đồ') },
  { key: 'profile', Icon: UserIcon, label: tr('Hồ sơ') },
];
function BottomBar({ tab, go, badge, onScan }) {
  const { width } = useWindowDimensions();
  const showLabel = width >= 380; // màn hình rất hẹp thì mục đang chọn chỉ hiện biểu tượng
  return (
    <SafeAreaView edges={['bottom']} style={s.bottomWrap} pointerEvents="box-none">
      <View style={s.bottomBar}>
        {BOTTOM.map((b) => {
          const on = tab === b.key;
          return (
            <Pressable key={b.key} onPress={() => (b.scan && onScan ? onScan() : go(b.key))} style={[s.bottomItem, on && s.bottomItemOn]} accessibilityLabel={b.label}>
              {/* hole: chấm giữa ghim bản đồ — đang chọn: trắng; chưa chọn: cùng màu nền thanh */}
              <b.Icon size={21} color={on ? colors.dark : colors.onDarkMuted} hole={on ? '#FFFFFF' : colors.dark} />
              {on && showLabel ? <Text style={s.bottomLabel} numberOfLines={1}>{b.label}</Text> : null}
              {b.key === 'notifications' && badge > 0 ? <View style={[s.badge, { top: 2, right: on ? 6 : 4 }]}><Text style={s.badgeText}>{badge > 9 ? '9+' : badge}</Text></View> : null}
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

// Menu: logo · các nhóm chức năng · tài khoản + đăng xuất (dùng chung thanh bên và menu trượt)
function NavMenu({ device, tab, onSelect, badgeOf, online }) {
  const u = device.user;
  return (
    <View style={{ flex: 1 }}>
      <Pressable style={({ hovered, pressed }) => [s.brand, (hovered || pressed) && { opacity: 0.85 }]} onPress={() => onSelect('overview')} accessibilityLabel="Về trang chủ">
        <Logo size={44} wordmark onDark sub={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={[s.connDot, { width: 6, height: 6, backgroundColor: online ? colors.green : colors.red }]} />
            <Text style={s.brandSub}>N7-ST23A · {online ? tr('Trực tuyến') : tr('Mất kết nối')}</Text>
          </View>
        } />
      </Pressable>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 12 }}>
        {NAV_GROUPS.map((g) => (
          <View key={g.title || 'home'} style={g.title ? s.groupBox : { marginTop: 6, marginBottom: 4 }}>
            {g.title ? (
              <View style={s.groupHead}>
                <View style={s.groupBar} />
                <Text style={s.groupTitle}>{g.title}</Text>
              </View>
            ) : null}
            {g.keys.filter((key) => !TABS.find((x) => x.key === key)?.admin || device.user?.role === 'admin').map((key) => {
              const t = TABS.find((x) => x.key === key);
              const active = key === tab;
              const badge = badgeOf(key);
              return (
                <Pressable key={key} onPress={() => onSelect(key)}
                  style={({ pressed, hovered }) => [s.navItem, key === 'overview' && s.navItemHome, active && s.navActive, (pressed || hovered) && !active && { backgroundColor: colors.dark2 }]}>
                  <View style={[s.navDot, key === 'overview' && s.navDotHome, active && { backgroundColor: colors.goldLight }]} />
                  <Text style={[s.navLabel, active && s.navLabelActive, key === 'overview' && s.navLabelHome]}>{t.label}</Text>
                  {badge > 0 ? <View style={s.navBadge}><Text style={s.badgeText}>{badge}</Text></View> : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
      <View style={s.account}>
        <Pressable onPress={() => device.mode === 'backend' && onSelect('profile')} accessibilityLabel="Mở hồ sơ"
          style={({ hovered, pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, padding: 4, margin: -4 },
            (hovered || pressed) && device.mode === 'backend' && { backgroundColor: colors.dark2 }]}>
        {u?.avatar ? <UserAvatar user={u} size={36} ring={colors.goldLight} /> : (
          <View style={s.avatar}><Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{(u?.fullName || u?.username || (device.mode === 'mqtt' && 'M') || '?').slice(0, 1).toUpperCase()}</Text></View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={s.accName} numberOfLines={1}>{device.mode === 'backend' ? u?.fullName || u?.username || '...' : 'MQTT trực tiếp'}</Text>
          <Text style={s.accRole}>{device.mode === 'backend' ? (u?.role === 'admin' ? tr('Quản trị viên') : tr('Người dùng')) : tr('Không đăng nhập')}</Text>
        </View>
        </Pressable>
        {device.mode === 'backend' ? (
          <Pressable onPress={device.logout} hitSlop={8} accessibilityLabel="Đăng xuất" style={s.logout}>
            <Text style={{ color: colors.onDarkMuted, fontWeight: '700', fontSize: 12 }}>{tr('Thoát')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function StatusPill({ ok, label }) {
  return (
    <View style={[s.pill, { backgroundColor: ok ? colors.greenSoft : colors.redSoft }]}>
      <View style={[s.dot, { backgroundColor: ok ? colors.green : colors.red }]} />
      <Text style={[s.pillText, { color: ok ? colors.green : colors.red }]}>{label}</Text>
    </View>
  );
}

const SIDEBAR_W = 256;
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  under: { backgroundColor: colors.bg, paddingHorizontal: 20, paddingTop: 24 },
  underKicker: { color: colors.accent, fontSize: 13, fontWeight: '800', marginBottom: 6 },
  underTitle: { color: colors.text, fontSize: 24, fontWeight: '900', marginBottom: 18 },
  underBlock: { height: 70, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, marginBottom: 12 },
  pageShadow: { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: -6, height: 0 }, elevation: 10 },
  sidebar: { width: SIDEBAR_W, backgroundColor: colors.dark, borderRightWidth: 1, borderRightColor: colors.darkLine },
  topbar: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line },
  topbarRow: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 58, paddingHorizontal: 14 },
  topTitle: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '700' },
  connDot: { width: 8, height: 8, borderRadius: 4 },
  burger: { width: 42, height: 42, borderRadius: 14, alignItems: 'flex-start', justifyContent: 'center', gap: 4, paddingLeft: 12, overflow: 'hidden',
    shadowColor: colors.accent, shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  burgerGloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '50%', backgroundColor: 'rgba(255,255,255,0.14)' },
  burgerLine: { height: 2.5, borderRadius: 2, backgroundColor: '#FFFFFF' },
  backBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  backIcon: { color: colors.text, fontSize: 30, fontWeight: '600', marginTop: -4 },
  backDesk: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: colors.line, marginRight: 4 },
  backDeskIcon: { color: colors.text, fontSize: 20, fontWeight: '700', marginTop: -2 },
  backDeskText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  bell: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  deskBar: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 62, paddingHorizontal: 32, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.surface, zIndex: 3 },
  crumb: { color: colors.muted, fontSize: 13.5 },
  deskAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  panel: { position: 'absolute', right: 16, width: 360, maxWidth: '92%', backgroundColor: colors.surface, borderRadius: 20, borderWidth: 1, borderColor: colors.line, overflow: 'hidden',
    shadowColor: '#0E1A2E', shadowOpacity: 0.22, shadowRadius: 30, shadowOffset: { width: 0, height: 14 }, elevation: 16 },
  panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  panelTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  panelLink: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  panelEmpty: { color: colors.muted, fontSize: 13.5, padding: 18, textAlign: 'center' },
  panelItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  panelDot: { width: 9, height: 9, borderRadius: 5, marginTop: 5 },
  panelItemTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  panelItemBody: { color: colors.muted, fontSize: 12.5, marginTop: 2, lineHeight: 17 },
  panelTime: { color: colors.faint, fontSize: 11.5 },
  panelAll: { paddingVertical: 13, alignItems: 'center' },
  panelAllText: { color: colors.accent, fontWeight: '800', fontSize: 13.5 },
  bottomWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingBottom: 10 },
  bottomBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.dark, borderRadius: 999, padding: 6, marginHorizontal: 14,
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 },
  bottomItem: { height: 50, minWidth: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: 12 },
  bottomItemOn: { backgroundColor: '#FFFFFF', paddingHorizontal: 18 },
  bottomIcon: { color: colors.onDarkMuted, fontSize: 20, fontWeight: '800' },
  bottomLabel: { color: colors.dark, fontSize: 14, fontWeight: '800' },
  content: { width: '100%', maxWidth: 1160, alignSelf: 'center', paddingBottom: 48 },
  pageHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 24 },
  pageTitle: { color: colors.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.8 },
  pill: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, marginRight: 6 },
  pillText: { fontSize: 11.5, fontWeight: '700' },
  offline: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.redSoft, borderWidth: 1, borderColor: colors.redLine, borderRadius: 16, padding: 14, marginBottom: 18 },
  offlineDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.red },
  offlineText: { color: colors.red, fontSize: 13.5, fontWeight: '600' },
  drawer: { position: 'absolute', top: 0, bottom: 0, left: 0, width: DRAWER_W, backgroundColor: colors.dark,
    borderTopRightRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden',
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 30, elevation: 16 },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.6)' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 26, paddingBottom: 18 },
  logo: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center', gap: 3 },
  logoText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900', letterSpacing: -0.5 },
  wordmark: { color: colors.onDark, fontSize: 17, fontWeight: '800', letterSpacing: -0.3 },
  brandSub: { color: colors.onDarkMuted, fontSize: 12 },
  groupBox: { marginTop: 12, borderWidth: 1, borderColor: colors.darkLine, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.03)', padding: 6, paddingTop: 0, overflow: 'hidden' },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingTop: 10, paddingBottom: 8, marginHorizontal: -6, marginBottom: 4, paddingLeft: 14, backgroundColor: colors.goldGlow, borderBottomWidth: 1, borderBottomColor: colors.darkLine },
  groupBar: { width: 3, height: 12, borderRadius: 2, backgroundColor: colors.goldLight },
  groupTitle: { color: colors.goldLight, fontSize: 12, fontWeight: '900', letterSpacing: 1.2, textTransform: 'uppercase' },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 12, marginBottom: 2 },
  navItemHome: { paddingVertical: 14, borderWidth: 1, borderColor: colors.darkLine },
  navDotHome: { width: 8, height: 8, borderRadius: 4 },
  navLabelHome: { fontSize: 18, fontWeight: '900', color: colors.onDark, letterSpacing: -0.3 },
  navActive: { backgroundColor: colors.goldGlow },
  navDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.darkLine },
  navLabel: { flex: 1, color: colors.onDarkMuted, fontSize: 14.5, fontWeight: '500' },
  navLabelActive: { color: colors.onDark, fontWeight: '700' },
  navBadge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  account: { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 12, padding: 12, borderRadius: 16, backgroundColor: colors.dark2 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  accName: { color: colors.onDark, fontSize: 13.5, fontWeight: '700' },
  accRole: { color: colors.onDarkMuted, fontSize: 11.5, marginTop: 1 },
  logout: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: colors.darkLine },
  badge: { position: 'absolute', minWidth: 16, height: 16, borderRadius: 8, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
