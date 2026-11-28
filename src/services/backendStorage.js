// =====================================================================
// backendStorage.js — Lưu chế độ kết nối, địa chỉ backend và token đăng nhập.
// Token JWT lưu qua secureStorage (SecureStore trên điện thoại).
// =====================================================================
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getSecret, setSecret } from './secureStorage';

const MODE_KEY = 'app_mode_v1';           // 'backend' | 'mqtt'
const BACKEND_KEY = 'backend_settings_v2'; // { serverUrl, username }
const TOKEN_KEY = 'backend_token_v2';

export async function loadMode() {
  return (await AsyncStorage.getItem(MODE_KEY)) || 'backend';
}
export const saveMode = (mode) => AsyncStorage.setItem(MODE_KEY, mode);

export async function loadBackend() {
  const json = await AsyncStorage.getItem(BACKEND_KEY);
  const token = await getSecret(TOKEN_KEY);
  return { serverUrl: '', username: '', ...(json ? JSON.parse(json) : {}), token };
}

export async function saveBackend({ serverUrl, username, token }) {
  await AsyncStorage.setItem(BACKEND_KEY, JSON.stringify({ serverUrl, username }));
  await setSecret(TOKEN_KEY, token);
}
