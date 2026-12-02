// =====================================================================
// MapScreen.js — Bản đồ, tìm địa chỉ, chỉ đường & tiện ích quanh nhà xe
//   - Bản đồ vector MapLibre + OpenFreeMap (giống Google Maps, không cần API key): app điều khiển được hoàn toàn
//   - Cần điều khiển tròn để di chuyển camera, nút phóng to / thu nhỏ, về vị trí của tôi, về nhà xe
//     -> tất cả nằm ở thanh điều khiển BÊN DƯỚI, không đè lên bản đồ
//   - 3 chế độ: Nhà xe · Tìm địa chỉ · Chỉ đường (vẽ tuyến + số km, số phút)
//   - Tiện ích gần bãi xe: ghim trên bản đồ, bấm "Chỉ đường" là vẽ đường đi
//   - Admin: sửa tên, địa chỉ, toạ độ, giờ mở cửa, ghi chú
// =====================================================================
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Button, Card, FadeIn, HoverLift, Hint } from '../components/ui';
import { ADMIN } from '../components/AdminContact';
import { PinIcon } from '../components/Icons';
import AmenityIcon, { AMENITY_TINT, amenitySvg } from '../components/AmenityIcon';
import GarageMap from '../components/GarageMap';
import Joystick from '../components/Joystick';
import { colors } from '../theme';

const enc = encodeURIComponent;
const DEFAULT_CENTER = { lat: 16.0335, lng: 108.2235 }; // Đà Nẵng (dùng khi chưa có toạ độ nhà xe)

// Tiện ích quanh bãi xe
const AMENITIES = [
  { key: 'market', label: 'Siêu thị', q: 'siêu thị' },
  { key: 'cafe', label: 'Cà phê', q: 'quán cà phê' },
  { key: 'food', label: 'Quán ăn', q: 'quán ăn' },
  { key: 'gas', label: 'Cây xăng', q: 'cây xăng' },
  { key: 'wash', label: 'Rửa xe', q: 'rửa xe' },
  { key: 'repair', label: 'Sửa xe', q: 'sửa xe' },
  { key: 'ev', label: 'Trạm sạc', q: 'trạm sạc xe điện' },
  { key: 'atm', label: 'ATM', q: 'ATM' },
  { key: 'pharmacy', label: 'Nhà thuốc', q: 'nhà thuốc' },
];

// Phương tiện: route = loại tìm đường của máy chủ, g = travelmode của Google Maps (dẫn đường ngoài)
const MODES = [
  { key: 'car', label: 'Ô tô', route: 'car', g: 'driving' },
  { key: 'moto', label: 'Xe máy', route: 'car', g: 'two-wheeler' },
  { key: 'bike', label: 'Xe đạp', route: 'bike', g: 'bicycling' },
  { key: 'foot', label: 'Đi bộ', route: 'foot', g: 'walking' },
];

const distText = (m) => (m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(m) + ' m');
const durText = (s) => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 ? `${Math.floor(m / 60)} giờ ${m % 60} phút` : `${m} phút`; };
const ll = (p) => `${p.lat},${p.lng}`;

// Lấy toạ độ hiện tại của người dùng
async function fetchMyLocation() {
  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.geolocation) throw new Error('Trình duyệt không hỗ trợ lấy vị trí');
    const p = await new Promise((ok, fail) => navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, timeout: 10000 }));
    return { lat: p.coords.latitude, lng: p.coords.longitude };
  }
  const Location = require('expo-location');
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') throw new Error('Bạn chưa cho phép quyền vị trí — hãy nhập điểm xuất phát');
  const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return { lat: p.coords.latitude, lng: p.coords.longitude };
}

export default function MapScreen({ device }) {
  const map = useRef(null);
  const { width } = useWindowDimensions();
  const [loc, setLoc] = useState(null);
  const [gp, setGp] = useState(null);           // toạ độ nhà xe
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState('garage');     // garage | search | dir
  const [msg, setMsg] = useState('');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState(null);   // địa điểm vừa chọn từ kết quả tìm
  const [from, setFrom] = useState({ text: '', point: null, label: '' }); // point: {lat,lng}
  const [to, setTo] = useState({ text: '', point: null, label: '', garage: true });
  const [mode, setMode] = useState('car');
  const [route, setRoute] = useState(null);     // { distance, duration, fromLabel, toLabel, mode }
  const [routing, setRouting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [amen, setAmen] = useState(null);       // loại tiện ích đang xem
  const [nearby, setNearby] = useState({});
  const [googleKey, setGoogleKey] = useState('');   // admin nhập -> dùng Google Maps
  const [provider, setProvider] = useState('osm');  // osm (OpenFreeMap) | google
  const [mapStyle, setMapStyle] = useState('map');  // map | satellite
  const [pickFor, setPickFor] = useState(null);     // 'from' | 'to': đang chờ chạm bản đồ để chọn điểm
  const myPos = useRef(null);                        // vị trí của tôi lần gần nhất { lat, lng, at }
  const [mapErr, setMapErr] = useState('');
  const admin = device.user?.role === 'admin' || device.mode === 'mqtt';
  const send = (cmd) => map.current?.send(cmd);

  const load = useCallback(() => {
    if (!device.api) { setLoc({ name: 'Nhà xe N7-ST23A', address: '', hours: 'Mở cửa 24/7' }); return; }
    device.api('/settings/location').then((r) => setLoc(r.data)).catch((e) => setErr(e.message));
  }, [device.api]);
  useEffect(() => { load(); }, [load]);
  // Có Google Maps API key (admin nhập) -> dùng bản đồ Google
  useEffect(() => {
    if (!device.api) return;
    device.api('/settings/maps').then((r) => { const k = r.data?.googleKey || ''; setGoogleKey(k); setProvider(k ? 'google' : 'osm'); }).catch(() => {});
  }, [device.api]);

  // Toạ độ nhà xe: admin nhập sẵn, hoặc máy chủ tra từ địa chỉ
  useEffect(() => {
    if (!loc) return;
    if (loc.lat !== null && loc.lat !== undefined && loc.lng !== null && loc.lng !== undefined) { setGp({ lat: Number(loc.lat), lng: Number(loc.lng) }); return; }
    if (!device.api || !loc.address) { setGp(DEFAULT_CENTER); return; }
    device.api('/settings/point').then((r) => setGp(r.point)).catch(() => setGp(DEFAULT_CENTER));
  }, [loc, device.api]);

  // Ghim nhà xe khi đã có toạ độ (và mỗi khi đổi nguồn bản đồ -> bản đồ được tạo lại)
  useEffect(() => {
    if (gp && loc) {
      send({ type: 'garage', lat: gp.lat, lng: gp.lng, label: loc.name || 'Nhà xe' });
      send({ type: 'view', lat: gp.lat, lng: gp.lng, zoom: 17 });
      if (mapStyle !== 'map') send({ type: 'style', style: mapStyle });
    }
  }, [gp, loc, provider]); // eslint-disable-line react-hooks/exhaustive-deps
  const changeStyle = (v) => { setMapStyle(v); send({ type: 'style', style: v }); };

  if (!loc || !gp) return <Card title="Bản đồ & địa chỉ"><Hint>{err || 'Đang tải bản đồ...'}</Hint></Card>;

  const garageName = loc.name || 'Nhà xe';
  const garageAddr = loc.address || ll(gp);
  const openMaps = (query) => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${enc(query)}`);
  const openNav = (o, d, m) => {
    const g = MODES.find((x) => x.key === m)?.g || 'driving';
    Linking.openURL(`https://www.google.com/maps/dir/?api=1${o ? '&origin=' + enc(o) : ''}&destination=${enc(d)}&travelmode=${g}`);
  };
  const copy = async () => {
    try { if (Platform.OS === 'web' && navigator.clipboard) await navigator.clipboard.writeText(garageAddr); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* bỏ qua */ }
  };

  // ---------- Vị trí của tôi ----------
  const locateMe = async (focus = true) => {
    setLocating(true); setMsg('');
    try {
      const p = await fetchMyLocation();
      myPos.current = { ...p, at: Date.now() };
      send({ type: 'me', lat: p.lat, lng: p.lng });
      if (focus) send({ type: 'focus', lat: p.lat, lng: p.lng });
      return p;
    } catch (e) {
      setMsg(e?.code === 1 ? 'Bạn chưa cho phép quyền vị trí' : (e?.message || 'Không lấy được vị trí'));
      return null;
    } finally { setLocating(false); }
  };
  const goGarage = () => send({ type: 'focus', lat: gp.lat, lng: gp.lng });
  // Nút ghim tròn trên bản đồ: lướt đi chỗ khác rồi bấm -> bay về vị trí của tôi
  const recenter = () => {
    const m = myPos.current;
    if (m && Date.now() - m.at < 120000) { send({ type: 'me', lat: m.lat, lng: m.lng }); send({ type: 'focus', lat: m.lat, lng: m.lng }); }
    else locateMe(true);
  };

  // ---------- Gán điểm cho ô Từ / Đến ----------
  const ptLabel = (lat, lng) => `Điểm trên bản đồ (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
  const setPoint = (which, pt, label) => {
    if (which === 'from') { setFrom({ text: '', point: pt, label }); send({ type: 'origin', lat: pt.lat, lng: pt.lng, label }); }
    else { setTo({ text: '', point: pt, label, garage: false }); send({ type: 'target', lat: pt.lat, lng: pt.lng, label }); }
  };
  const useMyLocationFor = async (which) => {
    setPickFor(null);
    const p = await locateMe(true);
    if (!p) return;
    if (which === 'from') { setFrom({ text: '', point: p, label: 'Vị trí của tôi' }); send({ type: 'clearOrigin' }); }
    else setPoint('to', p, 'Vị trí của tôi');
  };
  const onMapTap = (lat, lng) => {
    if (!pickFor) return;
    setPoint(pickFor, { lat, lng }, ptLabel(lat, lng));
    setPickFor(null);
  };
  const clearFrom = () => { setFrom({ text: '', point: null, label: '' }); send({ type: 'clearOrigin' }); };
  const clearTo = () => { setTo({ text: '', point: null, label: '', garage: false }); send({ type: 'clearTarget' }); };

  // ---------- Tìm địa chỉ ----------
  const doSearch = async () => {
    const q = search.trim();
    if (q.length < 2) return setMsg('Nhập địa chỉ hoặc tên địa điểm cần tìm');
    setMsg(''); setSearching(true); setPicked(null);
    try { const r = await device.api('/settings/geocode?q=' + enc(q)); setResults(r.data || []); if (!(r.data || []).length) setMsg('Không tìm thấy địa điểm phù hợp'); }
    catch (e) { setMsg(e.message); } finally { setSearching(false); }
  };
  const pick = (it) => {
    setPicked(it);
    send({ type: 'target', lat: it.lat, lng: it.lng, label: it.name });
    send({ type: 'focus', lat: it.lat, lng: it.lng });
  };

  // ---------- Chỉ đường (vẽ tuyến trong app) ----------
  const geocodeOne = async (text) => {
    const r = await device.api('/settings/geocode?q=' + enc(text));
    if (!r.data?.length) throw new Error(`Không tìm thấy "${text}"`);
    return { lat: r.data[0].lat, lng: r.data[0].lng, label: r.data[0].name };
  };
  const resolveFrom = async (f) => {
    if (f.point) return { ...f.point, label: f.label || 'Vị trí của tôi' };
    if (f.text.trim()) return geocodeOne(f.text.trim());
    const p = await locateMe(false);
    if (!p) throw new Error('Không lấy được vị trí — hãy nhập điểm xuất phát');
    setFrom({ text: '', point: p, label: 'Vị trí của tôi' });
    return { ...p, label: 'Vị trí của tôi' };
  };
  const resolveTo = async (t) => {
    if (t.garage) return { ...gp, label: garageName };
    if (t.point) return { ...t.point, label: t.label };
    if (t.text.trim()) return geocodeOne(t.text.trim());
    throw new Error('Nhập điểm đến');
  };
  const showRoute = async (f = from, t = to, m = mode) => {
    setMsg(''); setRouting(true); setTab('dir');
    try {
      const a = await resolveFrom(f);
      const b = await resolveTo(t);
      const md = MODES.find((x) => x.key === m) || MODES[0];
      const r = await device.api(`/settings/route?from=${ll(a)}&to=${ll(b)}&mode=${md.route}`);
      send({ type: 'route', coords: r.coords });
      if (!t.garage) send({ type: 'target', lat: b.lat, lng: b.lng, label: b.label });
      if (a.label === 'Vị trí của tôi') send({ type: 'me', lat: a.lat, lng: a.lng });
      setRoute({ distance: r.distance, duration: r.duration, fromLabel: a.label, toLabel: b.label, mode: md.label, origin: ll(a), dest: ll(b), m });
    } catch (e) { setMsg(e.message); } finally { setRouting(false); }
  };
  const clearRoute = () => { send({ type: 'clearRoute' }); setRoute(null); };
  const swap = () => {
    const nf = to.garage ? { text: '', point: gp, label: garageName } : { text: to.text, point: to.point, label: to.label };
    const nt = from.point && from.label === garageName ? { text: '', point: null, label: '', garage: true }
      : { text: from.text, point: from.point, label: from.label, garage: false };
    setFrom(nf); setTo(nt);
  };
  const routeToPlace = (it, fromGarage = true) => {
    const m = it.dist && it.dist <= 1200 ? 'foot' : mode; // gần thì gợi ý đi bộ
    const f = fromGarage ? { text: '', point: gp, label: garageName } : from;
    const t = { text: it.name, point: { lat: it.lat, lng: it.lng }, label: it.name, garage: false };
    setMode(m); setFrom(f); setTo(t);
    showRoute(f, t, m);
  };

  // ---------- Tiện ích gần bãi xe ----------
  const openAmenity = (a) => {
    if (amen?.key === a.key) { setAmen(null); send({ type: 'places', list: [] }); return; }
    setAmen(a);
    const cached = nearby[a.key]?.items;
    if (cached) { send({ type: 'places', list: cached.map((x) => ({ lat: x.lat, lng: x.lng, label: x.name, icon: amenitySvg(a.key) })), fit: true }); return; }
    if (!device.api) return;
    setNearby((o) => ({ ...o, [a.key]: { loading: true } }));
    device.api('/settings/nearby?cat=' + a.key)
      .then((r) => {
        const items = r.data || [];
        setNearby((o) => ({ ...o, [a.key]: { items } }));
        send({ type: 'places', list: items.map((x) => ({ lat: x.lat, lng: x.lng, label: x.name, icon: amenitySvg(a.key) })), fit: true });
      })
      .catch((e) => setNearby((o) => ({ ...o, [a.key]: { err: e.message } })));
  };

  const s = device.state || {};
  const freeText = s.slot === null || s.slot === undefined ? null : `${s.slotsFree ?? (s.slot ? 0 : 1)}/${s.slotsTotal ?? 1} chỗ trống`;
  const mapH = width >= 900 ? 440 : 340;

  return (
    <View>
      {/* Thanh chọn chế độ */}
      <View style={st.tabs}>
        {[['garage', 'Nhà xe'], ['search', 'Tìm địa chỉ'], ['dir', 'Chỉ đường']].map(([k, label]) => (
          <Pressable key={k} onPress={() => { setTab(k); setMsg(''); if (k === 'garage') goGarage(); }}
            style={({ hovered }) => [st.tab, tab === k && st.tabOn, hovered && tab !== k && { backgroundColor: colors.hover }]}>
            <Text style={[st.tabText, tab === k && st.tabTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {/* ---- Tìm địa chỉ ---- */}
      {tab === 'search' ? (
        <View style={st.panel}>
          <View style={st.row}>
            <TextInput value={search} onChangeText={setSearch} onSubmitEditing={doSearch} returnKeyType="search"
              placeholder="Tìm địa chỉ, quán, toà nhà..." placeholderTextColor={colors.faint} style={[st.input, { flex: 1 }]} />
            <Pressable onPress={doSearch} style={({ hovered }) => [st.goBtn, hovered && { opacity: 0.9 }]}><Text style={st.goText}>{searching ? '…' : 'Tìm'}</Text></Pressable>
          </View>
          {results && results.length ? (
            <View style={{ marginTop: 8 }}>
              {results.map((it, i) => (
                <Pressable key={i + it.name} onPress={() => pick(it)} style={({ hovered }) => [st.result, picked === it && st.resultOn, hovered && picked !== it && { backgroundColor: colors.hover }]}>
                  <PinIcon size={14} color={picked === it ? colors.red : colors.faint} hole={colors.surface} />
                  <View style={{ flex: 1 }}>
                    <Text style={st.resultName} numberOfLines={1}>{it.name}</Text>
                    <Text style={st.resultAddr} numberOfLines={1}>{it.addr}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : <Text style={st.helper}>Gõ địa chỉ rồi bấm Tìm — chọn một kết quả để ghim lên bản đồ.</Text>}
          {picked ? (
            <View style={st.actRow}>
              <Pressable onPress={() => routeToPlace(picked)} style={({ hovered }) => [st.actMain, hovered && { opacity: 0.9 }]}><Text style={st.actMainText}>Chỉ đường từ nhà xe tới đây</Text></Pressable>
              <Pressable onPress={() => { const f = { text: '', point: { lat: picked.lat, lng: picked.lng }, label: picked.name }; const t = { text: '', point: null, label: '', garage: true }; setFrom(f); setTo(t); showRoute(f, t, mode); }}
                style={({ hovered }) => [st.actAlt, hovered && { backgroundColor: colors.hover }]}><Text style={st.actAltText}>Từ đây tới nhà xe</Text></Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* ---- Chỉ đường ---- */}
      {tab === 'dir' ? (
        <View style={st.panel}>
          <View style={st.routeRow}>
            <View style={st.routeTag}><View style={[st.dot, { borderColor: colors.accent }]} /><Text style={st.routeTagText}>Từ</Text></View>
            {from.point ? (
              <Pressable onPress={clearFrom} style={[st.input, st.fixed]}>
                <Text style={st.fixedText} numberOfLines={1}>{from.label}</Text><Text style={st.clear}>✕</Text>
              </Pressable>
            ) : (
              <TextInput value={from.text} onChangeText={(t) => setFrom({ text: t, point: null, label: '' })} placeholder="Để trống = vị trí của tôi"
                placeholderTextColor={colors.faint} style={[st.input, { flex: 1, minWidth: 0 }]} onSubmitEditing={() => showRoute()}
                autoComplete="off" autoCorrect={false} textContentType="none" />
            )}
            <PointButtons which="from" pickFor={pickFor} onMine={useMyLocationFor} onPick={(w) => setPickFor(pickFor === w ? null : w)} />
          </View>
          <View style={st.swapRow}>
            <View style={st.swapLine} />
            <Pressable onPress={swap} style={({ hovered }) => [st.swapBtn, hovered && { backgroundColor: colors.hover }]}><Text style={st.swapText}>⇅  Đổi chiều</Text></Pressable>
            <View style={st.swapLine} />
          </View>
          <View style={st.routeRow}>
            <View style={st.routeTag}><PinIcon size={13} color={colors.red} hole={colors.surface} /><Text style={st.routeTagText}>Đến</Text></View>
            {to.garage || to.point ? (
              <Pressable onPress={clearTo} style={[st.input, st.fixed]}>
                <Text style={st.fixedText} numberOfLines={1}>{to.garage ? garageName : to.label}</Text><Text style={st.clear}>✕</Text>
              </Pressable>
            ) : (
              <TextInput value={to.text} onChangeText={(t) => setTo({ text: t, point: null, label: '', garage: false })} placeholder="Nhập điểm đến"
                placeholderTextColor={colors.faint} style={[st.input, { flex: 1, minWidth: 0 }]} onSubmitEditing={() => showRoute()}
                autoComplete="off" autoCorrect={false} textContentType="none" />
            )}
          </View>
          {pickFor ? (
            <View style={st.pickBar}>
              <Text style={st.pickText}>Chạm vào bản đồ bên dưới để chọn điểm {pickFor === 'from' ? 'xuất phát' : 'đến'}</Text>
              <Text onPress={() => setPickFor(null)} style={st.pickCancel}>Huỷ</Text>
            </View>
          ) : null}
          {!to.garage ? (
            <Pressable onPress={() => setTo({ text: '', point: null, label: '', garage: true })} style={({ hovered }) => [st.quick, hovered && { backgroundColor: colors.hover }]}>
              <Text style={[st.quickText, { fontWeight: '900' }]}>P</Text><Text style={st.quickText}>Đến nhà xe</Text>
            </Pressable>
          ) : null}
          <Text style={st.fieldLabel}>Phương tiện</Text>
          <View style={st.modeBar}>
            {MODES.map((m) => (
              <Pressable key={m.key} onPress={() => setMode(m.key)} style={[st.modeSeg, mode === m.key && st.modeSegOn]}>
                <Text style={[st.modeText, mode === m.key && { color: '#FFFFFF' }]}>{m.label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={st.actRow}>
            <Pressable onPress={() => showRoute()} style={({ hovered, pressed }) => [st.actMain, (hovered || pressed) && { opacity: 0.9 }]}>
              <Text style={st.actMainText}>{routing ? 'Đang tìm đường…' : 'Xem đường đi trên bản đồ'}</Text>
            </Pressable>
            <Pressable onPress={() => openNav(from.point ? ll(from.point) : from.text.trim(), to.garage ? ll(gp) : to.point ? ll(to.point) : to.text.trim() || ll(gp), mode)}
              style={({ hovered, pressed }) => [st.actAlt, (hovered || pressed) && { backgroundColor: colors.hover }]}>
              <Text style={st.actAltText}>Dẫn đường bằng Google Maps ↗</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {msg ? <Text style={st.msg}>{msg}</Text> : null}

      {/* ---- Bản đồ: không có nút nào đè lên ---- */}
      <FadeIn style={st.mapCard}>
        <View>
          <GarageMap key={provider} ref={map} center={gp} style={{ height: mapH }} provider={provider} googleKey={googleKey}
            onError={(m) => { setMapErr(m); setProvider('osm'); }} onTap={onMapTap} />
          {pickFor ? (
            <View pointerEvents="none" style={st.pickBadge}><Text style={st.pickBadgeText}>Chạm để chọn điểm {pickFor === 'from' ? 'xuất phát (A)' : 'đến'}</Text></View>
          ) : null}
          {/* Nút ghim tròn: về vị trí của tôi (nhỏ, nằm góc như Google Maps) */}
          <Pressable onPress={recenter} accessibilityLabel="Về vị trí của tôi" hitSlop={6}
            style={({ hovered, pressed }) => [st.fab, (hovered || pressed) && { backgroundColor: colors.hover }]}>
            {locating ? <Text style={{ color: colors.accent, fontWeight: '900' }}>…</Text> : <Locate />}
          </Pressable>
        </View>

        {/* Kiểu bản đồ + nguồn */}
        <View style={st.styleRow}>
          <View style={st.styleBar}>
            {[['map', 'Bản đồ'], ['satellite', 'Vệ tinh']].map(([k, label]) => (
              <Pressable key={k} onPress={() => changeStyle(k)} style={[st.styleSeg, mapStyle === k && st.styleSegOn]}>
                <Text style={[st.styleText, mapStyle === k && { color: '#FFFFFF' }]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={st.provider}>{provider === 'google' ? 'Google Maps' : 'OpenFreeMap'}</Text>
        </View>
        {mapErr ? <Text style={[st.msg, { marginHorizontal: 14, marginBottom: 0 }]}>{mapErr} — đang dùng OpenFreeMap.</Text> : null}

        {/* Thanh điều khiển dưới bản đồ */}
        <View style={st.controls}>
          <Joystick onMove={(dx, dy) => send({ type: 'pan', dx, dy })} size={width >= 900 ? 112 : 100} />
          <View style={st.zoomCol}>
            <CtrlBtn label="+" big onPress={() => send({ type: 'zoom', d: 1 })} a11y="Phóng to" />
            <CtrlBtn label="−" big onPress={() => send({ type: 'zoom', d: -1 })} a11y="Thu nhỏ" />
          </View>
          <View style={st.ctrlRight}>
            <Pressable onPress={() => locateMe(true)} style={({ hovered }) => [st.ctrlWide, hovered && { backgroundColor: colors.hover }]}>
              <Target /><Text style={st.ctrlWideText}>{locating ? 'Đang lấy vị trí…' : 'Vị trí của tôi'}</Text>
            </Pressable>
            <Pressable onPress={goGarage} style={({ hovered }) => [st.ctrlWide, hovered && { backgroundColor: colors.hover }]}>
              <View style={st.pBadge}><Text style={st.pBadgeText}>P</Text></View><Text style={st.ctrlWideText}>Về nhà xe</Text>
            </Pressable>
            <Text style={st.ctrlHint}>Kéo núm tròn để di chuyển bản đồ</Text>
          </View>
        </View>
      </FadeIn>

      {/* Kết quả tuyến đường */}
      {route ? (
        <View style={st.routeCard}>
          <View style={{ flex: 1, minWidth: 200 }}>
            <Text style={st.routeBig}>{durText(route.duration)} <Text style={st.routeDist}>· {distText(route.distance)}</Text></Text>
            <Text style={st.routeSub} numberOfLines={2}>{route.mode} · {route.fromLabel} → {route.toLabel}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <SmallBtn label="Dẫn đường ↗" primary onPress={() => openNav(route.origin, route.dest, route.m)} />
            <SmallBtn label="Xoá tuyến" onPress={clearRoute} />
          </View>
        </View>
      ) : null}

      {/* Thông tin nhà xe (nằm dưới bản đồ, không che bản đồ) */}
      <View style={st.infoCard}>
        <View style={st.pinBox}><PinIcon size={22} color={colors.goldLight} hole={colors.dark} /></View>
        <View style={{ flex: 1 }}>
          <Text style={st.placeName} numberOfLines={1}>{garageName}</Text>
          <Text style={st.placeAddr} numberOfLines={2}>{loc.address || 'Chưa có địa chỉ'}</Text>
          <View style={st.chips}>
            <View style={[st.chip, { backgroundColor: colors.greenSoft }]}><Text style={[st.chipText, { color: colors.green }]}>● {loc.hours || 'Mở cửa 24/7'}</Text></View>
            {freeText ? <View style={[st.chip, { backgroundColor: colors.accentSoft }]}><Text style={[st.chipText, { color: colors.accent }]}>{freeText}</Text></View> : null}
          </View>
        </View>
      </View>

      {/* Tiện ích gần bãi xe */}
      <View style={{ marginBottom: 16 }}>
        <View style={st.secHead}>
          <Text style={st.secTitle}>Tiện ích gần bãi xe</Text>
          <Text style={st.secSub}>Bấm để ghim lên bản đồ</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 6, paddingHorizontal: 2 }}>
          {AMENITIES.map((a) => {
            const on = amen?.key === a.key;
            return (
              <HoverLift key={a.key} lift={4} style={[st.amen, on && st.amenOn]}>
                <Pressable onPress={() => openAmenity(a)} style={{ alignItems: 'center' }}>
                  <View style={[st.amenIcon, { backgroundColor: AMENITY_TINT[a.key] + '1F' }, on && { backgroundColor: 'rgba(255,255,255,0.16)' }]}>
                    <AmenityIcon name={a.key} size={22} color={on ? '#FFFFFF' : undefined} />
                  </View>
                  <Text style={[st.amenText, on && { color: '#FFFFFF' }]} numberOfLines={1}>{a.label}</Text>
                </Pressable>
              </HoverLift>
            );
          })}
        </ScrollView>
        {amen ? (
          <NearbyList a={amen} data={nearby[amen.key]} onRoute={(it) => routeToPlace(it)} onShow={(it) => send({ type: 'focus', lat: it.lat, lng: it.lng })}
            onGoogle={() => openMaps(`${amen.q} gần ${garageAddr}`)} onBack={() => { setAmen(null); send({ type: 'places', list: [] }); goGarage(); }} />
        ) : null}
      </View>

      {/* Hành động */}
      <View style={st.actions}>
        <Action label="Chỉ đường tới nhà xe" sub="Từ vị trí của bạn" primary
          onPress={() => { const f = { text: '', point: null, label: '' }; const t = { text: '', point: null, label: '', garage: true }; setFrom(f); setTo(t); showRoute(f, t, mode); }} />
        <Action label="Mở Google Maps" sub="Xem vị trí, ảnh, đánh giá" onPress={() => openMaps(loc.address || ll(gp))} />
        <Action label={copied ? 'Đã sao chép ✓' : 'Sao chép địa chỉ'} sub="Gửi cho bạn bè" onPress={copy} />
        <Action label="Gọi hotline" sub={ADMIN.phoneText} onPress={() => Linking.openURL('tel:' + ADMIN.phone)} />
      </View>

      {loc.note ? (
        <Card title="Hướng dẫn tìm đường">
          <Text style={{ color: colors.text, fontSize: 14, lineHeight: 21 }}>{loc.note}</Text>
        </Card>
      ) : null}

      {admin && device.api ? <EditLocation device={device} loc={loc} onSaved={(d) => { setLoc(d); }} /> : null}
      {admin && device.api ? (
        <GoogleKeyCard device={device} value={googleKey}
          onSaved={(k) => { setGoogleKey(k); setMapErr(''); setProvider(k ? 'google' : 'osm'); }} />
      ) : null}
    </View>
  );
}

function CtrlBtn({ label, onPress, a11y }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={a11y} style={({ hovered, pressed }) => [st.ctrlBtn, (hovered || pressed) && { backgroundColor: colors.hover }]}>
      <Text style={st.ctrlBtnText}>{label}</Text>
    </Pressable>
  );
}

// Biểu tượng "vị trí của tôi" kiểu ngắm (tròn + 4 vạch)
function Locate({ color = colors.accent }) {
  const bar = (pos) => <View style={{ position: 'absolute', backgroundColor: color, borderRadius: 1, ...pos }} />;
  return (
    <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color }} />
      </View>
      {bar({ top: 0, left: 10, width: 2, height: 4 })}{bar({ bottom: 0, left: 10, width: 2, height: 4 })}
      {bar({ left: 0, top: 10, width: 4, height: 2 })}{bar({ right: 0, top: 10, width: 4, height: 2 })}
    </View>
  );
}

// 2 nút cạnh ô Từ / Đến: dùng vị trí của tôi · chọn điểm bằng cách chạm bản đồ
function PointButtons({ which, pickFor, onMine, onPick, pick = true }) {
  const on = pickFor === which;
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      <Pressable onPress={() => onMine(which)} accessibilityLabel={which === 'from' ? 'Đi từ vị trí của tôi' : 'Đến vị trí của tôi'}
        style={({ hovered }) => [st.ptBtn, hovered && { backgroundColor: colors.hover }]}>
        <Locate />
      </Pressable>
      {pick ? (
        <Pressable onPress={() => onPick(which)} accessibilityLabel="Chọn điểm trên bản đồ"
          style={({ hovered }) => [st.ptBtn, on && st.ptBtnOn, hovered && !on && { backgroundColor: colors.hover }]}>
          <PinIcon size={17} color={on ? '#FFFFFF' : colors.red} hole={on ? colors.accent : colors.surface} />
        </Pressable>
      ) : null}
    </View>
  );
}

function Target() {
  return (
    <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent }} />
    </View>
  );
}

// Danh sách địa điểm thật quanh nhà xe (OpenStreetMap)
function NearbyList({ a, data, onRoute, onShow, onGoogle, onBack }) {
  const items = data?.items || [];
  return (
    <View style={st.nearBox}>
      <View style={st.nearHead}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
          <AmenityIcon name={a.key} size={18} />
          <Text style={st.nearTitle}>{a.label} quanh bãi xe</Text>
        </View>
        <Pressable onPress={onBack} hitSlop={8}><Text style={st.nearBack}>Đóng</Text></Pressable>
      </View>
      {data?.loading ? <Text style={st.helper}>Đang tìm {a.label.toLowerCase()} gần đây...</Text> : null}
      {data?.err || (data?.items && !items.length) ? (
        <View>
          <Text style={st.helper}>{data?.err || `Chưa có dữ liệu ${a.label.toLowerCase()} trong bán kính 1,5 km.`}</Text>
          <View style={st.actRow}><SmallBtn label="Xem trên Google Maps ↗" onPress={onGoogle} /></View>
        </View>
      ) : null}
      {items.map((it, i) => (
        <View key={it.id} style={[st.nearRow, i === 0 && { borderTopWidth: 0 }]}>
          <View style={st.nearDist}><Text style={st.nearDistText}>{distText(it.dist)}</Text></View>
          <Pressable style={{ flex: 1 }} onPress={() => onShow(it)}>
            <Text style={st.nearName} numberOfLines={1}>{it.name}</Text>
            {it.addr ? <Text style={st.nearAddr} numberOfLines={1}>{it.addr}</Text> : null}
          </Pressable>
          <Pressable onPress={() => onRoute(it)} style={({ hovered, pressed }) => [st.nearGo, (hovered || pressed) && { opacity: 0.85 }]}>
            <Text style={st.nearGoText}>Chỉ đường</Text>
          </Pressable>
        </View>
      ))}
      {items.length ? <Text style={[st.helper, { marginTop: 8 }]}>Bấm tên để xem trên bản đồ · "Chỉ đường" vẽ đường đi từ nhà xe. Dữ liệu: OpenStreetMap.</Text> : null}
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
    try { const p = await fetchMyLocation(); setF((o) => ({ ...o, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) })); }
    catch (e) { setMsg({ ok: false, text: e?.message || 'Không lấy được vị trí (hãy cho phép quyền vị trí)' }); }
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
      <Hint>Có toạ độ thì ghim chính xác hơn; không có thì hệ thống tự tìm toạ độ theo địa chỉ.</Hint>
    </Card>
  );
}

// Admin: dán Google Maps API key -> toàn app chuyển sang bản đồ Google
function GoogleKeyCard({ device, value, onSaved }) {
  const [k, setK] = useState(value || '');
  const [msg, setMsg] = useState(null);
  useEffect(() => { setK(value || ''); }, [value]);
  const save = async (v) => {
    setMsg(null);
    try {
      const r = await device.api('/settings/maps', { method: 'PUT', body: { googleKey: v } });
      onSaved(r.data.googleKey);
      setMsg({ ok: true, text: r.data.googleKey ? 'Đã lưu — bản đồ chuyển sang Google Maps' : 'Đã xoá key — dùng OpenFreeMap' });
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  return (
    <Card title="Bản đồ Google (quản trị)" collapsible defaultOpen={false}>
      <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19, marginBottom: 10 }}>
        Dán API key "Maps JavaScript API" để dùng bản đồ Google (đường phố + vệ tinh của Google). Để trống thì dùng OpenFreeMap miễn phí.
        Nhớ giới hạn key theo tên miền smart-garage-app.vercel.app trong Google Cloud.
      </Text>
      <Field label="Google Maps API key" value={k} onChangeText={setK} placeholder="AIza..." autoCapitalize="none" />
      {msg ? <Text style={{ color: msg.ok ? colors.green : colors.red, marginBottom: 10 }}>{msg.text}</Text> : null}
      <Button title="Lưu & dùng Google Maps" variant="primary" onPress={() => save(k.trim())} />
      {value ? <Button title="Xoá key (về OpenFreeMap)" onPress={() => save('')} /> : null}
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
  tabs: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 16, padding: 4, marginBottom: 12, borderWidth: 1, borderColor: colors.line },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 12 },
  tabOn: { backgroundColor: colors.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  tabText: { color: colors.muted, fontWeight: '700', fontSize: 14 },
  tabTextOn: { color: colors.accent, fontWeight: '900' },

  panel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 20, padding: 14, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sunken, color: colors.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, minHeight: 46 },
  fixed: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.accentSoft, borderColor: colors.accentLine },
  fixedText: { color: colors.accent, fontWeight: '800', fontSize: 14.5, flexShrink: 1 },
  clear: { color: colors.muted, fontSize: 13, paddingLeft: 8 },
  goBtn: { backgroundColor: colors.accent, borderRadius: 12, paddingHorizontal: 18, minHeight: 46, justifyContent: 'center' },
  goText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 8, borderRadius: 10 },
  resultOn: { backgroundColor: colors.redSoft },
  resultName: { color: colors.text, fontWeight: '800', fontSize: 14 },
  resultAddr: { color: colors.muted, fontSize: 12, marginTop: 1 },
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ptBtn: { outlineStyle: 'none', width: 44, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  ptBtnOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  pickBar: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.accentSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, marginTop: 10 },
  pickText: { flex: 1, color: colors.accent, fontWeight: '700', fontSize: 13 },
  pickCancel: { color: colors.red, fontWeight: '800', fontSize: 13 },
  pickBadge: { position: 'absolute', top: 12, alignSelf: 'center', backgroundColor: colors.dark, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  pickBadgeText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 },
  fab: { outlineStyle: 'none', position: 'absolute', right: 12, bottom: 34, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: colors.line, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  routeTag: { width: 54, flexDirection: 'row', alignItems: 'center', gap: 6 },
  routeTagText: { color: colors.muted, fontWeight: '800', fontSize: 13 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 3, backgroundColor: colors.surface },
  quick: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginLeft: 64, marginTop: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.accentSoft },
  quickText: { color: colors.accent, fontWeight: '700', fontSize: 12.5 },
  swapRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 10, marginLeft: 64 },
  swapLine: { flex: 1, height: 1, backgroundColor: colors.line },
  swapBtn: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.surface },
  swapText: { color: colors.text, fontWeight: '800', fontSize: 12.5 },
  fieldLabel: { color: colors.faint, fontSize: 12, fontWeight: '800', letterSpacing: 1, marginTop: 16, marginBottom: 6 },
  modeBar: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 14, padding: 4, borderWidth: 1, borderColor: colors.line },
  modeSeg: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 10 },
  modeSegOn: { backgroundColor: colors.accent },
  modeText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  actRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  actMain: { flexGrow: 1, flexBasis: 220, backgroundColor: colors.accent, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
  actMainText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14.5 },
  actAlt: { flexGrow: 1, flexBasis: 220, borderWidth: 1, borderColor: colors.accentLine, borderRadius: 14, paddingVertical: 12, alignItems: 'center', backgroundColor: colors.surface },
  actAltText: { color: colors.accent, fontWeight: '800', fontSize: 14 },
  small: { borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.surface },
  smallOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  smallText: { color: colors.accent, fontWeight: '800', fontSize: 13.5 },
  helper: { color: colors.muted, fontSize: 12.5, marginTop: 10, lineHeight: 18 },
  msg: { color: colors.red, fontSize: 13, fontWeight: '600', marginBottom: 10, marginLeft: 4 },

  // Kiểu bản đồ (Bản đồ / Vệ tinh)
  styleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 12 },
  styleBar: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 12, padding: 3, borderWidth: 1, borderColor: colors.line },
  styleSeg: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 9 },
  styleSegOn: { backgroundColor: colors.accent },
  styleText: { color: colors.text, fontWeight: '800', fontSize: 13 },
  provider: { color: colors.faint, fontSize: 11.5, fontWeight: '700' },

  // Bản đồ + thanh điều khiển bên dưới
  mapCard: { borderRadius: 24, overflow: 'hidden', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, marginBottom: 12 },
  controls: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14, padding: 14, borderTopWidth: 1, borderTopColor: colors.line },
  zoomCol: { gap: 8 },
  ctrlBtn: { width: 46, height: 46, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  ctrlBtnText: { color: colors.accent, fontSize: 24, fontWeight: '800', marginTop: -2 },
  ctrlRight: { flex: 1, minWidth: 150, gap: 8 },
  ctrlWide: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 11, backgroundColor: colors.surface },
  ctrlWideText: { color: colors.text, fontWeight: '800', fontSize: 13.5 },
  ctrlHint: { color: colors.faint, fontSize: 11.5 },
  pBadge: { width: 18, height: 18, borderRadius: 5, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center' },
  pBadgeText: { color: colors.goldLight, fontWeight: '900', fontSize: 11 },

  routeCard: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, backgroundColor: colors.dark, borderRadius: 20, padding: 16, marginBottom: 12 },
  routeBig: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  routeDist: { color: colors.goldLight, fontSize: 16, fontWeight: '800' },
  routeSub: { color: colors.onDarkMuted, fontSize: 12.5, marginTop: 3 },

  infoCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 20, padding: 14, marginBottom: 16 },
  pinBox: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center' },
  placeName: { color: colors.text, fontSize: 16, fontWeight: '800' },
  placeAddr: { color: colors.muted, fontSize: 13, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { fontSize: 12, fontWeight: '700' },

  secHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4, marginHorizontal: 4 },
  secTitle: { color: colors.text, fontSize: 17, fontWeight: '900' },
  secSub: { color: colors.faint, fontSize: 12 },
  amen: { width: 92, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 6 },
  amenOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  amenIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  amenText: { color: colors.text, fontWeight: '800', fontSize: 12.5, textAlign: 'center' },
  nearBox: { marginTop: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 14 },
  nearHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  nearTitle: { color: colors.text, fontWeight: '900', fontSize: 15 },
  nearBack: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  nearRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line },
  nearDist: { minWidth: 58, borderRadius: 10, backgroundColor: colors.accentSoft, paddingVertical: 6, alignItems: 'center' },
  nearDistText: { color: colors.accent, fontWeight: '900', fontSize: 12 },
  nearName: { color: colors.text, fontWeight: '800', fontSize: 14 },
  nearAddr: { color: colors.muted, fontSize: 12, marginTop: 2 },
  nearGo: { backgroundColor: colors.accent, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
  nearGoText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },

  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
  action: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 16 },
  actionLabel: { color: colors.text, fontSize: 15.5, fontWeight: '800' },
  actionSub: { color: colors.muted, fontSize: 12.5, marginTop: 3 },
};
