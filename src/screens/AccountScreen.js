// =====================================================================
// AccountScreen.js — Tài khoản của tôi (mở từ Hồ sơ → Thông tin cá nhân / nút "Sửa")
//   Mọi thứ thuộc về TÀI KHOẢN nằm ở đây: họ tên · email & SĐT · đổi mật khẩu · đăng xuất.
//   (Trang Cài đặt chỉ còn cài đặt ứng dụng + công cụ quản trị.)
// =====================================================================
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FadeIn } from '../components/ui';
import { AvatarEditor } from '../components/Avatar';
import { ChangePassword, EditContact, EditName } from './SettingsScreen';
import { colors } from '../theme';

export default function AccountScreen({ device, go }) {
  const u = device.user || {};
  const admin = u.role === 'admin';
  const [msg, setMsg] = useState(null);
  return (
    <View style={{ maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <Pressable onPress={() => go?.('profile')} style={{ alignSelf: 'flex-start', marginBottom: 12 }} hitSlop={8}>
        <Text style={st.back}>‹ Hồ sơ</Text>
      </Pressable>

      <FadeIn style={st.head}>
        <AvatarEditor device={device} size={64} bg={colors.surfaceAlt} color={colors.faint} withActions onMessage={setMsg} />
        <View style={{ flex: 1 }}>
          <Text style={st.name} numberOfLines={1}>{u.fullName || u.username || '...'}</Text>
          <Text style={st.sub} numberOfLines={1}>@{u.username}{u.email ? ' · ' + u.email : ''}</Text>
        </View>
        <View style={[st.role, { backgroundColor: admin ? colors.goldSoft : colors.accentSoft }]}>
          <Text style={[st.roleText, { color: admin ? colors.gold : colors.accent }]}>{admin ? 'QUẢN TRỊ VIÊN' : 'NGƯỜI DÙNG'}</Text>
        </View>
      </FadeIn>

      {msg ? <Text style={{ color: msg.ok ? colors.green : colors.red, marginTop: 8, marginLeft: 6, fontWeight: '600' }}>{msg.text}</Text> : null}
      <Text style={st.section}>THÔNG TIN CÁ NHÂN</Text>
      <EditName device={device} collapsible={false} />
      <EditContact device={device} collapsible={false} />

      <Text style={st.section}>BẢO MẬT</Text>
      <ChangePassword device={device} collapsible={false} />

      {device.mode === 'backend' ? (
        <Pressable onPress={device.logout} style={({ hovered }) => [st.logout, hovered && { opacity: 0.85 }]}>
          <Text style={st.logoutText}>Đăng xuất</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const st = {
  back: { color: colors.accent, fontWeight: '800', fontSize: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 22, padding: 18, marginBottom: 6 },
  name: { color: colors.text, fontSize: 19, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 13, marginTop: 2 },
  role: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  roleText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1 },
  section: { color: colors.faint, fontSize: 12, fontWeight: '800', letterSpacing: 2.5, marginTop: 18, marginBottom: 8, marginLeft: 6 },
  logout: { marginTop: 8, marginBottom: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.redLine, backgroundColor: colors.redSoft, alignItems: 'center', paddingVertical: 14 },
  logoutText: { color: colors.red, fontWeight: '800', fontSize: 15 },
};
