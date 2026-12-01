// =====================================================================
// AdminContact.js — Thông tin liên hệ quản trị viên (gọi / Zalo / email)
//   Dùng ở trang Giới thiệu và màn hình Đăng ký để người mới liên hệ duyệt tài khoản nhanh.
// =====================================================================
import React from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { colors } from '../theme';
import { tr } from '../i18n';

export const ADMIN = {
  name: 'Nguyễn Việt Anh',
  role: tr('Quản trị viên · Người phát triển'),
  phone: '0867161104',
  phoneText: '0867 161 104',
  email: 'smartgarage247@gmail.com',
};

export default function AdminContact({ compact = false }) {
  const items = [
    { label: tr('Gọi điện'), value: ADMIN.phoneText, url: 'tel:' + ADMIN.phone, color: colors.green },
    { label: 'Zalo', value: ADMIN.phoneText, url: 'https://zalo.me/' + ADMIN.phone, color: colors.accent },
    {
      label: 'Email',
      value: ADMIN.email,
      url: 'mailto:' + ADMIN.email + '?subject=' + encodeURIComponent('[SmartGarage] Xin duyệt tài khoản'),
      color: colors.orange,
    },
  ];
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: compact ? 10 : 16 }}>
        <View style={st.avatar}><Text style={st.avatarText}>VA</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={st.name}>{ADMIN.name}</Text>
          <Text style={st.role}>{ADMIN.role}</Text>
        </View>
      </View>
      <View style={{ gap: 8 }}>
        {items.map((it) => (
          <Pressable key={it.label} onPress={() => Linking.openURL(it.url).catch(() => {})}
            style={({ hovered, pressed }) => [st.item, (hovered || pressed) && { backgroundColor: colors.hover }]}>
            <View style={[st.dot, { backgroundColor: it.color }]} />
            <Text style={st.itemLabel}>{it.label}</Text>
            <Text style={st.itemValue} numberOfLines={1}>{it.value}</Text>
            <Text style={{ color: colors.faint, fontSize: 16 }}>›</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const st = {
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  role: { color: colors.muted, fontSize: 12.5, marginTop: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.sunken, borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  itemLabel: { color: colors.muted, fontSize: 13, width: 70 },
  itemValue: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '600' },
};
