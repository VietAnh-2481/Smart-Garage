// Tab "Cài đặt": chọn chế độ (Cloud / MQTT trực tiếp), tài khoản, cấu hình broker, nhật ký
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { Button, Card, Row, Segmented, Tag, Toggle, styles } from '../components/ui';
import { validateSettings } from '../services/validators';
import { ConnState } from '../services/mqttService';
import { DEFAULT_SETTINGS } from '../config';
import { colors } from '../theme';

const CONN_TEXT = {
  [ConnState.IDLE]: 'Chưa kết nối',
  [ConnState.CONNECTING]: 'Đang kết nối...',
  [ConnState.CONNECTED]: 'Đã kết nối',
  [ConnState.RECONNECTING]: 'Đang thử kết nối lại...',
  [ConnState.ERROR]: 'Lỗi',
};

function MqttSettings({ device }) {
  const [form, setForm] = useState(device.settings || DEFAULT_SETTINGS);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (device.settings) setForm(device.settings);
  }, [device.settings]);

  const set = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const save = async () => {
    const errs = validateSettings(form);
    setErrors(errs);
    if (Object.keys(errs).length) {
      Alert.alert('Cấu hình chưa hợp lệ', Object.values(errs).join('\n'));
      return;
    }
    await device.updateSettings({
      host: form.host.trim(),
      port: String(Number(form.port)),
      tls: !!form.tls,
      username: form.username.trim(),
      password: form.password,
      topicBase: form.topicBase.trim(),
    });
  };

  const st = device.conn.state;
  return (
    <View>
      <Card title="Trạng thái" right={<Tag text={CONN_TEXT[st]} on={st === ConnState.CONNECTED} danger={st === ConnState.RECONNECTING} />}>
        <Row label="MQTT Broker" sub={device.conn.detail || (device.settings?.host ? `${device.settings.tls ? 'wss' : 'ws'}://${device.settings.host}:${device.settings.port}` : 'Chưa cấu hình')} right={<Tag text={device.brokerOnline ? 'OK' : 'LỖI'} on={device.brokerOnline} danger={!device.brokerOnline} />} />
        <Row label="ESP32" sub={device.deviceStatus === 'offline' ? 'Broker báo ESP32 offline (LWT)' : 'Gửi trạng thái mỗi 2 giây'} right={<Tag text={device.deviceOnline ? 'ONLINE' : 'OFFLINE'} on={device.deviceOnline} danger={!device.deviceOnline} />} />
        <View style={{ height: 10 }} />
        <Button title="Kết nối lại ngay" onPress={device.reconnect} disabled={device.brokerOnline || !device.settings?.host} />
      </Card>

      <Card title="Cấu hình MQTT Broker">
        <Text style={[styles.muted, { marginBottom: 10 }]}>
          Mosquitto trên máy tính: IP máy, cổng 9001, tắt TLS (cùng Wi-Fi).{'\n'}HiveMQ Cloud: Cluster URL, cổng 8884, bật TLS (dùng ở đâu cũng được).
        </Text>
        <Field label="IP / tên máy broker" value={form.host} onChangeText={set('host')} error={errors.host} placeholder="172.20.10.2 hoặc xxxx.hivemq.cloud" keyboardType="url" />
        <Field label="Cổng WebSocket" value={String(form.port)} onChangeText={set('port')} error={errors.port} placeholder="9001" keyboardType="number-pad" />
        <Row label="Bảo mật TLS (wss)" sub="Bắt buộc với HiveMQ Cloud" right={<Toggle value={form.tls} onValueChange={(v) => setForm((f) => ({ ...f, tls: v }))} />} />
        <View style={{ height: 10 }} />
        <Field label="Tài khoản" value={form.username} onChangeText={set('username')} error={errors.username} placeholder="app" />
        <Field label="Mật khẩu" value={form.password} onChangeText={set('password')} error={errors.password} placeholder="app123" secureTextEntry />
        <Field label="Topic gốc" value={form.topicBase} onChangeText={set('topicBase')} error={errors.topicBase} placeholder="garage/esp32" />
        <Button title="Lưu và kết nối" variant="primary" onPress={save} />
        <Text style={styles.sub}>Mật khẩu được lưu mã hoá trong Keychain/Keystore của điện thoại.</Text>
      </Card>

      {device.topics ? (
        <Card title="Topic đang dùng">
          <Text style={styles.muted}>📥 Subscribe: {device.topics.state}{'\n'}📥 Subscribe: {device.topics.status}{'\n'}📥 Subscribe: {device.topics.event}{'\n'}📤 Publish: {device.topics.cmdControl}{'\n'}📤 Publish: {device.topics.cmdSecurity}</Text>
        </Card>
      ) : null}

    </View>
  );
}

export default function SettingsScreen({ device, onModeChange }) {
  return (
    <View>
      <Card title="Chế độ kết nối">
        <Segmented
          value={device.mode}
          onChange={(m) => m !== device.mode && onModeChange(m)}
          options={[
            { label: '☁️ Cloud', value: 'backend' },
            { label: '📡 MQTT trực tiếp', value: 'mqtt' },
          ]}
        />
        <Text style={styles.muted}>
          {device.mode === 'backend'
            ? 'Đăng nhập tài khoản, dùng ở bất kỳ đâu có Internet. Realtime từ HiveMQ Cloud, lệnh và lịch sử qua máy chủ Vercel.'
            : 'App tự kết nối broker (Mosquitto ws 9001 hoặc HiveMQ wss 8884), tự subscribe/publish topic. Không có lịch sử.'}
        </Text>
      </Card>
      {device.mode === 'backend' ? <AccountSettings device={device} /> : <MqttSettings device={device} />}
      <LogsCard device={device} />
    </View>
  );
}

// ---------------- Chế độ Cloud: tài khoản, đổi mật khẩu, quản lý người dùng ----------------
function AccountSettings({ device }) {
  const u = device.user || {};
  return (
    <View>
      <Card title="Tài khoản" right={<Tag text={u.role === 'admin' ? 'QUẢN TRỊ' : 'NGƯỜI DÙNG'} on />}>
        <Row label={u.username || device.backend?.username || '--'} sub={'Máy chủ: ' + (device.backend?.serverUrl || '')} />
        <Row label="Máy chủ" right={<Tag text={device.apiOnline ? 'OK' : 'LỖI'} on={device.apiOnline} danger={!device.apiOnline} />} />
        <Row label="MQTT Broker (realtime)" sub={device.conn.detail || undefined} right={<Tag text={device.brokerOnline ? 'OK' : 'LỖI'} on={device.brokerOnline} danger={!device.brokerOnline} />} />
        <Row label="ESP32" right={<Tag text={device.deviceOnline ? 'ONLINE' : 'OFFLINE'} on={device.deviceOnline} danger={!device.deviceOnline} />} />
        <View style={{ height: 10 }} />
        <Button title="Kết nối lại ngay" onPress={device.reconnect} disabled={device.brokerOnline && device.apiOnline} />
        <Button title="Đăng xuất" variant="danger" onPress={device.logout} />
      </Card>
      <ChangePassword device={device} />
      {u.role === 'admin' ? <UserAdmin device={device} /> : null}
    </View>
  );
}

function ChangePassword({ device }) {
  const [oldPassword, setOld] = useState('');
  const [newPassword, setNew] = useState('');
  const [again, setAgain] = useState('');
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(false);
  const submit = async () => {
    if (newPassword.length < 6) return setMsg({ err: true, text: 'Mật khẩu mới tối thiểu 6 ký tự' });
    if (newPassword !== again) return setMsg({ err: true, text: 'Nhập lại mật khẩu mới không khớp' });
    setLoading(true);
    try {
      await device.api('/auth/password', { method: 'POST', body: { oldPassword, newPassword } });
      setOld(''); setNew(''); setAgain('');
      setMsg({ err: false, text: 'Đã đổi mật khẩu' });
    } catch (e) {
      setMsg({ err: true, text: e.message });
    } finally {
      setLoading(false);
    }
  };
  return (
    <Card title="🔑 Đổi mật khẩu">
      <Field label="Mật khẩu hiện tại" value={oldPassword} onChangeText={setOld} secureTextEntry />
      <Field label="Mật khẩu mới (≥ 6 ký tự)" value={newPassword} onChangeText={setNew} secureTextEntry />
      <Field label="Nhập lại mật khẩu mới" value={again} onChangeText={setAgain} secureTextEntry />
      {msg ? <Text style={{ color: msg.err ? colors.red : colors.green, marginBottom: 10 }}>{msg.text}</Text> : null}
      <Button title="Đổi mật khẩu" onPress={submit} loading={loading} disabled={!oldPassword || !newPassword} />
    </Card>
  );
}

// Quản trị viên cấp tài khoản cho người khác (gia đình, bạn cùng nhóm...)
function UserAdmin({ device }) {
  const [users, setUsers] = useState([]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('user');
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(false);
  const api = device.api;

  const load = useCallback(() => {
    api('/auth/users').then((r) => setUsers(r.data)).catch((e) => setMsg({ err: true, text: e.message }));
  }, [api]);
  useEffect(() => { load(); }, [load]);

  const create = async () => {
    setLoading(true);
    try {
      await api('/auth/users', { method: 'POST', body: { username: username.trim(), password, role } });
      setMsg({ err: false, text: `Đã tạo tài khoản ${username.trim()}` });
      setUsername(''); setPassword('');
      load();
    } catch (e) {
      setMsg({ err: true, text: e.message });
    } finally {
      setLoading(false);
    }
  };
  const remove = (name) => {
    const doIt = async () => {
      try {
        await api('/auth/users/' + encodeURIComponent(name), { method: 'DELETE' });
        load();
      } catch (e) {
        setMsg({ err: true, text: e.message });
      }
    };
    if (Platform.OS === 'web') {
      if (window.confirm(`Xoá tài khoản ${name}?`)) doIt();
    } else {
      Alert.alert('Xoá tài khoản', `Xoá tài khoản ${name}?`, [{ text: 'Huỷ' }, { text: 'Xoá', style: 'destructive', onPress: doIt }]);
    }
  };

  return (
    <Card title="👥 Quản lý tài khoản" right={<Text style={styles.sub}>{users.length} tài khoản</Text>}>
      {users.map((x) => (
        <Row
          key={x.id}
          label={x.username}
          sub={`${x.role === 'admin' ? 'Quản trị' : 'Người dùng'} · tạo ${x.created_at}`}
          right={x.username === device.user?.username ? <Tag text="BẠN" on /> : (
            <Pressable onPress={() => remove(x.username)} hitSlop={8}><Text style={{ color: colors.red, fontWeight: '700' }}>Xoá</Text></Pressable>
          )}
        />
      ))}
      <View style={{ height: 12 }} />
      <Text style={[styles.rowLabel, { marginBottom: 8 }]}>Cấp tài khoản mới</Text>
      <Field label="Tên đăng nhập (3–30 ký tự chữ/số/_)" value={username} onChangeText={setUsername} />
      <Field label="Mật khẩu (≥ 6 ký tự)" value={password} onChangeText={setPassword} secureTextEntry />
      <Segmented value={role} onChange={setRole} options={[{ label: 'Người dùng', value: 'user' }, { label: 'Quản trị', value: 'admin' }]} />
      {msg ? <Text style={{ color: msg.err ? colors.red : colors.green, marginBottom: 10 }}>{msg.text}</Text> : null}
      <Button title="Tạo tài khoản" variant="primary" onPress={create} loading={loading} disabled={!username.trim() || !password} />
    </Card>
  );
}

function LogsCard({ device }) {
  return (
    <Card title="📋 Nhật ký" right={<Text style={styles.sub}>{device.logs.length} sự kiện</Text>}>
        {device.logs.length === 0 ? (
          <Text style={styles.muted}>Chưa có sự kiện.</Text>
        ) : (
          device.logs.map((l) => (
            <View key={l.id} style={{ flexDirection: 'row', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#202d45' }}>
              <Text style={{ color: '#70809c', fontSize: 12, width: 62 }}>{l.time}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: l.cat === 'LOI' || l.cat === 'BAO_DONG' ? colors.red : colors.cyan, fontSize: 10, fontWeight: '700' }}>{l.cat}</Text>
                <Text style={{ color: colors.text, fontSize: 13 }}>{l.msg}</Text>
              </View>
            </View>
          ))
        )}
        <View style={{ height: 10 }} />
        <Button title="Xoá nhật ký" onPress={device.clearLogs} disabled={!device.logs.length} />
      </Card>
  );
}

function Field({ label, error, ...props }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={styles.sub}>{label}</Text>
      <TextInput
        {...props}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={colors.muted}
        style={{
          marginTop: 5,
          borderWidth: 1,
          borderColor: error ? colors.red : colors.line,
          backgroundColor: '#0b1221',
          color: colors.text,
          borderRadius: 10,
          padding: 12,
          fontSize: 15,
        }}
      />
      {error ? <Text style={{ color: colors.red, fontSize: 12, marginTop: 3 }}>{error}</Text> : null}
    </View>
  );
}
