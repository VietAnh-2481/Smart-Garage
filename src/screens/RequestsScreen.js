// =====================================================================
// RequestsScreen.js — "XỬ LÝ YÊU CẦU" (chỉ admin)
//   Gom MỌI yêu cầu người dùng gửi lên admin vào một trang, chọn loại bằng hàng nút trên cùng:
//     Tài khoản (đăng ký mới) · Quên mật khẩu · Thẻ ra vào · Điều khiển thiết bị
//     Báo bận / gia hạn · Đặt cọc chờ xác nhận · Hoàn tiền cọc
//   Mỗi loại dùng lại đúng khối xử lý ở trang gốc; số đếm cập nhật sau mỗi thao tác.
// =====================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { Card, Hint, Tag, styles } from '../components/ui';
import { ControlRequestsCard } from '../components/ControlRequests';
import { AdminDisputes, AdminRefunds } from '../components/Refunds';
import { LateRequests } from './BookingScreen';
import { ResetRequests } from './SettingsScreen';
import { colors } from '../theme';
import { RefreshButton } from '../components/Icons';

const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';

export default function RequestsScreen({ device, go }) {
  const [filter, setFilter] = useState('all');
  const m = device.pendingMore || {};
  const counts = {
    accounts: device.pendingCount || 0,
    resets: device.pendingResets || 0,
    cards: device.pendingCards || 0,
    controls: device.pendingControls || 0,
    late: m.late || 0,
    deposits: m.deposits || 0,
    refunds: m.refunds || 0,
    disputes: m.disputes || 0,
  };
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const refresh = useCallback(() => device.refreshCounts?.(), [device.refreshCounts]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { refresh(); const t = setInterval(refresh, 10000); return () => clearInterval(t); }, [refresh]);
  // Nút làm mới: tải lại số đếm + dựng lại mọi khối danh sách (mỗi khối tự gọi API lại khi dựng)
  const [tick, setTick] = useState(0);
  const reloadAll = useCallback(() => { setTick((t) => t + 1); return refresh(); }, [refresh]);

  if (device.user?.role !== 'admin') return <Card title="Xử lý yêu cầu"><Hint>Chỉ quản trị viên.</Hint></Card>;

  const TYPES = [
    ['accounts', 'Tài khoản', 'Đăng ký tài khoản mới chờ duyệt'],
    ['cards', 'Thẻ ra vào', 'Thẻ lạ người dùng xin đăng ký'],
    ['controls', 'Điều khiển', 'Mở cổng, quạt, đèn, bảo vệ do người dùng xin'],
    ['late', 'Báo bận', 'Xin gia hạn giữ chỗ (kèm lý do, ảnh)'],
    ['deposits', 'Đặt cọc', 'Lượt giữ chỗ chờ xác nhận tiền cọc'],
    ['disputes', 'Khiếu nại', 'Người dùng báo chưa nhận được tiền hoàn cọc'],
    ['refunds', 'Hoàn cọc', 'Tiền cọc cần chuyển trả cho người dùng'],
    ['resets', 'Quên mật khẩu', 'Người dùng xin mã đặt lại mật khẩu'],
  ];
  const show = (k) => filter === k || (filter === 'all' && counts[k] > 0);
  const empty = TYPES.filter(([k]) => counts[k] === 0);
  const cur = TYPES.find((t) => t[0] === filter);
  const curTitle = cur ? cur[1] : 'Tất cả yêu cầu';
  const curDesc = cur ? cur[2] : 'Mọi loại yêu cầu đang chờ xử lý, xếp theo từng nhóm';
  const curCount = cur ? counts[filter] : total;

  return (
    <View>
      {/* Tổng quan */}
      <View style={st.head}>
        <View style={{ flex: 1 }}>
          <Text style={st.big}>{total ? `${total} yêu cầu đang chờ` : 'Đã xử lý hết'}</Text>
          <Text style={st.sub}>Yêu cầu người dùng gửi lên quản trị viên — chọn từng loại để xử lý.</Text>
        </View>
        <RefreshButton onPress={reloadAll} label="Làm mới danh sách yêu cầu" />
      </View>

      {/* Khay chọn loại yêu cầu: tách hẳn khỏi phần nội dung bên dưới */}
      <View style={st.tray}>
        <Text style={st.trayLabel}>LOẠI YÊU CẦU</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips}>
          <Chip on={filter === 'all'} label="Tất cả" n={total} onPress={() => setFilter('all')} />
          <View style={st.chipSep} />
          {TYPES.map(([k, label]) => <Chip key={k} on={filter === k} label={label} n={counts[k]} onPress={() => setFilter(k)} />)}
        </ScrollView>
      </View>

      {/* Tiêu đề phần nội dung của loại đang chọn */}
      <View style={st.secHead}>
        <View style={st.secBar} />
        <View style={{ flex: 1 }}>
          <Text style={st.secTitle}>{curTitle}</Text>
          <Text style={st.secDesc}>{curDesc}</Text>
        </View>
        <View style={[st.secCount, curCount > 0 && st.secCountOn]}>
          <Text style={[st.secCountText, curCount > 0 && { color: colors.red }]}>{curCount > 0 ? `${curCount} chờ` : 'Trống'}</Text>
        </View>
      </View>

      <View key={tick}>
        {filter !== 'all' && counts[filter] === 0 && filter !== 'resets' && filter !== 'late' ? (
          <Card><Hint>Không có yêu cầu "{cur?.[1]}" nào đang chờ.</Hint></Card>
        ) : null}

        {show('accounts') ? <PendingAccounts device={device} onDone={refresh} /> : null}
        {show('cards') ? <PendingCards device={device} onDone={refresh} /> : null}
        {show('controls') ? <ControlRequestsCard device={device} /> : null}
        {show('late') ? <LateRequests device={device} onChange={refresh} /> : null}
        {show('deposits') ? <PendingDeposits device={device} onDone={refresh} /> : null}
        {show('disputes') ? <AdminDisputes device={device} onChange={refresh} /> : null}
        {show('refunds') ? <AdminRefunds device={device} onChange={refresh} /> : null}
        {show('resets') ? <ResetBlock device={device} /> : null}

        {filter === 'all' && total === 0 ? (
          <Card><Hint>Không có yêu cầu nào đang chờ. Yêu cầu mới sẽ hiện ở đây và trên chuông thông báo.</Hint></Card>
        ) : null}
        {filter === 'all' && empty.length && total > 0 ? (
          <Text style={st.none}>Không có yêu cầu: {empty.map((t) => t[1]).join(' · ')}</Text>
        ) : null}
      </View>
    </View>
  );
}

function Chip({ on, label, n, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: on }}
      style={({ hovered, pressed }) => [st.chip, (hovered || pressed) && !on && st.chipHover, on && st.chipOn]}>
      <Text style={[st.chipText, on && { color: '#FFFFFF' }]}>{label}</Text>
      {n > 0 ? <View style={[st.badge, on && { backgroundColor: '#FFFFFF' }]}><Text style={[st.badgeText, on && { color: colors.red }]}>{n > 99 ? '99+' : n}</Text></View> : null}
    </Pressable>
  );
}

// ---------- Đăng ký tài khoản chờ duyệt ----------
function PendingAccounts({ device, onDone }) {
  const [list, setList] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = useCallback(() => device.api('/auth/users').then((r) => setList((r.data || []).filter((u) => u.status === 'pending'))).catch(() => setList([])), [device.api]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const act = async (u, approve) => {
    setMsg(null);
    try {
      await device.api('/auth/users/' + encodeURIComponent(u.username), approve ? { method: 'PATCH', body: { status: 'active' } } : { method: 'DELETE' });
      setMsg({ ok: true, text: approve ? `Đã duyệt ${u.fullName || u.username} — có thể đăng nhập` : `Đã từ chối ${u.username}` });
      load(); onDone?.();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  if (!list) return <Card title="Đăng ký tài khoản"><ActivityIndicator color={colors.accent} /></Card>;
  return (
    <Card title="Đăng ký tài khoản" collapsible right={<Tag text={`${list.length} chờ duyệt`} on={!list.length} danger={list.length > 0} />}>
      {msg ? <Text style={{ color: msg.ok ? colors.green : colors.red, marginBottom: 8 }}>{msg.text}</Text> : null}
      {!list.length ? <Hint>Không có tài khoản nào chờ duyệt.</Hint> : list.map((u) => (
        <View key={u.id} style={st.item}>
          <Text style={styles.rowLabel}>{u.fullName || u.username} <Text style={styles.sub}>@{u.username}</Text></Text>
          <Text style={styles.sub}>{[u.email, u.phone].filter(Boolean).join(' · ') || 'Chưa có email / SĐT'} · gửi {u.createdAt}</Text>
          {u.note ? <Text style={[styles.muted, { marginTop: 4 }]}>“{u.note}”</Text> : null}
          <Actions yes="Duyệt" no="Từ chối" onYes={() => act(u, true)} onNo={() => act(u, false)} />
        </View>
      ))}
    </Card>
  );
}

// ---------- Thẻ lạ xin đăng ký ----------
function PendingCards({ device, onDone }) {
  const [list, setList] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = useCallback(() => device.api('/cards').then((r) => setList((r.data || []).filter((c) => c.status === 'pending'))).catch(() => setList([])), [device.api]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const act = async (c, approve) => {
    setMsg(null);
    try {
      await device.api('/cards/' + c.id, approve ? { method: 'PATCH', body: { status: 'active' } } : { method: 'DELETE' });
      setMsg({ ok: true, text: approve ? `Đã duyệt thẻ ${c.uid} cho ${c.ownerName || c.ownerUsername}` : `Đã từ chối thẻ ${c.uid}` });
      load(); onDone?.();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  if (!list) return <Card title="Thẻ ra vào"><ActivityIndicator color={colors.accent} /></Card>;
  return (
    <Card title="Thẻ ra vào" collapsible right={<Tag text={`${list.length} chờ duyệt`} on={!list.length} danger={list.length > 0} />}>
      {msg ? <Text style={{ color: msg.ok ? colors.green : colors.red, marginBottom: 8 }}>{msg.text}</Text> : null}
      {!list.length ? <Hint>Không có thẻ nào chờ duyệt.</Hint> : list.map((c) => (
        <View key={c.id} style={st.item}>
          <Text style={styles.sub}>Người xin duyệt</Text>
          <Text style={styles.rowLabel}>{c.ownerName || c.ownerUsername} <Text style={styles.sub}>@{c.ownerUsername}</Text></Text>
          {c.ownerEmail || c.ownerPhone ? <Text style={styles.sub}>{[c.ownerEmail, c.ownerPhone].filter(Boolean).join(' · ')}</Text> : null}
          <Text style={[styles.sub, { color: colors.text, marginTop: 4 }]}>Thẻ <Text style={{ fontWeight: '800' }}>{c.uid}</Text>{c.label ? ' · ' + c.label : ''} · gửi {c.createdAt}</Text>
          <Text style={[styles.sub, { color: c.gateScans ? colors.green : colors.red }]}>
            {c.gateScans ? `Thẻ lạ đã quẹt ở cổng ${c.gateScans} lần · gần nhất ${c.lastSeen}` : 'Chưa thấy thẻ này quẹt ở cổng — cân nhắc trước khi duyệt'}
          </Text>
          <Actions yes="Duyệt thẻ" no="Từ chối" onYes={() => act(c, true)} onNo={() => act(c, false)} />
        </View>
      ))}
    </Card>
  );
}

// ---------- Lượt giữ chỗ chờ xác nhận tiền cọc ----------
function PendingDeposits({ device, onDone }) {
  const [list, setList] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = useCallback(() => device.api('/reservations').then((r) => setList((r.data || []).filter((x) => x.status === 'pending' && x.deposit))).catch(() => setList([])), [device.api]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const confirm = async (r) => {
    setMsg(null);
    try {
      await device.api(`/reservations/${r.id}/deposit-confirm`, { method: 'POST', body: {} });
      setMsg({ ok: true, text: `Đã xác nhận cọc lượt ${r.slot} của ${r.who}` });
      load(); onDone?.();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  const t = (x) => new Date(x).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  if (!list) return <Card title="Đặt cọc giữ chỗ"><ActivityIndicator color={colors.accent} /></Card>;
  return (
    <Card title="Đặt cọc giữ chỗ" collapsible right={<Tag text={`${list.length} chờ cọc`} on={!list.length} danger={list.length > 0} />}>
      <Hint style={{ marginBottom: 8 }}>Ngân hàng báo có thì hệ thống tự xác nhận. Chỉ bấm xác nhận tay khi đã thấy tiền vào tài khoản.</Hint>
      {msg ? <Text style={{ color: msg.ok ? colors.green : colors.red, marginBottom: 8 }}>{msg.text}</Text> : null}
      {!list.length ? <Hint>Không có lượt nào chờ cọc.</Hint> : list.map((r) => (
        <View key={r.id} style={st.item}>
          <Text style={styles.rowLabel}>{r.who} · chỗ {r.slot}</Text>
          <Text style={styles.sub}>{t(r.startAt)} → {t(r.endAt)}{r.plate ? ' · biển ' + r.plate : ''}</Text>
          <Text style={[styles.sub, { color: colors.text }]}>Cọc {vnd(r.deposit.amount)} · nội dung <Text style={{ fontWeight: '800' }}>{r.deposit.content || r.deposit.code}</Text>
            {r.deposit.dueAt ? ` · hạn ${t(r.deposit.dueAt)}` : ''}</Text>
          <Actions yes="Đã nhận tiền cọc" onYes={() => confirm(r)} />
        </View>
      ))}
    </Card>
  );
}

// ---------- Quên mật khẩu (dùng lại khối ở Cài đặt) ----------
function ResetBlock({ device }) {
  return (
    <View>
      <ResetRequests device={device} />
      {!device.pendingResets ? <Card title="Quên mật khẩu"><Hint>Không có yêu cầu nào.</Hint></Card> : null}
    </View>
  );
}

function Actions({ yes, no, onYes, onNo }) {
  const [busy, setBusy] = useState(false);
  const run = (fn) => async () => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  if (busy) return <ActivityIndicator style={{ marginTop: 10, alignSelf: 'flex-start' }} color={colors.accent} />;
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
      <Pressable onPress={run(onYes)} style={st.yes}><Text style={st.yesText}>{yes}</Text></Pressable>
      {onNo ? <Pressable onPress={run(onNo)} style={st.no}><Text style={st.noText}>{no}</Text></Pressable> : null}
    </View>
  );
}

const st = {
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  big: { color: colors.text, fontSize: 20, fontWeight: '900' },
  sub: { color: colors.muted, fontSize: 13, marginTop: 2 },
  // Khay chứa hàng nút loại yêu cầu (nền riêng + viền -> tách khỏi nội dung)
  tray: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.line, borderRadius: 18, paddingTop: 10, paddingBottom: 10, paddingHorizontal: 10, marginBottom: 16 },
  trayLabel: { color: colors.faint, fontSize: 10.5, fontWeight: '900', letterSpacing: 1.2, marginLeft: 4, marginBottom: 8 },
  chips: { gap: 8, alignItems: 'center', paddingRight: 4 },
  chipSep: { width: 1, height: 24, backgroundColor: colors.line, marginHorizontal: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9, outlineStyle: 'none' },
  chipHover: { borderColor: colors.accent },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  // Tiêu đề phần nội dung
  secHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  secBar: { width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: colors.accent },
  secTitle: { color: colors.text, fontSize: 16, fontWeight: '900' },
  secDesc: { color: colors.muted, fontSize: 12.5, marginTop: 2 },
  secCount: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.line },
  secCountOn: { backgroundColor: colors.redSoft, borderColor: colors.redLine },
  secCountText: { color: colors.muted, fontWeight: '800', fontSize: 12 },
  chipText: { color: colors.text, fontWeight: '800', fontSize: 13 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  badgeText: { color: '#FFFFFF', fontWeight: '900', fontSize: 11 },
  none: { color: colors.faint, fontSize: 12.5, textAlign: 'center', marginTop: 4, marginBottom: 16 },
  item: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  yes: { backgroundColor: colors.accent, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  yesText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13.5 },
  no: { backgroundColor: colors.redSoft, borderWidth: 1, borderColor: colors.redLine, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  noText: { color: colors.red, fontWeight: '800', fontSize: 13.5 },
};
