// =====================================================================
// backendStorage.js — Lưu chế độ kết nối, địa chỉ backend và token đăng nhập.
// Token JWT lưu trong SecureStore (mã hoá).
// =====================================================================
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const MODE_KEY = 'app_mode_v1';           // 'backend' | 'mqtt'
const BACKEND_KEY = 'backend_settings_v1'; // { serverUrl, username }
const TOKEN_KEY = 'backend_token_v1';

export async function loadMode() {
  return (await AsyncStorage.getItem(MODE_KEY)) || 'backend';
}
export const saveMode = (mode) => AsyncStorage.setItem(MODE_KEY, mode);

export async function loadBackend() {
  const json = await AsyncStorage.getItem(BACKEND_KEY);
  let token = null;
  try {
    token = await SecureStore.getItemAsync(TOKEN_KEY);
  } catch (_) {
    // SecureStore không khả dụng
  }
  return { serverUrl: '', username: 'admin', ...(json ? JSON.parse(json) : {}), token };
}

export async function saveBackend({ serverUrl, username, token }) {
  await AsyncStorage.setItem(BACKEND_KEY, JSON.stringify({ serverUrl, username }));
  try {
    if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch (_) {
    // bỏ qua
  }
}
