// =====================================================================
// ProfileScreen.js — Hồ sơ cá nhân (kiểu app hiện đại)
//   Khối tối: ảnh đại diện chữ cái, tên, email, vai trò + 3 số liệu (thẻ / lượt giữ chỗ / lượt ra vào)
//   TÀI KHOẢN:  Thông tin cá nhân · Thông báo (số chưa đọc) · Thẻ của tôi · Lịch giữ chỗ · Liên hệ
//   (Tuỳ chọn của ứng dụng: chế độ tối, thông báo, bản đồ... nằm ở trang Cài đặt)
// =====================================================================
import React, { useEffect, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { FadeIn, HoverLift } from '../components/ui';
import { AvatarEditor } from '../components/Avatar';
import { BellIcon, CalendarIcon, CardIcon, PinIcon, UserIcon } from '../components/Icons';
import { colors } from '../theme';
import { getLang } from '../i18n';
import { loadPrefs, restartApp, savePrefs } from '../services/prefs';

export default function ProfileScreen({ device, go }) {
  const u = device.user || {};
  const [stats, setStats] = useState({ cards: '–', bookings: '–', visits: '–' });
  const [prefs, setPrefs] = useState({ theme: 'light', lang: getLang(), notify: true });
  useEffect(() => { loadPrefs().then((p) => setPrefs({ notify: true, ...p })); }, []);

  useEffect(() => {
    if (!device.api) return;
    Promise.all([
      device.api('/cards').catch(() => ({ data: [] })),
      device.api('/reservations').catch(() => ({ data: [] })),
      device.api('/devices/esp32/events?type=RFID&limit=500').catch(() => ({ data: [] })),
    ]).then(([c, r, e]) => {
      const mine = (c.data || []).filter((x) => u.role !== 'admin' || x.ownerUsername === u.username || x.owner === u.username);
      setStats({
        cards: (u.role === 'admin' ? mine : c.data || []).filter((x) => x.status === 'active').length,
        bookings: (r.data || []).filter((x) => x.mine).length,
        visits: (e.data || []).length,
      });
    });
  }, [device.api, u.role, u.username]);

  const name = u.fullName || u.username || 'Người dùng';
  const initials = name.trim().split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase();
  const admin = u.role === 'admin';

  const setPref = async (patch, restart) => {
    const next = await savePrefs(patch);
    setPrefs((p) => ({ ...p, ...next }));
    if (restart) setTimeout(restartApp, 200);
  };

  return (
    <View style={{ maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      {/* Khối tối */}
      <FadeIn style={st.hero}>
        <View style={st.heroGlow} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <View>
            <AvatarEditor device={device} size={72} bg="#E9EDF2" color="#9AA3B2" badge={false} />
            <View pointerEvents="none" style={[st.online, { backgroundColor: device.deviceOnline ? colors.green : colors.faint }]} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.name} numberOfLines={1}>{name}</Text>
            <Text style={st.email} numberOfLines={1}>{u.email || '@' + (u.username || '')}</Text>
            <View style={[st.role, { backgroundColor: admin ? 'rgba(217,188,126,0.18)' : 'rgba(255,255,255,0.1)' }]}>
              <Text style={[st.roleText, { color: admin ? colors.goldLight : colors.onDarkMuted }]}>{admin ? 'QUẢN TRỊ VIÊN' : 'NGƯỜI DÙNG'}</Text>
            </View>
          </View>
          <Pressable onPress={() => go?.('account')} style={({ hovered }) => [st.edit, hovered && { backgroundColor: 'rgba(255,255,255,0.16)' }]}>
            <Text style={st.editText}>Sửa</Text>
          </Pressable>
        </View>
        <View style={st.stats}>
          <Stat n={stats.cards} label="Thẻ ra vào" onPress={() => go?.('cards')} />
          <View style={st.statSep} />
          <Stat n={stats.bookings} label="Lượt giữ chỗ" onPress={() => go?.('booking')} />
          <View style={st.statSep} />
          <Stat n={stats.visits} label={admin ? 'Lượt quẹt thẻ' : 'Lượt ra vào'} onPress={() => go?.('history')} />
        </View>
      </FadeIn>

      <Text style={st.section}>TÀI KHOẢN</Text>
      <View style={st.group}>
        <Item icon={<UserIcon size={18} color={colors.text} />} label="Thông tin cá nhân" sub="Họ tên, email, số điện thoại, mật khẩu" onPress={() => go?.('account')} />
        {admin ? (
          <Item icon="✓" label="Xử lý yêu cầu" sub="Tài khoản, thẻ, điều khiển, báo bận, đặt cọc, hoàn cọc, quên mật khẩu"
            badge={(device.pendingCount || 0) + (device.pendingResets || 0) + (device.pendingCards || 0) + (device.pendingControls || 0)
              + (device.pendingMore?.late || 0) + (device.pendingMore?.refunds || 0) + (device.pendingMore?.deposits || 0) + (device.pendingMore?.disputes || 0)}
            onPress={() => go?.('requests')} />
        ) : null}
        <Item icon={<BellIcon size={18} color={colors.text} />} label="Thông báo" badge={device.unreadNotifs} onPress={() => go?.('notifications')} />
        <Item icon={<CardIcon size={18} color={colors.text} />} label="Gửi xe & thanh toán" sub="Vé gửi xe, phí, mã QR mở cổng" onPress={() => go?.('parking')} />
        <Item icon={<CalendarIcon size={18} color={colors.text} />} label="Báo bận / đến trễ" sub="Xin gia hạn giữ chỗ khi có việc đột xuất" onPress={() => go?.('booking')} />
        <Item icon={<CardIcon size={25} color={colors.text} chip={colors.gold} />} label="Thẻ của tôi" onPress={() => go?.('cards')} />
        <Item icon={<CalendarIcon size={19} color={colors.text} mark={colors.gold} />} label="Lịch giữ chỗ của tôi" onPress={() => go?.('booking')} />
        <Item icon="@" label="Liên hệ quản trị viên" onPress={() => go?.('about')} last />
      </View>

      {/* Lối tắt sang Cài đặt (tuỳ chọn của ứng dụng nằm hết ở đó) */}
      <View style={[st.group, { marginTop: 16 }]}>
        <Item icon="⚙" label="Cài đặt ứng dụng" sub={admin ? 'Giao diện, ngôn ngữ, thông báo · công cụ quản trị' : 'Giao diện, ngôn ngữ, thông báo, bản đồ'} onPress={() => go?.('settings')} last />
      </View>

      {device.mode === 'backend' ? (
        <Pressable onPress={device.logout} style={({ hovered }) => [st.logout, hovered && { opacity: 0.85 }]}>
          <Text style={st.logoutText}>Đăng xuất</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Stat({ n, label, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ hovered }) => [{ flex: 1, alignItems: 'center', paddingVertical: 4, borderRadius: 12 }, hovered && { backgroundColor: 'rgba(255,255,255,0.06)' }]}>
      <Text style={st.statN}>{n}</Text>
      <Text style={st.statLabel}>{label}</Text>
    </Pressable>
  );
}

function Item({ icon, label, sub, value, badge, right, onPress, last }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress}
      style={({ hovered, pressed }) => [st.item, !last && st.itemLine, (hovered || pressed) && onPress && { backgroundColor: colors.hover }]}>
      <View style={st.itemIcon}>{typeof icon === 'string' ? <Text style={st.itemIconText}>{icon}</Text> : icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={st.itemLabel}>{label}</Text>
        {sub ? <Text style={st.itemSub}>{sub}</Text> : null}
      </View>
      {value ? <Text style={st.itemValue}>{value}</Text> : null}
      {badge ? <View style={st.badge}><Text style={st.badgeText}>{badge}</Text></View> : null}
      {right || (onPress ? <Text style={st.chev}>›</Text> : null)}
    </Pressable>
  );
}

const st = {
  hero: { backgroundColor: colors.dark, borderRadius: 28, padding: 22, overflow: 'hidden', marginBottom: 8 },
  heroGlow: { position: 'absolute', right: -90, top: -90, width: 240, height: 240, borderRadius: 120, backgroundColor: colors.goldGlow },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.dark, fontSize: 26, fontWeight: '900' },
  online: { position: 'absolute', right: 1, bottom: 1, width: 18, height: 18, borderRadius: 9 }, // chấm trạng thái góc dưới phải, không viền
  name: { color: colors.onDark, fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  email: { color: colors.onDarkMuted, fontSize: 14, marginTop: 2 },
  role: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginTop: 8 },
  roleText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1.2 },
  edit: { borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', paddingHorizontal: 16, paddingVertical: 8 },
  editText: { color: colors.onDark, fontWeight: '700', fontSize: 13.5 },
  stats: { flexDirection: 'row', alignItems: 'center', marginTop: 20, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.darkLine },
  statSep: { width: 1, height: 36, backgroundColor: colors.darkLine },
  statN: { color: colors.onDark, fontSize: 26, fontWeight: '800' },
  statLabel: { color: colors.onDarkMuted, fontSize: 12.5, marginTop: 2 },
  section: { color: colors.faint, fontSize: 12, fontWeight: '800', letterSpacing: 2.5, marginTop: 22, marginBottom: 8, marginLeft: 6 },
  group: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 22, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 13 },
  itemLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  itemIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  itemIconText: { color: colors.text, fontSize: 17, fontWeight: '800' },
  itemLabel: { color: colors.text, fontSize: 15.5, fontWeight: '600' },
  itemSub: { color: colors.muted, fontSize: 12.5, marginTop: 1 },
  itemValue: { color: colors.muted, fontSize: 13.5, fontWeight: '600' },
  badge: { minWidth: 24, height: 24, borderRadius: 12, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  chev: { color: colors.faint, fontSize: 22, marginTop: -2 },
  logout: { marginTop: 22, marginBottom: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.redLine, backgroundColor: colors.redSoft, alignItems: 'center', paddingVertical: 14 },
  logoutText: { color: colors.red, fontWeight: '800', fontSize: 15 },
};
