// =====================================================================
// NotificationsScreen.js — Trung tâm thông báo
//   Người dùng: báo động an ninh, lượt quẹt thẻ của mình, thẻ được duyệt, nhắc lịch giữ chỗ, hẹn giờ đã chạy
//   Admin:      thêm mục "Cần xử lý" (duyệt tài khoản / thẻ / quên mật khẩu), thẻ lạ, mọi lượt ra vào,
//               lượt đặt chỗ mới của mọi người, sự kiện hệ thống
//   Lọc theo loại · bấm thông báo để mở đúng trang · đánh dấu đã đọc
// =====================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, DayGroups, HoverLift, Hint } from '../components/ui';
import { colors } from '../theme';

const FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'alert', label: 'Cảnh báo' },
  { key: 'access', label: 'Ra vào' },
  { key: 'booking', label: 'Đặt chỗ' },
  { key: 'system', label: 'Hệ thống' },
];
const LEVEL = {
  danger: { fg: colors.red, bg: colors.redSoft, icon: '!' },
  warn: { fg: colors.orange, bg: colors.orangeSoft, icon: '•' },
  ok: { fg: colors.green, bg: colors.greenSoft, icon: '✓' },
  info: { fg: colors.accent, bg: colors.accentSoft, icon: 'i' },
};
const CATEGORY_LABEL = { alert: 'Cảnh báo', access: 'Ra vào', booking: 'Đặt chỗ', system: 'Hệ thống', account: 'Tài khoản', action: 'Cần xử lý' };

function ago(ts) {
  const s = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 1000));
  if (s < 60) return 'vừa xong';
  if (s < 3600) return Math.floor(s / 60) + ' phút trước';
  if (s < 86400) return Math.floor(s / 3600) + ' giờ trước';
  if (s < 7 * 86400) return Math.floor(s / 86400) + ' ngày trước';
  return new Date(ts).toLocaleDateString('vi-VN');
}

export default function NotificationsScreen({ device, go }) {
  const [data, setData] = useState({ data: [], unread: 0, scope: 'user' });
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState('all');
  const [err, setErr] = useState('');

  const load = useCallback(() => {
    if (!device.api) { setLoaded(true); return; }
    device.api('/notifications').then((r) => { setData(r); setErr(''); }).catch((e) => setErr(e.message)).finally(() => setLoaded(true));
  }, [device.api]);
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, [load]);

  const markRead = async () => {
    try {
      await device.api('/notifications/read', { method: 'POST' });
      setData((d) => ({ ...d, unread: 0, data: d.data.map((x) => ({ ...x, unread: false })) }));
      device.setUnreadNotifs?.(0);
    } catch (e) { setErr(e.message); }
  };

  if (!device.api) return <Card title="Thông báo"><Hint>Cần đăng nhập chế độ Cloud để xem thông báo.</Hint></Card>;

  const admin = data.scope === 'admin';
  const actions = data.data.filter((x) => x.category === 'action');
  const rest = data.data.filter((x) => x.category !== 'action' && (filter === 'all' || x.category === filter || (filter === 'access' && x.category === 'account')));
  const count = (k) => data.data.filter((x) => x.category !== 'action' && (k === 'all' || x.category === k)).length;

  return (
    <View>
      {/* Đầu trang: phạm vi thông báo + số chưa đọc */}
      <View style={st.head}>
        <View style={{ flex: 1 }}>
          <View style={[st.scope, { backgroundColor: admin ? colors.goldSoft : colors.accentSoft }]}>
            <Text style={[st.scopeText, { color: admin ? colors.gold : colors.accent }]}>{admin ? 'THÔNG BÁO QUẢN TRỊ' : 'THÔNG BÁO CÁ NHÂN'}</Text>
          </View>
          <Text style={st.headTitle}>{data.unread ? `${data.unread} thông báo mới` : 'Bạn đã xem hết thông báo'}</Text>
          <Text style={st.headSub}>
            {admin ? 'Toàn bộ hoạt động của nhà xe và các yêu cầu cần bạn xử lý.' : 'Cảnh báo an ninh, lượt ra vào bằng thẻ của bạn và lịch giữ chỗ của bạn.'}
          </Text>
        </View>
        {data.unread ? (
          <Pressable onPress={markRead} style={({ hovered }) => [st.readBtn, hovered && { opacity: 0.85 }]}>
            <Text style={st.readText}>Đánh dấu đã đọc</Text>
          </Pressable>
        ) : null}
      </View>
      {err ? <Text style={{ color: colors.red, marginBottom: 10 }}>{err}</Text> : null}

      {/* Cần xử lý (admin) */}
      {admin && actions.length ? (
        <View style={{ marginBottom: 16 }}>
          <Text style={st.section}>Cần xử lý</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {actions.map((n) => {
              const L = LEVEL[n.level] || LEVEL.warn;
              return (
                <HoverLift key={n.id} lift={5} outerStyle={{ flexGrow: 1, flexBasis: 240 }} style={[st.action, { borderColor: L.fg }]}>
                  <Pressable onPress={() => go?.(n.target)}>
                    <Text style={[st.actionTitle, { color: L.fg }]}>{n.title}</Text>
                    <Text style={st.itemBody}>{n.body}</Text>
                    <Text style={[st.actionLink, { color: L.fg }]}>Xử lý ngay ›</Text>
                  </Pressable>
                </HoverLift>
              );
            })}
          </View>
        </View>
      ) : null}

      {/* Bộ lọc */}
      <View style={st.filters}>
        {FILTERS.map((f) => {
          const on = filter === f.key;
          const n = count(f.key);
          return (
            <Pressable key={f.key} onPress={() => setFilter(f.key)} style={({ hovered }) => [st.filter, on && st.filterOn, hovered && !on && { backgroundColor: colors.hover }]}>
              <Text style={[st.filterText, on && { color: colors.onDark }]}>{f.label}</Text>
              {n ? <View style={[st.filterCount, on && { backgroundColor: 'rgba(255,255,255,0.22)' }]}><Text style={[st.filterCountText, on && { color: '#fff' }]}>{n}</Text></View> : null}
            </Pressable>
          );
        })}
      </View>

      {/* Danh sách */}
      <View style={loaded && rest.length ? { marginBottom: 16 } : st.list}>
        {!loaded ? <Hint style={{ padding: 18 }}>Đang tải...</Hint> : rest.length === 0 ? (
          <View style={st.empty}>
            <Text style={st.emptyIcon}>✓</Text>
            <Text style={st.emptyText}>Không có thông báo nào</Text>
          </View>
        ) : null}
        <DayGroups key={filter} items={rest} initial={3} alertOf={(n) => n.level === 'danger'} render={(n, i, shown) => {
          const L = LEVEL[n.level] || LEVEL.info;
          return (
            <Pressable key={n.id} onPress={() => n.target && go?.(n.target)}
              style={({ hovered }) => [st.item, i === shown.length - 1 && { borderBottomWidth: 0 }, n.unread && { backgroundColor: colors.accentSoft }, hovered && { backgroundColor: colors.hover }]}>
              <View style={[st.icon, { backgroundColor: L.bg }]}><Text style={[st.iconText, { color: L.fg }]}>{L.icon}</Text></View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={[st.itemTitle, n.unread && { fontWeight: '800' }]} numberOfLines={1}>{n.title}</Text>
                  <Text style={st.cat}>{CATEGORY_LABEL[n.category] || ''}</Text>
                </View>
                <Text style={st.itemBody} numberOfLines={2}>{n.body}</Text>
                <Text style={st.time}>{ago(n.ts)}</Text>
              </View>
              {n.unread ? <View style={st.dot} /> : <Text style={st.chev}>›</Text>}
            </Pressable>
          );
        }} />
      </View>
    </View>
  );
}

const st = {
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 22, padding: 20, marginBottom: 16, flexWrap: 'wrap' },
  scope: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  scopeText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1.2 },
  headTitle: { color: colors.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.5, marginTop: 10 },
  headSub: { color: colors.muted, fontSize: 13.5, marginTop: 4, lineHeight: 19 },
  readBtn: { backgroundColor: colors.accent, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  readText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  section: { color: colors.text, fontSize: 16, fontWeight: '800', marginBottom: 10 },
  action: { backgroundColor: colors.surface, borderWidth: 1.5, borderRadius: 18, padding: 16 },
  actionTitle: { fontSize: 15.5, fontWeight: '800' },
  actionLink: { fontSize: 13, fontWeight: '800', marginTop: 10 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  filter: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 9 },
  filterOn: { backgroundColor: colors.dark, borderColor: colors.dark },
  filterText: { color: colors.text, fontSize: 13.5, fontWeight: '700' },
  filterCount: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  filterCountText: { color: colors.muted, fontSize: 11, fontWeight: '800' },
  list: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 22, overflow: 'hidden', marginBottom: 16 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line, borderRadius: 10 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 18, fontWeight: '900' },
  itemTitle: { color: colors.text, fontSize: 14.5, fontWeight: '700', flexShrink: 1 },
  cat: { color: colors.faint, fontSize: 11, fontWeight: '700' },
  itemBody: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 3 },
  time: { color: colors.faint, fontSize: 11.5, marginTop: 4 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.red },
  chev: { color: colors.faint, fontSize: 20 },
  empty: { alignItems: 'center', paddingVertical: 36 },
  emptyIcon: { color: colors.green, fontSize: 30, fontWeight: '900' },
  emptyText: { color: colors.muted, fontSize: 14, marginTop: 6 },
};
