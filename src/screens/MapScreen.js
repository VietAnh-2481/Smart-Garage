// =====================================================================
// MapScreen.js — Bản đồ & địa chỉ nhà xe
//   - Bản đồ Google Maps nhúng ngay trong trang (bản web); điện thoại: bấm mở Google Maps
//   - Nút: Mở Google Maps · Chỉ đường (từ vị trí hiện tại) · Sao chép địa chỉ · Gọi hotline
//   - Admin: sửa tên, địa chỉ, toạ độ (tuỳ chọn), giờ mở cửa, ghi chú
//   Không cần API key: dùng link nhúng / link tìm kiếm công khai của Google Maps.
// =====================================================================
import React, { createElement, useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { Button, Card, FadeIn, HoverLift, Hint } from '../components/ui';
import { ADMIN } from '../components/AdminContact';
import { PinIcon } from '../components/Icons';
// WebView chỉ dùng trên điện thoại (web dùng iframe) -> nạp có điều kiện
const WebView = Platform.OS === 'web' ? null : require('react-native-webview').WebView;
import { colors } from '../theme';

const enc = encodeURIComponent;
const queryOf = (loc) => (loc.lat !== null && loc.lat !== undefined && loc.lng !== null && loc.lng !== undefined ? `${loc.lat},${loc.lng}` : loc.address);

export default function MapScreen({ device }) {
  const [loc, setLoc] = useState(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const admin = device.user?.role === 'admin' || device.mode === 'mqtt';

  const load = useCallback(() => {
    if (!device.api) { setLoc({ name: 'Nhà xe N7-ST23A', address: '', hours: 'Mở cửa 24/7' }); return; }
    device.api('/settings/location').then((r) => setLoc(r.data)).catch((e) => setErr(e.message));
  }, [device.api]);
  useEffect(() => { load(); }, [load]);

  if (!loc) return <Card title="Bản đồ & địa chỉ"><Hint>{err || 'Đang tải...'}</Hint></Card>;

  const q = queryOf(loc);
  const has = !!q;
  const openMaps = () => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${enc(q)}`);
  const directions = () => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${enc(q)}&travelmode=driving`);
  const copy = async () => {
    try {
      if (Platform.OS === 'web' && navigator.clipboard) await navigator.clipboard.writeText(loc.address || q);
      setCopied(true); setTimeout(() => setCopied(false), 1500);
    } catch { /* trình duyệt chặn sao chép */ }
  };

  const s = device.state || {};
  const freeText = s.slot === null || s.slot === undefined ? null : `${s.slotsFree ?? (s.slot ? 0 : 1)}/${s.slotsTotal ?? 1} chỗ trống`;

  return (
    <View>
      {/* Bản đồ */}
      <FadeIn style={st.mapWrap}>
        {has ? (
          Platform.OS === 'web' ? (
            createElement('iframe', {
              title: 'Bản đồ nhà xe',
              src: `https://www.google.com/maps?q=${enc(q)}&z=17&output=embed`,
              style: { width: '100%', height: '100%', border: 0, display: 'block' },
              loading: 'lazy',
              referrerPolicy: 'no-referrer-when-downgrade',
              allowFullScreen: true,
            })
          ) : (
            // Điện thoại: bản đồ Google thật hiển thị ngay trong app (WebView)
            <WebView
              source={{ html: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#eee}iframe{border:0;width:100%;height:100%}</style></head><body><iframe src="https://www.google.com/maps?q=${enc(q)}&z=17&output=embed" allowfullscreen></iframe></body></html>` }}
              style={{ flex: 1, backgroundColor: colors.surfaceAlt }}
              originWhitelist={['*']}
              javaScriptEnabled
              domStorageEnabled
              setSupportMultipleWindows={false}
              onShouldStartLoadWithRequest={(r) => {
                // Bấm "Xem bản đồ lớn hơn" / "Chỉ đường" trong khung -> mở ứng dụng Google Maps
                if (r.url.startsWith('about:') || r.url.includes('output=embed') || r.url.includes('/maps/embed')) return true;
                if (r.navigationType === 'click') { Linking.openURL(r.url); return false; }
                return true;
              }}
            />
          )
        ) : (
          <View style={st.mapNative}>
            <PinIcon size={54} color={colors.faint} hole={colors.surfaceAlt} />
            <Text style={[st.mapNativeText, { fontWeight: '800', color: colors.text, fontSize: 16 }]}>Chưa có địa chỉ nhà xe</Text>
            <Text style={st.mapNativeText}>{admin ? 'Nhập địa chỉ ở khung "Cập nhật địa chỉ" bên dưới — bản đồ Google sẽ hiện ngay, không cần API key.' : 'Quản trị viên chưa cập nhật địa chỉ. Bạn vẫn có thể gọi hotline để được chỉ đường.'}</Text>
          </View>
        )}
        {has ? (
          <Pressable onPress={openMaps} style={({ hovered }) => [st.openBtn, hovered && { opacity: 0.9 }]}>
            <Text style={st.openText}>Mở trong Google Maps ↗</Text>
          </Pressable>
        ) : null}
        {/* Thẻ thông tin nổi trên bản đồ */}
        <View style={st.floatCard} pointerEvents="box-none">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={st.pinBox}><PinIcon size={22} color={colors.goldLight} hole={colors.dark} /></View>
            <View style={{ flex: 1 }}>
              <Text style={st.placeName} numberOfLines={1}>{loc.name}</Text>
              <Text style={st.placeAddr} numberOfLines={2}>{loc.address || (has ? q : 'Chưa có địa chỉ')}</Text>
            </View>
          </View>
          <View style={st.chips}>
            <View style={[st.chip, { backgroundColor: colors.greenSoft }]}><Text style={[st.chipText, { color: colors.green }]}>● {loc.hours || 'Mở cửa 24/7'}</Text></View>
            {freeText ? <View style={[st.chip, { backgroundColor: colors.accentSoft }]}><Text style={[st.chipText, { color: colors.accent }]}>{freeText}</Text></View> : null}
          </View>
        </View>
      </FadeIn>

      {/* Hành động */}
      <View style={st.actions}>
        <Action label="Chỉ đường" sub="Từ vị trí của bạn" primary disabled={!has} onPress={directions} />
        <Action label="Mở Google Maps" sub="Xem vị trí, ảnh, đánh giá" disabled={!has} onPress={openMaps} />
        <Action label={copied ? 'Đã sao chép ✓' : 'Sao chép địa chỉ'} sub="Gửi cho bạn bè" disabled={!has} onPress={copy} />
        <Action label="Gọi hotline" sub={ADMIN.phoneText} onPress={() => Linking.openURL('tel:' + ADMIN.phone)} />
      </View>

      {loc.note ? (
        <Card title="Hướng dẫn tìm đường">
          <Text style={{ color: colors.text, fontSize: 14, lineHeight: 21 }}>{loc.note}</Text>
        </Card>
      ) : null}

      {admin && device.api ? <EditLocation device={device} loc={loc} onSaved={setLoc} /> : null}
    </View>
  );
}

function Action({ label, sub, onPress, primary, disabled }) {
  return (
    <HoverLift lift={5} outerStyle={{ flexGrow: 1, flexBasis: 200 }} style={[st.action, primary && { backgroundColor: colors.accent, borderColor: colors.accent }]} disabled={disabled}>
      <Pressable onPress={onPress} disabled={disabled} style={disabled && { opacity: 0.45 }}>
        <Text style={[st.actionLabel, primary && { color: '#FFFFFF' }]}>{label}</Text>
        <Text style={[st.actionSub, primary && { color: 'rgba(255,255,255,0.8)' }]}>{sub}</Text>
      </Pressable>
    </HoverLift>
  );
}

// Admin cập nhật địa chỉ (lưu trên máy chủ, mọi người cùng thấy)
function EditLocation({ device, loc, onSaved }) {
  const [f, setF] = useState({ name: loc.name || '', address: loc.address || '', lat: loc.lat ?? '', lng: loc.lng ?? '', hours: loc.hours || '', note: loc.note || '' });
  const [msg, setMsg] = useState(null);
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  const save = async () => {
    setMsg(null);
    try {
      const r = await device.api('/settings/location', { method: 'PUT', body: f });
      onSaved(r.data);
      setMsg({ ok: true, text: 'Đã lưu địa chỉ — mọi người sẽ thấy bản đồ mới' });
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  const useHere = () => {
    if (Platform.OS !== 'web' || !navigator.geolocation) return setMsg({ ok: false, text: 'Trình duyệt không hỗ trợ lấy vị trí' });
    navigator.geolocation.getCurrentPosition(
      (p) => setF((o) => ({ ...o, lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) })),
      () => setMsg({ ok: false, text: 'Không lấy được vị trí (hãy cho phép quyền vị trí)' }),
      { enableHighAccuracy: true, timeout: 10000 });
  };
  return (
    <Card title="Cập nhật địa chỉ (quản trị)" collapsible defaultOpen={!loc.address && loc.lat === null}>
      <Field label="Tên hiển thị" value={f.name} onChangeText={set('name')} placeholder="Nhà xe N7-ST23A" />
      <Field label="Địa chỉ" value={f.address} onChangeText={set('address')} placeholder="Số nhà, đường, phường, quận, thành phố" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Vĩ độ (tuỳ chọn)" value={String(f.lat)} onChangeText={set('lat')} placeholder="10.7769" keyboardType="numeric" /></View>
        <View style={{ flex: 1 }}><Field label="Kinh độ (tuỳ chọn)" value={String(f.lng)} onChangeText={set('lng')} placeholder="106.7009" keyboardType="numeric" /></View>
      </View>
      <Pressable onPress={useHere} style={{ marginBottom: 12 }}>
        <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>⌖ Lấy toạ độ vị trí hiện tại (đứng tại nhà xe)</Text>
      </Pressable>
      <Field label="Giờ mở cửa" value={f.hours} onChangeText={set('hours')} placeholder="Mở cửa 24/7" />
      <Field label="Hướng dẫn tìm đường (tuỳ chọn)" value={f.note} onChangeText={set('note')} placeholder="VD: Cổng sau toà N7, rẽ trái 20 m" />
      {msg ? <Text style={{ color: msg.ok ? colors.green : colors.red, marginBottom: 10 }}>{msg.text}</Text> : null}
      <Button title="Lưu địa chỉ" variant="primary" onPress={save} />
      <Hint>Có toạ độ thì bản đồ ghim chính xác hơn; không có thì Google tìm theo địa chỉ.</Hint>
    </Card>
  );
}

function Field({ label, ...props }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={{ color: colors.muted, fontSize: 12.5, fontWeight: '600', marginBottom: 5 }}>{label}</Text>
      <TextInput {...props} placeholderTextColor={colors.faint}
        style={{ borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sunken, color: colors.text, borderRadius: 12, padding: 12, fontSize: 15 }} />
    </View>
  );
}

const st = {
  mapWrap: { height: 420, borderRadius: 26, overflow: 'hidden', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surfaceAlt, marginBottom: 16 },
  mapNative: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt },
  mapPin: { fontSize: 44, color: colors.accent },
  mapNativeText: { color: colors.muted, fontSize: 14, marginTop: 6, textAlign: 'center', paddingHorizontal: 20 },
  openBtn: { position: 'absolute', top: 12, right: 12, backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  openText: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  floatCard: { position: 'absolute', left: 14, right: 14, bottom: 14, maxWidth: 460, backgroundColor: colors.surface, borderRadius: 20, padding: 14,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  pinBox: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center' },
  pinText: { color: colors.goldLight, fontSize: 20, fontWeight: '900' },
  placeName: { color: colors.text, fontSize: 16, fontWeight: '800' },
  placeAddr: { color: colors.muted, fontSize: 13, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { fontSize: 12, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
  action: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 16 },
  actionLabel: { color: colors.text, fontSize: 15.5, fontWeight: '800' },
  actionSub: { color: colors.muted, fontSize: 12.5, marginTop: 3 },
};
