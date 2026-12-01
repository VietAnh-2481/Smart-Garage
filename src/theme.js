// Design tokens + ThemeProvider (light / dark / system)
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, StyleSheet, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const THEME_KEY = 'app_appearance_v1';

export const darkColors = {
  mode: 'dark',
  bg: '#070d18',
  bgElevated: '#0c1424',
  card: '#121b2e',
  cardHover: '#162235',
  cardDark: '#0a1220',
  line: '#1e2c45',
  lineSoft: '#182438',
  muted: '#8494b0',
  mutedSoft: '#5f6f8c',
  text: '#eef4ff',
  textDim: '#c5d0e4',
  cyan: '#3ec9dc',
  cyanSoft: 'rgba(62, 201, 220, 0.14)',
  cyanBorder: 'rgba(62, 201, 220, 0.35)',
  green: '#2ecf96',
  greenSoft: 'rgba(46, 207, 150, 0.14)',
  greenBorder: 'rgba(46, 207, 150, 0.35)',
  orange: '#f0a84a',
  orangeSoft: 'rgba(240, 168, 74, 0.14)',
  orangeBorder: 'rgba(240, 168, 74, 0.35)',
  red: '#ff6b7d',
  redSoft: 'rgba(255, 107, 125, 0.14)',
  redBorder: 'rgba(255, 107, 125, 0.4)',
  purple: '#9b8cf0',
  purpleSoft: 'rgba(155, 140, 240, 0.14)',
  button: '#1a2740',
  buttonActive: '#243552',
  buttonPrimary: '#1a4f42',
  buttonDanger: '#5a2232',
  buttonPrimaryText: '#b8f5de',
  buttonDangerText: '#ffd5db',
  tabBar: '#0a1220',
  overlay: 'rgba(7, 13, 24, 0.72)',
  tagIdleBg: '#1a2233',
  switchTrackOff: '#2a364d',
  alertWarnText: '#ffd9a8',
  alertDangerText: '#ffd5db',
  offlineText: '#ffabb6',
  chartHot: 'rgba(240, 168, 74, 0.45)',
  chartCool: 'rgba(62, 201, 220, 0.35)',
  statusBar: 'light',
  shadow: {
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
};

// Light: nền ice-slate sáng, card trắng, accent teal đậm hơn để đọc tốt
export const lightColors = {
  mode: 'light',
  bg: '#eef3f8',
  bgElevated: '#f7fafc',
  card: '#ffffff',
  cardHover: '#f4f8fb',
  cardDark: '#f1f5f9',
  line: '#d5e0ec',
  lineSoft: '#e4ebf3',
  muted: '#5b6b82',
  mutedSoft: '#8090a6',
  text: '#122033',
  textDim: '#3a4a61',
  cyan: '#1495a8',
  cyanSoft: 'rgba(20, 149, 168, 0.10)',
  cyanBorder: 'rgba(20, 149, 168, 0.28)',
  green: '#0f9f6e',
  greenSoft: 'rgba(15, 159, 110, 0.10)',
  greenBorder: 'rgba(15, 159, 110, 0.28)',
  orange: '#d8891f',
  orangeSoft: 'rgba(216, 137, 31, 0.12)',
  orangeBorder: 'rgba(216, 137, 31, 0.30)',
  red: '#e0485c',
  redSoft: 'rgba(224, 72, 92, 0.10)',
  redBorder: 'rgba(224, 72, 92, 0.28)',
  purple: '#6d5fd4',
  purpleSoft: 'rgba(109, 95, 212, 0.10)',
  button: '#e8eef5',
  buttonActive: '#ffffff',
  buttonPrimary: '#0f7a66',
  buttonDanger: '#fde8ec',
  buttonPrimaryText: '#ffffff',
  buttonDangerText: '#b42338',
  tabBar: '#ffffff',
  overlay: 'rgba(238, 243, 248, 0.85)',
  tagIdleBg: '#e8eef5',
  switchTrackOff: '#c5d0de',
  alertWarnText: '#8a5a12',
  alertDangerText: '#9f1239',
  offlineText: '#9f1239',
  chartHot: 'rgba(216, 137, 31, 0.55)',
  chartCool: 'rgba(20, 149, 168, 0.40)',
  statusBar: 'dark',
  shadow: {
    shadowColor: '#132033',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
};

/** @deprecated dùng useTheme().colors — giữ để tương thích tạm */
export const colors = darkColors;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
};

export const radius = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  full: 999,
};

export const typography = {
  eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.6 },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  section: { fontSize: 15, fontWeight: '700' },
  body: { fontSize: 14, fontWeight: '500' },
  caption: { fontSize: 12, fontWeight: '500' },
  micro: { fontSize: 11, fontWeight: '600' },
};

const ThemeContext = createContext({
  appearance: 'system',
  scheme: 'dark',
  colors: darkColors,
  isDark: true,
  setAppearance: () => {},
});

export function ThemeProvider({ children }) {
  const system = useColorScheme();
  const [appearance, setAppearanceState] = useState('system');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY)
      .then((v) => {
        if (v === 'light' || v === 'dark' || v === 'system') setAppearanceState(v);
      })
      .finally(() => setReady(true));
  }, []);

  const setAppearance = useCallback(async (value) => {
    setAppearanceState(value);
    try {
      await AsyncStorage.setItem(THEME_KEY, value);
    } catch (_) {}
  }, []);

  const scheme = appearance === 'system' ? (system === 'light' ? 'light' : 'dark') : appearance;
  const palette = scheme === 'light' ? lightColors : darkColors;

  const value = useMemo(
    () => ({
      appearance,
      scheme,
      colors: palette,
      isDark: scheme === 'dark',
      setAppearance,
      ready,
    }),
    [appearance, scheme, palette, setAppearance, ready]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function useThemedStyles(factory) {
  const { colors: c } = useTheme();
  return useMemo(() => StyleSheet.create(factory(c)), [c, factory]);
}

export function resolveScheme(appearance, systemScheme = Appearance.getColorScheme()) {
  if (appearance === 'light' || appearance === 'dark') return appearance;
  return systemScheme === 'light' ? 'light' : 'dark';
}
