// =====================================================================
// ControlRequests.js — Luồng điều khiển chỉ ADMIN được ra lệnh
//   Người dùng: bấm điều khiển -> thành YÊU CẦU gửi admin; thẻ này cho xem trạng thái (chờ / đã làm / từ chối) và huỷ
//   Admin     : danh sách yêu cầu đang chờ -> Duyệt (máy chủ gửi lệnh xuống ESP32) hoặc Từ chối
//   <ControlRequestsCard device={device} />   <RequestToast device={device} />
// =====================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { colors } from '../theme';
import { UserAvatar } from './Avatar';
import { useRemoteImage } from './RemoteImage';

// Ảnh đại diện người gửi: danh sách chỉ có đường dẫn, tải 1 lần rồi nhớ
function ReqAvatar({ api, src }) {
  return <UserAvatar user={{ avatar: useRemoteImage(api, src) }} size={36} />;
}

const STATUS = {
  pending: { text: 'Chờ duyệt', fg: colors.orange, bg: colors.orangeSoft },
  running: { text: 'Đang gửi', fg: colors.orange, bg: colors.orangeSoft },
  done: { text: 'Đã thực hiện', fg: colors.green, bg: colors.greenSoft },
  failed: { text: 'Lỗi', fg: colors.red, bg: colors.redSoft },
  rejected: { text: 'Từ chối', fg: colors.red, bg: colors.redSoft },
  expired: { text: 'Hết hạn', fg: colors.muted, bg: colors.surfaceAlt },
  cancelled: { text: 'Đã huỷ', fg: colors.muted, bg: colors.surfaceAlt },
};

const hhmm = (ts) => (ts ? new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '');
const ago = (ts) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
  return m < 1 ? 'vừa xong' : m + ' phút trước';
};

export function ControlRequestsCard({ device, compact = false }) {
  const admin = device.user?.role === 'admin';
  const [rows, setRows] = useState(null);
  const [ttl, setTtl] = useState(10);
  const [busyId, setBusyId] = useState(null);
  const [err, setErr] = useState('');
  const [showDone, setShowDone] = useState(false);

  const load = useCallback(() => {
    if (!device.api) return;
    device.api('/devices/esp32/requests').then((r) => {
      setRows(r.data || []);
      setTtl(r.ttlMinutes || 10);
      if (admin) device.setPendingControls?.(r.pending || 0);
    }).catch(() => {});
  }, [device.api, admin]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tải lại khi có yêu cầu mới / vừa duyệt, và định kỳ (admin 5 giây, người dùng 8 giây khi còn yêu cầu chờ)
  useEffect(() => { load(); }, [load, device.requestTick, device.pendingControls]);
  const hasPending = (rows || []).some((r) => r.status === 'pending');
  useEffect(() => {
    if (!admin && !hasPending) return undefined;
    const id = setInterval(load, admin ? 5000 : 8000);
    return () => clearInterval(id);
  }, [load, admin, hasPending]);

  const decide = async (r, approve) => {
    setErr(''); setBusyId(r.id);
    try { await device.api(`/devices/esp32/requests/${r.id}/decide`, { method: 'POST', body: { approve } }); }
    catch (e) { setErr(`${r.label}: ${e.message}`); }
    finally { setBusyId(null); load(); device.bumpRequests?.(); }
  };
  const cancel = async (r) => {
    setBusyId(r.id);
    try { await device.api(`/devices/esp32/requests/${r.id}`, { method: 'DELETE' }); } catch (e) { setErr(e.message); }
    finally { setBusyId(null); load(); }
  };

  if (!rows) return null;
  const pending = rows.filter((r) => r.status === 'pending');
  const done = rows.filter((r) => r.status !== 'pending');
  // Người dùng chưa từng gửi yêu cầu -> chỉ một dòng nhắc nhỏ
  if (!admin && rows.length === 0) {
    return (
      <View style={st.note}>
        <View style={st.noteDot} />
        <Text style={st.noteText}>Bạn đang ở chế độ <Text style={{ fontWeight: '800' }}>chỉ xem</Text>. Bấm điều khiển sẽ gửi yêu cầu, admin duyệt thì thiết bị mới chạy.</Text>
      </View>
    );
  }
  if (admin && (rows.length === 0 || (compact && !rows.some((r) => r.status === 'pending')))) return null;

  return (
    <View style={st.card}>
      <View style={st.head}>
        <Text style={st.title}>{admin ? 'Yêu cầu điều khiển' : 'Yêu cầu của bạn'}</Text>
        {pending.length ? <View style={st.count}><Text style={st.countText}>{pending.length} chờ duyệt</Text></View> : null}
      </View>
      <Text style={st.sub}>
        {admin
          ? `Người dùng chỉ được xem — lệnh của họ chờ bạn duyệt. Không duyệt trong ${ttl} phút sẽ tự hết hạn.`
          : `Admin duyệt thì thiết bị mới chạy. Quá ${ttl} phút chưa duyệt, yêu cầu tự hết hạn.`}
      </Text>
      {err ? <Text style={st.err}>{err}</Text> : null}

      {pending.length === 0 && admin ? <Text style={st.empty}>Không có yêu cầu nào đang chờ.</Text> : null}
      {pending.map((r) => (
        <View key={r.id} style={st.item}>
          {admin ? <ReqAvatar api={device.api} src={r.avatar} /> : null}
          <View style={{ flex: 1 }}>
            <Text style={st.label}>{r.label}</Text>
            <Text style={st.meta}>{admin ? `${r.fullName || r.username} · ` : ''}{ago(r.createdAt)}</Text>
          </View>
          {busyId === r.id ? <ActivityIndicator color={colors.accent} /> : admin ? (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Pressable onPress={() => decide(r, false)} style={[st.btn, st.btnNo]} accessibilityLabel={'Từ chối ' + r.label}>
                <Text style={[st.btnText, { color: colors.red }]}>Từ chối</Text>
              </Pressable>
              <Pressable onPress={() => decide(r, true)} style={[st.btn, st.btnYes]} accessibilityLabel={'Duyệt ' + r.label}>
                <Text style={[st.btnText, { color: '#FFFFFF' }]}>Duyệt</Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Badge s="pending" />
              <Text onPress={() => cancel(r)} style={st.cancel}>Huỷ</Text>
            </View>
          )}
        </View>
      ))}

      {done.length ? (
        <>
          <Pressable onPress={() => setShowDone((v) => !v)} style={st.toggle}>
            <Text style={st.toggleText}>{showDone ? 'Thu gọn' : `Đã xử lý gần đây (${done.length})`}</Text>
          </Pressable>
          {showDone ? done.map((r) => (
            <View key={r.id} style={[st.item, { paddingVertical: 8 }]}>
              <View style={{ flex: 1 }}>
                <Text style={[st.label, { fontSize: 13 }]}>{r.label}</Text>
                <Text style={st.meta}>
                  {admin ? `${r.fullName || r.username} · ` : ''}{hhmm(r.createdAt)}
                  {r.decidedBy && r.status !== 'expired' && r.status !== 'cancelled' ? ` · ${r.decidedBy}` : ''}
                  {r.error ? ` · ${r.error}` : ''}
                </Text>
              </View>
              <Badge s={r.status} />
            </View>
          )) : null}
        </>
      ) : null}
    </View>
  );
}

function Badge({ s }) {
  const m = STATUS[s] || STATUS.expired;
  return <View style={[st.badge, { backgroundColor: m.bg }]}><Text style={[st.badgeText, { color: m.fg }]}>{m.text}</Text></View>;
}

// Thông báo nổi ngắn "Đã gửi yêu cầu ... chờ admin duyệt" (hiện ở mọi trang, tự ẩn sau 4 giây)
export function RequestToast({ device }) {
  const n = device.requestNotice;
  useEffect(() => {
    if (!n) return undefined;
    const id = setTimeout(() => device.clearRequestNotice?.(), 4000);
    return () => clearTimeout(id);
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!n) return null;
  return (
    <Pressable onPress={() => device.clearRequestNotice?.()} style={st.toast} accessibilityRole="alert">
      <View style={st.toastDot} />
      <View style={{ flexShrink: 1 }}>
        <Text style={st.toastTitle}>{n.duplicate ? 'Yêu cầu này đang chờ duyệt' : 'Đã gửi yêu cầu tới admin'}</Text>
        <Text style={st.toastText}>"{n.label}" sẽ chạy khi admin duyệt.</Text>
      </View>
    </Pressable>
  );
}

const st = {
  card: { backgroundColor: colors.surface, borderRadius: 20, borderWidth: 1, borderColor: colors.line, padding: 16, marginBottom: 16 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 16, fontWeight: '800', color: colors.text },
  count: { backgroundColor: colors.orangeSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  countText: { color: colors.orange, fontWeight: '800', fontSize: 12 },
  sub: { color: colors.muted, fontSize: 12.5, marginTop: 4, marginBottom: 8, lineHeight: 18 },
  err: { color: colors.red, fontSize: 13, marginBottom: 6 },
  empty: { color: colors.faint, fontSize: 13, paddingVertical: 6 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line },
  label: { fontSize: 14, fontWeight: '700', color: colors.text },
  meta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  btn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  btnYes: { backgroundColor: colors.green, borderColor: colors.green },
  btnNo: { backgroundColor: colors.redSoft, borderColor: colors.redLine },
  btnText: { fontWeight: '800', fontSize: 13 },
  cancel: { color: colors.muted, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
  badge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { fontSize: 11.5, fontWeight: '800' },
  toggle: { paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line, alignItems: 'center' },
  toggleText: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.accentSoft, borderRadius: 14, padding: 12, marginBottom: 14 },
  noteDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  noteText: { flex: 1, color: colors.text, fontSize: 13, lineHeight: 18 },
  toast: {
    position: 'absolute', left: 16, right: 16, bottom: 96, zIndex: 50, alignSelf: 'center', maxWidth: 460,
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.dark, borderRadius: 16, padding: 14,
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
  toastDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.goldLight },
  toastTitle: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  toastText: { color: colors.onDarkMuted, fontSize: 12.5, marginTop: 2 },
};
