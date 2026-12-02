// =====================================================================
// ParkingScreen.js — Gửi xe & thanh toán
//   - Mở cổng bằng MÃ QR ở cổng (quên thẻ / thẻ bị khoá): quét bằng camera hoặc nhập 6 số
//   - Vé gửi xe: chỗ được chỉ định, đã đỗ đúng chỗ chưa, thời gian gửi, phí tính tới hiện tại
//   - Thanh toán: mã QR VietQR có sẵn số tiền + nội dung (app ngân hàng / MoMo quét là chuyển)
//   - Admin: xe đang trong bãi, xác nhận đã nhận tiền, cho ra / ghi nợ, bảng giá, tài khoản nhận tiền
// =====================================================================
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Button, Card, FadeIn, Hint, ShowMore, Toggle, isAdmin } from '../components/ui';
import { colors } from '../theme';

// Camera chỉ dùng trên điện thoại (web: quét bằng camera điện thoại mở link, hoặc nhập 6 số)
// Web: chỉ quét được khi trình duyệt có BarcodeDetector (Chrome Android...); iPhone Safari thì dùng Camera của máy quét link trên cổng
const WEB_SCAN = Platform.OS === 'web' && typeof window !== 'undefined' && 'BarcodeDetector' in window;
const Cam = Platform.OS !== 'web' || WEB_SCAN ? require('expo-camera') : null;

const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const hhmm = (d) => (d ? new Date(d).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '--:--');
const dayTime = (d) => (d ? new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '');
const dur = (min) => (min >= 60 ? `${Math.floor(min / 60)} giờ ${min % 60} phút` : `${min} phút`);
const codeFrom = (text) => {
  const m = String(text || '').match(/\/G\/(\d{6})/i) || String(text || '').match(/^\s*(\d{6})\s*$/);
  return m ? m[1] : null;
};
const copy = (t) => { try { if (Platform.OS === 'web') navigator.clipboard?.writeText(t); } catch { /* bỏ qua */ } };

export default function ParkingScreen({ device, gateCode, clearGate, scanTick }) {
  const [me, setMe] = useState(null);
  const [err, setErr] = useState('');
  const admin = isAdmin(device);

  const load = useCallback(() => {
    if (!device.api) return;
    device.api('/parking/me').then((r) => { setMe(r); setErr(''); }).catch((e) => setErr(e.message));
  }, [device.api]);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  if (!device.api) return <Card title="Gửi xe & thanh toán"><Hint>Cần đăng nhập chế độ Cloud.</Hint></Card>;

  return (
    <View style={{ maxWidth: 980, width: '100%', alignSelf: 'center' }}>
      <GateCard device={device} onDone={load} initialCode={gateCode} clearInitial={clearGate} scanTick={scanTick} />
      {err ? <Hint style={{ color: colors.red }}>{err}</Hint> : null}
      {me ? (
        me.active.length ? me.active.map((s) => <Ticket key={s.id} s={s} payment={me.payment} pricing={me.pricing} device={device} onChange={load} />)
          : <NoTicket pricing={me.pricing} />
      ) : <Card><Hint>Đang tải...</Hint></Card>}
      {me ? <FeeRules p={me.pricing} /> : null}
      {me && me.history.length ? <History list={me.history} /> : null}
      <MyPayments device={device} />
      {admin ? <AdminSessions device={device} /> : null}
      {admin ? <AdminPayments device={device} /> : null}
      {admin ? <PricingEditor device={device} onSaved={load} /> : null}
      {admin ? <PaymentConfig device={device} /> : null}
    </View>
  );
}

// ---------------------------------------------------------------------
// Mở cổng bằng mã QR / 6 số trên màn hình cổng
// ---------------------------------------------------------------------
function GateCard({ device, onDone, initialCode, clearInitial, scanTick }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [scan, setScan] = useState(false);
  const usedInitial = useRef(false);

  const submit = useCallback(async (c) => {
    const v = String(c || '').replace(/\D/g, '');
    if (v.length !== 6) return setRes({ ok: false, title: 'Nhập đủ 6 số trên màn hình cổng' });
    setBusy(true); setRes(null);
    try {
      const r = await device.api('/parking/gate', { method: 'POST', body: { code: v } });
      const s = r.session;
      let title, body;
      const m = r.minutes;
      if (r.act === 'open' && r.kind === 'in') {
        title = `Cổng đã mở — bạn có ${m || 2} phút để đỗ vào ${r.slot}`;
        body = 'Bắt đầu tính giờ. Xe sau phải đợi bạn vào chỗ; hệ thống sẽ báo khi xe đỗ đúng chỗ.';
      } else if (r.act === 'open') {
        title = `Cổng đã mở — bạn có ${m || 3} phút để đưa xe ra`;
        body = (s ? `Đã gửi ${dur(s.minutes)} · ${s.free ? 'miễn phí' : 'đã thanh toán ' + vnd(s.paid)}. ` : '')
          + 'Quá giờ mà xe vẫn trong chỗ thì lượt gửi được mở lại và tính phí tiếp.';
      } else if (s && s.due > 0) {
        title = `Cần thanh toán ${vnd(s.due)} để ra`;
        body = 'Mã QR thanh toán đang hiện trên màn hình cổng và ở bên dưới — quét bằng app ngân hàng, chuyển xong cổng tự mở.';
      }
      else { title = 'Chưa mở được cổng'; body = `${r.l1}${r.l2 ? ' · ' + r.l2 : ''}`; }
      setRes({ ok: r.act === 'open', title, body });
      setCode('');
      onDone?.();
    } catch (e) {
      setRes({ ok: false, title: e.message });
    } finally { setBusy(false); }
  }, [device, onDone]);

  // Bấm "Quét QR" ở thanh dưới -> mở máy quét ngay (trình duyệt không quét được thì nhắc cách khác)
  const lastTick = useRef(scanTick || 0);
  useEffect(() => {
    if (!scanTick || scanTick === lastTick.current) return;
    lastTick.current = scanTick;
    if (Cam) setScan(true);
    else setRes({ ok: true, title: 'Quét mã QR trên cổng bằng Camera của điện thoại', body: 'Link trong mã sẽ tự mở app và gửi mã. Hoặc nhập 6 số dưới mã QR vào ô bên trên.' });
  }, [scanTick]);

  // Mở app bằng link trong mã QR (camera điện thoại) -> tự gửi mã
  useEffect(() => {
    if (initialCode && !usedInitial.current) { usedInitial.current = true; submit(initialCode); clearInitial?.(); }
  }, [initialCode, submit, clearInitial]);

  return (
    <FadeIn style={st.gate}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={st.gateIcon}><QrGlyph /></View>
        <View style={{ flex: 1 }}>
          <Text style={st.gateTitle}>Ra / vào bằng mã QR</Text>
          <Text style={st.gateSub}>Quên thẻ? Quét mã QR trên màn hình cổng, hoặc nhập 6 số bên dưới mã.</Text>
        </View>
      </View>
      {Cam ? (
        <Pressable onPress={() => setScan(true)} style={({ pressed }) => [st.scanBtn, st.scanWide, pressed && { opacity: 0.85 }]}>
          <QrGlyphSmall />
          <Text style={st.scanText}>Quét mã QR</Text>
        </Pressable>
      ) : null}
      <View style={st.gateRow}>
        <TextInput value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))} placeholder="Nhập 6 số trên cổng"
          placeholderTextColor="rgba(255,255,255,0.45)" keyboardType="number-pad" maxLength={6} onSubmitEditing={() => submit(code)}
          style={[st.codeInput, !code && { letterSpacing: 0, fontSize: 15, fontWeight: '600' }]} />
        <Pressable onPress={() => submit(code)} disabled={busy} style={({ hovered }) => [st.openBtn, (busy || hovered) && { opacity: 0.85 }]}>
          <Text style={st.openText}>{busy ? 'Đang mở…' : 'Mở cổng'}</Text>
        </Pressable>
      </View>
      {res ? (
        <View style={[st.result, { backgroundColor: res.ok ? 'rgba(43,213,118,0.16)' : 'rgba(255,99,99,0.16)', borderColor: res.ok ? 'rgba(43,213,118,0.5)' : 'rgba(255,99,99,0.5)' }]}>
          <Text style={[st.resultTitle, { color: res.ok ? '#7CF0B0' : '#FFB4B4' }]}>{res.title}</Text>
          {res.body ? <Text style={st.resultBody}>{res.body}</Text> : null}
        </View>
      ) : null}
      {scan && Cam ? <Scanner onClose={() => setScan(false)} onCode={(c) => { setScan(false); submit(c); }} /> : null}
    </FadeIn>
  );
}

function Scanner({ onClose, onCode }) {
  const [perm, ask] = Cam.useCameraPermissions();
  const done = useRef(false);
  useEffect(() => { if (perm && !perm.granted && perm.canAskAgain) ask(); }, [perm, ask]);
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        {perm?.granted ? (
          <Cam.CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => { const c = codeFrom(data); if (c && !done.current) { done.current = true; onCode(c); } }} />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <Text style={{ color: '#fff', fontSize: 16, textAlign: 'center' }}>Cần quyền camera để quét mã QR ở cổng.</Text>
            <Pressable onPress={ask} style={[st.scanBtn, { marginTop: 16 }]}><Text style={st.scanText}>Cho phép camera</Text></Pressable>
          </View>
        )}
        <View style={st.scanFrame} pointerEvents="none" />
        <Text style={st.scanHint} pointerEvents="none">Đưa mã QR trên màn hình cổng vào khung</Text>
        <Pressable onPress={onClose} style={st.scanClose}><Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>Đóng</Text></Pressable>
      </View>
    </Modal>
  );
}

// Khung ngắm nhỏ trong nút "Quét mã QR"
function QrGlyphSmall() {
  const c = (pos) => <View style={{ position: 'absolute', width: 6, height: 6, borderColor: '#1A1408', ...pos }} />;
  return (
    <View style={{ width: 18, height: 18 }}>
      {c({ top: 0, left: 0, borderTopWidth: 2, borderLeftWidth: 2 })}{c({ top: 0, right: 0, borderTopWidth: 2, borderRightWidth: 2 })}
      {c({ bottom: 0, left: 0, borderBottomWidth: 2, borderLeftWidth: 2 })}{c({ bottom: 0, right: 0, borderBottomWidth: 2, borderRightWidth: 2 })}
      <View style={{ position: 'absolute', left: 3, right: 3, top: 8, height: 2, backgroundColor: '#1A1408' }} />
    </View>
  );
}

function QrGlyph() {
  const sq = (x, y) => <View key={x + '-' + y} style={{ position: 'absolute', left: x, top: y, width: 9, height: 9, borderWidth: 2.5, borderColor: colors.goldLight, borderRadius: 2 }} />;
  return (
    <View style={{ width: 26, height: 26 }}>
      {sq(0, 0)}{sq(17, 0)}{sq(0, 17)}
      <View style={{ position: 'absolute', left: 18, top: 18, width: 4, height: 4, backgroundColor: colors.goldLight }} />
      <View style={{ position: 'absolute', left: 23, top: 22, width: 3, height: 4, backgroundColor: colors.goldLight }} />
    </View>
  );
}

// ---------------------------------------------------------------------
// Vé gửi xe + thanh toán
// ---------------------------------------------------------------------
const SLOT_STATUS = {
  pending: { color: colors.orange, bg: colors.orangeSoft, text: (s) => `Chưa đỗ — mời vào chỗ ${s.slot}` },
  ok: { color: colors.green, bg: colors.greenSoft, text: (s) => `Đã đỗ đúng chỗ ${s.slot}` },
  wrong: { color: colors.red, bg: colors.redSoft, text: (s, p) => {
    const left = s.wrongSince && p ? Math.max(0, Math.ceil((new Date(s.wrongSince).getTime() + (p.wrongGraceMinutes || 5) * 60000 - Date.now()) / 60000)) : null;
    const fine = s.penalty > 0 ? ` · đã bị phạt ${vnd(s.penalty)}` : left !== null && p?.wrongPenalty ? ` · còn ${left} phút trước khi phạt ${vnd(p.wrongPenalty)}` : '';
    return `Sai chỗ! Xe đang ở ${s.parkedSlot || '?'} (chỗ người khác đã đặt) — chuyển sang ${s.slot}${fine}`;
  } },
};

function Ticket({ s, payment, pricing, device, onChange }) {
  const narrow = useWindowDimensions().width < 760; // QR xuống dòng nằm trên phần thông tin
  const [now, setNow] = useState(Date.now());
  const [claimMsg, setClaimMsg] = useState('');
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const debt = s.status === 'debt';
  const live = Math.max(s.minutes, Math.ceil(((s.vacatedAt ? new Date(s.vacatedAt).getTime() : now) - new Date(s.enteredAt).getTime()) / 60000));
  const ss = SLOT_STATUS[s.slotStatus] || SLOT_STATUS.pending;
  const paidOk = !debt && s.due === 0 && s.paidAt && !s.free;
  const graceEnd = s.paidAt ? new Date(new Date(s.paidAt).getTime() + (pricing?.graceMinutes || 15) * 60000) : null;

  const claim = async () => {
    try { await device.api('/parking/me/claim', { method: 'POST' }); setClaimMsg('Đã báo quản trị viên — chờ xác nhận.'); onChange?.(); }
    catch (e) { setClaimMsg(e.message); }
  };

  return (
    <FadeIn style={st.ticket}>
      {/* Phần đầu vé */}
      <View style={st.tHead}>
        <View style={{ flex: 1 }}>
          <Text style={st.kicker}>{debt ? 'LƯỢT GỬI CÒN NỢ' : s.guest ? 'VÉ GỬI XE CỦA KHÁCH' : 'VÉ GỬI XE'}</Text>
          <Text style={st.tCode}>Mã {s.code}</Text>
        </View>
        <View style={st.slotBox}>
          <Text style={st.slotLabel}>CHỖ</Text>
          <Text style={st.slotBig}>{s.slot || '—'}</Text>
        </View>
      </View>
      {s.guest ? <Text style={st.guestNote}>Bạn mở cổng từ app cho khách — phí tính vào tài khoản của bạn. Khi khách ra, bấm mở cổng lại trong app (thanh toán trước nếu có phí).</Text> : null}
      {s.note && /chưa rời/.test(s.note) ? <Text style={[st.guestNote, { color: colors.red }]}>Đã quẹt ra nhưng xe chưa rời bãi nên lượt gửi được mở lại — phí tính từ giờ vào ban đầu.</Text> : null}
      {!debt ? (
        <View style={[st.statusBar, { backgroundColor: ss.bg }]}>
          <View style={[st.dot, { backgroundColor: ss.color }]} />
          <Text style={[st.statusText, { color: ss.color }]}>{ss.text(s, pricing)}</Text>
        </View>
      ) : null}

      <View style={st.cut}><View style={st.cutHoleL} /><View style={st.cutLine} /><View style={st.cutHoleR} /></View>

      <View style={st.grid}>
        <Info label="Giờ vào" value={dayTime(s.enteredAt)} />
        <Info label="Đã gửi" value={dur(live)} />
        <Info label="Phí tới hiện tại" value={s.free ? 'Miễn phí' : vnd(Math.max(s.fee, s.paid))} />
        <Info label="Đã trả" value={vnd(s.paid)} />
        {s.penalty > 0 ? <Info label="Phạt đỗ sai chỗ" value={'+' + vnd(s.penalty)} /> : null}
      </View>

      {s.due > 0 ? (
        <View style={[st.payBox, narrow && { justifyContent: 'center' }]}>
          <View style={[st.qrWrap, narrow && { alignSelf: 'center' }]}>
            <QRCode value={s.qr} size={196} backgroundColor="#FFFFFF" color="#0E1A2E" quietZone={10} />
          </View>
          <View style={{ flex: 1, minWidth: 220, gap: 8 }}>
            {/* điện thoại (QR nằm trên): chữ "Cần thanh toán" + số tiền canh giữa, phần còn lại giữ nguyên */}
            <Text style={[st.payKicker, narrow && { textAlign: 'center' }]}>CẦN THANH TOÁN</Text>
            <Text style={[st.payAmount, narrow && { textAlign: 'center' }]}>{vnd(s.due)}</Text>
            <PayRow label="Nội dung CK" value={s.content || s.code} strong onCopy={() => copy(s.content || s.code)} />
            <PayRow label="Nhận tiền" value={`${payment.bankLabel} · ${payment.accountName}`} />
            <PayRow label="Số TK" value={payment.accountNo} onCopy={() => copy(payment.accountNo)} />
            <Text style={st.steps}>
              1. Mở app ngân hàng hoặc MoMo → Quét QR (đang dùng điện thoại này: chụp màn hình rồi chọn ảnh QR).{'\n'}
              2. Giữ nguyên số tiền và nội dung <Text style={{ fontWeight: '900', color: colors.text }}>{s.content || s.code}</Text>.{'\n'}
              3. {payment.autoConfirm ? 'Ngân hàng báo về là hệ thống tự xác nhận — nếu bạn đang ở cổng, cổng tự mở.' : 'Bấm "Tôi đã chuyển khoản" — quản trị viên xác nhận là cổng mở.'}
            </Text>
            {s.claimedAt || claimMsg ? <Text style={[st.claimed]}>{claimMsg || `Đã báo chuyển khoản lúc ${hhmm(s.claimedAt)} — chờ xác nhận`}</Text>
              : <Button title="Tôi đã chuyển khoản" variant="primary" onPress={claim} />}
          </View>
        </View>
      ) : paidOk ? (
        <View style={[st.note, { backgroundColor: colors.greenSoft }]}>
          <Text style={[st.noteText, { color: colors.green }]}>Đã thanh toán {vnd(s.paid)} — quẹt thẻ hoặc quét QR ở cổng để ra trước {hhmm(graceEnd)}.</Text>
        </View>
      ) : (
        <View style={[st.note, { backgroundColor: colors.accentSoft }]}>
          <Text style={[st.noteText, { color: colors.accent }]}>{s.free ? 'Tài khoản quản trị: không tính phí.' : `Miễn phí ${pricing?.freeMinutes ?? 10} phút đầu — ra lúc nào quẹt thẻ / quét QR ở cổng.`}</Text>
        </View>
      )}
      {s.exitRequestedAt && s.due > 0 ? <Text style={st.waiting}>Bạn đã quét ở cổng lúc {hhmm(s.exitRequestedAt)} — thanh toán xong trong 10 phút cổng sẽ tự mở.</Text> : null}
    </FadeIn>
  );
}

function Info({ label, value }) {
  return (
    <View style={st.info}>
      <Text style={st.infoLabel}>{label}</Text>
      <Text style={st.infoValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}
function PayRow({ label, value, strong, onCopy }) {
  return (
    <View style={st.payRow}>
      <Text style={st.payLabel}>{label}</Text>
      <Text style={[st.payValue, strong && { color: colors.accent, fontWeight: '900', letterSpacing: 1 }]} selectable numberOfLines={1}>{value}</Text>
      {onCopy && Platform.OS === 'web' ? <Pressable onPress={onCopy} hitSlop={6}><Text style={st.copy}>Sao chép</Text></Pressable> : null}
    </View>
  );
}

// Bảng giá & quy định (luôn hiện cho người dùng biết các loại phí)
function FeeRules({ p }) {
  if (!p) return null;
  const rows = p.enabled ? [
    ['Phí gửi xe', `${p.freeMinutes} phút đầu miễn phí · giờ đầu ${vnd(p.firstPrice)} · mỗi giờ sau ${vnd(p.nextPrice)}${p.dailyCap ? ` · tối đa ${vnd(p.dailyCap)}/ngày` : ''}`],
    ['Thời gian ra / vào', `Cổng mở cho xe vào: có ${p.entryMinutes || 2} phút để đỗ vào chỗ · cổng mở cho xe ra: có ${p.exitCheckMinutes || 3} phút để đưa xe ra`],
    ['Ra cổng sau khi trả', `Trả xong có ${p.graceMinutes} phút để ra; quá giờ tính thêm phần chênh`],
    ['Quẹt ra chưa trả', 'Màn hình cổng hiện mã QR thanh toán — quét bằng app ngân hàng, chuyển xong cổng tự mở'],
    ['Đỗ sai chỗ', `Còi + app nhắc ngay, nhắc lại sau ${Math.ceil(p.wrongGraceMinutes / 2)} phút; quá ${p.wrongGraceMinutes} phút chưa chuyển phạt ${vnd(p.wrongPenalty)}`],
    ['Quẹt ra mà để xe lại', `Sau ${p.exitCheckMinutes || 3} phút ô đỗ vẫn có xe -> lượt gửi mở lại, tính phí từ giờ vào ban đầu`],
    ['Mở cổng cho khách', 'Xin mở cổng từ app (admin duyệt) tạo lượt gửi của khách, phí tính vào tài khoản người xin; khách ra cần thanh toán trước'],
    [`Giữ chỗ trên ${p.depositOverHours ?? 5} giờ`, `Đặt cọc ${p.depositPercent ?? 30}% phí ước tính trong ${p.depositMinutes ?? 30} phút; cọc trừ vào phí khi xe tới`],
    ['Chưa trả phí', 'Cổng không mở; ra bằng cách khác sẽ bị ghi nợ và chặn lần vào sau'],
  ] : [['Phí gửi xe', 'Bãi xe đang miễn phí']];
  return (
    <Card title="Bảng giá & quy định" collapsible defaultOpen={false}>
      {rows.map(([a, b], i) => (
        <View key={a} style={[st.ruleRow, i === 0 && { borderTopWidth: 0 }]}>
          <Text style={st.ruleA}>{a}</Text>
          <Text style={st.ruleB}>{b}</Text>
        </View>
      ))}
    </Card>
  );
}

function NoTicket({ pricing }) {
  return (
    <Card title="Bạn chưa gửi xe" collapsible>
      <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 21, marginBottom: 12 }}>
        Quẹt thẻ hoặc quét mã QR ở cổng để vào bãi — hệ thống tự chỉ định chỗ đỗ (ưu tiên chỗ bạn đã đặt) và bắt đầu tính giờ.
        Khi ra, quẹt lại thẻ / quét QR: thanh toán xong cổng mới mở.
      </Text>
      {pricing ? <PriceTable p={pricing} /> : null}
    </Card>
  );
}

function PriceTable({ p }) {
  if (!p.enabled) return <Text style={{ color: colors.green, fontWeight: '800' }}>Hiện bãi xe đang miễn phí.</Text>;
  const rows = [
    [`${p.freeMinutes} phút đầu`, 'Miễn phí'],
    ['Giờ đầu tiên', vnd(p.firstPrice)],
    ['Mỗi giờ tiếp theo', vnd(p.nextPrice)],
    ['Tối đa mỗi 24 giờ', p.dailyCap > 0 ? vnd(p.dailyCap) : 'Không giới hạn'],
  ];
  return (
    <View style={st.priceTable}>
      {rows.map(([a, b], i) => (
        <View key={a} style={[st.priceRow, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
          <Text style={st.priceA}>{a}</Text><Text style={st.priceB}>{b}</Text>
        </View>
      ))}
    </View>
  );
}

function History({ list }) {
  return (
    <Card title="Lượt gửi gần đây" collapsible defaultOpen={false}>
      {list.map((h) => (
        <View key={h.id} style={st.histRow}>
          <View style={{ flex: 1 }}>
            <Text style={st.histMain}>{dayTime(h.enteredAt)} → {hhmm(h.exitedAt)} · chỗ {h.slot || '—'}</Text>
            <Text style={st.histSub}>Mã {h.code}</Text>
          </View>
          <Text style={st.histFee}>{h.fee > 0 ? vnd(h.fee) : 'Miễn phí'}</Text>
        </View>
      ))}
    </Card>
  );
}

// ---------------------------------------------------------------------
// Lịch sử thanh toán (người dùng) & lịch sử nhận tiền (admin)
// ---------------------------------------------------------------------
const KIND = {
  parking: { label: 'Phí gửi xe', color: colors.accent, bg: colors.accentSoft },
  deposit: { label: 'Tiền cọc', color: colors.gold, bg: colors.goldSoft },
  unmatched: { label: 'Chưa khớp mã', color: colors.orange, bg: colors.orangeSoft },
};
const METHOD = { sepay: 'Tự động (ngân hàng)', admin: 'Admin xác nhận' };

function PayRowItem({ x, showWho }) {
  const k = KIND[x.kind] || KIND.parking;
  return (
    <View style={st.payItem}>
      <View style={[st.payIcon, { backgroundColor: k.bg }]}><Text style={[st.payIconText, { color: k.color }]}>{x.kind === 'deposit' ? 'C' : x.kind === 'unmatched' ? '?' : 'P'}</Text></View>
      <View style={{ flex: 1 }}>
        <Text style={st.payTitle} numberOfLines={1}>
          {showWho ? (x.who || (x.kind === 'unmatched' ? 'Không rõ người chuyển' : 'Khách')) + ' · ' : ''}{k.label}{x.code ? ' · ' + x.code : ''}{x.slot ? ' · ' + x.slot : ''}
        </Text>
        <Text style={st.paySub} numberOfLines={1}>{dayTime(x.createdAt)} · {METHOD[x.method] || x.method}</Text>
        {showWho && x.content ? <Text style={st.payContent} numberOfLines={1}>ND: {x.content}</Text> : null}
      </View>
      <Text style={[st.payAmt, { color: showWho ? colors.green : colors.text }]}>{showWho ? '+' : '-'}{vnd(x.amount)}</Text>
    </View>
  );
}

function MyPayments({ device }) {
  const [d, setD] = useState(null);
  useEffect(() => { device.api('/parking/payments/me').then(setD).catch(() => setD({ data: [], total: 0 })); }, [device.api]);
  if (!d) return null;
  return (
    <Card title="Lịch sử thanh toán của tôi" right={<Text style={st.today}>Đã trả: {vnd(d.total)}</Text>} collapsible defaultOpen={false}>
      {!d.data.length ? <Hint>Bạn chưa có khoản thanh toán nào.</Hint>
        : <ShowMore items={d.data} initial={5} render={(x) => <PayRowItem key={x.id} x={x} />} />}
    </Card>
  );
}

function AdminPayments({ device }) {
  const [d, setD] = useState(null);
  const [days, setDays] = useState(30);
  const load = useCallback(() => { device.api('/parking/payments?days=' + days).then(setD).catch(() => {}); }, [device.api, days]);
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, [load]);
  if (!d) return null;
  const s = d.summary || {};
  return (
    <Card title="Lịch sử nhận tiền (quản trị)" collapsible>
      <View style={st.sumRow}>
        <Sum label="Hôm nay" value={vnd(s.today)} />
        <Sum label="7 ngày" value={vnd(s.week)} />
        <Sum label="Tháng này" value={vnd(s.month)} />
      </View>
      {s.unmatched ? <Text style={st.unmatched}>{s.unmatched} khoản chuyển tới chưa khớp mã lượt gửi (30 ngày) — đối soát và hoàn tiền nếu cần.</Text> : null}
      <View style={st.daysRow}>
        {[7, 30, 90].map((n) => (
          <Pressable key={n} onPress={() => setDays(n)} style={[st.dayChip, days === n && st.dayChipOn]}>
            <Text style={[st.dayText, days === n && { color: '#FFFFFF' }]}>{n} ngày</Text>
          </Pressable>
        ))}
      </View>
      {!d.data.length ? <Hint>Chưa nhận khoản nào trong {d.days} ngày.</Hint>
        : <ShowMore key={days} items={d.data} initial={8} render={(x) => <PayRowItem key={x.id} x={x} showWho />} />}
    </Card>
  );
}
function Sum({ label, value }) {
  return (
    <View style={st.sum}>
      <Text style={st.sumLabel}>{label}</Text>
      <Text style={st.sumValue}>{value}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------
// ADMIN: xe trong bãi, xác nhận tiền, cho ra / ghi nợ
// ---------------------------------------------------------------------
function AdminSessions({ device }) {
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = useCallback(() => { device.api('/parking/sessions').then(setD).catch((e) => setMsg({ ok: false, text: e.message })); }, [device.api]);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);
  const act = async (path, body, okText) => {
    setMsg(null);
    try {
      const r = await device.api(path, { method: 'POST', body });
      setMsg({ ok: true, text: r.opened ? okText + ' — cổng đã mở' : okText });
      load();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  const live = d ? d.data.filter((s) => s.status !== 'closed') : [];
  const closed = d ? d.data.filter((s) => s.status === 'closed') : [];
  return (
    <Card title="Quản lý bãi xe (quản trị)" collapsible right={d ? <Text style={st.today}>Hôm nay: {vnd(d.today.total)} · {d.today.n} giao dịch</Text> : null}>
      {msg ? <Text style={{ color: msg.ok ? colors.green : colors.red, marginBottom: 10, fontWeight: '600' }}>{msg.text}</Text> : null}
      {!d ? <Hint>Đang tải...</Hint> : !live.length ? <Hint>Bãi đang trống, không có lượt nào cần xử lý.</Hint> : live.map((s) => {
        const ss = SLOT_STATUS[s.slotStatus] || SLOT_STATUS.pending;
        return (
          <View key={s.id} style={st.adRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <View style={st.adSlot}><Text style={st.adSlotText}>{s.slot || '—'}</Text></View>
              <View style={{ flex: 1, minWidth: 160 }}>
                <Text style={st.adWho}>{s.who || 'Khách'} <Text style={st.adCode}>· {s.code}</Text></Text>
                <Text style={st.adSub}>{s.status === 'debt' ? 'Đã ra · CÒN NỢ' : `Vào ${dayTime(s.enteredAt)} · ${dur(s.minutes)}`}</Text>
              </View>
              {s.status !== 'debt' ? <View style={[st.chip, { backgroundColor: ss.bg }]}><Text style={[st.chipText, { color: ss.color }]}>{s.slotStatus === 'ok' ? 'Đúng chỗ' : s.slotStatus === 'wrong' ? `Sai chỗ (${s.parkedSlot || '?'})` : 'Chưa đỗ'}</Text></View> : null}
              {s.penalty > 0 ? <View style={[st.chip, { backgroundColor: colors.redSoft }]}><Text style={[st.chipText, { color: colors.red }]}>Phạt {vnd(s.penalty)}</Text></View> : null}
              <Text style={[st.adDue, { color: s.due > 0 ? colors.red : colors.green }]}>{s.free ? 'Miễn phí' : s.due > 0 ? `Nợ ${vnd(s.due)}` : `Đã trả ${vnd(s.paid)}`}</Text>
            </View>
            {s.claimedAt ? <Text style={st.adClaim}>Người dùng báo đã chuyển khoản lúc {hhmm(s.claimedAt)} — kiểm tra tài khoản rồi xác nhận</Text> : null}
            {s.exitRequestedAt && s.due > 0 ? <Text style={st.adClaim}>Đang chờ ở cổng từ {hhmm(s.exitRequestedAt)}</Text> : null}
            <View style={st.adBtns}>
              {s.due > 0 ? <SmallBtn primary label={`Đã nhận ${vnd(s.due)}`} onPress={() => act(`/parking/sessions/${s.id}/confirm`, {}, `Đã xác nhận ${vnd(s.due)} (${s.code})`)} /> : null}
              {s.status === 'parked' ? <SmallBtn label="Cho ra miễn phí" onPress={() => act(`/parking/sessions/${s.id}/release`, { mode: 'waive', open: true }, 'Đã cho ra miễn phí')} /> : null}
              {s.status === 'parked' && s.due > 0 ? <SmallBtn danger label="Ghi nợ & mở cổng" onPress={() => act(`/parking/sessions/${s.id}/release`, { mode: 'debt', open: true }, 'Đã ghi nợ, cổng mở')} /> : null}
            </View>
          </View>
        );
      })}
      {closed.length ? (
        <View style={{ marginTop: 6 }}>
          <Text style={st.sectionSmall}>ĐÃ RA GẦN ĐÂY</Text>
          <ShowMore items={closed} initial={3} step={5} render={(s) => (
            <View key={s.id} style={st.histRow}>
              <Text style={[st.histMain, { flex: 1 }]} numberOfLines={1}>{s.who || 'Khách'} · {s.slot || '—'} · {dayTime(s.enteredAt)} → {hhmm(s.exitedAt)}</Text>
              <Text style={st.histFee}>{s.fee > 0 ? vnd(s.fee) : 'Miễn phí'}</Text>
            </View>
          )} />
        </View>
      ) : null}
    </Card>
  );
}

function SmallBtn({ label, onPress, primary, danger }) {
  return (
    <Pressable onPress={onPress} style={({ hovered, pressed }) => [st.small,
      primary && { backgroundColor: colors.accent, borderColor: colors.accent },
      danger && { backgroundColor: colors.redSoft, borderColor: colors.redLine }, (hovered || pressed) && { opacity: 0.85 }]}>
      <Text style={[st.smallText, primary && { color: '#FFFFFF' }, danger && { color: colors.red }]}>{label}</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------------
// ADMIN: bảng giá
// ---------------------------------------------------------------------
const PRICE_FIELDS = [
  ['freeMinutes', 'Miễn phí (phút đầu)'], ['firstPrice', 'Giờ đầu (đ)'], ['nextPrice', 'Mỗi giờ tiếp (đ)'],
  ['dailyCap', 'Tối đa / 24 giờ (đ, 0 = không)'], ['graceMinutes', 'Trả xong được ra trong (phút)'], ['holdMinutes', 'Giữ chỗ đã đặt trước giờ (phút)'],
  ['wrongGraceMinutes', 'Đỗ sai chỗ: hạn chuyển (phút)'], ['wrongPenalty', 'Phạt đỗ sai chỗ (đ, 0 = không phạt)'],
  ['entryMinutes', 'Mở cổng vào: thời gian đỗ vào chỗ (phút)'], ['exitCheckMinutes', 'Mở cổng ra: thời gian đưa xe ra (phút)'],
];
function PricingEditor({ device, onSaved }) {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { device.api('/parking/pricing').then((r) => setF(r.data)).catch(() => {}); }, [device.api]);
  if (!f) return null;
  const save = async () => {
    setMsg(null);
    const body = { enabled: f.enabled, adminFree: f.adminFree };
    for (const [k] of PRICE_FIELDS) body[k] = parseInt(f[k], 10) || 0;
    try { const r = await device.api('/parking/pricing', { method: 'PUT', body }); setF(r.data); setMsg({ ok: true, text: 'Đã lưu bảng giá' }); onSaved?.(); }
    catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  return (
    <Card title="Bảng giá gửi xe (quản trị)" collapsible defaultOpen={false}>
      <ToggleRow label="Bật thu phí" value={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} />
      <ToggleRow label="Thẻ quản trị viên không tính phí" value={f.adminFree} onChange={(v) => setF({ ...f, adminFree: v })} />
      <View style={st.formGrid}>
        {PRICE_FIELDS.map(([k, label]) => (
          <View key={k} style={st.formCell}>
            <Text style={st.fLabel}>{label}</Text>
            <TextInput value={String(f[k] ?? '')} onChangeText={(t) => setF({ ...f, [k]: t.replace(/\D/g, '') })} keyboardType="number-pad" style={st.fInput} />
          </View>
        ))}
      </View>
      {msg ? <Text style={{ color: msg.ok ? colors.green : colors.red, marginBottom: 8 }}>{msg.text}</Text> : null}
      <Button title="Lưu bảng giá" variant="primary" onPress={save} />
      <Hint>Muốn thử chuyển khoản thật với số tiền nhỏ: đặt "Giờ đầu" = 2000 và "Miễn phí" = 0.</Hint>
    </Card>
  );
}
function ToggleRow({ label, value, onChange }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}>
      <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '600' }}>{label}</Text>
      <Toggle value={value} onValueChange={onChange} />
    </View>
  );
}

// ---------------------------------------------------------------------
// ADMIN: tài khoản nhận tiền (tạo mã VietQR)
// ---------------------------------------------------------------------
const BANKS = [
  ['Ví MoMo', '971025'], ['Vietcombank', '970436'], ['VietinBank', '970415'], ['BIDV', '970418'], ['Agribank', '970405'],
  ['MB Bank', '970422'], ['Techcombank', '970407'], ['ACB', '970416'], ['VPBank', '970432'], ['TPBank', '970423'], ['Sacombank', '970403'],
];
function PaymentConfig({ device }) {
  const [f, setF] = useState(null);
  const [auto, setAuto] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => { device.api('/parking/payment-config').then((r) => { setF(r.data); setAuto(r.autoConfirm); }).catch(() => {}); }, [device.api]);
  if (!f) return null;
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  const save = async () => {
    setMsg(null);
    try { const r = await device.api('/parking/payment-config', { method: 'PUT', body: f }); setF(r.data); setMsg({ ok: true, text: 'Đã lưu tài khoản nhận tiền' }); }
    catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  return (
    <Card title="Tài khoản nhận tiền (quản trị)" collapsible defaultOpen={false}>
      <View style={[st.note, { backgroundColor: auto ? colors.greenSoft : colors.orangeSoft, marginTop: 0, marginBottom: 12 }]}>
        <Text style={[st.noteText, { color: auto ? colors.green : colors.orange }]}>
          {auto ? 'Đang bật TỰ XÁC NHẬN qua SePay: tiền vào tài khoản là cổng tự mở.'
            : 'Chưa bật tự xác nhận: người dùng chuyển xong, admin bấm "Đã nhận" để mở cổng. Muốn tự động: dùng tài khoản NGÂN HÀNG + SePay (ví MoMo cá nhân không hỗ trợ báo có tự động).'}
        </Text>
      </View>
      <Text style={st.fLabel}>Ngân hàng / ví</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {BANKS.map(([name, bin]) => (
          <Pressable key={bin} onPress={() => setF((o) => ({ ...o, bankLabel: name, bin, refLabel: bin === '971025' ? o.refLabel : '', contentPrefix: bin === '970415' ? 'SEVQR' : '' }))}
            style={[st.bankChip, f.bin === bin && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
            <Text style={[st.bankText, f.bin === bin && { color: '#FFFFFF' }]}>{name}</Text>
          </Pressable>
        ))}
      </View>
      <View style={st.formGrid}>
        <Field label="Mã BIN (6 số)" value={f.bin} onChangeText={set('bin')} />
        <Field label="Số tài khoản" value={f.accountNo} onChangeText={set('accountNo')} />
        <Field label="Tên chủ tài khoản" value={f.accountName} onChangeText={set('accountName')} />
        <Field label="Mã tham chiếu (chỉ ví MoMo)" value={f.refLabel || ''} onChangeText={set('refLabel')} />
        <Field label="Tiền tố nội dung CK (VietinBank + SePay: SEVQR)" value={f.contentPrefix || ''} onChangeText={set('contentPrefix')} />
      </View>
      {msg ? <Text style={{ color: msg.ok ? colors.green : colors.red, marginBottom: 8 }}>{msg.text}</Text> : null}
      <Button title="Lưu tài khoản" variant="primary" onPress={save} />
      <Hint>Webhook SePay: {'https://smart-garage-app.vercel.app/api/v1/payments/sepay'} · khoá API đặt ở biến môi trường SEPAY_API_KEY trên Vercel.</Hint>
    </Card>
  );
}
function Field({ label, ...props }) {
  return (
    <View style={st.formCell}>
      <Text style={st.fLabel}>{label}</Text>
      <TextInput {...props} autoCapitalize="characters" placeholderTextColor={colors.faint} style={st.fInput} />
    </View>
  );
}

const st = {
  // Thẻ mở cổng bằng QR (khối tối)
  gate: { backgroundColor: colors.dark, borderRadius: 24, padding: 18, marginBottom: 16 },
  gateIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  gateTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '900' },
  gateSub: { color: colors.onDarkMuted, fontSize: 13, marginTop: 2, lineHeight: 18 },
  gateRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  scanWide: { marginTop: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  scanBtn: { backgroundColor: colors.goldLight, borderRadius: 14, paddingHorizontal: 18, justifyContent: 'center', minHeight: 48 },
  scanText: { color: '#1A1408', fontWeight: '900', fontSize: 15 },
  codeInput: { flex: 1, minWidth: 0, minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', backgroundColor: 'rgba(255,255,255,0.06)',
    color: '#FFFFFF', fontSize: 20, fontWeight: '800', letterSpacing: 6, paddingHorizontal: 14, textAlign: 'center' },
  openBtn: { backgroundColor: '#FFFFFF', borderRadius: 14, paddingHorizontal: 20, justifyContent: 'center', minHeight: 48 },
  openText: { color: colors.dark, fontWeight: '900', fontSize: 15 },
  result: { marginTop: 12, borderRadius: 14, borderWidth: 1, padding: 12 },
  resultTitle: { fontWeight: '900', fontSize: 15 },
  resultBody: { color: colors.onDarkMuted, fontSize: 13, marginTop: 3 },
  scanFrame: { position: 'absolute', top: '28%', left: '15%', width: '70%', aspectRatio: 1, borderWidth: 3, borderColor: colors.goldLight, borderRadius: 22 },
  scanHint: { position: 'absolute', top: '20%', left: 0, right: 0, textAlign: 'center', color: '#fff', fontWeight: '700', fontSize: 15 },
  scanClose: { position: 'absolute', bottom: 48, alignSelf: 'center', backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 26, paddingVertical: 12, borderRadius: 999 },

  // Vé gửi xe
  ticket: { backgroundColor: colors.surface, borderRadius: 24, borderWidth: 1, borderColor: colors.line, padding: 18, marginBottom: 16, overflow: 'hidden' },
  tHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  kicker: { color: colors.gold, fontSize: 11.5, fontWeight: '900', letterSpacing: 2.5 },
  tCode: { color: colors.text, fontSize: 20, fontWeight: '900', marginTop: 4, letterSpacing: 0.5 },
  slotBox: { width: 78, height: 78, borderRadius: 20, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center' },
  slotLabel: { color: colors.onDarkMuted, fontSize: 10, fontWeight: '900', letterSpacing: 2 },
  slotBig: { color: colors.goldLight, fontSize: 30, fontWeight: '900', marginTop: -2 },
  statusBar: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginTop: 14 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  statusText: { fontWeight: '800', fontSize: 14, flexShrink: 1 },
  cut: { flexDirection: 'row', alignItems: 'center', marginVertical: 14, marginHorizontal: -18 },
  cutHoleL: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.bg, marginLeft: -9 },
  cutHoleR: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.bg, marginRight: -9 },
  cutLine: { flex: 1, borderTopWidth: 2, borderStyle: 'dashed', borderColor: colors.line, marginHorizontal: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  info: { flexGrow: 1, flexBasis: 140, backgroundColor: colors.sunken, borderRadius: 14, padding: 12 },
  infoLabel: { color: colors.faint, fontSize: 11.5, fontWeight: '800', letterSpacing: 0.5 },
  infoValue: { color: colors.text, fontSize: 16, fontWeight: '900', marginTop: 4 },
  payBox: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, marginTop: 16, padding: 16, borderRadius: 20, borderWidth: 1, borderColor: colors.accentLine, backgroundColor: colors.accentSoft },
  qrWrap: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 6, alignSelf: 'flex-start' },
  payKicker: { color: colors.red, fontSize: 11.5, fontWeight: '900', letterSpacing: 2 },
  payAmount: { color: colors.text, fontSize: 30, fontWeight: '900', marginTop: -4 },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  payLabel: { color: colors.muted, fontSize: 13, width: 92 },
  payValue: { color: colors.text, fontSize: 14, fontWeight: '700', flex: 1 },
  copy: { color: colors.accent, fontWeight: '800', fontSize: 12.5 },
  steps: { color: colors.muted, fontSize: 12.5, lineHeight: 19, marginTop: 2 },
  claimed: { color: colors.orange, fontWeight: '800', fontSize: 13.5, marginTop: 4 },
  note: { borderRadius: 14, padding: 12, marginTop: 14 },
  noteText: { fontWeight: '700', fontSize: 13.5, lineHeight: 19 },
  waiting: { color: colors.red, fontSize: 12.5, fontWeight: '700', marginTop: 10 },

  priceTable: { borderWidth: 1, borderColor: colors.line, borderRadius: 14, overflow: 'hidden' },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 11, backgroundColor: colors.sunken },
  priceA: { color: colors.muted, fontSize: 14 },
  priceB: { color: colors.text, fontSize: 14, fontWeight: '900' },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.line },
  histMain: { color: colors.text, fontSize: 13.5, fontWeight: '700' },
  histSub: { color: colors.faint, fontSize: 12, marginTop: 2 },
  histFee: { color: colors.text, fontWeight: '900', fontSize: 13.5 },

  guestNote: { color: colors.orange, fontSize: 12.5, fontWeight: '700', marginTop: 10, lineHeight: 18 },
  ruleRow: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line },
  ruleA: { color: colors.text, fontWeight: '800', fontSize: 13.5 },
  ruleB: { color: colors.muted, fontSize: 13, marginTop: 2, lineHeight: 18 },

  // Lịch sử thanh toán / nhận tiền
  payItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  payIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  payIconText: { fontWeight: '900', fontSize: 15 },
  payTitle: { color: colors.text, fontWeight: '800', fontSize: 13.5 },
  paySub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  payContent: { color: colors.faint, fontSize: 11.5, marginTop: 1 },
  payAmt: { fontWeight: '900', fontSize: 14.5 },
  sumRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 },
  sum: { flexGrow: 1, flexBasis: 120, backgroundColor: colors.greenSoft, borderRadius: 14, padding: 12 },
  sumLabel: { color: colors.green, fontSize: 11.5, fontWeight: '800' },
  sumValue: { color: colors.text, fontSize: 18, fontWeight: '900', marginTop: 3 },
  unmatched: { color: colors.orange, fontSize: 12.5, fontWeight: '700', marginBottom: 10 },
  daysRow: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  dayChip: { borderRadius: 999, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.surface },
  dayChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  dayText: { color: colors.text, fontWeight: '700', fontSize: 12.5 },

  // Admin
  today: { color: colors.green, fontWeight: '800', fontSize: 12.5 },
  adRow: { borderWidth: 1, borderColor: colors.line, borderRadius: 16, padding: 12, marginBottom: 10, backgroundColor: colors.sunken },
  adSlot: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center' },
  adSlotText: { color: colors.goldLight, fontWeight: '900', fontSize: 15 },
  adWho: { color: colors.text, fontWeight: '800', fontSize: 14.5 },
  adCode: { color: colors.faint, fontWeight: '700', fontSize: 12.5 },
  adSub: { color: colors.muted, fontSize: 12.5, marginTop: 2 },
  adDue: { fontWeight: '900', fontSize: 14 },
  adClaim: { color: colors.orange, fontSize: 12.5, fontWeight: '700', marginTop: 8 },
  adBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontSize: 12, fontWeight: '800' },
  small: { borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 9 },
  smallText: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  sectionSmall: { color: colors.faint, fontSize: 11.5, fontWeight: '900', letterSpacing: 2, marginBottom: 4 },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 6 },
  formCell: { flexGrow: 1, flexBasis: 200 },
  fLabel: { color: colors.muted, fontSize: 12.5, fontWeight: '600', marginBottom: 5 },
  fInput: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sunken, color: colors.text, borderRadius: 12, padding: 11, fontSize: 15, marginBottom: 6 },
  bankChip: { borderRadius: 999, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.surface },
  bankText: { color: colors.text, fontWeight: '700', fontSize: 12.5 },
};
