// =====================================================================
// prefs.js — Lưu lựa chọn giao diện (bộ màu) và ngôn ngữ của người dùng.
// Đổi xong thì khởi động lại app để toàn bộ màn hình dùng màu / chữ mới.
// =====================================================================
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DevSettings, Platform } from 'react-native';
import * as Updates from 'expo-updates';

const KEY = 'app_prefs_v1';
export const DEFAULT_PREFS = { theme: 'light', lang: 'vi' };

export async function loadPrefs() {
  try {
    const json = await AsyncStorage.getItem(KEY);
    const p = { ...DEFAULT_PREFS, ...(json ? JSON.parse(json) : {}) };
    if (p.theme === 'pink') p.theme = 'green'; // bộ màu Hồng cũ đã đổi thành Xanh rêu
    return p;
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export async function savePrefs(patch) {
  const cur = await loadPrefs();
  const next = { ...cur, ...patch };
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

// Khởi động lại để áp dụng: web tải lại trang; điện thoại: bản cài (APK) dùng expo-updates,
// bản phát triển dùng DevSettings (DevSettings.reload không có tác dụng ở bản phát hành)
export function restartApp() {
  if (Platform.OS === 'web' && typeof window !== 'undefined') { window.location.reload(); return; }
  if (!__DEV__ && Updates.isEnabled) { Updates.reloadAsync().catch(() => DevSettings?.reload?.()); return; }
  if (DevSettings?.reload) DevSettings.reload();
}
