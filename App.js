// =====================================================================
// App.js — Khung chính của app: menu chức năng (cố định bên trái trên máy tính,
// nút ☰ mở menu trượt trên điện thoại), tiêu đề + trạng thái kết nối, nội dung màn hình.
// Hai chế độ kết nối:
//   - "Cloud" (mặc định): đăng nhập tài khoản → realtime từ EMQX Cloud,
//                         lệnh/lịch sử qua máy chủ Vercel. Dùng được ở bất kỳ đâu.
//   - "MQTT trực tiếp":   app tự kết nối broker (Mosquitto ws 9001 / EMQX wss 8084)
// =====================================================================
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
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
import SettingsScreen from './src/screens/SettingsScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import LoginScreen from './src/screens/LoginScreen';
import CardsScreen from './src/screens/CardsScreen';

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
  { key: 'overview', icon: '📊', label: 'Tổng quan', Screen: OverviewScreen },
  { key: 'control', icon: '🌀', label: 'Quạt', Screen: ControlScreen },
  { key: 'light', icon: '💡', label: 'Đèn', Screen: LightScreen },
  { key: 'security', icon: '🔐', label: 'An ninh', Screen: SecurityScreen },
  { key: 'cards', icon: '💳', label: 'Thẻ', Screen: CardsScreen },
  { key: 'history', icon: '📜', label: 'Lịch sử', Screen: HistoryScreen },
  { key: 'settings', icon: '⚙️', label: 'Cài đặt', Screen: SettingsScreen },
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

// Menu chia nhóm cho gọn
const NAV_GROUPS = [
  { title: 'GIÁM SÁT', keys: ['overview', 'history'] },
  { title: 'ĐIỀU KHIỂN', keys: ['control', 'light', 'security'] },
  { title: 'QUẢN LÝ', keys: ['cards', 'settings'] },
];
const WIDE = 900;         // từ 900px trở lên (máy tính, máy tính bảng ngang): menu cố định bên trái
const DRAWER_W = 280;     // độ rộng menu trượt trên điện thoại

function Shell({ device, onModeChange }) {
  const [tab, setTab] = useState(device.configured ? 'overview' : 'settings');
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const slide = useRef(new Animated.Value(0)).current; // 0 = đóng, 1 = mở

  // Lần đầu mở app chưa cấu hình -> đưa thẳng vào Cài đặt (chờ đọc xong bộ nhớ)
  const firstLoad = useRef(true);
  const loaded = device.mode === 'backend' ? device.backend !== null : device.settings !== null;
  useEffect(() => {
    if (loaded && firstLoad.current) {
      firstLoad.current = false;
      setTab(device.configured ? 'overview' : 'settings');
    }
  }, [loaded, device.configured]);

  // Hiệu ứng trượt menu (điện thoại)
  useEffect(() => {
    Animated.timing(slide, { toValue: menuOpen ? 1 : 0, duration: 220, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [menuOpen, slide]);
  useEffect(() => { if (wide) setMenuOpen(false); }, [wide]);

  const current = TABS.find((t) => t.key === tab);
  const Screen = current.Screen;
  const go = (key) => { setTab(key); setMenuOpen(false); };

  // Kéo xuống: thử kết nối lại broker ngay (dữ liệu MQTT tự đẩy về, không cần tải lại)
  const onRefresh = () => {
    setRefreshing(true);
    device.reconnect();
    setTimeout(() => setRefreshing(false), 800);
  };

  const configured = device.configured;
  let banner = '';
  const admin = isAdmin(device);
  if (configured && device.mode === 'backend' && !device.apiOnline && device.apiDetail) banner = admin ? '⚠ Mất kết nối máy chủ — đang thử lại.' : '⚠ Mất kết nối — đang thử lại...';
  else if (configured && !device.brokerOnline) banner = admin ? '⚠ Mất kết nối MQTT Broker — đang tự kết nối lại.' : '⚠ Mất kết nối — đang thử lại...';
  else if (configured && !device.deviceOnline) banner = admin ? '⚠ ESP32 không gửi dữ liệu (offline).' : '⚠ Thiết bị đang offline.';

  // Số yêu cầu chờ duyệt (chỉ admin) hiện cạnh mục menu
  const badgeOf = (key) => {
    if (device.user?.role !== 'admin') return 0;
    if (key === 'settings') return device.pendingCount || 0;
    if (key === 'cards') return device.pendingCards || 0;
    return 0;
  };
  const totalBadge = badgeOf('settings') + badgeOf('cards');

  const menu = <NavMenu device={device} tab={tab} onSelect={go} badgeOf={badgeOf} />;

  return (
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar style="light" />
      <View style={{ flex: 1, flexDirection: 'row' }}>
        {/* Máy tính: menu cố định bên trái */}
        {wide ? <View style={s.sidebar}>{menu}</View> : null}

        <View style={{ flex: 1 }}>
          <View style={[s.header, wide && s.headerWide]}>
            {!wide ? (
              <Pressable onPress={() => setMenuOpen(true)} style={s.burger} hitSlop={10} accessibilityLabel="Mở menu">
                <View style={s.burgerLine} /><View style={s.burgerLine} /><View style={s.burgerLine} />
                {totalBadge > 0 ? <View style={[s.badge, { top: -2, right: -4 }]}><Text style={s.badgeText}>{totalBadge}</Text></View> : null}
              </Pressable>
            ) : null}
            <View style={{ flex: 1 }}>
              <Text style={s.eyebrow}>{wide ? 'IOT CONTROL CENTER' : 'SMART GARAGE'}</Text>
              <Text style={s.title}>{current.icon} {current.label}</Text>
            </View>
            {/* Admin: 3 trạng thái kỹ thuật · Người dùng: 1 trạng thái gộp */}
            {isAdmin(device) ? (
              <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 8 : 4, alignItems: 'flex-end' }}>
                {device.mode === 'backend' ? <StatusPill ok={device.apiOnline} label="Máy chủ" /> : null}
                <StatusPill ok={device.brokerOnline} label="Broker" />
                <StatusPill ok={device.deviceOnline} label="ESP32" />
              </View>
            ) : (
              <StatusPill ok={device.deviceOnline && device.brokerOnline} label={device.deviceOnline && device.brokerOnline ? 'Trực tuyến' : 'Mất kết nối'} />
            )}
          </View>

          {/* Thanh cảnh báo khi mất mạng — dữ liệu cũ vẫn giữ trên màn hình */}
          {banner ? (
            <FadeIn style={[s.offline, s.content]}>
              <Text style={s.offlineText}>{banner}</Text>
              {admin && !device.brokerOnline && device.conn.detail ? <Text style={[s.offlineText, { opacity: 0.8 }]}>{device.conn.detail}</Text> : null}
            </FadeIn>
          ) : null}

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={[{ padding: 14, paddingBottom: 30 }, s.content]}
            keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.cyan} />}
          >
            {/* Đổi màn hình: nội dung hiện dần + trượt nhẹ (key = tab để chạy lại hiệu ứng) */}
            <FadeIn key={tab}>
              <Screen device={device} onModeChange={onModeChange} />
            </FadeIn>
          </ScrollView>
        </View>
      </View>

      {/* Điện thoại: menu trượt từ trái + lớp nền mờ, bấm ra ngoài để đóng */}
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

// Nội dung menu: logo · các nhóm chức năng · tài khoản + đăng xuất
function NavMenu({ device, tab, onSelect, badgeOf }) {
  const u = device.user;
  return (
    <View style={{ flex: 1 }}>
      <View style={s.brand}>
        <View style={s.brandLogo}><Text style={{ fontSize: 22 }}>🏠</Text></View>
        <View>
          <Text style={s.eyebrow}>IOT CONTROL CENTER</Text>
          <Text style={s.brandTitle}>Smart Garage</Text>
        </View>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }}>
        {NAV_GROUPS.map((g) => (
          <View key={g.title} style={{ marginTop: 14 }}>
            <Text style={s.groupTitle}>{g.title}</Text>
            {g.keys.map((key) => {
              const t = TABS.find((x) => x.key === key);
              const active = key === tab;
              const badge = badgeOf(key);
              return (
                <Pressable key={key} onPress={() => onSelect(key)} style={({ hovered, pressed }) => [s.navItem, active && s.navActive, (hovered || pressed) && !active && s.navHover]}>
                  {active ? <View style={s.navBar} /> : null}
                  <Text style={{ fontSize: 18, width: 28 }}>{t.icon}</Text>
                  <Text style={[s.navLabel, active && { color: '#fff' }]}>{t.label}</Text>
                  {badge > 0 ? <View style={s.navBadge}><Text style={s.badgeText}>{badge}</Text></View> : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
      <View style={s.account}>
        <View style={s.avatar}><Text style={{ color: '#061322', fontWeight: '900' }}>{(u?.fullName || u?.username || device.mode === 'mqtt' && 'M' || '?').slice(0, 1).toUpperCase()}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={s.accName} numberOfLines={1}>{device.mode === 'backend' ? u?.fullName || u?.username || '...' : 'MQTT trực tiếp'}</Text>
          <Text style={s.accRole}>{device.mode === 'backend' ? (u?.role === 'admin' ? 'Quản trị viên' : 'Người dùng') : 'Không đăng nhập'}</Text>
        </View>
        {device.mode === 'backend' ? (
          <Pressable onPress={device.logout} hitSlop={8} accessibilityLabel="Đăng xuất">
            <Text style={{ color: colors.red, fontWeight: '700', fontSize: 12 }}>Thoát</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function StatusPill({ ok, label }) {
  return (
    <View style={[s.pill, { borderColor: ok ? '#285d51' : '#743447' }]}>
      <View style={[s.dot, { backgroundColor: ok ? colors.green : colors.red }]} />
      <Text style={s.pillText}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  // Nội dung trên màn hình rộng: tối đa 960px, căn giữa vùng bên phải menu
  content: { width: '100%', maxWidth: 960, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
  headerWide: { paddingHorizontal: 28, paddingTop: 18, borderBottomWidth: 1, borderBottomColor: '#1a2640' },
  eyebrow: { color: colors.cyan, fontSize: 10, letterSpacing: 2, fontWeight: '800' },
  title: { color: colors.text, fontSize: 21, fontWeight: '800', marginTop: 2 },
  burger: { width: 42, height: 42, borderRadius: 12, backgroundColor: '#131e33', borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', gap: 4 },
  burgerLine: { width: 18, height: 2, borderRadius: 2, backgroundColor: colors.text },
  pill: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 99, paddingHorizontal: 9, paddingVertical: 3 },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  pillText: { color: colors.text, fontSize: 12, fontWeight: '600' },
  offline: { backgroundColor: '#421d2a', borderRadius: 12, padding: 10, borderWidth: 1, borderColor: '#743447', marginTop: 4 },
  offlineText: { color: '#ffabb6', fontSize: 12 },
  // Menu
  sidebar: { width: 248, backgroundColor: '#0d1628', borderRightWidth: 1, borderRightColor: '#1a2640' },
  drawer: { position: 'absolute', top: 0, bottom: 0, left: 0, width: DRAWER_W, backgroundColor: '#0d1628', borderRightWidth: 1, borderRightColor: colors.line,
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 20, elevation: 16 },
  backdrop: { backgroundColor: 'rgba(3,7,18,0.6)' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 20, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: '#1a2640' },
  brandLogo: { width: 42, height: 42, borderRadius: 12, backgroundColor: '#172b3b', alignItems: 'center', justifyContent: 'center' },
  brandTitle: { color: colors.text, fontSize: 18, fontWeight: '800', marginTop: 1 },
  groupTitle: { color: '#5d6b85', fontSize: 10, fontWeight: '800', letterSpacing: 1.5, paddingHorizontal: 20, marginBottom: 6 },
  navItem: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 10, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 10, overflow: 'hidden' },
  navActive: { backgroundColor: '#1d3150' },
  navHover: { backgroundColor: '#141f35' },
  navBar: { position: 'absolute', left: 0, top: 8, bottom: 8, width: 3, borderRadius: 3, backgroundColor: colors.cyan },
  navLabel: { flex: 1, color: colors.muted, fontSize: 14, fontWeight: '700' },
  navBadge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  account: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderTopWidth: 1, borderTopColor: '#1a2640' },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.cyan, alignItems: 'center', justifyContent: 'center' },
  accName: { color: colors.text, fontSize: 13, fontWeight: '700' },
  accRole: { color: colors.muted, fontSize: 11, marginTop: 1 },
  badge: { position: 'absolute', minWidth: 16, height: 16, borderRadius: 8, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
