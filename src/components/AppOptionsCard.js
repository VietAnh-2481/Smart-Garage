// =====================================================================
// AppOptionsCard.js — Tuỳ chọn của ỨNG DỤNG (nằm trong trang Cài đặt)
//   TUỲ CHỌN:  Nhận thông báo · Chế độ tối
//   THÔNG TIN: Bản đồ & địa chỉ · Trợ giúp & giới thiệu · Phiên bản
//   (Thông tin tài khoản người dùng nằm ở Hồ sơ → Tài khoản của tôi)
// =====================================================================
import React, { useEffect, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { BellIcon, PinIcon } from './Icons';
import { APP_VERSION } from './UpdateCard';
import { colors } from '../theme';
import { loadPrefs, restartApp, savePrefs } from '../services/prefs';

export default function AppOptionsCard({ go }) {
  const [prefs, setPrefs] = useState({ theme: 'light', notify: true });
  useEffect(() => { loadPrefs().then((p) => setPrefs({ notify: true, ...p })); }, []);
  const setPref = async (patch, restart) => {
    const next = await savePrefs(patch);
    setPrefs((p) => ({ ...p, ...next }));
    if (restart) setTimeout(restartApp, 200);
  };
  const sw = (value, onChange) => (
    <Switch value={value} onValueChange={onChange} trackColor={{ false: colors.lineStrong, true: colors.accent }} thumbColor="#FFFFFF" activeThumbColor="#FFFFFF" />
  );
  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={st.section}>TUỲ CHỌN</Text>
      <View style={st.group}>
        <Item icon={<BellIcon size={18} color={colors.text} />} label="Nhận thông báo" sub="Hiện số thông báo mới trên chuông" right={sw(prefs.notify !== false, (v) => setPref({ notify: v }))} />
        <Item icon="◐" label="Chế độ tối" sub={prefs.theme === 'dark' ? 'Đang bật' : 'Đổi nhanh sang giao diện tối'} right={sw(prefs.theme === 'dark', (v) => setPref({ theme: v ? 'dark' : 'light' }, true))} last />
      </View>

      <Text style={st.section}>THÔNG TIN</Text>
      <View style={st.group}>
        <Item icon={<PinIcon size={18} color={colors.text} hole={colors.surfaceAlt} />} label="Bản đồ & địa chỉ" sub="Vị trí nhà xe, chỉ đường" onPress={() => go?.('map')} />
        <Item icon="?" label="Trợ giúp & giới thiệu" sub="Hướng dẫn, câu hỏi thường gặp, liên hệ" onPress={() => go?.('about')} />
        <Item icon="i" label="Phiên bản" value={`SmartGarage ${APP_VERSION}`} last />
      </View>
    </View>
  );
}

function Item({ icon, label, sub, value, right, onPress, last }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress}
      style={({ hovered, pressed }) => [st.item, !last && st.itemLine, (hovered || pressed) && onPress && { backgroundColor: colors.hover }]}>
      <View style={st.itemIcon}>{typeof icon === 'string' ? <Text style={st.itemIconText}>{icon}</Text> : icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={st.itemLabel}>{label}</Text>
        {sub ? <Text style={st.itemSub}>{sub}</Text> : null}
      </View>
      {value ? <Text style={st.itemValue}>{value}</Text> : null}
      {right || (onPress ? <Text style={st.chev}>›</Text> : null)}
    </Pressable>
  );
}

const st = {
  section: { color: colors.faint, fontSize: 12, fontWeight: '800', letterSpacing: 2.5, marginTop: 6, marginBottom: 8, marginLeft: 6 },
  group: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 22, overflow: 'hidden', marginBottom: 14 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 13 },
  itemLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  itemIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  itemIconText: { color: colors.text, fontSize: 17, fontWeight: '800' },
  itemLabel: { color: colors.text, fontSize: 15.5, fontWeight: '600' },
  itemSub: { color: colors.muted, fontSize: 12.5, marginTop: 1 },
  itemValue: { color: colors.muted, fontSize: 13.5, fontWeight: '600' },
  chev: { color: colors.faint, fontSize: 22, marginTop: -2 },
};
