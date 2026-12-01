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
export function AvatarEditor({ device, size = 72, bg, color, ring, withActions = false, onMessage }) {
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
  const badge = Math.max(22, Math.round(size * 0.34));
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <Pressable onPress={change} accessibilityLabel="Đổi ảnh đại diện" style={({ pressed }) => pressed && { opacity: 0.85 }}>
        <UserAvatar user={user} size={size} bg={bg} color={color} ring={ring} />
        <View style={{ position: 'absolute', right: -2, bottom: -2, width: badge, height: badge, borderRadius: badge / 2, backgroundColor: colors.accent,
          borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
          {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <CameraGlyph size={badge * 0.55} />}
        </View>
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

// Web: chọn tệp ảnh -> cắt vuông giữa ảnh -> thu nhỏ 192px -> JPEG
function pickWeb() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return resolve(null);
      if (file.size > 15 * 1024 * 1024) return reject(new Error('Ảnh quá lớn (tối đa 15 MB)'));
      const img = new window.Image();
      img.onload = () => {
        const s = Math.min(img.width, img.height);
        const c = document.createElement('canvas');
        c.width = c.height = SIZE;
        c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, SIZE, SIZE);
        URL.revokeObjectURL(img.src);
        resolve(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => reject(new Error('Không đọc được ảnh này'));
      img.src = URL.createObjectURL(file);
    };
    input.click();
  });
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

export async function uploadAvatar(device, dataUri) {
  await device.api('/auth/me/avatar', { method: 'PUT', body: { image: dataUri } });
  await device.refreshMe?.();
}
export async function removeAvatar(device) {
  await device.api('/auth/me/avatar', { method: 'DELETE' });
  await device.refreshMe?.();
}
