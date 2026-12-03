// =====================================================================
// LoginScreen.js — Trang giới thiệu trước khi đăng nhập (kiểu website showroom):
//   - Thanh thông tin trên cùng: logo · Tiện ích · Quy trình · Đặt chỗ · Hotline · [Đăng ký] [Đăng nhập]
//   - Ảnh bìa navy + khung đăng nhập / đăng ký / quên mật khẩu
//   - Tiện ích nổi bật · Quy trình 3 bước · Liên hệ · chân trang
// Mục "Nhà phát triển" (đổi máy chủ / MQTT trực tiếp) bị ẩn: bấm giữ logo 3 giây để hiện.
// =====================================================================
import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, FadeIn, HoverLift, Segmented } from '../components/ui';
import { forgotPassword, normalizeServerUrl, registerStart, registerVerify, resetPassword, validateServerUrl } from '../services/apiService';
import { defaultServerUrl } from '../config';
import { colors } from '../theme';
import AdminContact, { ADMIN } from '../components/AdminContact';
import Logo from '../components/Logo';
import { getLang, tr } from '../i18n';
import { restartApp, savePrefs } from '../services/prefs';
import { APP_VERSION } from '../components/UpdateCard';

const USERNAME_RE = /^[a-zA-Z0-9_]{3,30}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^(\+?84|0)\d{9,10}$/;

const FEATURES = [
  { title: tr('Ra vào bằng thẻ'), text: tr('Quẹt thẻ là cửa mở, màn hình cổng chào đúng tên chủ xe.'), color: colors.fn.door[0], glyph: 'K' },
  { title: tr('Đặt chỗ trước'), text: tr('Giữ chỗ đỗ theo giờ, biết ngay còn chỗ hay đã kín.'), color: colors.fn.parking[0], glyph: 'P' },
  { title: tr('An ninh 24/7'), text: tr('Cảm biến chuyển động, thẻ lạ bị cảnh báo, còi báo động tức thì.'), color: colors.fn.security[0], glyph: '!' },
  { title: tr('Quạt & đèn tự động'), text: tr('Nóng thì quạt chạy, tối thì đèn sáng, hẹn giờ tắt tiết kiệm điện.'), color: colors.fn.light[0], glyph: '☀' },
  { title: tr('Điều khiển mọi nơi'), text: tr('Mở cửa, xem lịch sử, nhận cảnh báo ngay trên điện thoại.'), color: colors.fn.fan[0], glyph: '↗' },
];

const STEPS = [
  { t: tr('Đăng ký tài khoản'), d: tr('Điền họ tên, email hoặc số điện thoại — chỉ mất 1 phút.') },
  { t: tr('Quản trị viên duyệt'), d: tr('Liên hệ hotline để được duyệt nhanh và cấp thẻ ra vào.') },
  { t: tr('Dùng ngay'), d: tr('Đăng nhập trên mọi điện thoại, máy tính và bắt đầu điều khiển.') },
];

export default function LoginScreen({ device, onModeChange }) {
  const [tab, setTab] = useState('login');
  const [advanced, setAdvanced] = useState(false);
  // "Cửa sau" cho người phát triển: bấm giữ logo 3 giây mới hiện mục Nâng cao
  const [devMode, setDevMode] = useState(false);
  const [serverUrl, setServerUrl] = useState(device.backend?.serverUrl || '');
  const [notice, setNotice] = useState(null); // { ok, text } — thông báo dùng chung giữa các tab
  const { width } = useWindowDimensions();
  const wide = width >= 960;
  const scroll = useRef(null);
  const pos = useRef({});

  const server = () => normalizeServerUrl(advanced && serverUrl ? serverUrl : device.backend?.serverUrl || defaultServerUrl());
  const mark = (k) => (e) => { pos.current[k] = e.nativeEvent.layout.y; };
  const goTo = (k) => scroll.current?.scrollTo({ y: Math.max(0, (pos.current[k] || 0) - 70), animated: true });
  const openForm = (t) => { setTab(t); setNotice(null); goTo('form'); };

  const formCard = (
    <View style={s.card}>
      <Text style={s.cardTitle}>{tab === 'register' ? tr('Tạo tài khoản mới') : tab === 'forgot' ? tr('Khôi phục mật khẩu') : tr('Chào mừng trở lại')}</Text>
      <Text style={[s.link, { marginBottom: 16 }]}>
        {tab === 'register' ? tr('Xác thực email bằng mã 6 số, quản trị viên duyệt xong là dùng được.') : tab === 'forgot' ? tr('Nhận mã 6 số qua email hoặc từ quản trị viên.') : tr('Đăng nhập để điều khiển nhà xe của bạn.')}
      </Text>
      {tab === 'forgot' ? (
        <Pressable onPress={() => { setTab('login'); setNotice(null); }} style={{ marginBottom: 14 }}>
          <Text style={[s.link, { color: colors.accent, fontWeight: '700' }]}>‹ Quay lại đăng nhập</Text>
        </Pressable>
      ) : (
        <Segmented
          value={tab}
          onChange={(t) => { setTab(t); setNotice(null); }}
          options={[{ label: tr('Đăng nhập'), value: 'login' }, { label: tr('Đăng ký'), value: 'register' }]}
        />
      )}
      {notice ? (
        <View style={[s.alert, notice.ok && s.alertOk]}>
          <Text style={[s.alertText, notice.ok && { color: colors.green }]}>{notice.text}</Text>
        </View>
      ) : null}

      {tab === 'login' ? (
        <LoginForm
          device={device}
          initialUser={device.backend?.username || ''}
          getServer={server}
          advancedOk={() => !advanced || !validateServerUrl(serverUrl)}
          setNotice={setNotice}
          onForgot={() => { setTab('forgot'); setNotice(null); }}
        />
      ) : tab === 'forgot' ? (
        <ForgotForm getServer={server} setNotice={setNotice} onDone={() => setTab('login')} />
      ) : (
        <RegisterForm getServer={server} setNotice={setNotice} onDone={() => setTab('login')} />
      )}

      {devMode ? (
        <Pressable onPress={() => setAdvanced((v) => !v)} style={{ paddingVertical: 10 }}>
          <Text style={s.link}>{advanced ? '▾' : '▸'} Nhà phát triển: đổi máy chủ / MQTT trực tiếp</Text>
        </Pressable>
      ) : null}
      {devMode && advanced ? (
        <>
          <Field label="Địa chỉ máy chủ" value={serverUrl} onChangeText={setServerUrl}
            error={serverUrl ? validateServerUrl(serverUrl) : ''} placeholder="https://smart-garage-app.vercel.app" keyboardType="url" />
          <Pressable onPress={() => onModeChange('mqtt')} style={{ paddingVertical: 6 }}>
            <Text style={s.link}>Chuyển sang chế độ MQTT trực tiếp (không cần đăng nhập)</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
      <StatusBar style={colors.statusBar || 'dark'} />

      {/* ===== Thanh thông tin trên cùng ===== */}
      <View style={s.nav}>
        <View style={[s.navRow, !wide && { paddingHorizontal: 14 }]}>
          <Pressable
            onLongPress={() => { setDevMode((v) => !v); setAdvanced(false); }}
            delayLongPress={3000}
            onPress={() => scroll.current?.scrollTo({ y: 0, animated: true })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
          >
            <View style={devMode ? { borderWidth: 2, borderColor: colors.gold, borderRadius: 14, padding: 2 } : null}>
              <Logo size={42} wordmark tagline={wide} />
            </View>
          </Pressable>

          {wide ? (
            <View style={s.links}>
              <NavLink text={tr('Tiện ích')} onPress={() => goTo('features')} />
              <NavLink text={tr('Quy trình')} onPress={() => goTo('steps')} />
              <NavLink text={tr('Liên hệ')} onPress={() => goTo('contact')} />
              <View style={s.sep} />
              <Pressable onPress={() => Linking.openURL('tel:' + ADMIN.phone).catch(() => {})} style={s.hotline}>
                <View style={s.hotDot} />
                <Text style={s.hotText}>Hotline: {ADMIN.phoneText}</Text>
              </Pressable>
            </View>
          ) : <View style={{ flex: 1 }} />}

          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Pressable onPress={() => savePrefs({ lang: getLang() === 'en' ? 'vi' : 'en' }).then(restartApp)}
              style={({ hovered }) => [s.langBtn, hovered && { backgroundColor: colors.hover }]} accessibilityLabel="Đổi ngôn ngữ">
              <Text style={[s.langText, getLang() === 'vi' && s.langOn]}>VI</Text>
              <Text style={s.langSep}>|</Text>
              <Text style={[s.langText, getLang() === 'en' && s.langOn]}>EN</Text>
            </Pressable>
            {wide ? (
              <Pressable onPress={() => openForm('register')} style={({ hovered }) => [s.btnGhost, hovered && { backgroundColor: colors.accentSoft }]}>
                <Text style={s.btnGhostText}>{tr('Đăng ký')}</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => openForm('login')} style={({ hovered }) => [s.btnSolid, hovered && { backgroundColor: colors.accentDark }]}>
              <Text style={s.btnSolidText}>{tr('Đăng nhập')}</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled">
          {/* ===== Ảnh bìa + khung đăng nhập ===== */}
          <View style={s.hero}>
            <View style={s.heroGlow} />
            <View style={[s.wrap, s.heroRow, !wide && { flexDirection: 'column', paddingVertical: 28 }]}>
              <FadeIn style={[s.heroCopy, !wide && { paddingRight: 0, marginBottom: 24 }]}>
                <Text style={s.kicker}>{tr('NHÀ XE THÔNG MINH · N7-ST23A')}</Text>
                <Text style={[s.heroTitle, !wide && { fontSize: 32, lineHeight: 38 }]}>{tr('Đỗ xe an tâm,')}{'\n'}{tr('ra vào sang trọng.')}</Text>
                <Text style={s.heroLead}>
                  {tr('Mở cửa bằng một lần quẹt thẻ, giữ chỗ trước khi về, canh chừng nhà xe 24/7 — tất cả trong một ứng dụng duy nhất trên điện thoại của bạn.')}
                </Text>
                <View style={s.stats}>
                  <Stat n={tr('1 giây')} t={tr('mở cửa bằng thẻ')} />
                  <Stat n="24/7" t={tr('giám sát an ninh')} />
                  <Stat n={tr('Mọi nơi')} t={tr('điều khiển từ xa')} />
                </View>
              </FadeIn>
              <View onLayout={mark('form')} style={[s.formCol, !wide && { width: '100%' }]}>{formCard}</View>
            </View>
          </View>

          {/* ===== Tiện ích ===== */}
          <View onLayout={mark('features')} style={[s.wrap, s.section]}>
            <Text style={s.secKicker}>{tr('TIỆN ÍCH NỔI BẬT')}</Text>
            <Text style={s.secTitle}>{tr('Mọi thứ một nhà xe hiện đại cần có')}</Text>
            <Text style={s.secLead}>{tr('Thiết kế cho gia đình, khu trọ và văn phòng nhỏ — đơn giản để dùng, đủ thông minh để yên tâm.')}</Text>
            <View style={s.grid}>
              {FEATURES.map((f, i) => (
                <HoverLift key={f.title} lift={8} outerStyle={{ flexGrow: 1, minWidth: 150, flexBasis: wide ? 0 : '46%' }} style={s.feat}>
                  <View style={[s.featIcon, { backgroundColor: f.color + '1A' }]}>
                    <Text style={[s.featGlyph, { color: f.color }]}>{f.glyph}</Text>
                  </View>
                  <Text style={s.featTitle}>{f.title}</Text>
                  <Text style={s.featText}>{f.text}</Text>
                </HoverLift>
              ))}
            </View>
          </View>

          {/* ===== Quy trình ===== */}
          <View onLayout={mark('steps')} style={s.band}>
            <View style={[s.wrap, s.section]}>
              <Text style={[s.secKicker, { color: colors.goldLight }]}>{tr('QUY TRÌNH 3 BƯỚC')}</Text>
              <Text style={[s.secTitle, { color: colors.onDark }]}>{tr('Bắt đầu chỉ trong vài phút')}</Text>
              <View style={[s.grid, { marginTop: 22 }]}>
                {STEPS.map((x, i) => (
                  <HoverLift key={x.t} lift={8} outerStyle={{ flexGrow: 1, minWidth: 220, flexBasis: wide ? 0 : '100%' }} style={s.step}>
                    <Text style={s.stepNum}>0{i + 1}</Text>
                    <Text style={s.stepTitle}>{x.t}</Text>
                    <Text style={s.stepText}>{x.d}</Text>
                  </HoverLift>
                ))}
              </View>
              <Pressable onPress={() => openForm('register')} style={({ hovered }) => [s.bandBtn, hovered && { opacity: 0.9 }]}>
                <Text style={s.bandBtnText}>{tr('Đăng ký ngay')}</Text>
              </Pressable>
            </View>
          </View>

          {/* ===== Liên hệ ===== */}
          <View onLayout={mark('contact')} style={[s.wrap, s.section, { flexDirection: wide ? 'row' : 'column', gap: 28 }]}>
            <View style={wide ? { flex: 1 } : null}>
              <Text style={s.secKicker}>{tr('LIÊN HỆ')}</Text>
              <Text style={s.secTitle}>{tr('Cần duyệt tài khoản nhanh?')}</Text>
              <Text style={s.secLead}>{tr('Gọi, nhắn Zalo hoặc gửi email kèm tên đăng nhập của bạn — quản trị viên phản hồi trong thời gian sớm nhất.')}</Text>
            </View>
            <View style={[s.card, wide ? { flex: 1, maxWidth: 460 } : { width: '100%' }]}><AdminContact /></View>
          </View>

          <View style={s.footer}>
            <Text style={s.footText}>© 2026 SmartGarage · Version {APP_VERSION}</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function NavLink({ text, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ hovered }) => [s.navLink, hovered && { backgroundColor: colors.hover }]}>
      <Text style={s.navLinkText}>{text}</Text>
    </Pressable>
  );
}

function Stat({ n, t }) {
  return (
    <View style={{ marginRight: 28, marginTop: 6 }}>
      <Text style={s.statN}>{n}</Text>
      <Text style={s.statT}>{t}</Text>
    </View>
  );
}

function LoginForm({ device, initialUser, getServer, advancedOk, setNotice, onForgot }) {
  const [username, setUsername] = useState(initialUser);
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const errs = {};
    if (!username.trim()) errs.username = tr('Nhập tên đăng nhập');
    if (!password) errs.password = tr('Nhập mật khẩu');
    setErrors(errs);
    setNotice(null);
    if (Object.keys(errs).length || !advancedOk()) return;
    setLoading(true);
    try {
      await device.login(username, password, getServer());
    } catch (e) {
      // Ví dụ: "Sai tên đăng nhập hoặc mật khẩu", "Tài khoản đang chờ quản trị viên duyệt"
      setNotice({ ok: false, text: e.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <View>
      <Field label={tr('Tên đăng nhập')} value={username} onChangeText={(v) => { setUsername(v); setErrors((e) => ({ ...e, username: undefined })); }}
        error={errors.username} placeholder={tr('Nhập tên đăng nhập')} autoComplete="username" />
      <Field label={tr('Mật khẩu')} value={password} onChangeText={(v) => { setPassword(v); setErrors((e) => ({ ...e, password: undefined })); }}
        error={errors.password} placeholder={tr('Nhập mật khẩu')} secureTextEntry={!showPass} autoComplete="password"
        returnKeyType="go" onSubmitEditing={submit}
        right={<ShowHide shown={showPass} onPress={() => setShowPass((v) => !v)} />} />
      <Button title={tr('Đăng nhập')} variant="primary" onPress={submit} loading={loading} />
      <Pressable onPress={onForgot} style={{ alignSelf: 'center', paddingVertical: 6 }} hitSlop={8}>
        <Text style={[s.link, { color: colors.accent, fontWeight: '600' }]}>{tr('Quên mật khẩu?')}</Text>
      </Pressable>
    </View>
  );
}

// Đăng ký 2 bước: (1) điền thông tin -> gửi mã về email  (2) nhập mã 6 số -> tạo tài khoản chờ admin duyệt
function RegisterForm({ getServer, setNotice, onDone }) {
  const [f, setF] = useState({ fullName: '', username: '', email: '', phone: '', password: '', again: '', note: '' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [verify, setVerify] = useState(null); // { id, email } sau khi đã gửi mã
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);        // đếm ngược gửi lại mã
  const set = (k) => (v) => { setF((o) => ({ ...o, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };
  useEffect(() => { if (wait <= 0) return undefined; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);

  const sendCode = async () => {
    const errs = {};
    if (!f.fullName.trim()) errs.fullName = 'Nhập họ tên';
    if (!USERNAME_RE.test(f.username.trim())) errs.username = '3–30 ký tự, chỉ gồm chữ, số, dấu _';
    if (!EMAIL_RE.test(f.email.trim())) errs.email = 'Nhập email thật để nhận mã xác thực';
    if (f.phone.trim() && !PHONE_RE.test(f.phone.replace(/[\s.-]/g, ''))) errs.phone = 'SĐT không hợp lệ (VD: 0912345678)';
    if (f.password.length < 6) errs.password = 'Tối thiểu 6 ký tự';
    if (f.again !== f.password) errs.again = 'Mật khẩu nhập lại không khớp';
    setErrors(errs);
    setNotice(null);
    if (Object.keys(errs).length) return;
    setLoading(true);
    try {
      const r = await registerStart(getServer(), {
        username: f.username.trim(), password: f.password, fullName: f.fullName.trim(), note: f.note.trim(),
        email: f.email.trim(), phone: f.phone.trim(),
      });
      setVerify({ id: r.verifyId, email: r.email });
      setCode('');
      setWait(60);
      setNotice({ ok: true, text: `Đã gửi mã 6 số tới ${r.email} (hiệu lực 10 phút). Kiểm tra cả mục Spam.` });
    } catch (e) {
      setNotice({ ok: false, text: e.message });
    } finally {
      setLoading(false);
    }
  };

  const confirm = async () => {
    if (!/^\d{6}$/.test(code)) return setErrors({ code: 'Nhập đủ 6 số trong email' });
    setLoading(true);
    try {
      const r = await registerVerify(getServer(), { verifyId: verify.id, code });
      setNotice({ ok: true, text: r.message || 'Đã xác thực email, chờ quản trị viên duyệt.' });
      setVerify(null);
      onDone(); // quay về tab Đăng nhập, giữ thông báo
    } catch (e) {
      if (e.code === 'EXPIRED' || /hết hạn|quá 5 lần/.test(e.message)) setVerify((v) => v && { ...v, expired: true });
      setNotice({ ok: false, text: e.message });
    } finally {
      setLoading(false);
    }
  };

  if (verify) {
    return (
      <View>
        <View style={{ backgroundColor: colors.accentSoft, borderRadius: 14, padding: 14, marginBottom: 12 }}>
          <Text style={{ color: colors.accent, fontWeight: '900', fontSize: 15 }}>Bước 2/2 · Xác thực email</Text>
          <Text style={{ color: colors.muted, fontSize: 13, marginTop: 4, lineHeight: 19 }}>Nhập mã 6 số vừa gửi tới {verify.email}. Xác thực xong, tài khoản chờ quản trị viên duyệt.</Text>
        </View>
        <Field label="Mã xác thực" value={code} onChangeText={(v) => { setCode(v.replace(/\D/g, '').slice(0, 6)); setErrors({}); }} error={errors.code}
          placeholder="______" keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" />
        <Button title="Xác nhận & hoàn tất đăng ký" variant="primary" onPress={confirm} loading={loading} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
          <Pressable onPress={() => setVerify(null)} hitSlop={8}><Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13 }}>‹ Sửa thông tin</Text></Pressable>
          <Pressable onPress={wait > 0 ? undefined : sendCode} hitSlop={8}>
            <Text style={{ color: wait > 0 ? colors.faint : colors.accent, fontWeight: '800', fontSize: 13 }}>{wait > 0 ? `Gửi lại mã sau ${wait}s` : 'Gửi lại mã'}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View>
      <Field label="Họ tên" value={f.fullName} onChangeText={set('fullName')} error={errors.fullName} placeholder="VD: Nguyễn Văn A" autoCapitalize="words" />
      <Field label={tr('Tên đăng nhập')} value={f.username} onChangeText={set('username')} error={errors.username} placeholder="VD: nguyenvana" />
      <Field label="Email (nhận mã xác thực)" value={f.email} onChangeText={set('email')} error={errors.email} placeholder="VD: ban@gmail.com" keyboardType="email-address" autoComplete="email" />
      <Field label="Số điện thoại (không bắt buộc)" value={f.phone} onChangeText={set('phone')} error={errors.phone} placeholder="VD: 0912345678" keyboardType="phone-pad" autoComplete="tel" />
      <Field label="Mật khẩu (≥ 6 ký tự)" value={f.password} onChangeText={set('password')} error={errors.password} secureTextEntry />
      <Field label="Nhập lại mật khẩu" value={f.again} onChangeText={set('again')} error={errors.again} secureTextEntry />
      <Field label="Lời nhắn cho quản trị viên (không bắt buộc)" value={f.note} onChangeText={set('note')} placeholder="VD: Em là người nhà, cần mở cửa gara" />
      <Button title="Gửi mã xác thực về email" variant="primary" onPress={sendCode} loading={loading} />
      <Text style={{ color: colors.faint, fontSize: 12, textAlign: 'center' }}>Bước 1/2 · Mã 6 số sẽ được gửi tới email của bạn</Text>
    </View>
  );
}

// Quên mật khẩu: bước 1 nhập email/SĐT -> nhận mã 6 số; bước 2 nhập mã + mật khẩu mới
function ForgotForm({ getServer, setNotice, onDone }) {
  const [step, setStep] = useState(1);
  const [contact, setContact] = useState('');
  const [code, setCode] = useState('');
  const [pass, setPass] = useState('');
  const [again, setAgain] = useState('');
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [needAdmin, setNeedAdmin] = useState(false); // mã do admin nhắn / không tìm thấy tài khoản

  const sendCode = async () => {
    setNotice(null);
    if (!contact.trim()) return setErrors({ contact: 'Nhập email hoặc số điện thoại đã đăng ký' });
    setErrors({});
    setLoading(true);
    try {
      const r = await forgotPassword(getServer(), contact.trim());
      setNotice({ ok: true, text: r.message });
      setNeedAdmin(r.delivery === 'admin');
      setStep(2);
    } catch (e) {
      setNotice({ ok: false, text: e.message });
      setNeedAdmin(e.status === 404 || e.status === 403);
    } finally {
      setLoading(false);
    }
  };

  const submit = async () => {
    setNotice(null);
    const errs = {};
    if (!/^\d{6}$/.test(code.trim())) errs.code = 'Mã gồm 6 chữ số';
    if (pass.length < 6) errs.pass = 'Tối thiểu 6 ký tự';
    if (again !== pass) errs.again = 'Mật khẩu nhập lại không khớp';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setLoading(true);
    try {
      const r = await resetPassword(getServer(), { contact: contact.trim(), code: code.trim(), newPassword: pass });
      setNotice({ ok: true, text: r.message + (r.username ? ' (tài khoản: ' + r.username + ')' : '') });
      onDone();
    } catch (e) {
      setNotice({ ok: false, text: e.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <View>
      <Text style={s.contactTitle}>Lấy lại mật khẩu</Text>
      <Text style={[s.link, { marginBottom: 14, lineHeight: 19 }]}>
        {step === 1
          ? 'Nhập email hoặc số điện thoại đã dùng khi đăng ký. Mã 6 số sẽ gửi qua email; nếu dùng SĐT, quản trị viên sẽ nhắn mã qua SMS/Zalo.'
          : 'Nhập mã 6 số bạn nhận được (hiệu lực 15 phút) và mật khẩu mới.'}
      </Text>
      <Field label="Email hoặc số điện thoại" value={contact} onChangeText={(v) => { setContact(v); setStep(1); }} error={errors.contact}
        placeholder="VD: ban@gmail.com hoặc 0912345678" keyboardType="email-address" />
      {step === 1 ? (
        <Button title="Gửi mã khôi phục" variant="primary" onPress={sendCode} loading={loading} />
      ) : (
        <>
          <Field label="Mã khôi phục (6 số)" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} error={errors.code}
            placeholder="______" keyboardType="number-pad" />
          <Field label="Mật khẩu mới" value={pass} onChangeText={setPass} error={errors.pass} secureTextEntry />
          <Field label="Nhập lại mật khẩu mới" value={again} onChangeText={setAgain} error={errors.again} secureTextEntry returnKeyType="go" onSubmitEditing={submit} />
          <Button title="Đặt mật khẩu mới" variant="primary" onPress={submit} loading={loading} />
          <Pressable onPress={sendCode} disabled={loading} style={{ alignSelf: 'center', paddingVertical: 6 }}>
            <Text style={[s.link, { color: colors.accent, fontWeight: '600' }]}>Gửi lại mã</Text>
          </Pressable>
        </>
      )}
      {needAdmin ? (
        <View style={{ marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line }}>
          <Text style={[s.link, { marginBottom: 10 }]}>Liên hệ quản trị viên để nhận mã hoặc đặt lại mật khẩu:</Text>
          <AdminContact compact />
        </View>
      ) : null}
    </View>
  );
}

function ShowHide({ shown, onPress }) {
  return (
    <Pressable onPress={onPress} hitSlop={10}>
      <Text style={{ color: colors.cyan, fontSize: 13, fontWeight: '700' }}>{shown ? tr('Ẩn') : tr('Hiện')}</Text>
    </Pressable>
  );
}

function Field({ label, error, right, autoCapitalize = 'none', ...props }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.label}>{label}</Text>
      <View style={[s.inputWrap, error && { borderColor: colors.red }]}>
        <TextInput {...props} autoCapitalize={autoCapitalize} autoCorrect={false} placeholderTextColor={colors.faint} style={s.input} />
        {right}
      </View>
      {error ? <Text style={s.err}>{error}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  wrap: { width: '100%', maxWidth: 1160, alignSelf: 'center', paddingHorizontal: 20 },

  // Thanh thông tin
  nav: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line, zIndex: 5 },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 16, height: 66, width: '100%', maxWidth: 1240, alignSelf: 'center', paddingHorizontal: 24 },
  logo: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: colors.goldLight, fontSize: 15, fontWeight: '900', letterSpacing: -0.5 },
  brand: { color: colors.text, fontSize: 17, fontWeight: '800', letterSpacing: -0.3 },
  brandSub: { color: colors.muted, fontSize: 11.5, marginTop: 1 },
  links: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  navLink: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  navLinkText: { color: colors.text, fontSize: 14, fontWeight: '500' },
  sep: { width: 1, height: 18, backgroundColor: colors.line, marginHorizontal: 10 },
  hotline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hotDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.gold },
  hotText: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  langBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10 },
  langText: { color: colors.faint, fontSize: 13, fontWeight: '700' },
  langOn: { color: colors.accent },
  langSep: { color: colors.line, fontSize: 13 },
  btnGhost: { borderWidth: 1, borderColor: colors.accentLine, backgroundColor: colors.sunken, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  btnGhostText: { color: colors.accent, fontWeight: '700', fontSize: 14 },
  btnSolid: { backgroundColor: colors.accent, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10 },
  btnSolidText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },

  // Ảnh bìa
  hero: { backgroundColor: colors.dark, overflow: 'hidden' },
  heroGlow: { position: 'absolute', right: -160, top: -160, width: 520, height: 520, borderRadius: 260, backgroundColor: colors.goldGlow },
  heroRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 56 },
  heroCopy: { flex: 1, paddingRight: 48 },
  kicker: { color: colors.goldLight, fontSize: 12, fontWeight: '800', letterSpacing: 2.5 },
  heroTitle: { color: colors.onDark, fontSize: 48, lineHeight: 54, fontWeight: '800', letterSpacing: -1.5, marginTop: 14 },
  heroLead: { color: colors.onDarkMuted, fontSize: 16, lineHeight: 25, marginTop: 16, maxWidth: 540 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 26, paddingTop: 18, borderTopWidth: 1, borderTopColor: colors.darkLine },
  statN: { color: colors.goldLight, fontSize: 22, fontWeight: '800' },
  statT: { color: colors.onDarkMuted, fontSize: 12.5, marginTop: 2 },
  formCol: { width: 420 },

  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 24, padding: 24,
    shadowColor: '#0E1A2E', shadowOpacity: 0.12, shadowRadius: 30, shadowOffset: { width: 0, height: 12 }, elevation: 6 },
  cardTitle: { color: colors.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },

  // Các mục
  section: { paddingVertical: 56 },
  secKicker: { color: colors.gold, fontSize: 12, fontWeight: '800', letterSpacing: 2.5 },
  secTitle: { color: colors.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.8, marginTop: 8 },
  secLead: { color: colors.muted, fontSize: 15, lineHeight: 23, marginTop: 10, maxWidth: 620 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 26 },
  feat: { flexGrow: 1, minWidth: 150, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 20, padding: 20, alignItems: 'center' },
  featIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  featGlyph: { fontSize: 22, fontWeight: '900' },
  featTitle: { color: colors.text, fontSize: 15.5, fontWeight: '700', textAlign: 'center' },
  featText: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 6, textAlign: 'center' },
  band: { backgroundColor: colors.dark },
  step: { flexGrow: 1, minWidth: 220, borderWidth: 1, borderColor: colors.darkLine, borderRadius: 20, padding: 22, backgroundColor: colors.dark2 },
  stepNum: { color: colors.goldLight, fontSize: 28, fontWeight: '800' },
  stepTitle: { color: colors.onDark, fontSize: 17, fontWeight: '700', marginTop: 8 },
  stepText: { color: colors.onDarkMuted, fontSize: 13.5, lineHeight: 20, marginTop: 6 },
  bandBtn: { alignSelf: 'flex-start', backgroundColor: colors.goldLight, borderRadius: 14, paddingHorizontal: 24, paddingVertical: 14, marginTop: 26 },
  bandBtnText: { color: colors.dark, fontWeight: '800', fontSize: 15 },
  footer: { borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 22, alignItems: 'center' },
  footText: { color: colors.faint, fontSize: 12.5 },

  // Form
  label: { color: colors.muted, fontSize: 12.5, marginBottom: 6, fontWeight: '600' },
  inputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sunken, borderRadius: 14, paddingHorizontal: 14 },
  input: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 13, outlineStyle: 'none' },
  err: { color: colors.red, fontSize: 12, marginTop: 4 },
  alert: { backgroundColor: colors.redSoft, borderWidth: 1, borderColor: colors.redLine, borderRadius: 14, padding: 12, marginBottom: 12 },
  alertOk: { backgroundColor: colors.greenSoft, borderColor: colors.greenLine },
  alertText: { color: colors.red, fontSize: 13, lineHeight: 18 },
  link: { color: colors.muted, fontSize: 13 },
  contactTitle: { color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 4 },
});
