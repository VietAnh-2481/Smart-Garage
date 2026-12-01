// =====================================================================
// App.js — Khung chính: header, trạng thái kết nối, nội dung tab, tab bar
// =====================================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  faChartPie,
  faFan,
  faLightbulb,
  faShieldHalved,
  faClockRotateLeft,
  faGear,
  faTriangleExclamation,
  faWarehouse,
} from '@fortawesome/free-solid-svg-icons';
import { useMqttDevice } from './src/hooks/useMqttDevice';
import { useBackendDevice } from './src/hooks/useBackendDevice';
import { loadMode, saveMode } from './src/services/backendStorage';
import { ThemeProvider, radius, spacing, useTheme } from './src/theme';
import Icon from './src/components/Icon';
import OverviewScreen from './src/screens/OverviewScreen';
import ControlScreen from './src/screens/ControlScreen';
import LightScreen from './src/screens/LightScreen';
import SecurityScreen from './src/screens/SecurityScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import HistoryScreen from './src/screens/HistoryScreen';

const TABS = [
  { key: 'overview', icon: faChartPie, label: 'Tổng quan', Screen: OverviewScreen },
  { key: 'control', icon: faFan, label: 'Quạt', Screen: ControlScreen },
  { key: 'light', icon: faLightbulb, label: 'Đèn', Screen: LightScreen },
  { key: 'security', icon: faShieldHalved, label: 'An ninh', Screen: SecurityScreen },
  { key: 'history', icon: faClockRotateLeft, label: 'Lịch sử', Screen: HistoryScreen },
  { key: 'settings', icon: faGear, label: 'Cài đặt', Screen: SettingsScreen },
];

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Root />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Root() {
  const { colors } = useTheme();
  const [mode, setMode] = useState(null);
  useEffect(() => {
    loadMode().then(setMode);
  }, []);
  if (!mode) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  const changeMode = async (m) => {
    await saveMode(m);
    setMode(m);
  };
  return mode === 'backend' ? <BackendMain onModeChange={changeMode} /> : <MqttMain onModeChange={changeMode} />;
}

function BackendMain({ onModeChange }) {
  return <Shell device={useBackendDevice()} onModeChange={onModeChange} />;
}

function MqttMain({ onModeChange }) {
  return <Shell device={useMqttDevice()} onModeChange={onModeChange} />;
}

function Shell({ device, onModeChange }) {
  const { colors, isDark } = useTheme();
  const s = useMemo(() => makeShellStyles(colors), [colors]);
  const [tab, setTab] = useState(device.configured ? 'overview' : 'settings');
  const [refreshing, setRefreshing] = useState(false);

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

  const onRefresh = () => {
    setRefreshing(true);
    device.reconnect();
    setTimeout(() => setRefreshing(false), 800);
  };

  const configured = device.configured;
  let banner = '';
  if (configured && device.mode === 'backend' && !device.wsOnline) {
    banner = 'Mất kết nối Backend — đang tự kết nối lại. Đang hiển thị dữ liệu cuối cùng.';
  } else if (configured && !device.brokerOnline) {
    banner = 'Mất kết nối MQTT Broker — đang tự kết nối lại. Đang hiển thị dữ liệu cuối cùng.';
  } else if (configured && !device.deviceOnline) {
    banner = 'ESP32 không gửi dữ liệu (offline) — đang hiển thị dữ liệu cuối cùng.';
  }

  return (
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <View style={s.header}>
        <View style={s.brandRow}>
          <View style={s.brandMark}>
            <Icon icon={faWarehouse} size={16} color={colors.cyan} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.eyebrow}>SMART GARAGE</Text>
            <Text style={s.title}>IoT Control</Text>
          </View>
        </View>
        <View style={s.statusStack}>
          {device.mode === 'backend' ? <StatusPill ok={device.wsOnline} label="Backend" /> : null}
          <StatusPill ok={device.brokerOnline} label="Broker" />
          <StatusPill ok={device.deviceOnline} label="ESP32" />
        </View>
      </View>

      {banner ? (
        <View style={s.offline}>
          <Icon icon={faTriangleExclamation} size={14} color={colors.red} style={{ marginTop: 1 }} />
          <View style={{ flex: 1 }}>
            <Text style={s.offlineText}>{banner}</Text>
            {!device.brokerOnline && device.conn.detail ? (
              <Text style={[s.offlineText, { opacity: 0.75, marginTop: 4 }]}>{device.conn.detail}</Text>
            ) : null}
          </View>
        </View>
      ) : null}

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 36 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.cyan} />}
      >
        <Screen device={device} onModeChange={onModeChange} />
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={s.tabbarWrap}>
        <View style={s.tabbar}>
          {TABS.map((t) => {
            const active = t.key === tab;
            return (
              <Pressable
                key={t.key}
                onPress={() => setTab(t.key)}
                style={[s.tabBtn, active && s.tabBtnActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Icon icon={t.icon} size={16} color={active ? colors.cyan : colors.mutedSoft} />
                <Text style={[s.tabLabel, active && s.tabLabelActive]} numberOfLines={1}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>
    </SafeAreaView>
  );
}

function StatusPill({ ok, label }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeShellStyles(colors), [colors]);
  return (
    <View
      style={[
        s.pill,
        {
          borderColor: ok ? colors.greenBorder : colors.redBorder,
          backgroundColor: ok ? colors.greenSoft : colors.redSoft,
        },
      ]}
    >
      <View style={[s.dot, { backgroundColor: ok ? colors.green : colors.red }]} />
      <Text style={[s.pillText, { color: ok ? colors.green : colors.red }]}>{label}</Text>
    </View>
  );
}

function makeShellStyles(colors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
      paddingBottom: spacing.md,
      gap: 12,
    },
    brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
    brandMark: {
      width: 42,
      height: 42,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.cyanSoft,
      borderWidth: 1,
      borderColor: colors.cyanBorder,
    },
    eyebrow: { color: colors.cyan, fontSize: 10, letterSpacing: 1.8, fontWeight: '800' },
    title: { color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 1, letterSpacing: -0.3 },
    statusStack: { gap: 5, alignItems: 'flex-end' },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderRadius: radius.full,
      paddingHorizontal: 9,
      paddingVertical: 3,
    },
    dot: { width: 7, height: 7, borderRadius: 4, marginRight: 6 },
    pillText: { fontSize: 11, fontWeight: '700' },
    offline: {
      backgroundColor: colors.redSoft,
      marginHorizontal: spacing.lg,
      borderRadius: radius.md,
      padding: 12,
      borderWidth: 1,
      borderColor: colors.redBorder,
      flexDirection: 'row',
      gap: 10,
      alignItems: 'flex-start',
      marginBottom: 4,
    },
    offlineText: { color: colors.offlineText, fontSize: 12, lineHeight: 17 },
    tabbarWrap: {
      backgroundColor: colors.tabBar,
      borderTopWidth: 1,
      borderTopColor: colors.line,
      ...colors.shadow,
    },
    tabbar: {
      flexDirection: 'row',
      paddingHorizontal: 6,
      paddingTop: 6,
      paddingBottom: 4,
    },
    tabBtn: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 8,
      borderRadius: 12,
      gap: 4,
    },
    tabBtnActive: {
      backgroundColor: colors.cyanSoft,
    },
    tabLabel: { color: colors.mutedSoft, fontSize: 9, fontWeight: '600' },
    tabLabelActive: { color: colors.cyan, fontWeight: '700' },
  });
}
