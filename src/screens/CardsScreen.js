// =====================================================================
// CardsScreen.js — Tab "Thẻ": kiểm soát ra vào nhà xe bằng thẻ RFID
//   - Lịch sử ra vào: ai quẹt thẻ, lúc nào, hợp lệ hay thẻ lạ (cảnh báo / báo động)
//   - Thẻ: client xem thẻ của mình; admin xem tất cả, duyệt / khoá / xoá
//   - Đăng ký thẻ: quẹt thẻ mới 1 lần ở đầu đọc -> thẻ hiện trong "Thẻ lạ vừa quét"
//       client bấm "Đây là thẻ của tôi" -> chờ admin duyệt
//       admin bấm "Thêm" và chọn chủ thẻ -> có hiệu lực ngay
//   Mỗi khi thẻ hợp lệ thay đổi, máy chủ gửi danh sách xuống ESP32 qua MQTT.
// =====================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { Button, Card, DayGroups, Hint, Row, Tag, styles } from '../components/ui';
import { colors } from '../theme';
import { RefreshButton } from '../components/Icons';

const STATUS_TEXT = { pending: 'CHỜ DUYỆT', active: 'HỢP LỆ', disabled: 'ĐÃ KHOÁ' };
const RESULT = {
  RFID: { text: 'VÀO', color: colors.green },
  CANH_BAO: { text: 'THẺ LẠ', color: colors.orange },
  BAO_DONG: { text: 'BÁO ĐỘNG', color: colors.red },
};

function confirmAction(title, message, onYes) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onYes();
  } else {
    Alert.alert(title, message, [{ text: 'Huỷ', style: 'cancel' }, { text: 'Đồng ý', onPress: onYes }]);
  }
}

// Kết quả đồng bộ xuống ESP32 trả về sau mỗi thay đổi thẻ
const deviceNote = (r) => (r?.device && !r.device.synced ? ' (chưa gửi được xuống ESP32: ' + r.device.error + ')' : '');

export default function CardsScreen({ device }) {
  if (device.mode !== 'backend') {
    return (
      <Card title="Thẻ ra vào">
        <Hint>Chỉ có ở chế độ Cloud.</Hint>
      </Card>
    );
  }
  return <CardsCloud device={device} />;
}

function CardsCloud({ device }) {
  const api = device.api;
  const admin = device.user?.role === 'admin';
  const [cards, setCards] = useState([]);
  const [unknown, setUnknown] = useState([]);
  const [access, setAccess] = useState([]);
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState(null);

  const load = useCallback(() => Promise.all([ // trả Promise -> nút làm mới quay tới khi tải xong
    api('/cards').then((r) => setCards(r.data)).catch((e) => setMsg({ err: true, text: e.message })),
    api('/cards/unknown').then((r) => setUnknown(r.data)).catch(() => {}),
    api('/cards/access?limit=30').then((r) => setAccess(r.data)).catch(() => {}),
    admin ? api('/auth/users').then((r) => setUsers(r.data.filter((u) => u.status === 'active'))).catch(() => {}) : null,
  ]), [api, admin]);
  useEffect(() => { load(); }, [load]);

  // Có người quẹt thẻ (bản tin trạng thái đổi cardMessage) -> tải lại lịch sử ra vào
  const cardMessage = device.state?.cardMessage;
  useEffect(() => {
    if (cardMessage) {
      const t = setTimeout(load, 2500); // chờ ESP32 gửi sự kiện lên máy chủ
      return () => clearTimeout(t);
    }
  }, [cardMessage, load]);

  const act = async (fn, okText) => {
    setMsg(null);
    try {
      const r = await fn();
      setMsg({ err: false, text: (r?.message || okText) + deviceNote(r) });
      load();
      device.reconnect(); // cập nhật số thẻ chờ duyệt trên tab
      return true;
    } catch (e) {
      setMsg({ err: true, text: e.message });
      return false;
    }
  };

  const pending = cards.filter((c) => c.status === 'pending');
  const others = cards.filter((c) => c.status !== 'pending');

  return (
    <View>
      {msg ? <Text style={{ color: msg.err ? colors.red : colors.green, marginBottom: 10 }}>{msg.text}</Text> : null}

      <AccessLog access={access} admin={admin} onRefresh={load} />

      {admin && pending.length ? (
        <Card title="Thẻ chờ duyệt" collapsible right={<Tag text={`${pending.length} thẻ`} danger />}>
          {pending.map((c) => (
            <View key={c.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line }}>
              {/* Ai xin duyệt + bằng chứng thẻ lạ đã quẹt ở cổng */}
              <Text style={styles.sub}>Người xin duyệt</Text>
              <Text style={styles.rowLabel}>{c.ownerName || c.ownerUsername} <Text style={styles.sub}>@{c.ownerUsername}</Text></Text>
              {c.ownerEmail || c.ownerPhone ? <Text style={styles.sub}>{[c.ownerEmail, c.ownerPhone].filter(Boolean).join(' · ')}</Text> : null}
              <Text style={[styles.sub, { marginTop: 4, color: colors.text }]}>Thẻ <Text style={{ fontWeight: '800' }}>{c.uid}</Text>{c.label ? ' · ' + c.label : ''} · gửi lúc {c.createdAt}</Text>
              <Text style={[styles.sub, { color: c.gateScans ? colors.green : colors.red }]}>
                {c.gateScans ? `Thẻ lạ đã quẹt ở cổng ${c.gateScans} lần · gần nhất ${c.lastSeen}` : 'Chưa thấy thẻ này quẹt ở cổng — cân nhắc trước khi duyệt'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <View style={{ flex: 1 }}>
                  <Button title="Duyệt" variant="primary" onPress={() => act(() => api('/cards/' + c.id, { method: 'PATCH', body: { status: 'active' } }), 'Đã duyệt thẻ ' + c.uid)} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button title="Từ chối" variant="danger" onPress={() => confirmAction('Từ chối thẻ?', c.uid, () => act(() => api('/cards/' + c.id, { method: 'DELETE' }), 'Đã từ chối thẻ ' + c.uid))} />
                </View>
              </View>
            </View>
          ))}
        </Card>
      ) : null}

      <Card square collapsible title={admin ? 'Tất cả thẻ' : 'Thẻ của tôi'} right={<Text style={styles.sub}>{(admin ? others : cards).length} thẻ</Text>}>
        {(admin ? others : cards).length === 0 ? (
          <Hint>{admin ? 'Chưa có thẻ nào.' : 'Bạn chưa có thẻ.'}</Hint>
        ) : (
          (admin ? others : cards).map((c) => (
            <View key={c.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowLabel}>{c.label || 'Thẻ ' + c.uid}</Text>
                  <Text style={styles.sub}>
                    {c.uid} · {c.ownerName || c.ownerUsername} (@{c.ownerUsername}){c.ownerStatus === 'disabled' ? ' · tài khoản bị khoá' : ''}
                  </Text>
                  <Text style={styles.sub}>Lần quẹt gần nhất: {c.lastUsed || 'chưa dùng'}</Text>
                </View>
                <Tag text={c.locked && c.status === 'active' ? 'CHỦ THẺ ĐÃ KHOÁ' : STATUS_TEXT[c.status]} on={c.status === 'active' && !c.locked} danger={c.status === 'disabled' || c.locked} />
              </View>
              {/* Chủ thẻ tự khoá khi quên / mất thẻ: thẻ không mở được cổng, chủ thẻ ra vào bằng mã QR ở cổng */}
              {c.status === 'active' && (c.ownerUsername === device.user?.username || !admin) ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, padding: 10, borderRadius: 12,
                  backgroundColor: c.locked ? colors.redSoft : colors.sunken }}>
                  <Text style={[styles.sub, { flex: 1, color: c.locked ? colors.red : colors.muted }]}>
                    {c.locked ? 'Thẻ đang khoá — quẹt thẻ sẽ bị từ chối. Ra vào bằng "Mã QR ở cổng" trong trang Gửi xe.' : 'Quên hoặc mất thẻ? Khoá ngay để người khác không dùng được.'}
                  </Text>
                  <Link text={c.locked ? 'Mở khoá' : 'Khoá thẻ'} danger={!c.locked}
                    onPress={() => act(() => api(`/cards/${c.id}/lock`, { method: 'POST', body: { locked: !c.locked } }), (c.locked ? 'Đã mở khoá thẻ ' : 'Đã khoá thẻ ') + (c.label || c.uid))} />
                </View>
              ) : null}
              {admin ? (
                <View style={{ flexDirection: 'row', gap: 16, marginTop: 8 }}>
                  <Link
                    text={c.status === 'active' ? 'Khoá thẻ' : 'Kích hoạt'}
                    danger={c.status === 'active'}
                    onPress={() => act(() => api('/cards/' + c.id, { method: 'PATCH', body: { status: c.status === 'active' ? 'disabled' : 'active' } }),
                      (c.status === 'active' ? 'Đã khoá thẻ ' : 'Đã kích hoạt thẻ ') + c.uid)}
                  />
                  <Link text="Xoá" danger onPress={() => confirmAction('Xoá thẻ?', `${c.uid} của ${c.ownerName || c.ownerUsername}`, () => act(() => api('/cards/' + c.id, { method: 'DELETE' }), 'Đã xoá thẻ ' + c.uid))} />
                </View>
              ) : c.status === 'pending' ? (
                <View style={{ marginTop: 8 }}>
                  <Link text="Huỷ yêu cầu" danger onPress={() => act(() => api('/cards/' + c.id, { method: 'DELETE' }), 'Đã huỷ yêu cầu')} />
                </View>
              ) : null}
            </View>
          ))
        )}
      </Card>

      {admin ? (
        <Card title="Đồng bộ thiết bị" collapsible defaultOpen={false}>
          <Hint style={{ marginBottom: 10 }}>Danh sách thẻ tự gửi xuống ESP32 qua MQTT (topic cmd/cards, retain) mỗi khi thay đổi. Chỉ bấm khi ESP32 không nhận thẻ mới.</Hint>
          <Button title="Gửi lại danh sách thẻ xuống ESP32" onPress={() => act(() => api('/cards/sync', { method: 'POST' }).then((r) => ({ message: `Đã gửi ${r.count} thẻ xuống ESP32` })), '')} />
        </Card>
      ) : null}

      <RegisterCard admin={admin} unknown={unknown} users={users} me={device.user?.username} act={act} api={api} onRefresh={load} />
    </View>
  );
}

function AccessLog({ access, admin, onRefresh }) {
  return (
    <Card square collapsible title="Lịch sử ra vào" right={<RefreshButton onPress={onRefresh} color={colors.cyan} label="Tải lại" />}>
      {access.length === 0 ? (
        <Hint>Chưa có lượt ra vào.</Hint>
      ) : (
        <DayGroups items={access} alertOf={(e) => e.type !== 'RFID'} render={(e) => {
          // Lượt quẹt hợp lệ nhưng thẻ đã bị xoá sau đó -> không còn biết chủ thẻ
          const deleted = e.type === 'RFID' && !e.ownerUsername;
          const r = deleted ? { text: 'THẺ ĐÃ XOÁ', color: colors.muted } : RESULT[e.type] || RESULT.RFID;
          const known = !!e.ownerUsername && e.type === 'RFID';
          return (
            <View key={e.id} style={{ flexDirection: 'row', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.line }}>
              <View style={{ width: 3, alignSelf: 'stretch', backgroundColor: r.color }} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: known ? colors.text : r.color, fontWeight: '700', fontSize: 14 }}>
                  {known ? `${e.ownerName || e.ownerUsername}` : deleted ? 'Thẻ đã bị xoá khỏi hệ thống' : 'Thẻ không hợp lệ'}
                  {known ? <Text style={styles.sub}>  @{e.ownerUsername}</Text> : null}
                </Text>
                <Text style={styles.sub}>
                  {e.ts} · thẻ {e.uid}{e.label ? ' (' + e.label + ')' : ''}
                </Text>
                {!known && admin ? <Text style={[styles.sub, { color: r.color }]}>{e.msg}</Text> : null}
              </View>
              <Text style={{ color: r.color, fontWeight: '800', fontSize: 11 }}>{r.text}</Text>
            </View>
          );
        }} />
      )}
    </Card>
  );
}

function RegisterCard({ admin, unknown, users, me, act, api, onRefresh }) {
  const [uid, setUid] = useState('');
  const [label, setLabel] = useState('');
  const [owner, setOwner] = useState(me || '');

  const submit = (cardUid) =>
    act(() => api('/cards', { method: 'POST', body: { uid: cardUid, label: label.trim(), ...(admin ? { ownerUsername: owner || me } : {}) } }),
      admin ? 'Đã thêm thẻ' : 'Đã gửi yêu cầu, chờ quản trị viên duyệt').then((ok) => { if (ok) { setUid(''); setLabel(''); } });

  return (
    <Card title={admin ? 'Thêm thẻ' : 'Đăng ký thẻ của tôi'} collapsible defaultOpen={false}>
      <Hint style={{ marginBottom: 10 }}>Quẹt thẻ mới 1 lần, rồi chọn thẻ ở danh sách bên dưới.</Hint>

      <Field label="Tên gợi nhớ cho thẻ (không bắt buộc)" value={label} onChangeText={setLabel} placeholder="VD: Thẻ xe máy, Móc khoá xanh" />

      {admin ? (
        <View style={{ marginBottom: 10 }}>
          <Text style={styles.sub}>Chủ thẻ</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
            {users.map((u) => (
              <Pressable key={u.id} onPress={() => setOwner(u.username)}
                style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 99, borderWidth: 1,
                  borderColor: owner === u.username ? colors.cyan : colors.line, backgroundColor: owner === u.username ? colors.accentSoft : 'transparent' }}>
                <Text style={{ color: owner === u.username ? colors.cyan : colors.muted, fontSize: 12, fontWeight: '700' }}>{u.fullName || u.username}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
        <Text style={styles.rowLabel}>Thẻ lạ vừa quét (24 giờ)</Text>
        <RefreshButton onPress={onRefresh} color={colors.cyan} label="Tải lại" />
      </View>
      {unknown.length === 0 ? (
        <Hint style={{ marginVertical: 8 }}>Chưa có thẻ nào. Quẹt thẻ rồi bấm nút làm mới.</Hint>
      ) : (
        unknown.map((u) => (
          <Row key={u.uid} label={u.uid} sub={`Quét ${u.scans} lần · gần nhất ${u.lastSeen}`}
            right={<Pressable onPress={() => submit(u.uid)} hitSlop={8}><Text style={{ color: colors.green, fontWeight: '800' }}>{admin ? 'Thêm' : 'Đây là thẻ của tôi'}</Text></Pressable>} />
        ))
      )}

      <View style={{ height: 12 }} />
      <Field label="Hoặc nhập mã thẻ (UID)" value={uid} onChangeText={setUid} placeholder="VD: 1D 34 E9 00" />
      <Button title={admin ? 'Thêm thẻ' : 'Gửi yêu cầu đăng ký'} variant="primary" disabled={!uid.trim()} onPress={() => submit(uid)} />
    </Card>
  );
}

function Link({ text, onPress, danger }) {
  return (
    <Pressable onPress={onPress} hitSlop={6}>
      <Text style={{ color: danger ? colors.red : colors.cyan, fontWeight: '700', fontSize: 13 }}>{text}</Text>
    </Pressable>
  );
}

function Field({ label, ...props }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={styles.sub}>{label}</Text>
      <TextInput {...props} autoCapitalize="none" autoCorrect={false} placeholderTextColor={colors.muted}
        style={{ marginTop: 5, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.sunken, color: colors.text, borderRadius: 12, padding: 12, fontSize: 15 }} />
    </View>
  );
}
