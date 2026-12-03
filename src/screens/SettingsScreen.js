// Tab "Cài đặt": chọn chế độ (Cloud / MQTT trực tiếp), tài khoản, cấu hình broker, nhật ký
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { Button, Card, Hint, isAdmin, Row, Segmented, ShowMore, Tag, Toggle, styles } from '../components/ui';
import { validateSettings } from '../services/validators';
import { ConnState } from '../services/mqttService';
import { DEFAULT_SETTINGS } from '../config';
import { colors } from '../theme';
import AppearanceCard from '../components/AppearanceCard';
import AppOptionsCard from '../components/AppOptionsCard';
import UpdateCard from '../components/UpdateCard';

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
          Mosquitto trên máy tính: IP máy, cổng 9001, tắt TLS (cùng Wi-Fi).{'\n'}EMQX Cloud: Address (…emqxsl.com), cổng 8084, bật TLS (dùng ở đâu cũng được).
        </Text>
        <Field label="IP / tên máy broker" value={form.host} onChangeText={set('host')} error={errors.host} placeholder="172.20.10.2 hoặc xxxx.emqxsl.com" keyboardType="url" />
        <Field label="Cổng WebSocket" value={String(form.port)} onChangeText={set('port')} error={errors.port} placeholder="9001" keyboardType="number-pad" />
        <Row label="Bảo mật TLS (wss)" sub="Bắt buộc với EMQX Cloud" right={<Toggle value={form.tls} onValueChange={(v) => setForm((f) => ({ ...f, tls: v }))} />} />
        <View style={{ height: 10 }} />
        <Field label="Tài khoản" value={form.username} onChangeText={set('username')} error={errors.username} placeholder="app" />
        <Field label="Mật khẩu" value={form.password} onChangeText={set('password')} error={errors.password} placeholder="app123" secureTextEntry />
        <Field label="Topic gốc" value={form.topicBase} onChangeText={set('topicBase')} error={errors.topicBase} placeholder="garage/esp32" />
        <Button title="Lưu và kết nối" variant="primary" onPress={save} />
        <Text style={styles.sub}>Mật khẩu được lưu mã hoá trong Keychain/Keystore của điện thoại.</Text>
      </Card>

      {device.topics ? (
        <Card title="Topic đang dùng">
          <Text style={styles.muted}>Subscribe: {device.topics.state}{'\n'}Subscribe: {device.topics.status}{'\n'}Subscribe: {device.topics.event}{'\n'}Publish: {device.topics.cmdControl}{'\n'}📤 Publish: {device.topics.cmdSecurity}</Text>
        </Card>
      ) : null}

    </View>
  );
}

export default function SettingsScreen({ device, onModeChange, go }) {
  return (
    <View>
      <AppearanceCard />
      <AppOptionsCard go={go} />
      <UpdateCard />
      {isAdmin(device) ? <Text style={{ color: colors.faint, fontSize: 12, fontWeight: '800', letterSpacing: 2.5, marginTop: 4, marginBottom: 8, marginLeft: 6 }}>QUẢN TRỊ HỆ THỐNG</Text> : null}
      {isAdmin(device) ? (
      <Card title="Chế độ kết nối" collapsible defaultOpen={device.mode === 'mqtt'}>
        <Segmented
          value={device.mode}
          onChange={(m) => m !== device.mode && onModeChange(m)}
          options={[
            { label: 'Cloud', value: 'backend' },
            { label: 'MQTT trực tiếp', value: 'mqtt' },
          ]}
        />
        <Hint>
          {device.mode === 'backend'
            ? 'Cloud: đăng nhập, realtime từ EMQX, lệnh và lịch sử qua Vercel.'
            : 'MQTT trực tiếp: app tự subscribe/publish topic trên broker (demo tiêu chí A2).'}
        </Hint>
      </Card>
      ) : null}
      {device.mode === 'backend' ? <AccountSettings device={device} /> : <MqttSettings device={device} />}
      {isAdmin(device) ? <LogsCard device={device} /> : null}
    </View>
  );
}

// ---------------- Chế độ Cloud: tài khoản, đổi mật khẩu, quản lý người dùng ----------------
function AccountSettings({ device }) {
  const u = device.user || {};
  return (
    <View>
      {u.role === 'admin' ? (
        <Card title="Kết nối hệ thống" collapsible defaultOpen={false}>
          <Row label="Máy chủ" sub={device.backend?.serverUrl} right={<Tag text={device.apiOnline ? 'OK' : 'LỖI'} on={device.apiOnline} danger={!device.apiOnline} />} />
          <Row label="MQTT Broker (realtime)" sub={device.conn.detail || 'EMQX Cloud · wss 8084 · tài khoản chỉ đọc'} right={<Tag text={device.brokerOnline ? 'OK' : 'LỖI'} on={device.brokerOnline} danger={!device.brokerOnline} />} />
          <Row label="ESP32" right={<Tag text={device.deviceOnline ? 'ONLINE' : 'OFFLINE'} on={device.deviceOnline} danger={!device.deviceOnline} />} />
          <View style={{ height: 10 }} />
          <Button title="Kết nối lại ngay" onPress={device.reconnect} disabled={device.brokerOnline && device.apiOnline} />
        </Card>
      ) : null}
      {u.role === 'admin' ? <ResetRequests device={device} /> : null}
      {u.role === 'admin' ? <UserAdmin device={device} /> : null}
    </View>
  );
}

// Họ tên hiển thị trên OLED ("XIN CHÀO ...") và lịch sử ra vào khi quẹt thẻ
export function EditName({ device, collapsible = true }) {
  const [name, setName] = useState(device.user?.fullName || '');
  const [msg, setMsg] = useState(null);
  useEffect(() => { setName(device.user?.fullName || ''); }, [device.user?.fullName]);
  const save = async () => {
    setMsg(null);
    try {
      const r = await device.api('/auth/me', { method: 'PATCH', body: { fullName: name.trim() } });
      setMsg({ err: false, text: 'Đã lưu họ tên' + (r.device && !r.device.synced ? ' (chưa gửi được xuống ESP32)' : '') });
      device.reconnect();
    } catch (e) {
      setMsg({ err: true, text: e.message });
    }
  };
  return (
    <Card title="Họ tên" collapsible={collapsible} defaultOpen={false}>
      <Field label="Hiện khi bạn quẹt thẻ" value={name} onChangeText={setName} autoCapitalize="words" />
      {msg ? <Text style={{ color: msg.err ? colors.red : colors.green, marginBottom: 10 }}>{msg.text}</Text> : null}
      <Button title="Lưu họ tên" onPress={save} disabled={!name.trim() || name.trim() === device.user?.fullName} />
    </Card>
  );
}

// Email / SĐT dùng để tự lấy lại mật khẩu khi quên
export function EditContact({ device, collapsible = true }) {
  const [email, setEmail] = useState(device.user?.email || '');
  const [phone, setPhone] = useState(device.user?.phone || '');
  const [msg, setMsg] = useState(null);
  useEffect(() => { setEmail(device.user?.email || ''); setPhone(device.user?.phone || ''); }, [device.user?.email, device.user?.phone]);
  const missing = !device.user?.email && !device.user?.phone;
  const save = async () => {
    setMsg(null);
    try {
      await device.api('/auth/me', { method: 'PATCH', body: { email: email.trim(), phone: phone.trim() } });
      setMsg({ err: false, text: 'Đã lưu thông tin liên hệ' });
      device.reconnect();
    } catch (e) {
      setMsg({ err: true, text: e.message });
    }
  };
  return (
    <Card title="Email & số điện thoại" collapsible={collapsible} defaultOpen={missing} right={missing ? <Tag text="CHƯA CÓ" danger /> : null}>
      <Hint style={{ marginBottom: 10 }}>Dùng để nhận mã khi bạn quên mật khẩu.</Hint>
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" placeholder="VD: ban@gmail.com" />
      <Field label="Số điện thoại" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="VD: 0912345678" />
      {msg ? <Text style={{ color: msg.err ? colors.red : colors.green, marginBottom: 10 }}>{msg.text}</Text> : null}
      <Button title="Lưu liên hệ" onPress={save} disabled={!email.trim() && !phone.trim()} />
    </Card>
  );
}

// Admin: yêu cầu quên mật khẩu chưa gửi được mã tự động (người dùng dùng SĐT hoặc chưa cấu hình email)
//   Bấm "Tạo mã" -> hiện mã 6 số -> nhắn cho người dùng qua SMS/Zalo theo SĐT đã đăng ký
export function ResetRequests({ device }) {
  const [rows, setRows] = useState([]);
  const [codes, setCodes] = useState({});
  const [err, setErr] = useState('');
  const load = () => device.api('/auth/resets').then((r) => setRows(r.data || [])).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [device.pendingResets]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows.length && !Object.keys(codes).length) return null;
  const makeCode = async (r) => {
    setErr('');
    try {
      const x = await device.api('/auth/resets/' + r.id + '/code', { method: 'POST' });
      setCodes((c) => ({ ...c, [r.id]: { ...r, code: x.code } }));
      setRows((list) => list.filter((y) => y.id !== r.id));
    } catch (e) { setErr(e.message); }
  };
  const dismiss = async (r) => {
    try { await device.api('/auth/resets/' + r.id, { method: 'DELETE' }); load(); } catch (e) { setErr(e.message); }
  };
  return (
    <Card title="Yêu cầu quên mật khẩu" right={rows.length ? <Tag text={rows.length + ' CHỜ'} danger /> : null}>
      {rows.map((r) => (
        <Row key={r.id} label={(r.fullName || r.username) + ' · @' + r.username}
          sub={(r.channel === 'phone' ? 'SĐT ' : 'Email ') + r.contact + ' · ' + r.createdAt}
          right={<View style={{ flexDirection: 'row', gap: 14 }}><Link text="Tạo mã" onPress={() => makeCode(r)} /><Link text="Bỏ qua" danger onPress={() => dismiss(r)} /></View>} />
      ))}
      {Object.values(codes).map((c) => (
        <View key={c.id} style={{ backgroundColor: colors.accentSoft, borderRadius: 14, padding: 14, marginTop: 10 }}>
          <Text style={{ color: colors.muted, fontSize: 12.5 }}>Mã cho @{c.username} — nhắn tới {c.phone || c.contact}{c.email ? ' / ' + c.email : ''}</Text>
          <Text selectable style={{ color: colors.text, fontSize: 30, fontWeight: '800', letterSpacing: 8, marginTop: 4 }}>{c.code}</Text>
          <Text style={{ color: colors.muted, fontSize: 12 }}>Hiệu lực 15 phút · mã chỉ hiện 1 lần</Text>
        </View>
      ))}
      {err ? <Text style={{ color: colors.red, marginTop: 8 }}>{err}</Text> : null}
    </Card>
  );
}

export function ChangePassword({ device, collapsible = true }) {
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
    <Card title="Đổi mật khẩu" collapsible={collapsible} defaultOpen={false}>
      <Field label="Mật khẩu hiện tại" value={oldPassword} onChangeText={setOld} secureTextEntry />
      <Field label="Mật khẩu mới (≥ 6 ký tự)" value={newPassword} onChangeText={setNew} secureTextEntry />
      <Field label="Nhập lại mật khẩu mới" value={again} onChangeText={setAgain} secureTextEntry />
      {msg ? <Text style={{ color: msg.err ? colors.red : colors.green, marginBottom: 10 }}>{msg.text}</Text> : null}
      <Button title="Đổi mật khẩu" onPress={submit} loading={loading} disabled={!oldPassword || !newPassword} />
    </Card>
  );
}

// ---------------- Quản trị người dùng (chỉ admin) ----------------
const ROLE_TEXT = { admin: 'Quản trị', client: 'Người dùng' };
const STATUS_TEXT = { pending: 'CHỜ DUYỆT', active: 'ĐANG DÙNG', disabled: 'ĐÃ KHOÁ' };

function confirmAction(title, message, onYes) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onYes();
  } else {
    Alert.alert(title, message, [{ text: 'Huỷ', style: 'cancel' }, { text: 'Đồng ý', onPress: onYes }]);
  }
}

function UserAdmin({ device }) {
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState(null);
  const [resetFor, setResetFor] = useState(null); // username đang đặt lại mật khẩu
  const [newPass, setNewPass] = useState('');
  const api = device.api;
  const setPendingCount = device.setPendingCount;

  const load = useCallback(() => {
    api('/auth/users')
      .then((r) => {
        setUsers(r.data);
        setPendingCount?.(r.data.filter((u) => u.status === 'pending').length);
      })
      .catch((e) => setMsg({ err: true, text: e.message }));
  }, [api, setPendingCount]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn, okText) => {
    setMsg(null);
    try {
      await fn();
      setMsg({ err: false, text: okText });
      load();
    } catch (e) {
      setMsg({ err: true, text: e.message });
    }
  };
  const patch = (u, body, okText) => act(() => api('/auth/users/' + encodeURIComponent(u.username), { method: 'PATCH', body }), okText);
  const remove = (u, title, okText) =>
    confirmAction(title, `${u.fullName || u.username} (${u.username})`, () =>
      act(() => api('/auth/users/' + encodeURIComponent(u.username), { method: 'DELETE' }), okText));

  const pending = users.filter((u) => u.status === 'pending');
  const others = users.filter((u) => u.status !== 'pending');
  const me = device.user?.username;

  return (
    <View>
      {msg ? <Text style={{ color: msg.err ? colors.red : colors.green, marginBottom: 10 }}>{msg.text}</Text> : null}

      <Card title="Yêu cầu đăng ký" right={<Tag text={`${pending.length} chờ duyệt`} on={!pending.length} danger={pending.length > 0} />}>
        {pending.length === 0 ? (
          <Text style={styles.muted}>Không có yêu cầu nào đang chờ.</Text>
        ) : (
          pending.map((u) => (
            <View key={u.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line }}>
              <Text style={styles.rowLabel}>{u.fullName || u.username}</Text>
              <Text style={styles.sub}>@{u.username} · gửi lúc {u.createdAt}</Text>
              {u.note ? <Text style={[styles.muted, { marginTop: 4 }]}>“{u.note}”</Text> : null}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <View style={{ flex: 1 }}>
                  <Button title="Duyệt" variant="primary" onPress={() => patch(u, { status: 'active' }, `Đã duyệt ${u.username} — có thể đăng nhập`)} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button title="Từ chối" variant="danger" onPress={() => remove(u, 'Từ chối và xoá yêu cầu đăng ký?', `Đã từ chối ${u.username}`)} />
                </View>
              </View>
            </View>
          ))
        )}
      </Card>

      <Card square title="Danh sách tài khoản" right={<Text style={styles.sub}>{others.length}</Text>} collapsible defaultOpen={false}>
        {others.map((u) => {
          const isMe = u.username === me;
          return (
            <View key={u.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowLabel}>{u.fullName || u.username}{isMe ? ' (bạn)' : ''}</Text>
                  <Text style={styles.sub}>@{u.username} · {ROLE_TEXT[u.role] || u.role} · tạo {u.createdAt}</Text>
                </View>
                <Tag text={STATUS_TEXT[u.status]} on={u.status === 'active'} danger={u.status === 'disabled'} />
              </View>
              {!isMe ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 8 }}>
                  <Link
                    text={u.role === 'admin' ? 'Hạ xuống Người dùng' : 'Cấp quyền Quản trị'}
                    onPress={() => confirmAction(
                      u.role === 'admin' ? 'Thu quyền quản trị?' : 'Cấp quyền quản trị?',
                      u.role === 'admin' ? `${u.username} sẽ không quản lý tài khoản được nữa.` : `${u.username} sẽ duyệt, tạo, khoá được tài khoản khác.`,
                      () => patch(u, { role: u.role === 'admin' ? 'client' : 'admin' }, 'Đã đổi quyền ' + u.username))}
                  />
                  <Link
                    text={u.status === 'disabled' ? 'Mở khoá' : 'Khoá'}
                    danger={u.status !== 'disabled'}
                    onPress={() => patch(u, { status: u.status === 'disabled' ? 'active' : 'disabled' }, (u.status === 'disabled' ? 'Đã mở khoá ' : 'Đã khoá ') + u.username)}
                  />
                  <Link text="Đặt lại mật khẩu" onPress={() => setResetFor(resetFor === u.username ? null : u.username)} />
                  <Link text="Xoá" danger onPress={() => remove(u, 'Xoá tài khoản?', 'Đã xoá ' + u.username)} />
                </View>
              ) : null}
              <Text style={[styles.sub, { marginTop: 4 }]}>
                {u.email || u.phone ? [u.email, u.phone].filter(Boolean).join(' · ') : 'Chưa khai báo email/SĐT — không tự lấy lại mật khẩu được'}
              </Text>
              {resetFor === u.username ? (
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end', marginTop: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Field label={`Mật khẩu mới cho @${u.username} (≥ 6 ký tự)`} value={newPass} onChangeText={setNewPass} secureTextEntry />
                  </View>
                  <View style={{ width: 110, marginBottom: 0 }}>
                    <Button title="Lưu" variant="primary" disabled={newPass.length < 6}
                      onPress={() => patch(u, { password: newPass }, `Đã đặt lại mật khẩu cho ${u.username} — báo mật khẩu mới cho họ`).then(() => { setResetFor(null); setNewPass(''); })} />
                  </View>
                </View>
              ) : null}
            </View>
          );
        })}
      </Card>

      <CreateUser device={device} onCreated={load} />
    </View>
  );
}

function Link({ text, onPress, danger }) {
  return (
    <Pressable onPress={onPress} hitSlop={6}>
      <Text style={{ color: danger ? colors.red : colors.cyan, fontWeight: '700', fontSize: 13 }}>{text}</Text>
    </Pressable>
  );
}

// Admin tạo thẳng tài khoản (đã duyệt sẵn), chọn vai trò Quản trị hoặc Người dùng
function CreateUser({ device, onCreated }) {
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('client');
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(false);

  const create = async () => {
    setLoading(true);
    setMsg(null);
    try {
      await device.api('/auth/users', { method: 'POST', body: { username: username.trim(), password, role, fullName: fullName.trim() } });
      setMsg({ err: false, text: `Đã tạo ${role === 'admin' ? 'quản trị viên' : 'người dùng'} ${username.trim()}` });
      setFullName(''); setUsername(''); setPassword('');
      onCreated();
    } catch (e) {
      setMsg({ err: true, text: e.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card title="Tạo tài khoản mới" collapsible defaultOpen={false}>
      <Field label="Họ tên" value={fullName} onChangeText={setFullName} />
      <Field label="Tên đăng nhập (3–30 ký tự chữ/số/_)" value={username} onChangeText={setUsername} />
      <Field label="Mật khẩu (≥ 6 ký tự)" value={password} onChangeText={setPassword} secureTextEntry />
      <Segmented value={role} onChange={setRole} options={[{ label: 'Người dùng', value: 'client' }, { label: 'Quản trị', value: 'admin' }]} />
      {msg ? <Text style={{ color: msg.err ? colors.red : colors.green, marginBottom: 10 }}>{msg.text}</Text> : null}
      <Button title="Tạo tài khoản" variant="primary" onPress={create} loading={loading} disabled={!username.trim() || !password} />
    </Card>
  );
}

function LogsCard({ device }) {
  return (
    <Card square title="Nhật ký hệ thống" right={<Text style={styles.sub}>{device.logs.length}</Text>} collapsible defaultOpen={device.mode === 'mqtt'}>
        {device.logs.length === 0 ? (
          <Text style={styles.muted}>Chưa có sự kiện.</Text>
        ) : (
          <ShowMore items={device.logs} initial={8} render={(l) => (
            <View key={l.id} style={{ flexDirection: 'row', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line }}>
              <Text style={{ color: colors.faint, fontSize: 12, width: 62 }}>{l.time}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: l.cat === 'LOI' || l.cat === 'BAO_DONG' ? colors.red : colors.cyan, fontSize: 10, fontWeight: '700' }}>{l.cat}</Text>
                <Text style={{ color: colors.text, fontSize: 13 }}>{l.msg}</Text>
              </View>
            </View>
          )} />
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
          backgroundColor: colors.sunken,
          color: colors.text,
          borderRadius: 12,
          padding: 12,
          fontSize: 15,
        }}
      />
      {error ? <Text style={{ color: colors.red, fontSize: 12, marginTop: 3 }}>{error}</Text> : null}
    </View>
  );
}
