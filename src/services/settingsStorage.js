// =====================================================================
// settingsStorage.js — Lưu cấu hình broker trên điện thoại.
//  - Thông tin thường (IP, cổng, tài khoản, topic): AsyncStorage
//  - Mật khẩu MQTT: SecureStore (mã hoá bằng Keychain iOS / Keystore Android)
// =====================================================================
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { DEFAULT_SETTINGS } from '../config';

const KEY = 'mqtt_settings_v1';
const PASS_KEY = 'mqtt_password_v1';

export async function loadSettings() {
  try {
    const json = await AsyncStorage.getItem(KEY);
    const saved = json ? JSON.parse(json) : {};
    let password = DEFAULT_SETTINGS.password;
    try {
      password = (await SecureStore.getItemAsync(PASS_KEY)) ?? password;
    } catch (_) {
      // SecureStore không khả dụng (ví dụ chạy web) -> dùng mặc định
    }
    return { ...DEFAULT_SETTINGS, ...saved, password };
  } catch (_) {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings) {
  const { password, ...rest } = settings;
  await AsyncStorage.setItem(KEY, JSON.stringify(rest));
  try {
    await SecureStore.setItemAsync(PASS_KEY, password);
  } catch (_) {
    // bỏ qua nếu SecureStore không khả dụng
  }
}
