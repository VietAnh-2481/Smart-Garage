// =====================================================================
// LoginScreen.js — Màn hình đầu tiên: chỉ cần tài khoản + mật khẩu.
// Máy chủ mặc định là bản cloud (Vercel) nên người dùng không phải nhập địa chỉ.
// Phần "Nâng cao" cho phép đổi máy chủ (ví dụ chạy thử trên máy trong mạng LAN).
// =====================================================================
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../components/ui';
import { validateServerUrl } from '../services/apiService';
import { colors } from '../theme';

export default function LoginScreen({ device, onModeChange }) {
  const [username, setUsername] = useState(device.backend?.username || '');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [serverUrl, setServerUrl] = useState(device.backend?.serverUrl || '');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const errs = {};
    if (!username.trim()) errs.username = 'Nhập tên đăng nhập';
    if (!password) errs.password = 'Nhập mật khẩu';
    if (advanced) {
      const e = validateServerUrl(serverUrl);
      if (e) errs.serverUrl = e;
    }
    setErrors(errs);
    setError('');
    if (Object.keys(errs).length) return;
    setLoading(true);
    try {
      await device.login(username, password, advanced ? serverUrl : undefined);
    } catch (e) {
      setError(e.message); // ví dụ "Sai tên đăng nhập hoặc mật khẩu"
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={s.safe}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.center} keyboardShouldPersistTaps="handled">
          <View style={s.box}>
            <View style={s.logo}><Text style={{ fontSize: 34 }}>🏠</Text></View>
            <Text style={s.eyebrow}>IOT CONTROL CENTER</Text>
            <Text style={s.title}>ESP32 Smart Garage</Text>
            <Text style={s.lead}>Đăng nhập để giám sát và điều khiển thiết bị từ bất kỳ đâu.</Text>

            <View style={s.card}>
              <Field
                label="Tên đăng nhập"
                value={username}
                onChangeText={(v) => { setUsername(v); setErrors((e) => ({ ...e, username: undefined })); }}
                error={errors.username}
                placeholder="Nhập tên đăng nhập"
                autoComplete="username"
                returnKeyType="next"
              />
              <Field
                label="Mật khẩu"
                value={password}
                onChangeText={(v) => { setPassword(v); setErrors((e) => ({ ...e, password: undefined })); }}
                error={errors.password}
                placeholder="Nhập mật khẩu"
                secureTextEntry={!showPass}
                autoComplete="password"
                returnKeyType="go"
                onSubmitEditing={submit}
                right={
                  <Pressable onPress={() => setShowPass((v) => !v)} hitSlop={10}>
                    <Text style={{ color: colors.cyan, fontSize: 13, fontWeight: '700' }}>{showPass ? 'Ẩn' : 'Hiện'}</Text>
                  </Pressable>
                }
              />

              {error ? <View style={s.alert}><Text style={s.alertText}>⚠ {error}</Text></View> : null}

              <Button title="Đăng nhập" variant="primary" onPress={submit} loading={loading} />

              <Pressable onPress={() => setAdvanced((v) => !v)} style={{ paddingVertical: 10 }}>
                <Text style={s.link}>{advanced ? '▾' : '▸'} Nâng cao: đổi máy chủ</Text>
              </Pressable>
              {advanced ? (
                <>
                  <Field
                    label="Địa chỉ máy chủ"
                    value={serverUrl}
                    onChangeText={(v) => { setServerUrl(v); setErrors((e) => ({ ...e, serverUrl: undefined })); }}
                    error={errors.serverUrl}
                    placeholder="https://smart-garage-app.vercel.app"
                    keyboardType="url"
                  />
                  <Pressable onPress={() => onModeChange('mqtt')} style={{ paddingVertical: 6 }}>
                    <Text style={s.link}>📡 Chuyển sang chế độ MQTT trực tiếp (không cần đăng nhập)</Text>
                  </Pressable>
                </>
              ) : null}
            </View>

            <Text style={s.foot}>Chưa có tài khoản? Liên hệ quản trị viên để được cấp.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, error, right, ...props }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.label}>{label}</Text>
      <View style={[s.inputWrap, error && { borderColor: colors.red }]}>
        <TextInput {...props} autoCapitalize="none" autoCorrect={false} placeholderTextColor="#5d6b85" style={s.input} />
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
  alertText: { color: '#ffabb6', fontSize: 13 },
  link: { color: colors.muted, fontSize: 13 },
  foot: { color: '#62728d', fontSize: 12, textAlign: 'center', marginTop: 16 },
});
