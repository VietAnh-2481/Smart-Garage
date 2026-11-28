// =====================================================================
// App.js — Khung chính của app: tiêu đề, thanh trạng thái kết nối,
// nội dung tab đang chọn và thanh tab ở dưới cùng.
// Hai chế độ kết nối:
//   - "Cloud" (mặc định): đăng nhập tài khoản → realtime từ HiveMQ Cloud,
//                         lệnh/lịch sử qua máy chủ Vercel. Dùng được ở bất kỳ đâu.
//   - "MQTT trực tiếp":   app tự kết nối broker (Mosquitto ws 9001 / HiveMQ wss 8884)
// =====================================================================
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useMqttDevice } from './src/hooks/useMqttDevice';
import { useBackendDevice } from './src/hooks/useBackendDevice';
import { loadMode, saveMode } from './src/services/backendStorage';
import { colors } from './src/theme';
import OverviewScreen from './src/screens/OverviewScreen';
import ControlScreen from './src/screens/ControlScreen';
import LightScreen from './src/screens/LightScreen';
import SecurityScreen from './src/screens/SecurityScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import LoginScreen from './src/screens/LoginScreen';

const TABS = [
  { key: 'overview', icon: '📊', label: 'Tổng quan', Screen: OverviewScreen },
  { key: 'control', icon: '🌀', label: 'Quạt', Screen: ControlScreen },
  { key: 'light', icon: '💡', label: 'Đèn', Screen: LightScreen },
  { key: 'security', icon: '🔐', label: 'An ninh', Screen: SecurityScreen },
  { key: 'history', icon: '🗂', label: 'Lịch sử', Screen: HistoryScreen },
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

function Shell({ device, onModeChange }) {
  const [tab, setTab] = useState(device.configured ? 'overview' : 'settings');
  const [refreshing, setRefreshing] = useState(false);

  // Lần đầu mở app chưa cấu hình -> đưa thẳng vào Cài đặt (chờ đọc xong bộ nhớ)
  const firstLoad = useRef(true);
  const loaded = device.mode === 'backend' ? device.backend !== null : device.settings !== null;
  useEffect(() => {
    if (loaded && firstLoad.current) {
      firstLoad.current = false;
      setTab(device.configured ? 'overview' : 'settings');
    }
  }, [loaded, device.configured]);

  const current = TABS.find((t) => t.key === tab);
  const Screen = current.Screen;

  // Kéo xuống: thử kết nối lại broker ngay (dữ liệu MQTT tự đẩy về, không cần tải lại)
  const onRefresh = () => {
    setRefreshing(true);
    device.reconnect();
    setTimeout(() => setRefreshing(false), 800);
  };

  const configured = device.configured;
  let banner = '';
  if (configured && device.mode === 'backend' && !device.apiOnline && device.apiDetail) banner = '⚠ Mất kết nối máy chủ — đang thử lại. Dữ liệu bên dưới là dữ liệu cuối cùng.';
  else if (configured && !device.brokerOnline) banner = '⚠ Mất kết nối MQTT Broker — đang tự kết nối lại. Dữ liệu bên dưới là dữ liệu cuối cùng.';
  else if (configured && !device.deviceOnline) banner = '⚠ ESP32 không gửi dữ liệu (offline) — đang hiển thị dữ liệu cuối cùng.';

  return (
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
      <StatusBar style="light" />
      <View style={s.frame}>
      <View style={s.header}>
        <View>
          <Text style={s.eyebrow}>IOT CONTROL CENTER</Text>
          <Text style={s.title}>ESP32 Smart Garage</Text>
        </View>
        <View style={{ gap: 4, alignItems: 'flex-end' }}>
          {device.mode === 'backend' ? <StatusPill ok={device.apiOnline} label="Máy chủ" /> : null}
          <StatusPill ok={device.brokerOnline} label="Broker" />
          <StatusPill ok={device.deviceOnline} label="ESP32" />
        </View>
      </View>

      {/* Thanh cảnh báo khi mất mạng — dữ liệu cũ vẫn giữ trên màn hình */}
      {banner ? (
        <View style={s.offline}>
          <Text style={s.offlineText}>{banner}</Text>
          {!device.brokerOnline && device.conn.detail ? <Text style={[s.offlineText, { opacity: 0.8 }]}>{device.conn.detail}</Text> : null}
        </View>
      ) : null}

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 14, paddingBottom: 30 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.cyan} />}
      >
        <Screen device={device} onModeChange={onModeChange} />
      </ScrollView>
      </View>

      <SafeAreaView edges={['bottom']} style={s.tabbar}>
        <View style={[{ flexDirection: 'row' }, s.tabRow]}>
          {TABS.map((t) => {
            const active = t.key === tab;
            return (
              <Pressable key={t.key} onPress={() => setTab(t.key)} style={s.tabBtn}>
                <Text style={{ fontSize: 19, opacity: active ? 1 : 0.55 }}>{t.icon}</Text>
                <Text style={[s.tabLabel, active && { color: colors.cyan }]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>
    </SafeAreaView>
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
  // Trên máy tính (web): giới hạn chiều rộng, căn giữa cho dễ nhìn; điện thoại giữ nguyên toàn màn hình
  frame: { flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 960 : undefined, alignSelf: 'center', overflow: 'hidden' },
  tabRow: { width: '100%', maxWidth: Platform.OS === 'web' ? 960 : undefined, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
  eyebrow: { color: colors.cyan, fontSize: 10, letterSpacing: 2, fontWeight: '800' },
  title: { color: colors.text, fontSize: 22, fontWeight: '800', marginTop: 2 },
  pill: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 99, paddingHorizontal: 9, paddingVertical: 3 },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  pillText: { color: colors.text, fontSize: 12, fontWeight: '600' },
  offline: { backgroundColor: '#421d2a', marginHorizontal: 14, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: '#743447' },
  offlineText: { color: '#ffabb6', fontSize: 12 },
  tabbar: { backgroundColor: '#101a2c', borderTopWidth: 1, borderTopColor: colors.line },
  tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  tabLabel: { color: colors.muted, fontSize: 10, marginTop: 2, fontWeight: '600' },
});
