// =====================================================================
// settingsStorage.js — Lưu cấu hình broker.
//  - Thông tin thường (IP, cổng, tài khoản, topic): AsyncStorage
//  - Mật khẩu MQTT: secureStorage (SecureStore trên điện thoại)
// =====================================================================
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getSecret, setSecret } from './secureStorage';
import { DEFAULT_SETTINGS } from '../config';

const KEY = 'mqtt_settings_v1';
const PASS_KEY = 'mqtt_password_v1';

export async function loadSettings() {
  try {
    const json = await AsyncStorage.getItem(KEY);
    const saved = json ? JSON.parse(json) : {};
    const password = (await getSecret(PASS_KEY)) ?? DEFAULT_SETTINGS.password;
    return { ...DEFAULT_SETTINGS, ...saved, password };
  } catch (_) {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings) {
  const { password, ...rest } = settings;
  await AsyncStorage.setItem(KEY, JSON.stringify(rest));
  await setSecret(PASS_KEY, password);
}
