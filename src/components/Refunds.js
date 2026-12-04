// =====================================================================
// Refunds.js — HOÀN TIỀN CỌC giữ chỗ (có chống gian lận)
//   Người dùng: lưu tài khoản nhận hoàn · xem khoản hoàn + ẢNH BIÊN LAI admin gửi
//               chưa nhận được tiền -> "Tôi chưa nhận được tiền" (khiếu nại, kèm lý do + ảnh sao kê)
//   Admin     : chuyển hoàn bằng VietQR tới tài khoản người dùng -> bắt buộc đính kèm biên lai mới bấm "Đã chuyển hoàn"
//               khiếu nại -> trả lời kèm ảnh bằng chứng, hoặc thừa nhận chưa chuyển và "Chuyển lại"
//   Khi nào được hoàn: huỷ trước giờ bắt đầu từ 2 giờ · admin huỷ lượt · cọc tới sau khi lượt đã hết hạn
// =====================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Card, Hint, Tag } from './ui';
import { colors } from '../theme';
import TransferBox from './TransferBox';
import { pickPhoto } from './Avatar';
import { useRemoteImage } from './RemoteImage';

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

// Trạng thái hiển thị (gộp cả khiếu nại)
const statusOf = (f) => (f.receivedAt ? ['ĐÃ NHẬN TIỀN', 'ok'] : f.disputeStatus === 'open' ? ['ĐANG KHIẾU NẠI', 'danger']
  : f.status === 'pending' ? ['CHỜ HOÀN', 'warn'] : f.status === 'done' ? ['ĐÃ HOÀN', 'ok'] : ['TỪ CHỐI', 'danger']);

// Ảnh nhỏ bấm để phóng to
// uri có thể là đường dẫn API (danh sách chỉ gửi đường dẫn) -> tải 1 lần qua api
function Thumb({ uri: src, label, api }) {
  const [big, setBig] = useState(false);
  const uri = useRemoteImage(api, src);
  if (!src) return null;
  if (!uri) return <View style={st.thumbWrap}><View style={[st.thumb, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color={colors.faint} /></View><Text style={st.thumbLabel}>{label}</Text></View>;
  return (
    <>
      <Pressable onPress={() => setBig(true)} style={st.thumbWrap} accessibilityLabel={'Xem ' + label}>
        <Image source={{ uri }} style={st.thumb} resizeMode="cover" />
        <Text style={st.thumbLabel}>{label} ›</Text>
      </Pressable>
      {big ? (
        <Modal transparent visible animationType="fade" onRequestClose={() => setBig(false)}>
          <Pressable style={st.zoomBg} onPress={() => setBig(false)}>
            <Image source={{ uri }} style={st.zoomImg} resizeMode="contain" />
            <Text style={st.zoomHint}>Chạm để đóng</Text>
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}

// Ô chọn ảnh (biên lai / sao kê / bằng chứng)
function PhotoPick({ value, onChange, label, compact }) {
  const [err, setErr] = useState('');
  const pick = async (source) => {
    setErr('');
    try { const img = await pickPhoto(1200, source); if (img) onChange(img); } catch (e) { setErr(e.message); }
  };
  if (compact) {
    // Gọn cho admin: 1 hàng "Biên lai: [Chụp] [Chọn]" hoặc ảnh nhỏ có nút ×
    return (
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Text style={st.miniLabel}>{label}</Text>
          {value ? (
            <View>
              <Image source={{ uri: value }} style={{ width: 44, height: 44, borderRadius: 8 }} resizeMode="cover" />
              <Pressable onPress={() => onChange(null)} hitSlop={8} style={st.miniX} accessibilityLabel="Bỏ ảnh"><Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '900' }}>×</Text></Pressable>
            </View>
          ) : (
            <>
              <Pressable onPress={() => pick('camera')} style={st.miniChip}><Text style={st.miniChipText}>Chụp</Text></Pressable>
              <Pressable onPress={() => pick('library')} style={st.miniChip}><Text style={st.miniChipText}>Chọn ảnh</Text></Pressable>
            </>
          )}
        </View>
        {err ? <Text style={{ color: colors.red, fontSize: 12 }}>{err}</Text> : null}
      </View>
    );
  }
  return (
    <View style={{ gap: 6 }}>
      {!value ? <Text style={{ color: colors.muted, fontSize: 12.5, fontWeight: '700' }}>{label}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Pressable onPress={() => pick('camera')} style={st.attach}><Text style={st.attachText}>{value ? 'Chụp lại' : 'Chụp ảnh'}</Text></Pressable>
        <Pressable onPress={() => pick('library')} style={st.attach}><Text style={st.attachText}>{value ? 'Chọn ảnh khác' : 'Chọn từ thư viện'}</Text></Pressable>
        {value ? <Pressable onPress={() => onChange(null)}><Text style={{ color: colors.red, fontWeight: '700', fontSize: 12.5 }}>Bỏ ảnh</Text></Pressable> : null}
      </View>
      {value ? <Image source={{ uri: value }} style={{ width: 120, height: 120, borderRadius: 10 }} resizeMode="cover" /> : null}
      {err ? <Text style={{ color: colors.red, fontSize: 12 }}>{err}</Text> : null}
    </View>
  );
}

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
  if (!list.length && acc && !edit) return null;
  return (
    <Card title="Hoàn tiền cọc" collapsible defaultOpen={!!pending.length || list.some((x) => x.status === 'done' && x.disputeStatus !== 'open' && !x.disputeCount)}
      right={pending.length ? <Tag text={`${pending.length} chờ hoàn`} danger /> : null}>
      <Hint style={{ marginBottom: 10 }}>
        Được hoàn cọc khi huỷ trước giờ bắt đầu từ 2 giờ, khi quản trị viên huỷ lượt, hoặc khi cọc tới sau lúc lượt đã hết hạn. Quản trị viên chuyển xong, bạn kiểm tra tài khoản rồi bấm "Đã nhận được tiền" hoặc "Chưa nhận được tiền".
      </Hint>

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
      {list.map((f) => <MyRefundItem key={f.id} f={f} acc={acc} device={device} onChange={load} />)}
    </Card>
  );
}

function MyRefundItem({ f, acc, device, onChange }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [image, setImage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [t, tone] = statusOf(f);
  const confirmReceived = async () => {
    setBusy(true); setMsg(null);
    try { await device.api(`/reservations/refunds/${f.id}/received`, { method: 'POST', body: {} }); onChange?.(); }
    catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      await device.api(`/reservations/refunds/${f.id}/dispute`, { method: 'POST', body: { reason, image } });
      setOpen(false); setReason(''); setImage(null); onChange?.();
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <View style={st.row}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={st.amount}>{vnd(f.amount)} <Text style={st.code}>· {f.code}</Text></Text>
          <Text style={st.sub}>{f.reason} · {when(f.createdAt)}</Text>
        </View>
        <Tag text={t} on={tone === 'ok'} danger={tone === 'danger'} />
      </View>

      {f.status === 'pending' && !acc ? <Text style={[st.sub, { color: colors.red }]}>Cần nhập tài khoản nhận hoàn ở trên</Text> : null}
      {f.status === 'pending' && acc ? <Text style={st.sub}>Đang chờ quản trị viên chuyển vào {acc.bank} ···{String(acc.account).slice(-4)}</Text> : null}
      {f.status === 'rejected' && f.note ? <Text style={[st.sub, { color: colors.red }]}>{f.note}</Text> : null}

      {f.status === 'done' ? (
        <View style={st.doneBox}>
          <Text style={[st.sub, { color: colors.green, fontWeight: '700' }]}>Quản trị viên báo đã chuyển lúc {when(f.doneAt)}{f.note ? ' · ' + f.note : ''}</Text>
          <Thumb api={device.api} uri={f.proofImage} label="Ảnh biên lai chuyển khoản" />
          {f.receivedAt ? <Text style={[st.sub, { color: colors.green, fontWeight: '800' }]}>Bạn đã xác nhận nhận tiền lúc {when(f.receivedAt)}</Text> : null}
        </View>
      ) : null}

      {/* Khiếu nại + trả lời */}
      {f.disputeAt ? (
        <View style={st.disputeBox}>
          <Text style={st.disputeTitle}>Khiếu nại của bạn · {when(f.disputeAt)}</Text>
          <Text style={st.sub}>"{f.disputeReason}"</Text>
          <Thumb api={device.api} uri={f.disputeImage} label="Ảnh bạn gửi" />
          {f.disputeStatus === 'open' ? <Text style={[st.sub, { color: colors.orange, fontWeight: '700' }]}>Đang chờ quản trị viên trả lời…</Text> : null}
          {f.replyAt ? (
            <View style={st.replyBox}>
              <Text style={st.replyTitle}>Quản trị viên trả lời · {when(f.replyAt)}</Text>
              <Text style={st.sub}>{f.replyNote}</Text>
              <Thumb api={device.api} uri={f.replyImage} label="Ảnh bằng chứng" />
            </View>
          ) : null}
        </View>
      ) : null}

      {f.status === 'done' && !f.receivedAt && !open ? (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <Pressable onPress={confirmReceived} disabled={busy} style={[st.btnOk, busy && { opacity: 0.6 }]}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={st.btnText}>Đã nhận được tiền</Text>}
          </Pressable>
          {f.disputeStatus !== 'open' && (f.disputeCount || 0) < 3 ? (
            <Pressable onPress={() => setOpen(true)} style={st.complainBtnInline}>
              <Text style={st.complainText}>{f.disputeCount ? 'Vẫn chưa nhận — khiếu nại tiếp' : 'Chưa nhận được tiền'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {msg && !open ? <Text style={{ color: colors.red, fontSize: 13, marginTop: 4 }}>{msg}</Text> : null}

      {f.status === 'done' && !f.receivedAt && f.disputeStatus !== 'open' && (f.disputeCount || 0) < 3 ? (
        open ? (
          <View style={st.form}>
            <Text style={st.formTitle}>Báo chưa nhận được tiền</Text>
            <TextInput value={reason} onChangeText={setReason} multiline placeholder="Ví dụ: đã kiểm tra sao kê tài khoản ngày …, không thấy khoản HOAN COC …"
              placeholderTextColor={colors.faint} style={[st.input, { minHeight: 70, textAlignVertical: 'top' }]} />
            <PhotoPick value={image} onChange={setImage} label="Đính kèm ảnh sao kê (nên có)" />
            {msg ? <Text style={{ color: colors.red, fontSize: 13 }}>{msg}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <Pressable onPress={send} disabled={busy} style={[st.btnDanger, busy && { opacity: 0.6 }]}>
                {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={st.btnText}>Gửi khiếu nại</Text>}
              </Pressable>
              <Pressable onPress={() => setOpen(false)}><Text style={st.link}>Huỷ</Text></Pressable>
            </View>
          </View>
        ) : null
      ) : null}
    </View>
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
// Admin: chuyển hoàn (bắt buộc ảnh biên lai)
// ---------------------------------------------------------------------
function useRefundList(device) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => device.api('/reservations/refunds').then((r) => setList(r.data || [])).catch((e) => setErr(e.message)), [device.api]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, [load]);
  return { list, err, load };
}

export function AdminRefunds({ device, onChange }) {
  const { list, err, load } = useRefundList(device);
  const [showDone, setShowDone] = useState(false);
  if (!list) return null;
  const pending = list.filter((x) => x.status === 'pending');
  const done = list.filter((x) => x.status !== 'pending' && x.disputeStatus !== 'open');
  if (!pending.length && !done.length) return null;
  return (
    <Card title="Hoàn tiền cọc (quản trị)" collapsible right={pending.length ? <Tag text={`${pending.length} chờ hoàn`} danger /> : <Tag text="ĐÃ XỬ LÝ HẾT" />}>
      {err ? <Text style={{ color: colors.red, marginBottom: 8 }}>{err}</Text> : null}
      {pending.length === 0 ? <Hint>Không có khoản nào cần hoàn.</Hint> : null}
      {pending.map((f) => <RefundTransfer key={f.id} f={f} device={device} onDone={() => { load(); onChange?.(); }} />)}
      {done.length ? (
        <>
          <Pressable onPress={() => setShowDone((v) => !v)} style={{ paddingTop: 10, alignItems: 'center' }}>
            <Text style={st.link}>{showDone ? 'Thu gọn' : `Đã xử lý gần đây (${done.length})`}</Text>
          </Pressable>
          {showDone ? done.map((f) => {
            const [t, tone] = statusOf(f);
            return (
              <View key={f.id} style={st.row}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={st.amount}>{vnd(f.amount)} <Text style={st.code}>· {f.fullName || f.username}</Text></Text>
                    <Text style={st.sub}>{f.code} · {when(f.doneAt)}{f.doneBy ? ' · ' + f.doneBy : ''}{f.disputeCount ? ` · ${f.disputeCount} lần khiếu nại` : ''}</Text>
                  </View>
                  <Tag text={t} on={tone === 'ok'} danger={tone === 'danger'} />
                </View>
                <Thumb api={device.api} uri={f.proofImage} label="Biên lai đã gửi" />
              </View>
            );
          }) : null}
        </>
      ) : null}
    </Card>
  );
}

// 1 khoản cần hoàn: admin là người CHUYỂN -> cần QR + thông tin người nhận; hướng dẫn rút gọn; bắt buộc biên lai
function RefundTransfer({ f, device, onDone }) {
  const [proof, setProof] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const act = async (what) => {
    setBusy(true); setMsg('');
    try { await device.api(`/reservations/refunds/${f.id}/${what}`, { method: 'POST', body: what === 'done' ? { image: proof } : {} }); onDone?.(); }
    catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <View style={st.adminItem}>
      <Text style={st.sub}>Hoàn cho <Text style={{ fontWeight: '800', color: colors.text }}>{f.fullName || f.username}</Text> <Text style={{ color: colors.faint }}>@{f.username}</Text> · {f.reason} · {when(f.createdAt)}</Text>
      {f.replyNote && f.replyBy ? <Text style={[st.sub, { color: colors.orange }]}>Chuyển lại sau khiếu nại: {f.replyNote}</Text> : null}
      <TransferBox qr={f.qr} amount={f.amount} kicker="CẦN HOÀN TRẢ" kickerColor={colors.green}
        bank={f.bank} accountNo={f.account} accountName={f.accountName} content={f.content}
        empty={f.account ? null : 'Người dùng chưa nhập tài khoản nhận hoàn — chờ họ nhập'}
        steps={[]}>
        {f.account ? (
          <View style={{ gap: 8 }}>
            <PhotoPick compact value={proof} onChange={setProof} label="Biên lai:" />
            {msg ? <Text style={{ color: colors.red, fontSize: 13 }}>{msg}</Text> : null}
            {busy ? <ActivityIndicator color={colors.accent} style={{ alignSelf: 'flex-start' }} /> : (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => act('done')} style={st.btn}><Text style={st.btnText}>Đã chuyển hoàn</Text></Pressable>
                <Pressable onPress={() => act('reject')} style={st.btnNo}><Text style={{ color: colors.red, fontWeight: '800' }}>Từ chối</Text></Pressable>
              </View>
            )}
          </View>
        ) : null}
      </TransferBox>
    </View>
  );
}

// ---------------------------------------------------------------------
// Admin: khiếu nại "chưa nhận được tiền hoàn"
// ---------------------------------------------------------------------
export function AdminDisputes({ device, onChange, showEmpty = false }) {
  const { list, load } = useRefundList(device);
  if (!list) return null;
  const open = list.filter((x) => x.disputeStatus === 'open');
  if (!open.length && !showEmpty) return null;
  return (
    <Card title="Khiếu nại hoàn cọc" collapsible right={<Tag text={`${open.length} chờ trả lời`} on={!open.length} danger={open.length > 0} />}>
      {!open.length ? <Hint>Không có khiếu nại nào.</Hint> : (
        <Hint style={{ marginBottom: 8 }}>Người dùng báo chưa nhận được tiền hoàn. Trả lời kèm ảnh bằng chứng đã chuyển (biên lai, sao kê), hoặc nếu chưa chuyển thì bấm "Chưa chuyển — chuyển lại".</Hint>
      )}
      {open.map((f) => <DisputeItem key={f.id} f={f} device={device} onDone={() => { load(); onChange?.(); }} />)}
    </Card>
  );
}

function DisputeItem({ f, device, onDone }) {
  const [note, setNote] = useState('');
  const [image, setImage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const act = async (what) => {
    setBusy(true); setMsg('');
    try { await device.api(`/reservations/refunds/${f.id}/${what}`, { method: 'POST', body: what === 'reply' ? { note, image } : { note } }); onDone?.(); }
    catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <View style={st.adminItem}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={st.amount}>{vnd(f.amount)} <Text style={st.code}>· {f.fullName || f.username} @{f.username}</Text></Text>
          <Text style={st.sub}>{f.code} · {f.bank} ···{String(f.account || '').slice(-4)} · báo đã chuyển {when(f.doneAt)} bởi {f.doneBy}</Text>
        </View>
        <Tag text={`KHIẾU NẠI LẦN ${f.disputeCount}`} danger />
      </View>
      <View style={st.disputeBox}>
        <Text style={st.disputeTitle}>Người dùng khiếu nại lúc {when(f.disputeAt)}</Text>
        <Text style={st.sub}>"{f.disputeReason}"</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <Thumb api={device.api} uri={f.disputeImage} label="Ảnh người dùng gửi" />
          <Thumb api={device.api} uri={f.proofImage} label="Biên lai đã gửi trước đó" />
        </View>
      </View>
      <View style={st.form}>
        <Text style={st.formTitle}>Trả lời kèm bằng chứng</Text>
        <TextInput value={note} onChangeText={setNote} multiline placeholder="Ví dụ: đã chuyển lúc 10:25 ngày 03/12 từ VietinBank, mã giao dịch FT…"
          placeholderTextColor={colors.faint} style={[st.input, { minHeight: 60, textAlignVertical: 'top' }]} />
        <PhotoPick compact value={image} onChange={setImage} label="Ảnh bằng chứng (bắt buộc):" />
        {msg ? <Text style={{ color: colors.red, fontSize: 13 }}>{msg}</Text> : null}
        {busy ? <ActivityIndicator color={colors.accent} style={{ alignSelf: 'flex-start' }} /> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Pressable onPress={() => act('reply')} disabled={!image || note.trim().length < 5} style={[st.btn, (!image || note.trim().length < 5) && { opacity: 0.45 }]}>
              <Text style={st.btnText}>Gửi trả lời</Text>
            </Pressable>
            <Pressable onPress={() => act('redo')} style={st.btnNo}><Text style={{ color: colors.red, fontWeight: '800' }}>Chưa chuyển — chuyển lại</Text></Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const st = {
  miniLabel: { color: colors.muted, fontSize: 12.5, fontWeight: '700' },
  miniChip: { borderWidth: 1, borderColor: colors.accentLine, backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  miniChipText: { color: colors.accent, fontWeight: '800', fontSize: 12 },
  miniX: { position: 'absolute', top: -6, right: -6, width: 18, height: 18, borderRadius: 9, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  btnOk: { backgroundColor: colors.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, alignItems: 'center', justifyContent: 'center' },
  complainBtnInline: { borderWidth: 1, borderColor: colors.redLine, backgroundColor: colors.redSoft, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  thumbWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  thumb: { width: 56, height: 56, borderRadius: 8, borderWidth: 1, borderColor: colors.line },
  thumbLabel: { color: colors.accent, fontWeight: '800', fontSize: 12.5 },
  zoomBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  zoomImg: { width: '100%', height: '85%' },
  zoomHint: { color: '#FFFFFF', marginTop: 10, fontWeight: '700' },
  attach: { borderWidth: 1, borderColor: colors.accentLine, backgroundColor: colors.surface, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  attachText: { color: colors.accent, fontWeight: '800', fontSize: 12.5 },
  doneBox: { marginTop: 6, gap: 2 },
  disputeBox: { marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: colors.redSoft, borderWidth: 1, borderColor: colors.redLine, gap: 3 },
  disputeTitle: { color: colors.red, fontWeight: '900', fontSize: 12.5 },
  replyBox: { marginTop: 6, padding: 10, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, gap: 3 },
  replyTitle: { color: colors.accent, fontWeight: '900', fontSize: 12.5 },
  complainBtn: { alignSelf: 'flex-start', marginTop: 8, borderWidth: 1, borderColor: colors.redLine, backgroundColor: colors.redSoft, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  complainText: { color: colors.red, fontWeight: '800', fontSize: 13 },
  btnDanger: { backgroundColor: colors.red, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, marginTop: 4, alignItems: 'center', justifyContent: 'center' },
  accBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.sunken, borderRadius: 12, borderWidth: 1, borderColor: colors.line, padding: 12 },
  accLabel: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  accValue: { color: colors.text, fontSize: 14.5, fontWeight: '800', marginTop: 2 },
  accSub: { color: colors.muted, fontSize: 12.5 },
  link: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  form: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sunken, borderRadius: 14, padding: 12, gap: 8, marginTop: 8 },
  formTitle: { color: colors.text, fontWeight: '900', fontSize: 14, marginBottom: 8 },
  chip: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontWeight: '700', fontSize: 12.5 },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, color: colors.text, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, marginTop: 8, marginBottom: 2 },
  btn: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, marginTop: 8, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13.5 },
  btnNo: { backgroundColor: colors.redSoft, borderWidth: 1, borderColor: colors.redLine, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, marginTop: 8 },
  row: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line, gap: 2 },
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
