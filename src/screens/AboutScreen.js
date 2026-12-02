// =====================================================================
// AboutScreen.js — Giới thiệu & liên hệ
//   Người dùng: lời giới thiệu thân thiện, lợi ích, mẹo dùng, câu hỏi thường gặp, liên hệ
//               (không nói gì về kỹ thuật, kết nối).
//   Admin:      thêm phần kỹ thuật chi tiết — kiến trúc, thiết bị & chân, kênh MQTT, bảo mật.
// =====================================================================
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, FadeIn, FlipPill, HoverLift, isAdmin } from '../components/ui';
import AdminContact from '../components/AdminContact';
import Logo from '../components/Logo';
import { colors } from '../theme';
import { APP_VERSION } from '../components/UpdateCard';

const PROMISES = [
  { n: '01', title: 'Vào nhà xe chỉ với một lần quẹt', text: 'Quẹt thẻ là cửa mở, màn hình ở cổng chào đúng tên bạn. Không cần chìa khoá, không cần chờ ai.', color: colors.fn.door[0] },
  { n: '02', title: 'Biết trước còn chỗ hay không', text: 'Nhìn đèn ở cổng hoặc mở app là biết chỗ đỗ đang trống hay đã có xe. Muốn chắc chắn thì đặt chỗ trước.', color: colors.fn.parking[0] },
  { n: '03', title: 'Yên tâm khi vắng nhà', text: 'Bật bảo vệ trước khi đi. Có người lạ hay thẻ lạ, còi kêu và app báo ngay cho bạn.', color: colors.fn.security[0] },
  { n: '04', title: 'Luôn thoáng mát, đủ sáng', text: 'Trời nóng quạt tự chạy, trời tối đèn tự sáng. Bạn cũng có thể hẹn giờ tắt cho tiết kiệm điện.', color: colors.fn.fan[0] },
];

const TIPS = [
  'Chạm vào các ô màu ở trang Tổng quan để bật/tắt nhanh; nút › nhỏ ở góc để xem chi tiết.',
  'Sắp về muộn? Vào "Đặt chỗ đỗ" để giữ chỗ trước cho xe của bạn.',
  'Ra ngoài lâu? Hẹn giờ tắt quạt, tắt đèn chỉ với vài lần vuốt.',
  'Thêm email hoặc số điện thoại trong Cài đặt để lấy lại mật khẩu khi quên.',
];

const FAQ = [
  { q: 'Tôi quên mật khẩu thì làm sao?', a: 'Ở màn hình đăng nhập chọn "Quên mật khẩu?", nhập email hoặc số điện thoại đã đăng ký để nhận mã 6 số. Không nhận được mã thì liên hệ quản trị viên bên dưới.' },
  { q: 'Tôi muốn có thẻ ra vào riêng?', a: 'Vào mục "Thẻ ra vào" để gửi yêu cầu đăng ký thẻ. Quản trị viên duyệt xong là thẻ dùng được ngay.' },
  { q: 'Quẹt thẻ mà cửa không mở?', a: 'Thẻ chưa được duyệt hoặc đã bị khoá sẽ không mở cửa — quẹt sai 2 lần liên tiếp còi sẽ kêu. Hãy liên hệ quản trị viên để kiểm tra thẻ.' },
  { q: 'Bãi đầy thì tôi còn vào lấy xe được không?', a: 'Được. Thẻ hợp lệ luôn mở được cửa, kể cả khi bãi đã đầy, để bạn vào lấy xe ra.' },
  { q: 'Ai xem được lịch sử ra vào của tôi?', a: 'Chỉ bạn và quản trị viên. Người dùng khác không thấy tên, biển số hay giờ ra vào của bạn.' },
];

const ARCH = [
  { k: 'Thiết bị', v: 'ESP32 DevKit · firmware Arduino (C++) · Wi-Fi tự cấu hình bằng WiFiManager, cắm điện là tự kết nối' },
  { k: 'MQTT broker', v: 'EMQX Cloud Serverless · MQTT over TLS 8883 (ESP32) · WebSocket TLS 8084 /mqtt (app, tài khoản chỉ đọc)' },
  { k: 'Backend', v: 'Node.js + Express chạy serverless trên Vercel (vùng sin1, Singapore) · REST /api/v1' },
  { k: 'Cơ sở dữ liệu', v: 'Neon Postgres · bảng users, cards, telemetry, events, commands, reservations, password_resets' },
  { k: 'Ứng dụng', v: 'React Native + Expo (một mã nguồn cho web, Android, iOS) · bản web deploy cùng Vercel' },
];

const FLOW = [
  'ESP32 đọc cảm biến → publish trạng thái (retain) lên garage/esp32/state mỗi 2 s và ngay khi có thay đổi',
  'App nhận realtime qua WebSocket TLS bằng tài khoản viewer (chỉ đọc) do backend cấp sau khi đăng nhập',
  'Lệnh từ app → REST backend (JWT, kiểm tra quyền + dữ liệu) → publish QoS 1 lên garage/esp32/cmd/* → ghi lịch sử lệnh',
  'ESP32 POST lịch sử (telemetry, sự kiện) về backend qua HTTPS kèm khoá X-Device-Key',
];

const PINS = [
  ['DHT11 nhiệt độ/độ ẩm', 'GPIO 4'], ['Relay quạt', 'GPIO 26'], ['Vòng LED 12 bóng', 'GPIO 13'],
  ['Cảm biến ánh sáng (DO)', 'GPIO 34'], ['PIR chuyển động', 'GPIO 32'], ['Còi báo động', 'GPIO 14'],
  ['RFID RC522', 'SS 5 · RST 27 · SPI'], ['OLED SH1106', 'I²C SDA 21 · SCL 22'], ['Servo cửa gara', 'GPIO 15'],
  ['IR MH FC-51 (mắt an toàn cửa)', 'GPIO 35'], ['Tracker (chỗ đỗ P1)', 'GPIO 36'], ['Đèn tín hiệu đỏ / xanh', 'GPIO 25 / 33'],
  ['Nút cài lại Wi-Fi (BOOT)', 'GPIO 0'],
];

const TOPICS = [
  ['garage/esp32/state', 'trạng thái đầy đủ · retain'],
  ['garage/esp32/status', 'online/offline · LWT'],
  ['garage/esp32/event', 'sự kiện: quẹt thẻ, xe vào/ra, báo động'],
  ['garage/esp32/cmd/control', 'quạt, đèn, lịch, cửa, hẹn tắt'],
  ['garage/esp32/cmd/security', 'bật/tắt bảo vệ'],
  ['garage/esp32/cmd/cards', 'danh sách thẻ hợp lệ · retain'],
];

const SECURITY = [
  'Mật khẩu băm bcrypt · phiên đăng nhập JWT, kiểm tra lại tài khoản ở mỗi request (khoá là mất quyền ngay)',
  'Phân quyền admin / client; người dùng chỉ xem nhật ký của chính mình; luôn giữ ít nhất 1 admin',
  'Mã quên mật khẩu lưu dạng băm, hết hạn 15 phút, tối đa 5 lần nhập',
  'MQTT qua TLS, mỗi vai trò một tài khoản; app chỉ có quyền đọc, mọi lệnh đi qua backend',
  'Bí mật (mật khẩu broker, DEVICE_KEY, Wi-Fi) để trong secrets.h / biến môi trường, không đưa lên git',
];

export default function AboutScreen({ device }) {
  const admin = isAdmin(device);
  return (
    <View>
      {/* Lời giới thiệu */}
      <FadeIn style={a.hero}>
        <View style={a.heroGlow} />
        <Logo size={64} wordmark tagline style={{ marginBottom: 20 }} />
        <Text style={a.kicker}>NHÀ XE N7-ST23A</Text>
        <Text style={a.title}>Nhà xe biết chào bạn{'\n'}mỗi lần về.</Text>
        <Text style={a.lead}>
          SmartGarage biến chỗ để xe quen thuộc thành một nơi tự lo mọi thứ: mở cửa khi bạn tới,
          giữ chỗ khi bạn cần, canh chừng khi bạn vắng nhà — tất cả nằm gọn trong điện thoại của bạn.
        </Text>
      </FadeIn>

      {/* 4 điều SmartGarage làm cho bạn */}
      <Text style={a.section}>SmartGarage làm gì cho bạn</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        {PROMISES.map((f, i) => (
          <HoverLift key={f.n} lift={7} outerStyle={{ flexGrow: 1, flexBasis: 250 }} style={a.feature}>
            <Text style={[a.featureNum, { color: f.color }]}>{f.n}</Text>
            <Text style={a.featureTitle}>{f.title}</Text>
            <Text style={a.featureText}>{f.text}</Text>
          </HoverLift>
        ))}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        <View style={{ flexGrow: 1, flexBasis: 340 }}>
          <Card title="Mẹo dùng nhanh">
            {TIPS.map((t, i) => (
              <View key={i} style={a.step}>
                <View style={a.stepNum}><Text style={a.stepNumText}>{i + 1}</Text></View>
                <Text style={a.stepText}>{t}</Text>
              </View>
            ))}
          </Card>
          <Card title="Câu hỏi thường gặp">
            {FAQ.map((f, i) => <Faq key={i} {...f} last={i === FAQ.length - 1} />)}
          </Card>
        </View>
        <View style={{ flexGrow: 1, flexBasis: 320 }}>
          <Card title="Cần giúp đỡ?">
            <Text style={a.note}>Duyệt tài khoản, cấp thẻ, quên mật khẩu hay gặp sự cố — cứ liên hệ, mình phản hồi nhanh nhất có thể.</Text>
            <AdminContact />
          </Card>
        </View>
      </View>

      {/* Phần kỹ thuật: chỉ admin */}
      {admin ? (
        <View style={{ marginTop: 8 }}>
          <View style={a.adminHead}>
            <Text style={a.section}>Thông tin kỹ thuật</Text>
            <View style={a.adminBadge}><Text style={a.adminBadgeText}>CHỈ ADMIN</Text></View>
          </View>
          <Card title="Kiến trúc hệ thống">
            {ARCH.map((r) => <KV key={r.k} k={r.k} v={r.v} />)}
            <Text style={[a.sub, { marginTop: 14, marginBottom: 8 }]}>Luồng dữ liệu</Text>
            {FLOW.map((t, i) => (
              <View key={i} style={a.step}>
                <View style={[a.stepNum, { backgroundColor: colors.surfaceAlt }]}><Text style={[a.stepNumText, { color: colors.muted }]}>{i + 1}</Text></View>
                <Text style={[a.stepText, { color: colors.muted }]}>{t}</Text>
              </View>
            ))}
          </Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <View style={{ flexGrow: 1, flexBasis: 340 }}>
              <Card title="Thiết bị & chân ESP32" collapsible defaultOpen={false}>
                {PINS.map(([k, v]) => <KV key={k} k={k} v={v} mono />)}
              </Card>
            </View>
            <View style={{ flexGrow: 1, flexBasis: 340 }}>
              <Card title="Kênh MQTT" collapsible defaultOpen={false}>
                {TOPICS.map(([k, v]) => <KV key={k} k={k} v={v} mono />)}
              </Card>
            </View>
          </View>
          <Card title="Bảo mật">
            {SECURITY.map((t, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                <View style={[a.dot, { marginTop: 7 }]} />
                <Text style={[a.stepText, { color: colors.muted }]}>{t}</Text>
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      <Text style={a.foot}>SmartGarage N7-ST23A · Đồ án Lập trình di động 2 · Phiên bản {APP_VERSION}</Text>
    </View>
  );
}

function Faq({ q, a: ans, last }) {
  const [open, setOpen] = useState(false);
  return (
    <Pressable onPress={() => setOpen((v) => !v)} style={[a.faq, last && { borderBottomWidth: 0 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={a.faqQ}>{q}</Text>
        <FlipPill open={open} />
      </View>
      {open ? <FadeIn><Text style={a.faqA}>{ans}</Text></FadeIn> : null}
    </Pressable>
  );
}

function KV({ k, v, mono }) {
  return (
    <View style={a.kv}>
      <Text style={a.kvK}>{k}</Text>
      <Text style={[a.kvV, mono && { fontFamily: 'monospace', fontSize: 12.5 }]}>{v}</Text>
    </View>
  );
}

const a = {
  hero: { backgroundColor: colors.surface, borderRadius: 28, borderWidth: 1, borderColor: colors.line, padding: 30, marginBottom: 8, overflow: 'hidden' },
  heroGlow: { position: 'absolute', right: -80, top: -80, width: 260, height: 260, borderRadius: 130, backgroundColor: colors.accentSoft },
  logo: { width: 52, height: 52, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  logoText: { color: '#FFFFFF', fontSize: 19, fontWeight: '900', letterSpacing: -0.5 },
  kicker: { color: colors.accent, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  title: { color: colors.text, fontSize: 32, lineHeight: 38, fontWeight: '800', letterSpacing: -1, marginTop: 8 },
  lead: { color: colors.muted, fontSize: 15.5, lineHeight: 24, marginTop: 12, maxWidth: 640 },
  section: { color: colors.text, fontSize: 18, fontWeight: '700', letterSpacing: -0.3, marginTop: 22, marginBottom: 12 },
  feature: { backgroundColor: colors.surface, borderRadius: 20, borderWidth: 1, borderColor: colors.line, padding: 20 },
  featureNum: { fontSize: 13, fontWeight: '800', letterSpacing: 1.5 },
  featureTitle: { color: colors.text, fontSize: 16, fontWeight: '700', marginTop: 10 },
  featureText: { color: colors.muted, fontSize: 13.5, lineHeight: 20, marginTop: 6 },
  note: { color: colors.muted, fontSize: 13.5, lineHeight: 20, marginTop: -6, marginBottom: 14 },
  step: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  stepNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  stepText: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 21 },
  faq: { paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: colors.line },
  faqQ: { flex: 1, color: colors.text, fontSize: 14.5, fontWeight: '600' },
  faqA: { color: colors.muted, fontSize: 13.5, lineHeight: 20, marginTop: 8 },
  adminHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  adminBadge: { backgroundColor: colors.orangeSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginTop: 10 },
  adminBadgeText: { color: colors.orange, fontSize: 10.5, fontWeight: '800', letterSpacing: 1 },
  sub: { color: colors.muted, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  kv: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  kvK: { color: colors.text, fontSize: 13.5, fontWeight: '600', width: 190 },
  kvV: { flex: 1, minWidth: 180, color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
  foot: { color: colors.faint, fontSize: 12, textAlign: 'center', marginTop: 16 },
};
