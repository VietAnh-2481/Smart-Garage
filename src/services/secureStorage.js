// =====================================================================
// secureStorage.js — Lưu dữ liệu nhạy cảm (token JWT, mật khẩu MQTT).
//  - Điện thoại: SecureStore (mã hoá bằng Keychain iOS / Keystore Android)
//  - Trình duyệt (bản web trên Vercel): SecureStore không có -> dùng
//    AsyncStorage (localStorage của trình duyệt)
// =====================================================================
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const isWeb = Platform.OS === 'web';

export async function getSecret(key) {
  try {
    return isWeb ? await AsyncStorage.getItem(key) : await SecureStore.getItemAsync(key);
  } catch (_) {
    return null;
  }
}

export async function setSecret(key, value) {
  try {
    if (value == null || value === '') {
      if (isWeb) await AsyncStorage.removeItem(key);
      else await SecureStore.deleteItemAsync(key);
    } else if (isWeb) {
      await AsyncStorage.setItem(key, value);
    } else {
      await SecureStore.setItemAsync(key, value);
    }
  } catch (_) {
    // bỏ qua nếu nơi lưu không khả dụng
  }
}
