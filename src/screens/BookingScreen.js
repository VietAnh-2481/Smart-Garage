// =====================================================================
// BookingScreen.js — Bãi đỗ & đặt chỗ (kiểu chọn ghế rạp chiếu phim)
//   1. Chọn khung giờ (cuộn ngày/giờ/phút + thời lượng) — giống chọn suất chiếu
//   2. Sơ đồ bãi nhìn từ trên xuống: mỗi ô P1/P2 là một "ghế"
//        Trống (viền xanh) · Có xe (vẽ ô tô) · Đã giữ chỗ (sọc) · Đang chọn (sáng)
//      Trạng thái ô tính theo khung giờ đã chọn: lịch giữ chỗ trùng giờ + cảm biến thật (nếu đặt ngay)
//   3. Nhập biển số → Giữ chỗ.  Bên dưới: danh sách lịch giữ chỗ (huỷ được lượt của mình)
//   Giữ chỗ trên 24 giờ: phải ĐẶT CỌC (quét QR chuyển khoản) trong 30 phút, quá hạn lượt đặt tự huỷ.
//   Không đặt đè: ô đã có người giữ (kể cả đang chờ cọc) trong khung giờ đó thì không chọn được.
// =====================================================================
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Button, Card, Hint, Tag } from '../components/ui';
import { describeAt, describeLeft } from '../components/WheelPicker';
import SlotTimePicker from '../components/SlotTimePicker';
import { pickPhoto } from '../components/Avatar';
import { useRemoteImage } from '../components/RemoteImage';
import { AdminDisputes, AdminRefunds, MyRefunds } from '../components/Refunds';
import TransferBox from '../components/TransferBox';
import { Image } from 'react-native';
import { colors } from '../theme';

const NATIVE = Platform.OS !== 'web';
const DURATIONS = [
  { label: '30 phút', value: 30 }, { label: '1 giờ', value: 60 }, { label: '1 giờ 30', value: 90 },
  { label: '2 giờ', value: 120 }, { label: '3 giờ', value: 180 }, { label: '4 giờ', value: 240 },
  { label: '6 giờ', value: 360 }, { label: '8 giờ', value: 480 }, { label: '12 giờ', value: 720 }, { label: '24 giờ', value: 1440 },
  // Trên 24 giờ: cần đặt cọc
  { label: '1 ngày 12 giờ', value: 2160 }, { label: '2 ngày', value: 2880 }, { label: '3 ngày', value: 4320 },
  { label: '5 ngày', value: 7200 }, { label: '7 ngày', value: 10080 },
];
const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
// Giờ kết thúc: cùng ngày chỉ ghi giờ, khác ngày ghi thêm ngày/tháng
const endText = (start, end) => (new Date(start).toDateString() === new Date(end).toDateString() ? hhmmOf(end)
  : new Date(end).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }));
function hhmmOf(d) { return new Date(d).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }); }
const QUICK = [
  { label: 'Ngay bây giờ', min: 0 }, { label: '+1 giờ', min: 60 }, { label: 'Tối nay 18:00', at: 18 }, { label: 'Sáng mai 7:00', at: 7, tomorrow: true },
];
const hhmm = (d) => new Date(d).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
const roundQuarter = (ms) => { const d = new Date(ms); d.setSeconds(0, 0); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15); return d; };
const nextQuarter = () => roundQuarter(Date.now() + 5 * 60000);

// Màu theo trạng thái ô
const STATE = {
  free: { label: 'Còn trống', fg: colors.green, bg: colors.greenSoft, line: colors.green },
  taken: { label: 'Đang có xe', fg: colors.red, bg: colors.redSoft, line: colors.red },
  reserved: { label: 'Đã giữ chỗ', fg: colors.orange, bg: colors.orangeSoft, line: colors.orange },
  mine: { label: 'Lượt của bạn', fg: colors.accent, bg: colors.accentSoft, line: colors.accent },
  selected: { label: 'Đang chọn', fg: '#FFFFFF', bg: colors.accent, line: colors.accent },
  unknown: { label: 'Chưa có dữ liệu', fg: colors.faint, bg: colors.surfaceAlt, line: colors.lineStrong },
};

export default function BookingScreen({ device }) {
  const [list, setList] = useState([]);
  const [rules, setRules] = useState(null);   // quy định đặt cọc từ máy chủ
  const [pay, setPay] = useState(null);       // tài khoản nhận tiền
  const [pricing, setPricing] = useState(null); // bảng giá -> phí ước tính khi chọn giờ
  const admin = device.user?.role === 'admin';
  const [loaded, setLoaded] = useState(false);
  const [start, setStart] = useState(nextQuarter);
  const [dur, setDur] = useState(120);
  const [plate, setPlate] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState(null);
  const { width } = useWindowDimensions();
  const wide = width >= 1100;

  const load = useCallback(() => {
    if (!device.api) { setLoaded(true); return; }
    device.api('/reservations').then((r) => { setList(r.data || []); setRules(r.rules || null); setPay(r.payment || null); })
      .catch((e) => setMsg({ ok: false, text: e.message })).finally(() => setLoaded(true));
  }, [device.api]);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  useEffect(() => { if (device.api) device.api('/parking/pricing').then((r) => setPricing(r.data)).catch(() => {}); }, [device.api]);

  if (!device.api) {
    return <Card title="Bãi đỗ & đặt chỗ"><Hint>Cần đăng nhập chế độ Cloud để đặt lịch giữ chỗ.</Hint></Card>;
  }

  const s = device.state || {};
  const slots = s.slot2 !== null && s.slot2 !== undefined ? ['P1', 'P2'] : ['P1'];
  const sensor = { P1: s.slot, P2: s.slot2 };
  const since = { P1: s.slotSince, P2: s.slot2Since };
  const end = new Date(start.getTime() + dur * 60000);
  const startsSoon = start.getTime() - Date.now() < 30 * 60000; // đặt trong 30 phút tới -> xét cả xe đang đỗ

  // Trạng thái 1 ô trong khung giờ đã chọn
  const cellState = (sl) => {
    const overlap = list.find((r) => (r.slot || 'P1') === sl && new Date(r.startAt) < end && new Date(r.endAt) > start);
    if (overlap) return { key: overlap.mine ? 'mine' : 'reserved', r: overlap };
    if (sensor[sl] === true && startsSoon) return { key: 'taken' };
    if (sensor[sl] === null || sensor[sl] === undefined) return { key: 'unknown' };
    return { key: 'free' };
  };
  const cells = Object.fromEntries(slots.map((sl) => [sl, cellState(sl)]));
  const freeNow = slots.filter((sl) => sensor[sl] === false).length;
  const freeInWindow = slots.filter((sl) => cells[sl].key === 'free').length;
  const selOk = sel && cells[sel]?.key === 'free';
  const needDeposit = !!rules?.depositOn && dur > (rules?.depositOverHours || 5) * 60;

  const book = async () => {
    setMsg(null);
    if (!selOk) return setMsg({ ok: false, text: 'Chọn một ô còn trống trên sơ đồ' });
    if (!plate.trim()) return setMsg({ ok: false, text: 'Nhập biển số xe' });
    if (start.getTime() < Date.now() - 60000) return setMsg({ ok: false, text: 'Giờ bắt đầu đã qua' });
    setBusy(true);
    try {
      const r = await device.api('/reservations', { method: 'POST', body: { slot: sel, startAt: start.toISOString(), endAt: end.toISOString(), plate: plate.trim() } });
      setMsg(r.status === 'pending'
        ? { ok: true, text: `Chưa nhận chỗ: quét QR đặt cọc ${vnd(r.deposit.amount)} trong ${rules?.depositMinutes || 30} phút (ở danh sách bên dưới). Trả cọc xong mới nhận chỗ ${sel}; quá hạn lượt đặt tự huỷ.` }
        : { ok: true, text: `Đã giữ chỗ ${sel} · ${describeAt(start)} → ${endText(start, end)}` });
      setSel(null);
      load();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };
  const cancel = async (r) => {
    try {
      const res = await device.api('/reservations/' + r.id, { method: 'DELETE' });
      if (res.message) setMsg({ ok: true, text: res.message });
      load();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  const confirmDeposit = async (r) => {
    try { await device.api(`/reservations/${r.id}/deposit-confirm`, { method: 'POST', body: {} }); setMsg({ ok: true, text: `Đã xác nhận tiền cọc lượt ${r.slot}` }); load(); }
    catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  const quick = (q) => {
    if (q.at !== undefined) {
      const d = new Date();
      if (q.tomorrow || d.getHours() >= q.at) d.setDate(d.getDate() + 1);
      d.setHours(q.at, 0, 0, 0);
      setStart(d);
    } else setStart(roundQuarter(Date.now() + Math.max(5, q.min) * 60000));
    setSel(null);
  };

  // ---------- Khối chọn giờ (suất chiếu) ----------
  const timePanel = (
    <Card title="1 · Chọn khung giờ">
      <SlotTimePicker start={start} onStart={(d) => { setStart(d); setSel(null); }} dur={dur} onDur={(v) => { setDur(v); setSel(null); }}
        durations={DURATIONS} depositOverMin={(rules?.depositOverHours || 5) * 60} depositOn={!!rules?.depositOn}
        depositPercent={rules?.depositPercent || 30} pricing={pricing} />
      {!needDeposit && admin && rules && !rules.depositOn && dur > (rules.depositOverHours || 5) * 60 ? (
        <View style={st.depNote}>
          <Text style={st.depNoteText}>Tài khoản quản trị được miễn cọc. Người dùng thường giữ chỗ trên {rules.depositOverHours || 5} giờ phải cọc {rules.depositPercent || 30}% mới nhận chỗ (tắt "Thẻ quản trị viên không tính phí" trong Bảng giá để thử luồng cọc bằng tài khoản này).</Text>
        </View>
      ) : null}
      {needDeposit ? (
        <View style={st.depNote}>
          <Text style={st.depNoteText}>Đặt cọc {rules.depositPercent}% trong {rules.depositMinutes} phút mới nhận chỗ. Quá {rules.noShowMinutes || 60} phút sau giờ bắt đầu chưa tới thì mất chỗ và mất cọc (có thể "Báo bận" để xin gia hạn). Huỷ trước giờ bắt đầu từ 2 giờ được hoàn cọc.</Text>
        </View>
      ) : null}
      <View style={[st.window, { marginTop: 10 }]}>
        <Text style={[st.windowFree, { color: freeInWindow ? colors.green : colors.red, marginTop: 0 }]}>
          {freeInWindow ? `Còn ${freeInWindow}/${slots.length} chỗ trống trong khung giờ này` : 'Hết chỗ trong khung giờ này — thử giờ khác'}
        </Text>
      </View>
    </Card>
  );

  // ---------- Sơ đồ bãi (chọn ghế) ----------
  const mapPanel = (
    <Card title="2 · Chọn chỗ trên sơ đồ" right={<Tag text={`${freeNow}/${slots.length} TRỐNG LÚC NÀY`} on={freeNow > 0} danger={freeNow === 0} />}>
      <View style={st.lot}>
        <View style={st.lotHead}>
          <Text style={st.lotTitle}>BÃI ĐỖ N7-ST23A</Text>
          <Text style={st.lotSub}>Chạm vào ô trống để chọn</Text>
        </View>
        {/* Hàng ô đỗ, ngăn bằng vạch sơn trắng */}
        <View style={st.bays}>
          <View style={st.bayLine} />
          {slots.map((sl) => (
            <React.Fragment key={sl}>
              <Bay
                name={sl}
                cell={cells[sl]}
                selected={sel === sl}
                carNow={sensor[sl] === true}
                since={since[sl]}
                onPress={() => cells[sl].key === 'free' && setSel(sel === sl ? null : sl)}
              />
              <View style={st.bayLine} />
            </React.Fragment>
          ))}
        </View>
        {/* Làn xe chạy */}
        <View style={st.lane}>
          {Array.from({ length: 9 }).map((_, i) => <View key={i} style={st.laneDash} />)}
        </View>
        {/* Cổng (như "màn hình" ở rạp) */}
        <View style={st.gateRow}>
          <View style={[st.gateLight, { backgroundColor: freeNow ? colors.green : colors.red }]} />
          <View style={st.gate}><Text style={st.gateText}>CỔNG RA VÀO</Text></View>
          <View style={[st.gateLight, { backgroundColor: s.door === 'OPEN' ? colors.green : '#5A626E' }]} />
        </View>
      </View>

      {/* Chú thích */}
      <View style={st.legend}>
        {['free', 'taken', 'reserved', 'mine', 'selected'].map((k) => (
          <View key={k} style={st.legendItem}>
            <View style={[st.legendBox, { backgroundColor: STATE[k].bg, borderColor: STATE[k].line }, k === 'reserved' && st.striped]} />
            <Text style={st.legendText}>{STATE[k].label}</Text>
          </View>
        ))}
      </View>
    </Card>
  );

  // ---------- Xác nhận (như vé xem phim) ----------
  const ticket = (
    <Card title="3 · Xác nhận giữ chỗ">
      <View style={st.ticket}>
        <View style={st.ticketLeft}>
          <Text style={[st.ticketLabel, { color: colors.onDarkMuted }]}>CHỖ</Text>
          <Text style={st.ticketSlot}>{sel || '—'}</Text>
        </View>
        <View style={st.ticketCut}>
          <View style={[st.notch, { top: -10 }]} />
          <View style={st.cutLine} />
          <View style={[st.notch, { bottom: -10 }]} />
        </View>
        <View style={{ flex: 1, padding: 14 }}>
          <Text style={st.ticketLabel}>THỜI GIAN</Text>
          <Text style={st.ticketTime}>{describeAt(start)} → {endText(start, end)}</Text>
          <Text style={[st.ticketLabel, { marginTop: 8 }]}>BIỂN SỐ</Text>
          <TextInput value={plate} onChangeText={(v) => setPlate(v.toUpperCase())} placeholder="VD: 59A-123.45" placeholderTextColor={colors.faint}
            autoCapitalize="characters" maxLength={15} style={st.plate} />
        </View>
      </View>
      {msg ? <Text style={{ color: msg.ok ? colors.green : colors.red, marginBottom: 10 }}>{msg.text}</Text> : null}
      <Button title={sel ? (needDeposit ? `Đặt cọc để giữ chỗ ${sel}` : `Giữ chỗ ${sel}`) : 'Chọn một ô trên sơ đồ'} variant="primary" onPress={book} loading={busy} disabled={!selOk} />
    </Card>
  );

  return (
    <View>
      {wide ? (
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
          <View style={{ width: 380 }}>{timePanel}</View>
          <View style={{ flex: 1 }}>{mapPanel}{ticket}</View>
        </View>
      ) : (
        <View>{timePanel}{mapPanel}{ticket}</View>
      )}

      <Card title="Lịch giữ chỗ sắp tới" right={<Tag text={list.length + ' LƯỢT'} on={list.length > 0} />}>
        {!loaded ? <Hint>Đang tải...</Hint> : list.length === 0 ? <Hint>Chưa có lượt giữ chỗ nào.</Hint> : null}
        {list.map((r) => (
          <View key={r.id} style={[st.item, r.mine && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}>
           <View style={st.itemTop}>
            <View style={st.slotBadge}><Text style={st.slotBadgeText}>{r.slot || 'P1'}</Text></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <Text style={st.itemTime}>{describeAt(r.startAt)} → {endText(r.startAt, r.endAt)}</Text>
                {r.status === 'pending' ? <Tag text="CHỜ CỌC" danger /> : r.ongoing ? <Tag text="ĐANG GIỮ" /> : null}
                {r.status === 'active' && r.deposit ? <Tag text={'ĐÃ CỌC ' + vnd(r.deposit.paid)} /> : null}
              </View>
              <Text style={st.itemWho}>{r.mine ? 'Bạn' : r.who}{r.plate ? ' · biển ' + r.plate : ''}{!r.ongoing ? ' · ' + describeLeft(r.startAt) : ''}</Text>
            </View>
            {r.mine || device.user?.role === 'admin' ? (
              <Pressable onPress={() => cancel(r)} style={st.cancel}><Text style={{ color: colors.red, fontWeight: '700', fontSize: 12.5 }}>Huỷ</Text></Pressable>
            ) : null}
           </View>
            {r.status === 'pending' && r.deposit && (r.mine || admin) ? <DepositBox r={r} pay={pay} admin={admin} onConfirm={() => confirmDeposit(r)} /> : null}
            {r.status === 'active' && (r.mine || admin) ? <Text style={st.holdText}>Giữ chỗ tới {describeAt(r.holdUntil)} — quá giờ chưa tới sẽ mất chỗ{r.deposit ? ' và mất cọc' : ''}</Text> : null}
            {r.mine && r.status === 'active' && !r.deposit && admin && rules && !rules.depositOn
              && (new Date(r.endAt) - new Date(r.startAt)) / 3600000 > (rules.depositOverHours || 5)
              ? <Text style={st.freeNote}>Tài khoản quản trị được miễn cọc (đang bật "Thẻ quản trị viên không tính phí" trong Bảng giá). Người dùng thường đặt trên {rules.depositOverHours || 5} giờ phải cọc {rules.depositPercent || 30}%.</Text> : null}
            {r.mine && r.status === 'active' ? <LateBox r={r} device={device} onDone={load} /> : null}
          </View>
        ))}
      </Card>
      {admin ? <LateRequests device={device} onChange={load} /> : null}
      {/* Hoàn tiền cọc: người dùng nhập tài khoản nhận, admin quét QR chuyển trả */}
      {admin ? <><AdminDisputes device={device} /><AdminRefunds device={device} /></> : <MyRefunds device={device} />}
    </View>
  );
}

// Người đặt: báo bận / đến trễ (lý do + ảnh minh chứng) -> email + thông báo cho admin
const LATE_STATUS = { pending: ['CHỜ DUYỆT', colors.orange], approved: ['ĐÃ GIA HẠN', colors.green], rejected: ['KHÔNG DUYỆT', colors.red] };
function LateBox({ r, device, onDone }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [img, setImg] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const late = r.late;
  if (late && late.status === 'pending') {
    return <Text style={[st.lateTag, { color: colors.orange }]}>Đã báo bận — chờ quản trị viên duyệt gia hạn</Text>;
  }
  const send = async () => {
    setMsg(null);
    if (reason.trim().length < 10) return setMsg({ ok: false, text: 'Ghi rõ lý do (ít nhất 10 ký tự)' });
    setBusy(true);
    try {
      await device.api(`/reservations/${r.id}/late`, { method: 'POST', body: { reason: reason.trim(), image: img || undefined } });
      setOpen(false); setReason(''); setImg(null); onDone?.();
    } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  const attach = async (source) => { try { const d = await pickPhoto(1000, source); if (d) setImg(d); } catch (e) { setMsg({ ok: false, text: e.message }); } };
  return (
    <View style={{ marginTop: 6 }}>
      {late ? <Text style={[st.lateTag, { color: LATE_STATUS[late.status]?.[1] }]}>
        Báo bận lần trước: {LATE_STATUS[late.status]?.[0]}{late.minutes ? ` +${late.minutes} phút` : ''}{late.note ? ' · ' + late.note : ''}</Text> : null}
      {!open ? (
        <Pressable onPress={() => setOpen(true)} style={st.lateBtn}><Text style={st.lateBtnText}>Báo bận / đến trễ</Text></Pressable>
      ) : (
        <View style={st.lateForm}>
          <Text style={st.lateTitle}>Báo bận — xin gia hạn giữ chỗ</Text>
          <TextInput value={reason} onChangeText={setReason} multiline placeholder="Lý do chính đáng (kẹt xe, việc gấp, xe hỏng...)"
            placeholderTextColor={colors.faint} style={st.lateInput} maxLength={500} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Pressable onPress={() => attach('camera')} style={st.lateAttach}><Text style={st.lateAttachText}>{img ? 'Chụp lại' : 'Chụp ảnh minh chứng'}</Text></Pressable>
            <Pressable onPress={() => attach('library')} style={st.lateAttach}><Text style={st.lateAttachText}>{img ? 'Chọn ảnh khác' : 'Chọn từ thư viện'}</Text></Pressable>
            {img ? <Image source={{ uri: img }} style={{ width: 54, height: 54, borderRadius: 8 }} /> : null}
            {img ? <Pressable onPress={() => setImg(null)}><Text style={{ color: colors.red, fontWeight: '700', fontSize: 12.5 }}>Bỏ ảnh</Text></Pressable> : null}
          </View>
          {msg ? <Text style={{ color: msg.ok ? colors.green : colors.red, marginTop: 6 }}>{msg.text}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Pressable onPress={send} disabled={busy} style={[st.lateSend, busy && { opacity: 0.6 }]}><Text style={{ color: '#fff', fontWeight: '800' }}>{busy ? 'Đang gửi…' : 'Gửi cho quản trị viên'}</Text></Pressable>
            <Pressable onPress={() => setOpen(false)} style={st.lateCancel}><Text style={{ color: colors.muted, fontWeight: '700' }}>Huỷ</Text></Pressable>
          </View>
          <Text style={st.lateHint}>Quản trị viên nhận email kèm ảnh và quyết định gia hạn bao lâu.</Text>
        </View>
      )}
    </View>
  );
}

// Ảnh minh chứng báo bận: danh sách chỉ gửi đường dẫn, tải ảnh 1 lần
function LateImage({ api, src, size }) {
  const uri = useRemoteImage(api, src);
  const box = { width: size, height: size, borderRadius: 10 };
  return uri ? <Image source={{ uri }} style={box} resizeMode="cover" /> : <View style={[st.noImg, box]} />;
}

// Admin: duyệt báo bận -> gia hạn giữ chỗ
export function LateRequests({ device, onChange }) {
  const [list, setList] = useState([]);
  const [msg, setMsg] = useState(null);
  const [zoom, setZoom] = useState(null);
  const load = useCallback(() => { device.api('/reservations/late-requests').then((r) => setList(r.data || [])).catch(() => {}); }, [device.api]);
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, [load]);
  const decide = async (l, approve, minutes) => {
    setMsg(null);
    try {
      await device.api(`/reservations/late-requests/${l.id}/decide`, { method: 'POST', body: { approve, minutes } });
      setMsg({ ok: true, text: approve ? `Đã gia hạn ${minutes} phút cho ${l.fullName || l.username}` : 'Đã từ chối' });
      load(); onChange?.();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  const pending = list.filter((l) => l.status === 'pending');
  return (
    <Card title="Yêu cầu báo bận (quản trị)" right={<Tag text={pending.length + ' CHỜ DUYỆT'} on={!pending.length} danger={pending.length > 0} />}>
      {msg ? <Text style={{ color: msg.ok ? colors.green : colors.red, marginBottom: 8 }}>{msg.text}</Text> : null}
      {!list.length ? <Hint>Chưa có yêu cầu nào.</Hint> : list.map((l) => (
        <View key={l.id} style={st.reqRow}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {l.image ? (
              <Pressable onPress={() => setZoom(zoom === l.id ? null : l.id)}>
                <LateImage api={device.api} src={l.image} size={zoom === l.id ? 220 : 64} />
              </Pressable>
            ) : <View style={st.noImg}><Text style={{ color: colors.faint, fontSize: 11 }}>Không ảnh</Text></View>}
            <View style={{ flex: 1 }}>
              <Text style={st.reqWho}>{l.fullName || l.username} · chỗ {l.slot} · {describeAt(l.startAt)}</Text>
              <Text style={st.reqReason}>{l.reason}</Text>
              <Text style={[st.lateTag, { color: LATE_STATUS[l.status]?.[1] }]}>{LATE_STATUS[l.status]?.[0]}{l.minutes ? ` +${l.minutes} phút` : ''}</Text>
            </View>
          </View>
          {l.status === 'pending' ? (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              {[30, 60, 120].map((m) => (
                <Pressable key={m} onPress={() => decide(l, true, m)} style={st.approve}><Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>Duyệt +{m} phút</Text></Pressable>
              ))}
              <Pressable onPress={() => decide(l, false)} style={st.reject}><Text style={{ color: colors.red, fontWeight: '800', fontSize: 13 }}>Từ chối</Text></Pressable>
            </View>
          ) : null}
        </View>
      ))}
    </Card>
  );
}

// Khung đặt cọc: QR có sẵn số tiền + nội dung, đếm ngược hạn chuyển
function DepositBox({ r, pay, admin, onConfirm }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, new Date(r.deposit.dueAt).getTime() - now);
  const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
  const remain = r.deposit.amount - r.deposit.paid;
  const content = r.deposit.content || r.deposit.code;
  if (admin && !r.mine) {
    return (
      <View style={st.depMini}>
        <View style={{ flex: 1 }}>
          <Text style={st.depMiniTitle}>Chờ {r.who} chuyển cọc {vnd(remain)}</Text>
          <Text style={st.depMiniSub}>Nội dung {content} · {left > 0 ? `còn ${mm}:${String(ss).padStart(2, '0')}` : 'đã quá hạn'}{pay?.autoConfirm ? ' · ngân hàng báo có sẽ tự xác nhận' : ''}</Text>
        </View>
        <Pressable onPress={onConfirm} style={st.depBtn}><Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 }}>Đã nhận cọc</Text></Pressable>
      </View>
    );
  }
  return (
    <TransferBox qr={r.deposit.qr} amount={remain} kicker="CẦN ĐẶT CỌC"
      bank={pay?.bankLabel} accountNo={pay?.accountNo} accountName={pay?.accountName} content={content}
      extra={(
        <Text style={[st.depLine, { color: left < 5 * 60000 ? colors.red : colors.orange, fontWeight: '800' }]}>
          {left > 0 ? `Còn ${mm}:${String(ss).padStart(2, '0')} để đặt cọc` : 'Đã quá hạn — lượt đặt sẽ bị huỷ'}
        </Text>
      )}
      steps={[
        'Mở app ngân hàng hoặc MoMo → chọn Quét QR. Đang dùng chính điện thoại này: chụp màn hình rồi chọn ảnh QR trong app ngân hàng.',
        `Kiểm tra đúng người thụ hưởng ${pay?.accountName || ''}, số tiền ${vnd(remain)}; giữ nguyên nội dung ${content}.`,
        pay?.autoConfirm ? 'Chuyển xong, ngân hàng báo về là hệ thống tự xác nhận — lượt chuyển sang "ĐANG GIỮ", chỗ được giữ cho bạn.' : 'Chuyển xong, quản trị viên xác nhận là chỗ được giữ cho bạn.',
        'Tiền cọc được trừ vào phí gửi xe khi xe tới. Huỷ trước giờ bắt đầu từ 2 giờ được hoàn cọc.',
      ]}>
      {admin ? (
        <Pressable onPress={onConfirm} style={st.depBtn}><Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>Xác nhận đã nhận cọc</Text></Pressable>
      ) : null}
    </TransferBox>
  );
}

// Một ô đỗ: viền theo trạng thái, có xe thì vẽ ô tô nhìn từ trên xuống; ô đang chọn nảy lên và sáng nhịp
function Bay({ name, cell, selected, carNow, since, onPress }) {
  const k = selected ? 'selected' : cell.key;
  const S = STATE[k];
  const pop = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!selected) { glow.stopAnimation(); glow.setValue(0); return undefined; }
    Animated.sequence([
      Animated.timing(pop, { toValue: 1.06, duration: 120, useNativeDriver: NATIVE }),
      Animated.spring(pop, { toValue: 1, speed: 20, bounciness: 10, useNativeDriver: NATIVE }),
    ]).start();
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
      Animated.timing(glow, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [selected, pop, glow]);

  const selectable = cell.key === 'free';
  const showCar = carNow || k === 'taken';
  const mins = carNow && since > 0 ? Math.max(0, Math.floor((Date.now() / 1000 - since) / 60)) : null;
  const carColor = k === 'selected' ? '#FFFFFF' : k === 'taken' || k === 'free' ? colors.red : S.fg;
  return (
    <Pressable onPress={onPress} disabled={!selectable && !selected}
      style={({ hovered }) => [{ flex: 1 }, hovered && (selectable || selected) && { transform: [{ translateY: -4 }] }]}>
      <Animated.View style={[st.bay, { borderColor: S.line, backgroundColor: S.bg, transform: [{ scale: pop }] }, k === 'reserved' && st.striped]}>
        {selected ? <Animated.View pointerEvents="none" style={[st.bayGlow, { opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.18] }) }]} /> : null}
        <Text style={[st.bayName, { color: '#F2F4F7' }]}>{name}</Text>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {showCar ? <TopCar color={carColor} /> : (
            <Text style={[st.bayIcon, { color: S.fg }]}>{k === 'selected' ? '✓' : k === 'free' ? 'P' : k === 'unknown' ? '?' : ''}</Text>
          )}
        </View>
        <Text style={[st.bayState, { color: S.fg }]} numberOfLines={1}>{showCar && k === 'free' ? 'Có xe · trống lúc đó' : S.label}</Text>
        <Text style={[st.baySub, { color: k === 'selected' ? 'rgba(255,255,255,0.85)' : colors.muted }]} numberOfLines={1}>
          {cell.r ? `${hhmm(cell.r.startAt)}–${hhmm(cell.r.endAt)}`
            : mins !== null ? `Đã đỗ ${mins < 60 ? mins + ' phút' : Math.floor(mins / 60) + ' giờ ' + (mins % 60) + ' phút'}`
              : selectable || selected ? 'Chạm để chọn' : ' '}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

// Ô tô nhìn từ trên xuống (vẽ bằng khối)
function TopCar({ color }) {
  return (
    <View style={{ width: 56, height: 96, alignItems: 'center', justifyContent: 'center' }}>
      {[{ top: 14, left: 0 }, { top: 14, right: 0 }, { bottom: 14, left: 0 }, { bottom: 14, right: 0 }].map((p, i) => (
        <View key={i} style={[{ position: 'absolute', width: 8, height: 18, borderRadius: 3, backgroundColor: '#1B1F26' }, p]} />
      ))}
      <View style={{ width: 46, height: 94, borderRadius: 14, backgroundColor: color, alignItems: 'center', paddingTop: 14 }}>
        <View style={{ width: 34, height: 18, borderTopLeftRadius: 10, borderTopRightRadius: 10, borderBottomLeftRadius: 4, borderBottomRightRadius: 4, backgroundColor: 'rgba(0,0,0,0.45)' }} />
        <View style={{ width: 34, height: 30, marginTop: 4, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.2)' }} />
        <View style={{ width: 30, height: 10, marginTop: 4, borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.4)' }} />
      </View>
    </View>
  );
}

const st = {
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surfaceAlt, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { color: colors.text, fontSize: 12.5, fontWeight: '600' },
  label: { color: colors.muted, fontSize: 12.5, fontWeight: '600', marginBottom: 6 },
  durFrame: { alignItems: 'center', backgroundColor: colors.sunken, borderRadius: 18, borderWidth: 1, borderColor: colors.line, marginBottom: 14, overflow: 'hidden' },
  durBand: { position: 'absolute', left: 8, right: 8, top: 88, height: 44, borderRadius: 12, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accentLine },
  window: { backgroundColor: colors.surfaceAlt, borderRadius: 16, padding: 14 },
  windowLabel: { color: colors.muted, fontSize: 12 },
  windowTime: { color: colors.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.3, marginTop: 2 },
  windowFree: { fontSize: 13, fontWeight: '700', marginTop: 6 },

  // Sơ đồ bãi (nền nhựa đường)
  lot: { backgroundColor: '#2A2F37', borderRadius: 20, padding: 16, paddingBottom: 14, overflow: 'hidden' },
  lotHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  lotTitle: { color: '#E9EDF2', fontSize: 12, fontWeight: '900', letterSpacing: 2.5 },
  lotSub: { color: '#9AA3AF', fontSize: 12 },
  bays: { flexDirection: 'row', alignItems: 'stretch', minHeight: 236, borderTopWidth: 4, borderTopColor: '#F2F2F2' },
  bayLine: { width: 4, backgroundColor: '#F2F2F2' },
  bay: { flex: 1, margin: 8, borderRadius: 14, borderWidth: 2, padding: 10, minHeight: 214, overflow: 'hidden' },
  bayGlow: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#FFFFFF' },
  bayName: { fontSize: 22, fontWeight: '900', letterSpacing: 1 },
  bayIcon: { fontSize: 46, fontWeight: '900', opacity: 0.9 },
  bayState: { fontSize: 13, fontWeight: '800', textAlign: 'center' },
  baySub: { fontSize: 11.5, textAlign: 'center', marginTop: 2 },
  striped: Platform.OS === 'web' ? { backgroundImage: 'repeating-linear-gradient(45deg, rgba(185,115,26,0.25) 0 8px, rgba(185,115,26,0.07) 8px 16px)' } : {},
  lane: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 18, paddingHorizontal: 6 },
  laneDash: { width: 22, height: 4, borderRadius: 2, backgroundColor: '#E9C46A' },
  gateRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  gate: { flex: 1, height: 26, borderRadius: 13, backgroundColor: '#1B1F26', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#454C57' },
  gateText: { color: '#D9BC7E', fontSize: 11.5, fontWeight: '900', letterSpacing: 3 },
  gateLight: { width: 12, height: 12, borderRadius: 6 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 14, justifyContent: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendBox: { width: 18, height: 18, borderRadius: 5, borderWidth: 2 },
  legendText: { color: colors.muted, fontSize: 12.5 },

  // Vé xác nhận
  ticket: { flexDirection: 'row', borderWidth: 1, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.surface, marginBottom: 14 },
  ticketLeft: { width: 100, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.dark, borderTopLeftRadius: 17, borderBottomLeftRadius: 17, paddingVertical: 14 },
  ticketLabel: { color: colors.muted, fontSize: 10.5, fontWeight: '800', letterSpacing: 1.5 },
  ticketSlot: { color: colors.goldLight, fontSize: 36, fontWeight: '900', marginTop: 2 },
  ticketCut: { width: 2, alignItems: 'center' },
  cutLine: { flex: 1, width: 0, borderLeftWidth: 2, borderStyle: 'dashed', borderColor: colors.line },
  notch: { position: 'absolute', width: 20, height: 20, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, left: -9 },
  ticketTime: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 2 },
  plate: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sunken, color: colors.text, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 16, fontWeight: '800', letterSpacing: 1.5, marginTop: 4 },

  // Danh sách
  item: { borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 12, marginBottom: 8 },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  freeNote: { color: colors.muted, fontSize: 12, marginTop: 8, lineHeight: 17 },
  slotBadge: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center' },
  slotBadgeText: { color: colors.goldLight, fontWeight: '900', fontSize: 13 },
  itemTime: { color: colors.text, fontSize: 14.5, fontWeight: '700' },
  itemWho: { color: colors.muted, fontSize: 12.5, marginTop: 3 },
  holdText: { color: colors.muted, fontSize: 12, marginTop: 8 },
  lateTag: { fontSize: 12, fontWeight: '800', marginTop: 4 },
  lateBtn: { alignSelf: 'flex-start', marginTop: 6, borderWidth: 1, borderColor: colors.accentLine, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.surface },
  lateBtnText: { color: colors.accent, fontWeight: '800', fontSize: 12.5 },
  lateForm: { marginTop: 8, padding: 12, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  lateTitle: { color: colors.text, fontWeight: '900', fontSize: 14, marginBottom: 8 },
  lateInput: { minHeight: 70, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sunken, borderRadius: 10, padding: 10, color: colors.text, fontSize: 14, textAlignVertical: 'top', marginBottom: 8 },
  lateAttach: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  lateAttachText: { color: colors.accent, fontWeight: '700', fontSize: 12.5 },
  lateSend: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  lateCancel: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  lateHint: { color: colors.faint, fontSize: 11.5, marginTop: 8 },
  reqRow: { borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 12, marginBottom: 10, backgroundColor: colors.sunken },
  reqWho: { color: colors.text, fontWeight: '800', fontSize: 13.5 },
  reqReason: { color: colors.text, fontSize: 13, marginTop: 4, lineHeight: 18 },
  noImg: { width: 64, height: 64, borderRadius: 10, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  approve: { backgroundColor: colors.green, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  reject: { backgroundColor: colors.redSoft, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  depNote: { backgroundColor: colors.orangeSoft, borderRadius: 12, padding: 12, marginTop: 10 },
  depNoteText: { color: colors.orange, fontWeight: '700', fontSize: 12.5, lineHeight: 18 },
  depBox: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  depQr: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 4, alignSelf: 'flex-start' },
  depMini: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  depMiniTitle: { color: colors.text, fontWeight: '800', fontSize: 13.5 },
  depMiniSub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  depKicker: { color: colors.red, fontSize: 11.5, fontWeight: '900', letterSpacing: 2 },
  depAmount: { color: colors.text, fontWeight: '900', fontSize: 28 },
  depLine: { color: colors.muted, fontSize: 12.5 },
  depBtn: { alignSelf: 'flex-start', backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginTop: 4 },
  cancel: { backgroundColor: colors.redSoft, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
};
