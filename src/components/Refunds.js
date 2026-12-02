// =====================================================================
// Refunds.js — HOÀN TIỀN CỌC giữ chỗ
//   Người dùng: lưu tài khoản nhận hoàn (ngân hàng + số TK + tên) · xem các khoản hoàn và trạng thái
//   Admin     : danh sách chờ hoàn, mã VietQR chuyển thẳng vào tài khoản người dùng (đúng số tiền + nội dung),
//               chuyển xong bấm "Đã chuyển hoàn" -> người dùng nhận thông báo; hoặc "Từ chối"
//   Khi nào được hoàn: huỷ trước giờ bắt đầu từ 2 giờ · admin huỷ lượt · cọc tới sau khi lượt đã hết hạn
// =====================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Card, Hint, Tag } from './ui';
import { colors } from '../theme';

const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const when = (t) => (t ? new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '');

// Ngân hàng phổ biến (mã BIN theo NAPAS — dùng để tạo VietQR)
export const BANKS = [
  ['970436', 'Vietcombank'], ['970415', 'VietinBank'], ['970418', 'BIDV'], ['970405', 'Agribank'],
  ['970422', 'MB Bank'], ['970407', 'Techcombank'], ['970416', 'ACB'], ['970432', 'VPBank'],
  ['970423', 'TPBank'], ['970403', 'Sacombank'], ['970441', 'VIB'], ['970443', 'SHB'],
  ['970437', 'HDBank'], ['970448', 'OCB'], ['970426', 'MSB'], ['970440', 'SeABank'],
  ['970449', 'LPBank'], ['970431', 'Eximbank'], ['970454', 'BVBank (Bản Việt)'], ['970428', 'Nam A Bank'],
];

const STATUS = {
  pending: ['CHỜ HOÀN', false, true],
  done: ['ĐÃ HOÀN', true, false],
  rejected: ['TỪ CHỐI', false, true],
};

// ---------------------------------------------------------------------
// Người dùng
// ---------------------------------------------------------------------
export function MyRefunds({ device }) {
  const [list, setList] = useState(null);
  const [acc, setAcc] = useState(undefined); // undefined = đang tải, null = chưa lưu
  const [edit, setEdit] = useState(false);
  const load = useCallback(() => {
    device.api('/reservations/refunds').then((r) => setList(r.data || [])).catch(() => setList([]));
    device.api('/reservations/refund-account').then((r) => setAcc(r.data)).catch(() => setAcc(null));
  }, [device.api]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  if (!list || acc === undefined) return null;
  const pending = list.filter((x) => x.status === 'pending');
  // Chưa từng có khoản hoàn và đã lưu tài khoản -> không chiếm chỗ
  if (!list.length && acc && !edit) return null;
  return (
    <Card title="Hoàn tiền cọc" collapsible defaultOpen={!!pending.length}
      right={pending.length ? <Tag text={`${pending.length} chờ hoàn`} danger /> : null}>
      <Hint style={{ marginBottom: 10 }}>
        Được hoàn cọc khi huỷ trước giờ bắt đầu từ 2 giờ, khi quản trị viên huỷ lượt, hoặc khi cọc tới sau lúc lượt đã hết hạn. Huỷ sát giờ hoặc không tới thì không hoàn.
      </Hint>

      {/* Tài khoản nhận hoàn */}
      {acc && !edit ? (
        <View style={st.accBox}>
          <View style={{ flex: 1 }}>
            <Text style={st.accLabel}>Tài khoản nhận hoàn</Text>
            <Text style={st.accValue}>{acc.bank} · {acc.account}</Text>
            <Text style={st.accSub}>{acc.name}</Text>
          </View>
          <Pressable onPress={() => setEdit(true)} hitSlop={6}><Text style={st.link}>Sửa</Text></Pressable>
        </View>
      ) : (
        <AccountForm device={device} initial={acc} onSaved={() => { setEdit(false); load(); }} onCancel={acc ? () => setEdit(false) : null}
          urgent={!!pending.length && !acc} />
      )}

      {list.length ? <Text style={[st.accLabel, { marginTop: 14, marginBottom: 4 }]}>Các khoản hoàn</Text> : null}
      {list.map((f) => {
        const [t, on, danger] = STATUS[f.status] || STATUS.pending;
        return (
          <View key={f.id} style={st.row}>
            <View style={{ flex: 1 }}>
              <Text style={st.amount}>{vnd(f.amount)} <Text style={st.code}>· {f.code}</Text></Text>
              <Text style={st.sub}>{f.reason} · {when(f.createdAt)}</Text>
              {f.status === 'done' ? <Text style={[st.sub, { color: colors.green }]}>Đã chuyển {when(f.doneAt)}{f.note ? ' · ' + f.note : ''}</Text> : null}
              {f.status === 'rejected' && f.note ? <Text style={[st.sub, { color: colors.red }]}>{f.note}</Text> : null}
              {f.status === 'pending' && !acc ? <Text style={[st.sub, { color: colors.red }]}>Cần nhập tài khoản nhận hoàn ở trên</Text> : null}
            </View>
            <Tag text={t} on={on} danger={danger && f.status === 'rejected'} />
          </View>
        );
      })}
    </Card>
  );
}

function AccountForm({ device, initial, onSaved, onCancel, urgent }) {
  const [bin, setBin] = useState(initial?.bin || '');
  const [account, setAccount] = useState(initial?.account || '');
  const [name, setName] = useState(initial?.name || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const bank = BANKS.find((b) => b[0] === bin);
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      await device.api('/reservations/refund-account', { method: 'PUT', body: { bin, bank: bank ? bank[1] : '', account, name } });
      onSaved?.();
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <View style={[st.form, urgent && { borderColor: colors.redLine, backgroundColor: colors.redSoft }]}>
      <Text style={st.formTitle}>{urgent ? 'Nhập tài khoản để nhận lại tiền cọc' : 'Tài khoản nhận hoàn cọc'}</Text>
      <Text style={st.accLabel}>Ngân hàng</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 6 }}>
        {BANKS.map(([b, n]) => (
          <Pressable key={b} onPress={() => setBin(b)} style={[st.chip, bin === b && st.chipOn]}>
            <Text style={[st.chipText, bin === b && { color: '#FFFFFF' }]}>{n}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <TextInput value={account} onChangeText={(t) => setAccount(t.replace(/[^\d]/g, '').slice(0, 19))} placeholder="Số tài khoản"
        placeholderTextColor={colors.faint} keyboardType="number-pad" style={st.input} autoComplete="off" />
      <TextInput value={name} onChangeText={(t) => setName(t.toUpperCase())} placeholder="Tên chủ tài khoản (VD: NGUYEN VAN A)"
        placeholderTextColor={colors.faint} autoCapitalize="characters" style={st.input} autoComplete="off" />
      {msg ? <Text style={{ color: colors.red, fontSize: 13, marginBottom: 6 }}>{msg}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Pressable onPress={save} disabled={busy} style={[st.btn, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={st.btnText}>Lưu tài khoản</Text>}
        </Pressable>
        {onCancel ? <Pressable onPress={onCancel}><Text style={st.link}>Huỷ</Text></Pressable> : null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------
export function AdminRefunds({ device }) {
  const narrow = useWindowDimensions().width < 760; // điện thoại: QR + số tiền canh giữa (giống khung chuyển tiền gửi xe)
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState('');
  const [showDone, setShowDone] = useState(false);
  const load = useCallback(() => {
    device.api('/reservations/refunds').then((r) => setList(r.data || [])).catch((e) => setErr(e.message));
  }, [device.api]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, [load]);
  if (!list) return null;
  const pending = list.filter((x) => x.status === 'pending');
  const done = list.filter((x) => x.status !== 'pending');
  if (!list.length) return null;
  const act = async (f, what) => {
    setBusy(f.id); setErr('');
    try { await device.api(`/reservations/refunds/${f.id}/${what}`, { method: 'POST', body: {} }); load(); }
    catch (e) { setErr(e.message); } finally { setBusy(null); }
  };
  const copy = (t) => { try { if (Platform.OS === 'web' && navigator.clipboard) navigator.clipboard.writeText(t); } catch { /* bỏ qua */ } };
  return (
    <Card title="Hoàn tiền cọc (quản trị)" collapsible right={pending.length ? <Tag text={`${pending.length} chờ hoàn`} danger /> : <Tag text="ĐÃ XỬ LÝ HẾT" />}>
      {err ? <Text style={{ color: colors.red, marginBottom: 8 }}>{err}</Text> : null}
      {pending.length === 0 ? <Hint>Không có khoản nào cần hoàn.</Hint> : null}
      {pending.map((f) => (
        <View key={f.id} style={st.adminItem}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: narrow ? 'center' : 'flex-start' }}>
            {f.qr ? (
              <View style={[st.qr, narrow && { alignSelf: 'center' }]}><QRCode value={f.qr} size={narrow ? 196 : 140} quietZone={10} color="#0E1A2E" backgroundColor="#FFFFFF" /></View>
            ) : (
              <View style={[st.qr, st.noQr, narrow && { alignSelf: 'center' }]}><Text style={st.noQrText}>Người dùng chưa nhập tài khoản nhận hoàn</Text></View>
            )}
            <View style={{ flex: 1, minWidth: 200, gap: 3 }}>
              <Text style={[st.kicker, narrow && { textAlign: 'center' }]}>CẦN HOÀN TRẢ</Text>
              <Text style={[st.amountBig, narrow && { textAlign: 'center' }]}>{vnd(f.amount)}</Text>
              <Text style={st.sub}>{f.fullName || f.username} <Text style={{ color: colors.faint }}>@{f.username}</Text></Text>
              <Text style={st.sub}>{f.reason} · {when(f.createdAt)}</Text>
              {f.account ? (
                <>
                  <Text style={st.accValue}>{f.bank} · {f.account}</Text>
                  <Text style={st.sub}>{f.accountName}</Text>
                  <Text style={st.sub}>Nội dung: <Text style={{ fontWeight: '800', color: colors.text }} onPress={() => copy(f.content)}>{f.content}</Text></Text>
                  <Text style={[st.sub, { marginTop: 4 }]}>Mở app ngân hàng quét mã để chuyển đúng số tiền vào tài khoản người dùng, rồi bấm "Đã chuyển hoàn".</Text>
                </>
              ) : null}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            {busy === f.id ? <ActivityIndicator color={colors.accent} /> : (
              <>
                <Pressable onPress={() => act(f, 'done')} disabled={!f.account} style={[st.btn, !f.account && { opacity: 0.45 }]}>
                  <Text style={st.btnText}>Đã chuyển hoàn</Text>
                </Pressable>
                <Pressable onPress={() => act(f, 'reject')} style={st.btnNo}><Text style={{ color: colors.red, fontWeight: '800' }}>Từ chối</Text></Pressable>
              </>
            )}
          </View>
        </View>
      ))}
      {done.length ? (
        <>
          <Pressable onPress={() => setShowDone((v) => !v)} style={{ paddingTop: 10, alignItems: 'center' }}>
            <Text style={st.link}>{showDone ? 'Thu gọn' : `Đã xử lý gần đây (${done.length})`}</Text>
          </Pressable>
          {showDone ? done.map((f) => (
            <View key={f.id} style={st.row}>
              <View style={{ flex: 1 }}>
                <Text style={st.amount}>{vnd(f.amount)} <Text style={st.code}>· {f.fullName || f.username}</Text></Text>
                <Text style={st.sub}>{f.code} · {when(f.doneAt)}{f.doneBy ? ' · ' + f.doneBy : ''}</Text>
              </View>
              <Tag text={(STATUS[f.status] || STATUS.done)[0]} on={f.status === 'done'} danger={f.status === 'rejected'} />
            </View>
          )) : null}
        </>
      ) : null}
    </Card>
  );
}

const st = {
  accBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.sunken, borderRadius: 12, borderWidth: 1, borderColor: colors.line, padding: 12 },
  accLabel: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  accValue: { color: colors.text, fontSize: 14.5, fontWeight: '800', marginTop: 2 },
  accSub: { color: colors.muted, fontSize: 12.5 },
  link: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  form: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sunken, borderRadius: 14, padding: 12 },
  formTitle: { color: colors.text, fontWeight: '900', fontSize: 14, marginBottom: 8 },
  chip: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontWeight: '700', fontSize: 12.5 },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, color: colors.text, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, marginTop: 8, marginBottom: 2 },
  btn: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, marginTop: 8, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13.5 },
  btnNo: { backgroundColor: colors.redSoft, borderWidth: 1, borderColor: colors.redLine, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line },
  amount: { color: colors.text, fontWeight: '900', fontSize: 15 },
  amountBig: { color: colors.text, fontWeight: '900', fontSize: 28 },
  kicker: { color: colors.green, fontSize: 11.5, fontWeight: '900', letterSpacing: 2 },
  code: { color: colors.muted, fontWeight: '700', fontSize: 12.5 },
  sub: { color: colors.muted, fontSize: 12.5, lineHeight: 18 },
  adminItem: { borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 12, marginBottom: 10, backgroundColor: colors.sunken },
  qr: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 4, alignSelf: 'flex-start' },
  noQr: { width: 148, height: 148, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt, padding: 10 },
  noQrText: { color: colors.muted, fontSize: 12, textAlign: 'center' },
};
