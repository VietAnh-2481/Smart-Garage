// =====================================================================
// push.js — Thông báo đẩy (expo-notifications), chỉ chạy trên app điện thoại (web bỏ qua)
//   registerPush(api)    : xin quyền -> tạo kênh Android -> lấy Expo push token -> gửi lên máy chủ
//   unregisterPush(api)  : đăng xuất -> máy chủ xoá token (máy này thôi nhận tin của tài khoản)
//   onPushOpen(cb)       : người dùng bấm vào thông báo -> cb(target) để mở đúng trang
// =====================================================================
import { Platform } from 'react-native';

const NATIVE = Platform.OS === 'android' || Platform.OS === 'ios';
const N = NATIVE ? require('expo-notifications') : null;
let current = null; // token của máy này (để huỷ khi đăng xuất)

if (N) {
  // App đang mở vẫn hiện thông báo (kèm âm thanh)
  N.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

export async function registerPush(api) {
  if (!N) return null;
  try {
    const Device = require('expo-device');
    if (!Device.isDevice) return null; // máy ảo không có push
    if (Platform.OS === 'android') {
      // 2 kênh: thường và CẢNH BÁO (ưu tiên cao: báo động, đỗ sai chỗ, cần thanh toán)
      await N.setNotificationChannelAsync('default', { name: 'Thông báo', importance: N.AndroidImportance.DEFAULT });
      await N.setNotificationChannelAsync('alerts', {
        name: 'Cảnh báo', importance: N.AndroidImportance.MAX, vibrationPattern: [0, 300, 200, 300], lightColor: '#C7363F',
      });
    }
    let { status } = await N.getPermissionsAsync();
    if (status !== 'granted') status = (await N.requestPermissionsAsync()).status; // Android 13+ bắt buộc hỏi
    if (status !== 'granted') return null;
    const Constants = require('expo-constants').default;
    const projectId = Constants?.expoConfig?.extra?.eas?.projectId || Constants?.easConfig?.projectId;
    const { data } = await N.getExpoPushTokenAsync({ projectId });
    current = data;
    await api('/auth/me/push-token', { method: 'POST', body: { token: data, platform: Platform.OS } });
    return data;
  } catch (e) {
    console.warn('[PUSH] không đăng ký được:', e?.message);
    return null;
  }
}

export async function unregisterPush(api) {
  if (!N || !current) return;
  try { await api('/auth/me/push-token', { method: 'DELETE', body: { token: current } }); } catch { /* bỏ qua */ }
  current = null;
}

// Bấm vào thông báo (kể cả lúc app đang tắt hẳn) -> mở trang ghi trong data.target
export function onPushOpen(cb) {
  if (!N) return () => {};
  N.getLastNotificationResponseAsync().then((r) => {
    const t = r?.notification?.request?.content?.data?.target;
    if (t) cb(t);
  }).catch(() => {});
  const sub = N.addNotificationResponseReceivedListener((r) => {
    const t = r?.notification?.request?.content?.data?.target;
    if (t) cb(t);
  });
  return () => sub.remove();
}
