// =====================================================================
// LoginScreen.js — Màn hình đầu tiên, 2 tab:
//   - Đăng nhập: tài khoản + mật khẩu (máy chủ cloud gắn sẵn, không phải nhập địa chỉ)
//   - Đăng ký:   người mới gửi yêu cầu -> tài khoản "chờ duyệt"; quản trị viên duyệt
//                xong mới đăng nhập và điều khiển thiết bị được
// Mục "Nhà phát triển" (đổi máy chủ / MQTT trực tiếp) bị ẩn: bấm giữ logo 3 giây để hiện.
// =====================================================================
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Segmented } from '../components/ui';
import { normalizeServerUrl, register, validateServerUrl } from '../services/apiService';
import { defaultServerUrl } from '../config';
import { colors } from '../theme';

const USERNAME_RE = /^[a-zA-Z0-9_]{3,30}$/;

export default function LoginScreen({ device, onModeChange }) {
  const [tab, setTab] = useState('login');
  const [advanced, setAdvanced] = useState(false);
  // "Cửa sau" cho người phát triển: bấm giữ logo 3 giây mới hiện mục Nâng cao
  const [devMode, setDevMode] = useState(false);
  const [serverUrl, setServerUrl] = useState(device.backend?.serverUrl || '');
  const [notice, setNotice] = useState(null); // { ok, text } — thông báo dùng chung giữa 2 tab

  const server = () => normalizeServerUrl(advanced && serverUrl ? serverUrl : device.backend?.serverUrl || defaultServerUrl());

  return (
    <SafeAreaView style={s.safe}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.center} keyboardShouldPersistTaps="handled">
          <View style={s.box}>
            <Pressable
              onLongPress={() => {
                setDevMode((v) => !v);
                setAdvanced(false);
              }}
              delayLongPress={3000}
              style={[s.logo, devMode && { borderWidth: 1, borderColor: colors.cyan }]}
            >
              <Text style={{ fontSize: 34 }}>🏠</Text>
            </Pressable>
            <Text style={s.eyebrow}>IOT CONTROL CENTER</Text>
            <Text style={s.title}>ESP32 Smart Garage</Text>
            <Text style={s.lead}>Giám sát và điều khiển gara từ bất kỳ đâu.</Text>

            <View style={s.card}>
              <Segmented
                value={tab}
                onChange={(t) => { setTab(t); setNotice(null); }}
                options={[{ label: 'Đăng nhập', value: 'login' }, { label: 'Đăng ký', value: 'register' }]}
              />
              {notice ? (
                <View style={[s.alert, notice.ok && s.alertOk]}>
                  <Text style={[s.alertText, notice.ok && { color: '#9ff0cf' }]}>{notice.ok ? '✓ ' : '⚠ '}{notice.text}</Text>
                </View>
              ) : null}

              {tab === 'login' ? (
                <LoginForm
                  device={device}
                  initialUser={device.backend?.username || ''}
                  getServer={server}
                  advancedOk={() => !advanced || !validateServerUrl(serverUrl)}
                  setNotice={setNotice}
                />
              ) : (
                <RegisterForm
                  getServer={server}
                  setNotice={setNotice}
                  onDone={() => setTab('login')}
                />
              )}

              {devMode ? (
                <Pressable onPress={() => setAdvanced((v) => !v)} style={{ paddingVertical: 10 }}>
                  <Text style={s.link}>{advanced ? '▾' : '▸'} 🛠 Nhà phát triển: đổi máy chủ / MQTT trực tiếp</Text>
                </Pressable>
              ) : null}
              {devMode && advanced ? (
                <>
                  <Field
                    label="Địa chỉ máy chủ"
                    value={serverUrl}
                    onChangeText={setServerUrl}
                    error={serverUrl ? validateServerUrl(serverUrl) : ''}
                    placeholder="https://smart-garage-app.vercel.app"
                    keyboardType="url"
                  />
                  <Pressable onPress={() => onModeChange('mqtt')} style={{ paddingVertical: 6 }}>
                    <Text style={s.link}>📡 Chuyển sang chế độ MQTT trực tiếp (không cần đăng nhập)</Text>
                  </Pressable>
                </>
              ) : null}
            </View>

            <Text style={s.foot}>
              {tab === 'login'
                ? 'Chưa có tài khoản? Chọn "Đăng ký" để gửi yêu cầu, quản trị viên duyệt xong là dùng được.'
                : 'Sau khi đăng ký, quản trị viên sẽ duyệt và cấp quyền điều khiển thiết bị.'}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function LoginForm({ device, initialUser, getServer, advancedOk, setNotice }) {
  const [username, setUsername] = useState(initialUser);
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const errs = {};
    if (!username.trim()) errs.username = 'Nhập tên đăng nhập';
    if (!password) errs.password = 'Nhập mật khẩu';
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
      <Field label="Tên đăng nhập" value={username} onChangeText={(v) => { setUsername(v); setErrors((e) => ({ ...e, username: undefined })); }}
        error={errors.username} placeholder="Nhập tên đăng nhập" autoComplete="username" />
      <Field label="Mật khẩu" value={password} onChangeText={(v) => { setPassword(v); setErrors((e) => ({ ...e, password: undefined })); }}
        error={errors.password} placeholder="Nhập mật khẩu" secureTextEntry={!showPass} autoComplete="password"
        returnKeyType="go" onSubmitEditing={submit}
        right={<ShowHide shown={showPass} onPress={() => setShowPass((v) => !v)} />} />
      <Button title="Đăng nhập" variant="primary" onPress={submit} loading={loading} />
    </View>
  );
}

function RegisterForm({ getServer, setNotice, onDone }) {
  const [f, setF] = useState({ fullName: '', username: '', password: '', again: '', note: '' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const set = (k) => (v) => { setF((o) => ({ ...o, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };

  const submit = async () => {
    const errs = {};
    if (!f.fullName.trim()) errs.fullName = 'Nhập họ tên';
    if (!USERNAME_RE.test(f.username.trim())) errs.username = '3–30 ký tự, chỉ gồm chữ, số, dấu _';
    if (f.password.length < 6) errs.password = 'Tối thiểu 6 ký tự';
    if (f.again !== f.password) errs.again = 'Mật khẩu nhập lại không khớp';
    setErrors(errs);
    setNotice(null);
    if (Object.keys(errs).length) return;
    setLoading(true);
    try {
      const r = await register(getServer(), { username: f.username.trim(), password: f.password, fullName: f.fullName.trim(), note: f.note.trim() });
      setNotice({ ok: true, text: r.message || 'Đã gửi yêu cầu, chờ quản trị viên duyệt.' });
      onDone(); // quay về tab Đăng nhập, giữ thông báo
    } catch (e) {
      setNotice({ ok: false, text: e.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <View>
      <Field label="Họ tên" value={f.fullName} onChangeText={set('fullName')} error={errors.fullName} placeholder="VD: Nguyễn Văn A" autoCapitalize="words" />
      <Field label="Tên đăng nhập" value={f.username} onChangeText={set('username')} error={errors.username} placeholder="VD: nguyenvana" />
      <Field label="Mật khẩu (≥ 6 ký tự)" value={f.password} onChangeText={set('password')} error={errors.password} secureTextEntry />
      <Field label="Nhập lại mật khẩu" value={f.again} onChangeText={set('again')} error={errors.again} secureTextEntry />
      <Field label="Lời nhắn cho quản trị viên (không bắt buộc)" value={f.note} onChangeText={set('note')} placeholder="VD: Em là người nhà, cần mở cửa gara" />
      <Button title="Gửi yêu cầu đăng ký" variant="primary" onPress={submit} loading={loading} />
    </View>
  );
}

function ShowHide({ shown, onPress }) {
  return (
    <Pressable onPress={onPress} hitSlop={10}>
      <Text style={{ color: colors.cyan, fontSize: 13, fontWeight: '700' }}>{shown ? 'Ẩn' : 'Hiện'}</Text>
    </Pressable>
  );
}

function Field({ label, error, right, autoCapitalize = 'none', ...props }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.label}>{label}</Text>
      <View style={[s.inputWrap, error && { borderColor: colors.red }]}>
        <TextInput {...props} autoCapitalize={autoCapitalize} autoCorrect={false} placeholderTextColor="#5d6b85" style={s.input} />
        {right}
      </View>
      {error ? <Text style={s.err}>{error}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  center: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  box: { width: '100%', maxWidth: 420, alignSelf: 'center' },
  logo: { width: 64, height: 64, borderRadius: 18, backgroundColor: '#172b3b', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  eyebrow: { color: colors.cyan, fontSize: 11, letterSpacing: 2, fontWeight: '800' },
  title: { color: colors.text, fontSize: 28, fontWeight: '800', marginTop: 4 },
  lead: { color: colors.muted, fontSize: 14, marginTop: 6, marginBottom: 20, lineHeight: 20 },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 18 },
  label: { color: colors.muted, fontSize: 12, marginBottom: 6, fontWeight: '600' },
  inputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.line, backgroundColor: '#0b1221', borderRadius: 12, paddingHorizontal: 12 },
  input: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 13 },
  err: { color: colors.red, fontSize: 12, marginTop: 4 },
  alert: { backgroundColor: '#421d2a', borderWidth: 1, borderColor: '#743447', borderRadius: 10, padding: 10, marginBottom: 12 },
  alertOk: { backgroundColor: '#12382f', borderColor: '#285d51' },
  alertText: { color: '#ffabb6', fontSize: 13, lineHeight: 18 },
  link: { color: colors.muted, fontSize: 13 },
  foot: { color: '#62728d', fontSize: 12, textAlign: 'center', marginTop: 16, lineHeight: 18 },
});
