// =====================================================================
// Avatar.js — Ảnh đại diện tài khoản
//   <UserAvatar user={device.user} size={44} />      ảnh của người dùng (chưa có -> hình người mặc định)
//   pickAvatarImage() -> data URI JPEG ~192px (web: chọn tệp + thu nhỏ bằng canvas,
//                        điện thoại: thư viện ảnh, cắt vuông + thu nhỏ bằng expo-image-manipulator)
//   uploadAvatar(device, dataUri) / removeAvatar(device)
// =====================================================================
import React, { useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, Text, View } from 'react-native';
import { AvatarDefault } from './Icons';
import { colors } from '../theme';

const SIZE = 192;

export function UserAvatar({ user, size = 44, bg = colors.surfaceAlt, color = colors.faint, ring }) {
  const uri = user?.avatar;
  if (!uri) return <AvatarDefault size={size} bg={bg} color={color} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: bg,
      borderWidth: ring ? 2 : 0, borderColor: ring || 'transparent' }}>
      <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel="Ảnh đại diện" />
    </View>
  );
}

// Ảnh đại diện bấm được để đổi: góc dưới có nút máy ảnh; withActions = hiện thêm nút "Đổi ảnh" / "Xoá ảnh"
// badge=false: không vẽ nút máy ảnh ở góc (chỗ đó dành cho chấm trạng thái) — vẫn bấm vào ảnh để đổi
export function AvatarEditor({ device, size = 72, bg, color, ring, withActions = false, onMessage, badge = true }) {
  const [busy, setBusy] = useState(false);
  const user = device.user;
  const change = async () => {
    if (busy || !device.api) return;
    try {
      const img = await pickAvatarImage();
      if (!img) return;
      setBusy(true);
      await uploadAvatar(device, img);
      onMessage?.({ ok: true, text: 'Đã đổi ảnh đại diện' });
    } catch (e) { onMessage?.({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await removeAvatar(device); onMessage?.({ ok: true, text: 'Đã xoá ảnh đại diện' }); }
    catch (e) { onMessage?.({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  const bs = Math.max(22, Math.round(size * 0.34));
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <Pressable onPress={change} accessibilityLabel="Đổi ảnh đại diện" style={({ pressed }) => pressed && { opacity: 0.85 }}>
        <UserAvatar user={user} size={size} bg={bg} color={color} ring={ring} />
        {badge ? (
          <View style={{ position: 'absolute', right: -2, bottom: -2, width: bs, height: bs, borderRadius: bs / 2, backgroundColor: colors.accent,
            alignItems: 'center', justifyContent: 'center' }}>
            {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <CameraGlyph size={bs * 0.55} />}
          </View>
        ) : busy ? (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: size / 2, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color="#FFFFFF" />
          </View>
        ) : null}
      </Pressable>
      {withActions ? (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Pressable onPress={change} hitSlop={6}><Text style={{ color: colors.accent, fontWeight: '800', fontSize: 13 }}>Đổi ảnh</Text></Pressable>
          {user?.avatar ? <Pressable onPress={remove} hitSlop={6}><Text style={{ color: colors.red, fontWeight: '800', fontSize: 13 }}>Xoá ảnh</Text></Pressable> : null}
        </View>
      ) : null}
    </View>
  );
}

// Biểu tượng máy ảnh vẽ bằng View (không cần font icon)
function CameraGlyph({ size = 12 }) {
  return (
    <View style={{ width: size, height: size * 0.78, borderRadius: size * 0.16, borderWidth: 1.6, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', top: -size * 0.22, width: size * 0.4, height: size * 0.2, borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: '#FFFFFF' }} />
      <View style={{ width: size * 0.36, height: size * 0.36, borderRadius: size, borderWidth: 1.6, borderColor: '#FFFFFF' }} />
    </View>
  );
}

// ---------- Web: chọn / chụp ảnh ----------
// iPhone Safari: ô <input type=file> PHẢI nằm trong trang, nếu không sau khi chụp xong bấm "Sử dụng ảnh"
// trình duyệt có thể không báo ảnh về. Gắn tạm vào trang, xong việc thì gỡ.
function webPickFile(capture) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (capture) input.setAttribute('capture', 'environment'); // điện thoại mở thẳng camera sau
    input.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;';
    document.body.appendChild(input);
    let done = false;
    const finish = (f) => { if (done) return; done = true; setTimeout(() => input.remove(), 0); resolve(f || null); };
    input.addEventListener('change', () => finish(input.files && input.files[0]));
    input.addEventListener('cancel', () => finish(null));
    input.click();
  });
}

// Đọc ảnh (kể cả ảnh camera rất lớn, đúng chiều xoay) -> nguồn vẽ lên canvas
async function webDecode(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* thử cách khác */ }
  }
  const url = await new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result);
    fr.onerror = () => rej(new Error('Không đọc được ảnh này'));
    fr.readAsDataURL(file);
  });
  return new Promise((res, rej) => {
    const img = new window.Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('Không đọc được ảnh này (thử chụp lại hoặc chọn ảnh JPG/PNG)'));
    img.src = url;
  });
}

// Thu nhỏ: square = cắt vuông giữa ảnh thành max x max; ngược lại giữ tỉ lệ, cạnh dài tối đa max
async function webToJpeg(file, max, square, quality) {
  if (file.size > 25 * 1024 * 1024) throw new Error('Ảnh quá lớn (tối đa 25 MB)');
  const src = await webDecode(file);
  const w = src.width, h = src.height;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  if (square) {
    const s = Math.min(w, h);
    c.width = c.height = max;
    ctx.drawImage(src, (w - s) / 2, (h - s) / 2, s, s, 0, 0, max, max);
  } else {
    const k = Math.min(1, max / Math.max(w, h));
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    ctx.drawImage(src, 0, 0, c.width, c.height);
  }
  if (src.close) src.close();
  const out = c.toDataURL('image/jpeg', quality);
  if (!out || out.length < 100) throw new Error('Không xử lý được ảnh này, thử lại');
  return out;
}

// Ảnh đại diện trên web: chọn ảnh -> cắt vuông giữa -> 192px
async function pickWeb() {
  const file = await webPickFile(false);
  return file ? webToJpeg(file, SIZE, true, 0.8) : null;
}

// Điện thoại: thư viện ảnh (cho cắt vuông) -> thu nhỏ 192px -> base64
async function pickNative() {
  const Picker = require('expo-image-picker');
  const perm = await Picker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error('Cần quyền truy cập ảnh để đổi ảnh đại diện');
  const r = await Picker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (r.canceled || !r.assets?.length) return null;
  const M = require('expo-image-manipulator');
  const out = await M.manipulateAsync(r.assets[0].uri, [{ resize: { width: SIZE, height: SIZE } }], { compress: 0.8, format: M.SaveFormat.JPEG, base64: true });
  return 'data:image/jpeg;base64,' + out.base64;
}

export const pickAvatarImage = () => (Platform.OS === 'web' ? pickWeb() : pickNative());

// Ảnh minh chứng (báo bận...): giữ tỉ lệ, cạnh dài tối đa `max` px, JPEG nén
//   source: 'camera' = chụp ảnh mới bằng camera · 'library' = chọn ảnh có sẵn
export function pickPhoto(max = 1000, source = 'library') {
  if (Platform.OS === 'web') {
    return webPickFile(source === 'camera').then((file) => (file ? webToJpeg(file, max, false, 0.72) : null));
  }
  return (async () => {
    const Picker = require('expo-image-picker');
    const cam = source === 'camera';
    const perm = cam ? await Picker.requestCameraPermissionsAsync() : await Picker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) throw new Error(cam ? 'Cần quyền camera để chụp ảnh — bật trong Cài đặt điện thoại' : 'Cần quyền truy cập ảnh');
    const r = cam
      ? await Picker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
      : await Picker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (r.canceled || !r.assets?.length) return null;
    const a = r.assets[0];
    const M = require('expo-image-manipulator');
    const resize = a.width >= a.height ? { width: Math.min(max, a.width) } : { height: Math.min(max, a.height) };
    const out = await M.manipulateAsync(a.uri, [{ resize }], { compress: 0.72, format: M.SaveFormat.JPEG, base64: true });
    return 'data:image/jpeg;base64,' + out.base64;
  })();
}

export async function uploadAvatar(device, dataUri) {
  await device.api('/auth/me/avatar', { method: 'PUT', body: { image: dataUri } });
  await device.refreshMe?.();
}
export async function removeAvatar(device) {
  await device.api('/auth/me/avatar', { method: 'DELETE' });
  await device.refreshMe?.();
}
