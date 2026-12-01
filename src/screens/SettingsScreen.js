// Tab "Cài đặt": giao diện, chế độ kết nối, cấu hình, đăng nhập, nhật ký
import React, { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import {
  faGear,
  faServer,
  faWifi,
  faUser,
  faLock,
  faNetworkWired,
  faPlug,
  faRightFromBracket,
  faRotateRight,
  faTrash,
  faListUl,
  faMicrochip,
  faCircleNodes,
  faKey,
  faLink,
  faSun,
  faMoon,
  faCircleHalfStroke,
  faPalette,
} from '@fortawesome/free-solid-svg-icons';
import { Button, Card, Field, Row, Segmented, Tag, useStyles } from '../components/ui';
import { validateSettings } from '../services/validators';
import { validateServerUrl } from '../services/apiService';
import { ConnState } from '../services/mqttService';
import { DEFAULT_SETTINGS } from '../config';
import { useTheme } from '../theme';

const CONN_TEXT = {
  [ConnState.IDLE]: 'Chưa kết nối',
  [ConnState.CONNECTING]: 'Đang kết nối...',
  [ConnState.CONNECTED]: 'Đã kết nối',
  [ConnState.RECONNECTING]: 'Đang thử kết nối lại...',
  [ConnState.ERROR]: 'Lỗi',
};

function AppearanceCard() {
  const { colors, appearance, setAppearance, scheme } = useTheme();
  const styles = useStyles();
  return (
    <Card title="Giao diện" icon={faPalette} accent={colors.cyan}>
      <Segmented
        value={appearance}
        onChange={setAppearance}
        options={[
          { label: 'Sáng', value: 'light', icon: faSun },
          { label: 'Tối', value: 'dark', icon: faMoon },
          { label: 'Hệ thống', value: 'system', icon: faCircleHalfStroke },
        ]}
      />
      <Text style={styles.muted}>
        Đang dùng chế độ {scheme === 'light' ? 'sáng' : 'tối'}
        {appearance === 'system' ? ' (theo hệ thống)' : ''}. Tuỳ chọn được lưu trên máy.
      </Text>
    </Card>
  );
}

function MqttSettings({ device }) {
  const { colors } = useTheme();
  const styles = useStyles();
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
      <Card
        title="Trạng thái"
        icon={faPlug}
        accent={colors.cyan}
        right={<Tag text={CONN_TEXT[st]} on={st === ConnState.CONNECTED} danger={st === ConnState.RECONNECTING || st === ConnState.ERROR} />}
      >
        <Row
          label="MQTT Broker"
          sub={device.conn.detail || (device.settings?.host ? `ws://${device.settings.host}:${device.settings.port}` : 'Chưa cấu hình')}
          icon={faCircleNodes}
          iconColor={colors.cyan}
          right={<Tag text={device.brokerOnline ? 'OK' : 'LỖI'} on={device.brokerOnline} danger={!device.brokerOnline} />}
        />
        <Row
          label="ESP32"
          sub={device.deviceStatus === 'offline' ? 'Broker báo ESP32 offline (LWT)' : 'Gửi trạng thái mỗi 2 giây'}
          icon={faMicrochip}
          iconColor={colors.green}
          right={<Tag text={device.deviceOnline ? 'ONLINE' : 'OFFLINE'} on={device.deviceOnline} danger={!device.deviceOnline} />}
        />
        <View style={{ height: 10 }} />
        <Button
          title="Kết nối lại ngay"
          icon={faRotateRight}
          onPress={device.reconnect}
          disabled={device.brokerOnline || !device.settings?.host}
        />
      </Card>

      <Card title="Cấu hình MQTT Broker" icon={faNetworkWired} accent={colors.orange}>
        <Text style={[styles.muted, { marginBottom: 12 }]}>
          Nhập IP máy tính đang chạy Mosquitto. Điện thoại, máy tính và ESP32 phải cùng một mạng Wi-Fi.
        </Text>
        <Field label="IP / tên máy broker" icon={faWifi} value={form.host} onChangeText={set('host')} error={errors.host} placeholder="172.20.10.2" keyboardType="numbers-and-punctuation" />
        <Field label="Cổng WebSocket" icon={faLink} value={String(form.port)} onChangeText={set('port')} error={errors.port} placeholder="9001" keyboardType="number-pad" />
        <Field label="Tài khoản" icon={faUser} value={form.username} onChangeText={set('username')} error={errors.username} placeholder="app" />
        <Field label="Mật khẩu" icon={faKey} value={form.password} onChangeText={set('password')} error={errors.password} placeholder="app123" secureTextEntry />
        <Field label="Topic gốc" icon={faCircleNodes} value={form.topicBase} onChangeText={set('topicBase')} error={errors.topicBase} placeholder="garage/esp32" />
        <Button title="Lưu và kết nối" icon={faPlug} variant="primary" onPress={save} />
        <Text style={styles.sub}>Mật khẩu được lưu mã hoá trong Keychain/Keystore của điện thoại.</Text>
      </Card>

      {device.topics ? (
        <Card title="Topic đang dùng" icon={faListUl} accent={colors.purple}>
          <TopicLine direction="in" text={device.topics.state} />
          <TopicLine direction="in" text={device.topics.status} />
          <TopicLine direction="in" text={device.topics.event} />
          <TopicLine direction="out" text={device.topics.cmdControl} />
          <TopicLine direction="out" text={device.topics.cmdSecurity} />
        </Card>
      ) : null}
    </View>
  );
}

function TopicLine({ direction, text }) {
  const { colors } = useTheme();
  const isIn = direction === 'in';
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: colors.lineSoft,
      }}
    >
      <Tag text={isIn ? 'SUB' : 'PUB'} on={isIn} />
      <Text style={{ color: colors.textDim, fontSize: 12, flex: 1 }}>{text}</Text>
    </View>
  );
}

export default function SettingsScreen({ device, onModeChange }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View>
      <AppearanceCard />
      <Card title="Chế độ kết nối" icon={faGear} accent={colors.cyan}>
        <Segmented
          value={device.mode}
          onChange={(m) => m !== device.mode && onModeChange(m)}
          options={[
            { label: 'Backend', value: 'backend', icon: faServer },
            { label: 'MQTT', value: 'mqtt', icon: faWifi },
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
  const { colors } = useTheme();
  const styles = useStyles();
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
      <Card
        title="Backend"
        icon={faServer}
        accent={colors.green}
        right={<Tag text={device.wsOnline ? 'ĐÃ KẾT NỐI' : 'MẤT KẾT NỐI'} on={device.wsOnline} danger={!device.wsOnline} />}
      >
        <Row label="Địa chỉ" sub={b.serverUrl} icon={faLink} iconColor={colors.cyan} />
        <Row
          label="Tài khoản"
          sub={device.user ? `${device.user.username} (${device.user.role})` : b.username}
          icon={faUser}
          iconColor={colors.purple}
        />
        <Row
          label="MQTT Broker (phía backend)"
          icon={faCircleNodes}
          iconColor={colors.cyan}
          right={<Tag text={device.brokerOnline ? 'OK' : 'LỖI'} on={device.brokerOnline} danger={!device.brokerOnline} />}
        />
        <Row
          label="ESP32"
          icon={faMicrochip}
          iconColor={colors.green}
          right={<Tag text={device.deviceOnline ? 'ONLINE' : 'OFFLINE'} on={device.deviceOnline} danger={!device.deviceOnline} />}
        />
        {device.conn.detail ? <Text style={[styles.sub, { color: colors.red }]}>{device.conn.detail}</Text> : null}
        <View style={{ height: 10 }} />
        <Button title="Kết nối lại ngay" icon={faRotateRight} onPress={device.reconnect} disabled={device.wsOnline} />
        <Button title="Đăng xuất" icon={faRightFromBracket} variant="danger" onPress={device.logout} />
        <Text style={styles.sub}>Website cùng dữ liệu: mở {b.serverUrl} trên trình duyệt.</Text>
      </Card>
    );
  }

  return (
    <Card title="Đăng nhập backend" icon={faLock} accent={colors.cyan}>
      <Text style={[styles.muted, { marginBottom: 12 }]}>
        Nhập IP máy tính chạy backend (cổng 3000) và tài khoản đăng nhập.
      </Text>
      <Field
        label="Địa chỉ backend"
        icon={faServer}
        value={serverUrl}
        onChangeText={(v) => {
          setServerUrl(v);
          setErrors((e) => ({ ...e, serverUrl: undefined }));
        }}
        error={errors.serverUrl}
        placeholder="172.20.10.2:3000"
        keyboardType="url"
      />
      <Field
        label="Tên đăng nhập"
        icon={faUser}
        value={username}
        onChangeText={(v) => {
          setUsername(v);
          setErrors((e) => ({ ...e, username: undefined }));
        }}
        error={errors.username}
        placeholder="admin"
      />
      <Field
        label="Mật khẩu"
        icon={faKey}
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          setErrors((e) => ({ ...e, password: undefined }));
        }}
        error={errors.password}
        placeholder="Admin@123"
        secureTextEntry
      />
      <Button title="Đăng nhập" icon={faLock} variant="primary" onPress={doLogin} loading={loading} />
      <Text style={styles.sub}>Token đăng nhập được lưu mã hoá (SecureStore).</Text>
    </Card>
  );
}

function LogsCard({ device }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Card title="Nhật ký" icon={faListUl} accent={colors.muted} right={<Text style={styles.sub}>{device.logs.length} sự kiện</Text>}>
      {device.logs.length === 0 ? (
        <Text style={styles.muted}>Chưa có sự kiện.</Text>
      ) : (
        device.logs.map((l) => (
          <View
            key={l.id}
            style={{
              flexDirection: 'row',
              gap: 12,
              paddingVertical: 10,
              borderBottomWidth: 1,
              borderBottomColor: colors.lineSoft,
            }}
          >
            <Text style={{ color: colors.mutedSoft, fontSize: 12, width: 62, fontWeight: '600' }}>{l.time}</Text>
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  color: l.cat === 'LOI' || l.cat === 'BAO_DONG' ? colors.red : colors.cyan,
                  fontSize: 10,
                  fontWeight: '800',
                  letterSpacing: 0.4,
                  marginBottom: 2,
                }}
              >
                {l.cat}
              </Text>
              <Text style={{ color: colors.text, fontSize: 13, lineHeight: 18 }}>{l.msg}</Text>
            </View>
          </View>
        ))
      )}
      <View style={{ height: 10 }} />
      <Button title="Xoá nhật ký" icon={faTrash} onPress={device.clearLogs} disabled={!device.logs.length} />
    </Card>
  );
}
