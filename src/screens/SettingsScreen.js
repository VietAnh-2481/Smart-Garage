// Tab "Cài đặt": chọn chế độ kết nối (Qua Backend / MQTT trực tiếp), cấu hình, đăng nhập, nhật ký
import React, { useEffect, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { Button, Card, Row, Segmented, Tag, styles } from '../components/ui';
import { validateSettings } from '../services/validators';
import { validateServerUrl } from '../services/apiService';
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
      username: form.username.trim(),
      password: form.password,
      topicBase: form.topicBase.trim(),
    });
  };

  const st = device.conn.state;
  return (
    <View>
      <Card title="Trạng thái" right={<Tag text={CONN_TEXT[st]} on={st === ConnState.CONNECTED} danger={st === ConnState.RECONNECTING} />}>
        <Row label="MQTT Broker" sub={device.conn.detail || (device.settings?.host ? `ws://${device.settings.host}:${device.settings.port}` : 'Chưa cấu hình')} right={<Tag text={device.brokerOnline ? 'OK' : 'LỖI'} on={device.brokerOnline} danger={!device.brokerOnline} />} />
        <Row label="ESP32" sub={device.deviceStatus === 'offline' ? 'Broker báo ESP32 offline (LWT)' : 'Gửi trạng thái mỗi 2 giây'} right={<Tag text={device.deviceOnline ? 'ONLINE' : 'OFFLINE'} on={device.deviceOnline} danger={!device.deviceOnline} />} />
        <View style={{ height: 10 }} />
        <Button title="Kết nối lại ngay" onPress={device.reconnect} disabled={device.brokerOnline || !device.settings?.host} />
      </Card>

      <Card title="Cấu hình MQTT Broker">
        <Text style={[styles.muted, { marginBottom: 10 }]}>
          Nhập IP máy tính đang chạy Mosquitto. Điện thoại, máy tính và ESP32 phải cùng một mạng Wi-Fi.
        </Text>
        <Field label="IP / tên máy broker" value={form.host} onChangeText={set('host')} error={errors.host} placeholder="172.20.10.2" keyboardType="numbers-and-punctuation" />
        <Field label="Cổng WebSocket" value={String(form.port)} onChangeText={set('port')} error={errors.port} placeholder="9001" keyboardType="number-pad" />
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
            { label: '🖥 Qua Backend', value: 'backend' },
            { label: '📡 MQTT trực tiếp', value: 'mqtt' },
          ]}
        />
        <Text style={styles.muted}>
          {device.mode === 'backend'
            ? 'ESP32 → MQTT → Backend Node.js → App. Có đăng nhập, lịch sử lưu database, dùng chung với website.'
            : 'App kết nối thẳng Mosquitto qua WebSocket (cổng 9001), subscribe/publish topic. Không có lịch sử.'}
        </Text>
      </Card>
      {device.mode === 'backend' ? <BackendSettings device={device} /> : <MqttSettings device={device} />}
      <LogsCard device={device} />
    </View>
  );
}

function BackendSettings({ device }) {
  const b = device.backend || {};
  const [serverUrl, setServerUrl] = useState(b.serverUrl || '');
  const [username, setUsername] = useState(b.username || 'admin');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (device.backend) {
      setServerUrl(device.backend.serverUrl || '');
      setUsername(device.backend.username || 'admin');
    }
  }, [device.backend]);

  const doLogin = async () => {
    const errs = {};
    const urlErr = validateServerUrl(serverUrl);
    if (urlErr) errs.serverUrl = urlErr;
    if (!username.trim()) errs.username = 'Nhập tên đăng nhập';
    if (!password) errs.password = 'Nhập mật khẩu';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setLoading(true);
    try {
      await device.login(serverUrl, username, password);
      setPassword('');
    } catch (e) {
      Alert.alert('Đăng nhập thất bại', e.message);
    } finally {
      setLoading(false);
    }
  };

  if (device.configured) {
    return (
      <Card title="Backend" right={<Tag text={device.wsOnline ? 'ĐÃ KẾT NỐI' : 'MẤT KẾT NỐI'} on={device.wsOnline} danger={!device.wsOnline} />}>
        <Row label="Địa chỉ" sub={b.serverUrl} />
        <Row label="Tài khoản" sub={device.user ? `${device.user.username} (${device.user.role})` : b.username} />
        <Row label="MQTT Broker (phía backend)" right={<Tag text={device.brokerOnline ? 'OK' : 'LỖI'} on={device.brokerOnline} danger={!device.brokerOnline} />} />
        <Row label="ESP32" right={<Tag text={device.deviceOnline ? 'ONLINE' : 'OFFLINE'} on={device.deviceOnline} danger={!device.deviceOnline} />} />
        {device.conn.detail ? <Text style={[styles.sub, { color: colors.red }]}>{device.conn.detail}</Text> : null}
        <View style={{ height: 10 }} />
        <Button title="Kết nối lại ngay" onPress={device.reconnect} disabled={device.wsOnline} />
        <Button title="Đăng xuất" variant="danger" onPress={device.logout} />
        <Text style={styles.sub}>Website cùng dữ liệu: mở {b.serverUrl} trên trình duyệt.</Text>
      </Card>
    );
  }

  return (
    <Card title="Đăng nhập backend">
      <Text style={[styles.muted, { marginBottom: 10 }]}>Nhập IP máy tính chạy backend (cổng 3000) và tài khoản đăng nhập.</Text>
      <Field label="Địa chỉ backend" value={serverUrl} onChangeText={(v) => { setServerUrl(v); setErrors((e) => ({ ...e, serverUrl: undefined })); }} error={errors.serverUrl} placeholder="172.20.10.2:3000" keyboardType="url" />
      <Field label="Tên đăng nhập" value={username} onChangeText={(v) => { setUsername(v); setErrors((e) => ({ ...e, username: undefined })); }} error={errors.username} placeholder="admin" />
      <Field label="Mật khẩu" value={password} onChangeText={(v) => { setPassword(v); setErrors((e) => ({ ...e, password: undefined })); }} error={errors.password} placeholder="Admin@123" secureTextEntry />
      <Button title="Đăng nhập" variant="primary" onPress={doLogin} loading={loading} />
      <Text style={styles.sub}>Token đăng nhập được lưu mã hoá (SecureStore).</Text>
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
