// =====================================================================
// TransferBox.js — KHUNG CHUYỂN KHOẢN dùng chung cho mọi chỗ có mã QR
//   (thanh toán gửi xe · đặt cọc giữ chỗ · admin hoàn cọc)
//   - Mã VietQR (điện thoại: nằm giữa) + nhãn + số tiền lớn
//   - Bảng thông tin rõ ràng: Ngân hàng · Số tài khoản · Người thụ hưởng · Số tiền · Nội dung CK (có nút sao chép trên web)
//   - Hướng dẫn chuyển khoản từng bước + chỗ cho nút hành động (children)
// =====================================================================
import React, { useState } from 'react';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { colors } from '../theme';

const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';

export default function TransferBox({
  qr, amount, kicker = 'CẦN THANH TOÁN', kickerColor = colors.red,
  bank, accountNo, accountName, content, steps = [], extra, children, empty,
}) {
  const narrow = useWindowDimensions().width < 760;
  return (
    <View style={[st.box, narrow && { justifyContent: 'center' }]}>
      {qr ? (
        <View style={[st.qrWrap, narrow && { alignSelf: 'center' }]}>
          <QRCode value={qr} size={narrow ? 200 : 180} backgroundColor="#FFFFFF" color="#0E1A2E" quietZone={10} />
        </View>
      ) : empty ? (
        <View style={[st.qrWrap, st.noQr, narrow && { alignSelf: 'center' }]}><Text style={st.noQrText}>{empty}</Text></View>
      ) : null}

      <View style={{ flex: 1, minWidth: 240, gap: 8 }}>
        <Text style={[st.kicker, { color: kickerColor }, narrow && { textAlign: 'center' }]}>{kicker}</Text>
        <Text style={[st.amount, narrow && { textAlign: 'center' }]}>{vnd(amount)}</Text>

        {/* Thông tin người nhận tiền */}
        <View style={st.table}>
          <Row label="Ngân hàng" value={bank || '—'} />
          <Row label="Số tài khoản" value={accountNo || '—'} copy={accountNo} />
          <Row label="Người thụ hưởng" value={accountName || '—'} strong />
          <Row label="Số tiền" value={vnd(amount)} copy={String(Math.round(amount || 0))} />
          <Row label="Nội dung CK" value={content || '—'} copy={content} accent last />
        </View>
        {extra}

        {/* Hướng dẫn */}
        {steps.length ? (
          <View style={st.guide}>
            <Text style={st.guideTitle}>Hướng dẫn chuyển khoản</Text>
            {steps.map((t, i) => (
              <View key={i} style={st.step}>
                <View style={st.stepNum}><Text style={st.stepNumText}>{i + 1}</Text></View>
                <Text style={st.stepText}>{t}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {children}
      </View>
    </View>
  );
}

function Row({ label, value, copy, strong, accent, last }) {
  const [done, setDone] = useState(false);
  const doCopy = () => {
    try { navigator.clipboard?.writeText(copy); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* bỏ qua */ }
  };
  return (
    <View style={[st.row, last && { borderBottomWidth: 0 }]}>
      {/* nhãn nhỏ ở trên, giá trị to ở dưới -> điện thoại không bị xuống dòng lủng củng */}
      <View style={{ flex: 1 }}>
        <Text style={st.label}>{label}</Text>
        <Text selectable style={[st.value, strong && { fontWeight: '900' }, accent && { color: colors.accent, fontWeight: '900', letterSpacing: 0.8 }]}>{value}</Text>
      </View>
      {copy && Platform.OS === 'web' ? (
        <Pressable onPress={doCopy} hitSlop={6} style={st.copyBtn}><Text style={st.copyText}>{done ? 'Đã chép' : 'Sao chép'}</Text></Pressable>
      ) : null}
    </View>
  );
}

const st = {
  box: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, marginTop: 12, padding: 16, borderRadius: 20, borderWidth: 1, borderColor: colors.accentLine, backgroundColor: colors.surface },
  qrWrap: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 6, alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.line },
  noQr: { width: 200, height: 200, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt, padding: 14 },
  noQrText: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  kicker: { fontSize: 11.5, fontWeight: '900', letterSpacing: 2 },
  amount: { color: colors.text, fontSize: 30, fontWeight: '900', marginTop: -4 },
  table: { backgroundColor: colors.sunken, borderRadius: 14, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.line },
  label: { color: colors.muted, fontSize: 11.5, fontWeight: '700' },
  value: { color: colors.text, fontSize: 15.5, fontWeight: '800', marginTop: 1 },
  copyBtn: { borderWidth: 1, borderColor: colors.accentLine, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  copyText: { color: colors.accent, fontWeight: '800', fontSize: 11.5 },
  guide: { backgroundColor: colors.sunken, borderRadius: 14, borderWidth: 1, borderColor: colors.line, padding: 12, gap: 8 },
  guideTitle: { color: colors.text, fontWeight: '900', fontSize: 13.5 },
  step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  stepNum: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepNumText: { color: '#FFFFFF', fontWeight: '900', fontSize: 11 },
  stepText: { flex: 1, color: colors.muted, fontSize: 13, lineHeight: 19 },
};
