// =====================================================================
// MapScreen.js — Bản đồ, tìm địa chỉ, chỉ đường & tiện ích quanh nhà xe
//   - 3 chế độ: Nhà xe · Tìm địa chỉ · Chỉ đường (vẽ tuyến đường ngay trong app)
//   - Tiện ích gần bãi xe: siêu thị, cà phê, cây xăng, rửa xe, ATM... (bấm là hiện trên bản đồ)
//   - "Vị trí của tôi": web dùng navigator.geolocation, điện thoại dùng expo-location
//   - Admin: sửa tên, địa chỉ, toạ độ, giờ mở cửa, ghi chú
//   Không cần API key: dùng link nhúng công khai của Google Maps (output=embed).
// =====================================================================
import React, { createElement, useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Button, Card, FadeIn, HoverLift, Hint } from '../components/ui';
import { ADMIN } from '../components/AdminContact';
import { PinIcon } from '../components/Icons';
// WebView chỉ dùng trên điện thoại (web dùng iframe) -> nạp có điều kiện
const WebView = Platform.OS === 'web' ? null : require('react-native-webview').WebView;
import { colors } from '../theme';

const enc = encodeURIComponent;
const queryOf = (loc) => (loc.lat !== null && loc.lat !== undefined && loc.lng !== null && loc.lng !== undefined ? `${loc.lat},${loc.lng}` : loc.address);

// Tiện ích quanh bãi xe (từ khoá tìm trên Google Maps)
const AMENITIES = [
  { key: 'market', icon: '🛒', label: 'Siêu thị', q: 'siêu thị' },
  { key: 'cafe', icon: '☕', label: 'Cà phê', q: 'quán cà phê' },
  { key: 'food', icon: '🍜', label: 'Quán ăn', q: 'quán ăn' },
  { key: 'gas', icon: '⛽', label: 'Cây xăng', q: 'cây xăng' },
  { key: 'wash', icon: '🚿', label: 'Rửa xe', q: 'rửa xe' },
  { key: 'repair', icon: '🔧', label: 'Sửa xe', q: 'sửa xe' },
  { key: 'ev', icon: '⚡', label: 'Trạm sạc', q: 'trạm sạc xe điện' },
  { key: 'atm', icon: '🏧', label: 'ATM', q: 'ATM' },
  { key: 'pharmacy', icon: '💊', label: 'Nhà thuốc', q: 'nhà thuốc' },
];

// Phương tiện: key = dirflg của bản nhúng, g = travelmode của Google Maps
const MODES = [
  { key: 'd', label: 'Ô tô', g: 'driving' },
  { key: 'm', label: 'Xe máy', g: 'two-wheeler' },
  { key: 'w', label: 'Đi bộ', g: 'walking' },
  { key: 'r', label: 'Xe buýt', g: 'transit' },
];

// Lấy toạ độ hiện tại của người dùng -> "lat,lng"
async function getMyLocation() {
  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.geolocation) throw new Error('Trình duyệt không hỗ trợ lấy vị trí');
    const p = await new Promise((ok, fail) => navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, timeout: 10000 }));
    return `${p.coords.latitude.toFixed(6)},${p.coords.longitude.toFixed(6)}`;
  }
  const Location = require('expo-location');
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') throw new Error('Bạn chưa cho phép quyền vị trí — hãy nhập điểm xuất phát');
  const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return `${p.coords.latitude.toFixed(6)},${p.coords.longitude.toFixed(6)}`;
}

// Khung bản đồ Google (web: iframe · điện thoại: WebView)
function MapFrame({ url }) {
  if (Platform.OS === 'web') {
    return createElement('iframe', {
      key: url, title: 'Bản đồ', src: url,
      style: { width: '100%', height: '100%', border: 0, display: 'block' },
      loading: 'lazy', referrerPolicy: 'no-referrer-when-downgrade', allowFullScreen: true,
    });
  }
  return (
    <WebView
      key={url}
      source={{ html: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#eee}iframe{border:0;width:100%;height:100%}</style></head><body><iframe src="${url}" allowfullscreen></iframe></body></html>` }}
      style={{ flex: 1, backgroundColor: colors.surfaceAlt }}
      originWhitelist={['*']}
      javaScriptEnabled
      domStorageEnabled
      setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={(r) => {
        // Bấm "Xem bản đồ lớn hơn" trong khung -> mở ứng dụng Google Maps
        if (r.url.startsWith('about:') || r.url.includes('output=embed') || r.url.includes('/maps/embed')) return true;
        if (r.navigationType === 'click') { Linking.openURL(r.url); return false; }
        return true;
      }}
    />
  );
}

export default function MapScreen({ device }) {
  const [loc, setLoc] = useState(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState('garage'); // garage | search | dir
  const [view, setView] = useState({ kind: 'garage' }); // nội dung đang hiện trên bản đồ
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState({ text: '', coords: null }); // coords khi dùng "Vị trí của tôi"
  const [to, setTo] = useState({ text: '', garage: true });
  const [mode, setMode] = useState('d');
  const [locating, setLocating] = useState(false);
  const [msg, setMsg] = useState('');
  const admin = device.user?.role === 'admin' || device.mode === 'mqtt';

  const load = useCallback(() => {
    if (!device.api) { setLoc({ name: 'Nhà xe N7-ST23A', address: '', hours: 'Mở cửa 24/7' }); return; }
    device.api('/settings/location').then((r) => setLoc(r.data)).catch((e) => setErr(e.message));
  }, [device.api]);
  useEffect(() => { load(); }, [load]);

  if (!loc) return <Card title="Bản đồ & địa chỉ"><Hint>{err || 'Đang tải...'}</Hint></Card>;

  const q = queryOf(loc);
  const has = !!q;
  const garageName = loc.name || 'Nhà xe';
  const garageAddr = loc.address || q;

  // ---- Điểm đi / điểm đến đang nhập ----
  const fromQ = from.coords || from.text.trim();
  const toQ = to.garage ? q : to.text.trim();
  const fromLabel = from.coords ? 'vị trí của bạn' : from.text.trim();
  const toLabel = to.garage ? garageName : to.text.trim();

  // ---- URL bản đồ nhúng theo nội dung đang xem ----
  let embedUrl = `https://www.google.com/maps?q=${enc(q || '')}&z=17&output=embed`;
  if (view.kind === 'search') embedUrl = `https://www.google.com/maps?q=${enc(view.q)}&z=16&output=embed`;
  if (view.kind === 'nearby') embedUrl = `https://www.google.com/maps?q=${enc(`${view.a.q} gần ${garageAddr}`)}&z=15&output=embed`;
  if (view.kind === 'dir') {
    const f = view.mode === 'm' ? 'd' : view.mode; // bản nhúng chưa có chế độ xe máy -> vẽ theo đường ô tô
    embedUrl = `https://www.google.com/maps?saddr=${enc(view.from)}&daddr=${enc(view.to)}&dirflg=${f}&output=embed`;
  }

  const openMaps = (query = q) => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${enc(query)}`);
  const openNav = (o, d, m) => {
    const g = MODES.find((x) => x.key === m)?.g || 'driving';
    Linking.openURL(`https://www.google.com/maps/dir/?api=1${o ? '&origin=' + enc(o) : ''}&destination=${enc(d)}&travelmode=${g}`);
  };
  const copy = async () => {
    try {
      if (Platform.OS === 'web' && navigator.clipboard) await navigator.clipboard.writeText(garageAddr);
      setCopied(true); setTimeout(() => setCopied(false), 1500);
    } catch { /* trình duyệt chặn sao chép */ }
  };

  // ---- Hành động ----
  const doSearch = () => {
    const t = search.trim();
    if (!t) return setMsg('Nhập địa chỉ hoặc tên địa điểm cần tìm');
    setMsg(''); setView({ kind: 'search', q: t });
  };
  const useMyLocation = async () => {
    setLocating(true); setMsg('');
    try {
      const c = await getMyLocation();
      setFrom({ text: '', coords: c });
      return c;
    } catch (e) {
      setMsg(e?.code === 1 ? 'Bạn chưa cho phép quyền vị trí — hãy nhập điểm xuất phát' : (e?.message || 'Không lấy được vị trí — hãy nhập điểm xuất phát'));
      return null;
    } finally { setLocating(false); }
  };
  // Vẽ tuyến đường lên bản đồ trong app (để trống điểm đi = dùng vị trí hiện tại)
  const showRoute = async (o = fromQ, d = toQ, m = mode) => {
    if (!d) return setMsg('Nhập điểm đến');
    let origin = o;
    if (!origin) origin = await useMyLocation();
    if (!origin) { setTab('dir'); return; }
    setMsg(''); setTab('dir'); setView({ kind: 'dir', from: origin, to: d, mode: m });
  };
  const swap = () => {
    const nf = to.garage ? { text: garageAddr, coords: null } : { text: to.text, coords: null };
    const nt = from.coords ? { text: from.coords, garage: false }
      : from.text.trim() === garageAddr ? { text: '', garage: true } : { text: from.text, garage: false };
    setFrom(nf); setTo(nt);
  };
  const routeFromSearch = (toGarage) => {
    const t = view.q;
    if (toGarage) { setFrom({ text: t, coords: null }); setTo({ text: '', garage: true }); showRoute(t, q, mode); }
    else { setFrom({ text: garageAddr, coords: null }); setTo({ text: t, garage: false }); showRoute(garageAddr, t, mode); }
  };
  const pickTab = (k) => {
    setTab(k); setMsg('');
    if (k === 'garage') setView({ kind: 'garage' });
  };

  const s = device.state || {};
  const freeText = s.slot === null || s.slot === undefined ? null : `${s.slotsFree ?? (s.slot ? 0 : 1)}/${s.slotsTotal ?? 1} chỗ trống`;

  // Nhãn nhỏ góc trên bản đồ cho biết đang xem gì
  const nameOf = (x) => (x === q ? garageName : x === from.coords ? 'Vị trí của tôi' : x);
  const viewTag = view.kind === 'search' ? `Kết quả: ${view.q}`
    : view.kind === 'nearby' ? `${view.a.icon} ${view.a.label} gần nhà xe`
    : view.kind === 'dir' ? `${MODES.find((x) => x.key === view.mode)?.label} · ${nameOf(view.from)} → ${nameOf(view.to)}`
    : null;

  return (
    <View>
      {/* Thanh chọn chế độ */}
      <View style={st.tabs}>
        {[['garage', 'Nhà xe'], ['search', 'Tìm địa chỉ'], ['dir', 'Chỉ đường']].map(([k, label]) => (
          <Pressable key={k} onPress={() => pickTab(k)} style={({ hovered }) => [st.tab, tab === k && st.tabOn, hovered && tab !== k && { backgroundColor: colors.hover }]}>
            <Text style={[st.tabText, tab === k && st.tabTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {/* ---- Tìm địa chỉ ---- */}
      {tab === 'search' ? (
        <View style={st.panel}>
          <View style={st.searchRow}>
            <TextInput value={search} onChangeText={setSearch} onSubmitEditing={doSearch} returnKeyType="search"
              placeholder="Tìm địa chỉ, quán, toà nhà..." placeholderTextColor={colors.faint} style={[st.input, { flex: 1 }]} />
            <Pressable onPress={doSearch} style={({ hovered }) => [st.goBtn, hovered && { opacity: 0.9 }]}><Text style={st.goText}>Tìm</Text></Pressable>
          </View>
          {view.kind === 'search' ? (
            <View style={st.rowWrap}>
              <SmallBtn label="Chỉ đường tới nhà xe" onPress={() => routeFromSearch(true)} primary />
              <SmallBtn label="Từ nhà xe tới đây" onPress={() => routeFromSearch(false)} />
              <SmallBtn label="Mở Google Maps ↗" onPress={() => openMaps(view.q)} />
            </View>
          ) : <Text style={st.helper}>Gõ địa chỉ rồi bấm Tìm — kết quả hiện ngay trên bản đồ bên dưới.</Text>}
        </View>
      ) : null}

      {/* ---- Chỉ đường ---- */}
      {tab === 'dir' ? (
        <View style={st.panel}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <View style={st.dots}>
              <View style={[st.dot, { borderColor: colors.accent }]} />
              <View style={st.dotLine} />
              <PinIcon size={16} color={colors.red} hole={colors.surface} />
            </View>
            <View style={{ flex: 1, gap: 8 }}>
              <View style={st.searchRow}>
                {from.coords ? (
                  <Pressable onPress={() => setFrom({ text: '', coords: null })} style={[st.input, st.fixed]}>
                    <Text style={st.fixedText}>⌖ Vị trí của tôi</Text><Text style={st.clear}>✕</Text>
                  </Pressable>
                ) : (
                  <TextInput value={from.text} onChangeText={(t) => setFrom({ text: t, coords: null })} placeholder="Điểm xuất phát (trống = vị trí của tôi)"
                    placeholderTextColor={colors.faint} style={[st.input, { flex: 1 }]} onSubmitEditing={() => showRoute()} />
                )}
                {!from.coords ? (
                  <Pressable onPress={useMyLocation} style={({ hovered }) => [st.iconBtn, hovered && { backgroundColor: colors.hover }]} accessibilityLabel="Dùng vị trí của tôi">
                    <Text style={st.iconBtnText}>{locating ? '…' : '⌖'}</Text>
                  </Pressable>
                ) : null}
              </View>
              <View style={st.searchRow}>
                {to.garage ? (
                  <Pressable onPress={() => setTo({ text: '', garage: false })} style={[st.input, st.fixed]}>
                    <Text style={st.fixedText} numberOfLines={1}>🅿 {garageName}</Text><Text style={st.clear}>✕</Text>
                  </Pressable>
                ) : (
                  <TextInput value={to.text} onChangeText={(t) => setTo({ text: t, garage: false })} placeholder="Điểm đến"
                    placeholderTextColor={colors.faint} style={[st.input, { flex: 1 }]} onSubmitEditing={() => showRoute()} />
                )}
                {!to.garage ? (
                  <Pressable onPress={() => setTo({ text: '', garage: true })} style={({ hovered }) => [st.iconBtn, hovered && { backgroundColor: colors.hover }]} accessibilityLabel="Đến nhà xe">
                    <Text style={st.iconBtnText}>🅿</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
            <Pressable onPress={swap} style={({ hovered }) => [st.iconBtn, hovered && { backgroundColor: colors.hover }]} accessibilityLabel="Đổi chiều">
              <Text style={st.iconBtnText}>⇅</Text>
            </Pressable>
          </View>

          <View style={st.rowWrap}>
            {MODES.map((m) => (
              <Pressable key={m.key} onPress={() => setMode(m.key)} style={[st.mode, mode === m.key && st.modeOn]}>
                <Text style={[st.modeText, mode === m.key && { color: '#FFFFFF' }]}>{m.label}</Text>
              </Pressable>
            ))}
          </View>

          <View style={st.rowWrap}>
            <SmallBtn label={locating ? 'Đang lấy vị trí…' : 'Xem đường đi'} onPress={() => showRoute()} primary />
            <SmallBtn label="Dẫn đường từng bước ↗" onPress={() => (toQ ? openNav(fromQ, toQ, mode) : setMsg('Nhập điểm đến'))} />
          </View>
          <Text style={st.helper}>
            {fromQ && toQ ? `Từ ${fromLabel} đến ${toLabel}.` : 'Để trống điểm xuất phát thì app dùng vị trí hiện tại của bạn.'}
            {mode === 'm' ? ' Bản đồ trong app vẽ theo đường ô tô; bấm "Dẫn đường từng bước" để đi theo đường xe máy.' : ''}
          </Text>
        </View>
      ) : null}

      {msg ? <Text style={st.msg}>{msg}</Text> : null}

      {/* Bản đồ */}
      <FadeIn style={st.mapWrap}>
        {has || view.kind === 'search' || view.kind === 'dir' ? (
          <MapFrame url={embedUrl} />
        ) : (
          <View style={st.mapNative}>
            <PinIcon size={54} color={colors.faint} hole={colors.surfaceAlt} />
            <Text style={[st.mapNativeText, { fontWeight: '800', color: colors.text, fontSize: 16 }]}>Chưa có địa chỉ nhà xe</Text>
            <Text style={st.mapNativeText}>{admin ? 'Nhập địa chỉ ở khung "Cập nhật địa chỉ" bên dưới — bản đồ Google sẽ hiện ngay, không cần API key.' : 'Quản trị viên chưa cập nhật địa chỉ. Bạn vẫn có thể gọi hotline để được chỉ đường.'}</Text>
          </View>
        )}
        {viewTag ? (
          <View style={st.viewTag}>
            <Text style={st.viewTagText} numberOfLines={1}>{viewTag}</Text>
            <Pressable onPress={() => setView({ kind: 'garage' })} hitSlop={10} accessibilityLabel="Về nhà xe">
              <Text style={st.viewTagX}>✕</Text>
            </Pressable>
          </View>
        ) : null}
        {has && view.kind === 'garage' ? (
          <Pressable onPress={() => openMaps()} style={({ hovered }) => [st.openBtn, hovered && { opacity: 0.9 }]}>
            <Text style={st.openText}>Mở trong Google Maps ↗</Text>
          </Pressable>
        ) : null}
        {/* Thẻ thông tin nổi (chỉ khi xem nhà xe, để không che tuyến đường / kết quả) */}
        {view.kind === 'garage' ? (
          <View style={st.floatCard} pointerEvents="box-none">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={st.pinBox}><PinIcon size={22} color={colors.goldLight} hole={colors.dark} /></View>
              <View style={{ flex: 1 }}>
                <Text style={st.placeName} numberOfLines={1}>{garageName}</Text>
                <Text style={st.placeAddr} numberOfLines={2}>{loc.address || (has ? q : 'Chưa có địa chỉ')}</Text>
              </View>
            </View>
            <View style={st.chips}>
              <View style={[st.chip, { backgroundColor: colors.greenSoft }]}><Text style={[st.chipText, { color: colors.green }]}>● {loc.hours || 'Mở cửa 24/7'}</Text></View>
              {freeText ? <View style={[st.chip, { backgroundColor: colors.accentSoft }]}><Text style={[st.chipText, { color: colors.accent }]}>{freeText}</Text></View> : null}
            </View>
          </View>
        ) : null}
      </FadeIn>

      {/* Tiện ích gần bãi xe */}
      {has ? (
        <View style={{ marginBottom: 16 }}>
          <View style={st.secHead}>
            <Text style={st.secTitle}>Tiện ích gần bãi xe</Text>
            <Text style={st.secSub}>Bấm để xem trên bản đồ</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 6, paddingHorizontal: 2 }}>
            {AMENITIES.map((a) => {
              const on = view.kind === 'nearby' && view.a.key === a.key;
              return (
                <HoverLift key={a.key} lift={4} style={[st.amen, on && st.amenOn]}>
                  <Pressable onPress={() => setView(on ? { kind: 'garage' } : { kind: 'nearby', a })} style={{ alignItems: 'center' }}>
                    <View style={[st.amenIcon, on && { backgroundColor: 'rgba(255,255,255,0.16)' }]}><Text style={{ fontSize: 22 }}>{a.icon}</Text></View>
                    <Text style={[st.amenText, on && { color: '#FFFFFF' }]} numberOfLines={1}>{a.label}</Text>
                  </Pressable>
                </HoverLift>
              );
            })}
          </ScrollView>
          {view.kind === 'nearby' ? (
            <View style={st.rowWrap}>
              <SmallBtn label={`Danh sách ${view.a.label.toLowerCase()} trên Google Maps ↗`} onPress={() => openMaps(`${view.a.q} gần ${garageAddr}`)} primary />
              <SmallBtn label="Về nhà xe" onPress={() => setView({ kind: 'garage' })} />
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Hành động */}
      <View style={st.actions}>
        <Action label="Chỉ đường tới nhà xe" sub="Từ vị trí của bạn" primary disabled={!has}
          onPress={() => { setFrom({ text: '', coords: null }); setTo({ text: '', garage: true }); showRoute('', q, mode); }} />
        <Action label="Mở Google Maps" sub="Xem vị trí, ảnh, đánh giá" disabled={!has} onPress={() => openMaps()} />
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

function SmallBtn({ label, onPress, primary }) {
  return (
    <Pressable onPress={onPress} style={({ hovered, pressed }) => [st.small, primary && st.smallOn, (hovered || pressed) && { opacity: 0.88 }]}>
      <Text style={[st.smallText, primary && { color: '#FFFFFF' }]}>{label}</Text>
    </Pressable>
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
  const useHere = async () => {
    try {
      const [lat, lng] = (await getMyLocation()).split(',');
      setF((o) => ({ ...o, lat, lng }));
    } catch (e) { setMsg({ ok: false, text: e?.message || 'Không lấy được vị trí (hãy cho phép quyền vị trí)' }); }
  };
  return (
    <Card title="Cập nhật địa chỉ (quản trị)" collapsible defaultOpen={!loc.address && loc.lat === null}>
      <Field label="Tên hiển thị" value={f.name} onChangeText={set('name')} placeholder="Nhà xe N7-ST23A" />
      <Field label="Địa chỉ" value={f.address} onChangeText={set('address')} placeholder="Số nhà, đường, phường, quận, thành phố" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Vĩ độ (tuỳ chọn)" value={String(f.lat)} onChangeText={set('lat')} placeholder="16.0333" keyboardType="numeric" /></View>
        <View style={{ flex: 1 }}><Field label="Kinh độ (tuỳ chọn)" value={String(f.lng)} onChangeText={set('lng')} placeholder="108.2244" keyboardType="numeric" /></View>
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
  // Thanh chế độ
  tabs: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 16, padding: 4, marginBottom: 12, borderWidth: 1, borderColor: colors.line },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 12 },
  tabOn: { backgroundColor: colors.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  tabText: { color: colors.muted, fontWeight: '700', fontSize: 14 },
  tabTextOn: { color: colors.accent, fontWeight: '900' },

  // Bảng tìm kiếm / chỉ đường
  panel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 20, padding: 14, marginBottom: 12 },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sunken, color: colors.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, minHeight: 46 },
  fixed: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.accentSoft, borderColor: colors.accentLine },
  fixedText: { color: colors.accent, fontWeight: '800', fontSize: 14.5, flexShrink: 1 },
  clear: { color: colors.muted, fontSize: 13, paddingLeft: 8 },
  goBtn: { backgroundColor: colors.accent, borderRadius: 12, paddingHorizontal: 18, minHeight: 46, justifyContent: 'center' },
  goText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  iconBtn: { width: 46, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  iconBtnText: { color: colors.accent, fontSize: 19, fontWeight: '900' },
  dots: { width: 16, alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 3, backgroundColor: colors.surface },
  dotLine: { width: 2, height: 30, backgroundColor: colors.lineStrong, marginVertical: 3 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  mode: { borderRadius: 999, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.surface },
  modeOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  modeText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  small: { borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.surface },
  smallOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  smallText: { color: colors.accent, fontWeight: '800', fontSize: 13.5 },
  helper: { color: colors.muted, fontSize: 12.5, marginTop: 10, lineHeight: 18 },
  msg: { color: colors.red, fontSize: 13, fontWeight: '600', marginBottom: 10, marginLeft: 4 },

  // Bản đồ
  mapWrap: { height: 420, borderRadius: 26, overflow: 'hidden', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surfaceAlt, marginBottom: 16 },
  mapNative: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt },
  mapNativeText: { color: colors.muted, fontSize: 14, marginTop: 6, textAlign: 'center', paddingHorizontal: 20 },
  viewTag: { position: 'absolute', top: 12, left: 12, maxWidth: '80%', flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.dark, borderRadius: 999, paddingLeft: 14, paddingRight: 12, paddingVertical: 8,
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  viewTagText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12.5, flexShrink: 1 },
  viewTagX: { color: colors.goldLight, fontWeight: '900', fontSize: 13 },
  openBtn: { position: 'absolute', top: 12, right: 12, backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  openText: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  floatCard: { position: 'absolute', left: 14, right: 14, bottom: 14, maxWidth: 460, backgroundColor: colors.surface, borderRadius: 20, padding: 14,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  pinBox: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center' },
  placeName: { color: colors.text, fontSize: 16, fontWeight: '800' },
  placeAddr: { color: colors.muted, fontSize: 13, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { fontSize: 12, fontWeight: '700' },

  // Tiện ích gần bãi xe
  secHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4, marginHorizontal: 4 },
  secTitle: { color: colors.text, fontSize: 17, fontWeight: '900' },
  secSub: { color: colors.faint, fontSize: 12 },
  amen: { width: 92, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 6 },
  amenOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  amenIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  amenText: { color: colors.text, fontWeight: '800', fontSize: 12.5, textAlign: 'center' },

  // Nút hành động
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
  action: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 16 },
  actionLabel: { color: colors.text, fontSize: 15.5, fontWeight: '800' },
  actionSub: { color: colors.muted, fontSize: 12.5, marginTop: 3 },
};
