// =====================================================================
// OverviewScreen.js — Trang "Tổng quan" kiểu app xe hơi cao cấp:
//   1. Lời chào + nhiệt độ/độ ẩm
//   2. Thẻ lớn: hình nhà xe vẽ theo dữ liệu thật (cửa cuốn, xe ở P1, đèn cổng)
//      + câu trạng thái + nút mở/đóng cửa
//   3. Ô chức năng: Cửa · Quạt · Đèn · Bảo vệ · Bãi đỗ
//      Bấm để bật/tắt -> nền ô chuyển sang màu riêng của chức năng, có vệt sáng
//      chạy ngang liên tục khi đang hoạt động; báo động thì nền đỏ nhấp nháy.
//   4. Khí hậu (biểu đồ) + ra vào gần đây
//   Admin xem thêm: kết nối, bảng chân GPIO (thu gọn).
// =====================================================================
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Image, Platform, Pressable, Text, View } from 'react-native';
import { Card, FadeIn, HoverLift, Hint, isAdmin, Row, Tag, styles } from '../components/ui';
import { ControlRequestsCard } from '../components/ControlRequests';
import SensorCharts from '../components/SensorCharts';
import AdminStats from '../components/AdminStats';
import MiniChart from '../components/MiniChart';
import { SvgXml } from 'react-native-svg';
import { colors } from '../theme';
import { tr } from '../i18n';

const NATIVE = Platform.OS !== 'web';

const EVENT_LABEL = {
  RFID: { text: tr('Quẹt thẻ'), tone: colors.accent },
  XE_VAO: { text: tr('Xe vào'), tone: colors.green },
  XE_RA: { text: tr('Xe ra'), tone: colors.muted },
  BAI_XE: { text: tr('Bãi xe'), tone: colors.muted },
  CANH_BAO: { text: tr('Thẻ lạ'), tone: colors.orange },
  BAO_DONG: { text: tr('Báo động'), tone: colors.red },
};

export default function OverviewScreen({ device, go, wide }) {
  const s = device.state;
  const [error, setError] = useState('');
  const events = useRecentEvents(device);
  const booking = useBooking(device);

  if (!s) {
    return (
      <Card title={tr('Chưa có dữ liệu')}>
        <Hint>{device.brokerOnline ? 'Đang chờ thiết bị gửi dữ liệu...' : 'Đang kết nối...'}</Hint>
      </Card>
    );
  }

  const offline = !device.deviceOnline;
  const busy = device.busy;
  const run = async (fn) => {
    setError('');
    try { await fn(); } catch (e) { setError(e.message); }
  };
  const isOpen = s.door === 'OPEN' || s.door === 'OPENING';
  const full = s.slot !== null && s.slotsFree === 0; // bãi đã kín hết chỗ
  const doorMoving = s.door === 'OPENING' || s.door === 'CLOSING';
  const doorLocked = offline || busy || !s.door || doorMoving || (s.gate === true && isOpen);
  const doDoor = () => run(() => device.control({ door: isOpen ? 'CLOSE' : 'OPEN' }, isOpen ? 'Đóng cửa gara' : tr('Mở cửa gara'), 'CUA'));
  // Người dùng mở cổng từ app = mở cho khách -> hỏi lại vì lượt gửi của khách tính phí vào tài khoản họ
  const toggleDoor = () => {
    if (isOpen || isAdmin(device) || device.mode !== 'backend') return doDoor();
    Alert.alert('Xin mở cổng cho khách?',
      'Xe của bạn hãy dùng thẻ hoặc mã QR ở cổng. Yêu cầu mở cổng sẽ gửi tới admin — admin duyệt thì cổng mới mở và tạo lượt gửi xe cho KHÁCH, phí tính vào tài khoản của bạn. Nếu khách của bạn đang trong bãi, lần mở này là cho khách ra (cần thanh toán trước).',
      [{ text: 'Huỷ', style: 'cancel' }, { text: 'Gửi yêu cầu', onPress: doDoor }]);
  };
  const toggleArm = () => run(() => device.security(!(s.armed || s.alarm)));
  // Người dùng chỉ xem: thao tác thành yêu cầu gửi admin duyệt
  const viewOnly = device.mode === 'backend' && !isAdmin(device);
  const pm = device.pendingMore || {};
  const reqTotal = (device.pendingCount || 0) + (device.pendingResets || 0) + (device.pendingCards || 0) + (device.pendingControls || 0)
    + (pm.late || 0) + (pm.refunds || 0) + (pm.deposits || 0) + (pm.disputes || 0);
  const name = (device.user?.fullName || device.user?.username || '').trim().split(' ').pop();
  const hour = new Date().getHours();
  const greet = hour < 11 ? tr('Chào buổi sáng') : hour < 14 ? tr('Chào buổi trưa') : hour < 18 ? tr('Chào buổi chiều') : tr('Chào buổi tối');

  const tiles = [
    {
      key: 'door', name: tr('Cửa gara'), fn: colors.fn.door, glyph: 'door',
      active: isOpen, running: doorMoving,
      state: { OPEN: tr('Đang mở'), CLOSED: tr('Đã đóng'), OPENING: tr('Đang mở...'), CLOSING: tr('Đang đóng...') }[s.door] || tr('Chưa có'),
      hint: s.gate && isOpen ? tr('Có xe ở cửa') : isOpen ? tr('Tự đóng khi xe qua') : viewOnly ? 'Chạm để xin mở' : tr('Chạm để mở'),
      disabled: doorLocked, onPress: toggleDoor, onMore: () => go?.('cards'),
    },
    {
      key: 'fan', name: tr('Quạt'), fn: colors.fn.fan, glyph: 'fan', active: s.fan, running: s.fan,
      state: s.fan ? tr('Đang chạy') : tr('Đang tắt'), hint: s.mode === 'AUTO' ? `Tự động · ${s.onTemp}°C` : tr('Thủ công'),
      disabled: offline || busy,
      onPress: () => run(() => device.control({ mode: 'MANUAL', fan: !s.fan }, s.fan ? 'Tắt quạt' : 'Bật quạt', 'QUAT')),
      onMore: () => go?.('control'),
    },
    {
      key: 'light', name: tr('Đèn'), fn: colors.fn.light, glyph: 'light', active: s.ringOn, running: false,
      state: s.ringOn ? tr('Đang sáng') : tr('Đang tắt'), hint: s.ringMode === 'AUTO' ? tr('Tự động theo trời') : s.ringMode === 'ON' ? tr('Luôn bật') : tr('Thủ công'),
      disabled: offline || busy,
      onPress: () => run(() => device.control({ ringMode: s.ringOn ? 'OFF' : 'ON' }, s.ringOn ? 'Tắt đèn' : 'Bật đèn', 'DEN')),
      onMore: () => go?.('light'),
    },
    {
      key: 'security', name: tr('Bảo vệ'), fn: colors.fn.security, glyph: 'shield',
      active: s.armed || s.alarm, running: s.armed && !s.alarm, pulse: s.alarm,
      state: s.alarm ? tr('BÁO ĐỘNG!') : s.armed ? tr('Đang bật') : tr('Đang tắt'),
      hint: s.alarm ? tr('Chạm để tắt còi') : s.motion ? tr('Có chuyển động') : tr('Yên tĩnh'),
      disabled: offline || busy, onPress: toggleArm, onMore: () => go?.('security'),
    },
    {
      key: 'parking', name: tr('Bãi đỗ'), fn: full ? colors.fn.security : colors.fn.parking, glyph: 'car',
      active: s.slot !== null, running: !full && s.slot !== null,
      state: s.slot === null ? 'Chưa có cảm biến' : full ? tr('Đã đầy') : `${tr('Còn')} ${s.slotsFree}/${s.slotsTotal} ${tr('chỗ')}`,
      hint: s.slotsTotal > 1
        ? `P1 ${s.slot ? tr('có xe') : tr('trống')} · P2 ${s.slot2 ? tr('có xe') : tr('trống')}`
        : booking.current && !s.slot ? 'Đã giữ chỗ đến ' + hhmm(booking.current.endAt) : s.slot ? tr('Bãi đầy') : tr('Chạm để đặt chỗ'),
      disabled: false, onPress: () => go?.('booking'), onMore: () => go?.('booking'),
    },
  ];

  return (
    <View>
      {/* Lời chào */}
      <View style={[o.head, !wide && { marginBottom: 14 }]}>
        <View style={{ flexShrink: 1 }}>
          <Text style={o.greet}>{greet}{name ? ', ' + name : ''}</Text>
          <Text style={[o.title, !wide && { fontSize: 26 }]}>{tr('Nhà xe N7-ST23A')}</Text>
        </View>
        <View style={o.weather}>
          <Text style={[o.wTemp, (s.sensorError || s.temp >= s.onTemp) && { color: colors.red }]}>
            {s.temp === null ? '--' : Number(s.temp).toFixed(1)}°
          </Text>
          <Text style={o.wHum}>{s.hum === null ? '--' : Math.round(s.hum)}% ẩm</Text>
        </View>
      </View>

      {device.user?.role === 'admin' && reqTotal > 0 ? (
        <Pressable onPress={() => go?.('requests')} style={o.notice}>
          <View style={o.noticeDot} />
          <Text style={o.noticeText}>{reqTotal} yêu cầu của người dùng đang chờ xử lý</Text>
          <Text style={o.noticeLink}>Xem ›</Text>
        </Pressable>
      ) : null}

      {/* Admin: thống kê bãi xe (doanh thu, ra vào) đặt đầu trang */}
      {isAdmin(device) && device.mode === 'backend' && device.api ? <AdminStats device={device} /> : null}

      <Hero s={s} wide={wide} offline={offline} isOpen={isOpen} onDoor={toggleDoor} doorLocked={doorLocked} busy={busy} />
      {error ? <Text style={o.error}>{error}</Text> : null}
      {device.mode === 'backend' && device.api ? <ControlRequestsCard device={device} /> : null}

      {/* Ô chức năng */}
      <Text style={o.section}>{tr('Điều khiển nhanh')}</Text>
      <View style={o.grid}>
        {tiles.map(({ key, ...tile }, i) => (
          <HoverLift key={key} lift={7} outerStyle={{ flexGrow: 1, flexBasis: wide ? 0 : '46%', minWidth: wide ? 150 : 140 }} style={{ borderRadius: 22 }}>
            <FnTile {...tile} delay={i * 50} />
          </HoverLift>
        ))}
      </View>

      {/* Biểu đồ sóng từng cảm biến (Cloud) */}
      {device.mode === 'backend' && device.api ? <SensorCharts device={device} wide={wide} /> : (
        <HoverLift lift={4} style={[o.panel, { marginTop: 8, marginBottom: 16 }]}>
          <Text style={o.panelTitle}>{tr('Khí hậu trong nhà xe')}</Text>
          <MiniChart data={device.history} />
        </HoverLift>
      )}

      {/* Ra vào gần đây */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        <HoverLift lift={4} outerStyle={{ flexGrow: 1, flexBasis: 340 }} style={o.panel}>
          <View style={o.panelHead}>
            <Text style={o.panelTitle}>{tr('Ra vào gần đây')}</Text>
            <Text onPress={() => go?.('history')} style={o.more}>{tr('Tất cả ›')}</Text>
          </View>
          {events.recent.length === 0 ? <Hint>{events.loaded ? tr('Chưa có lượt ra vào.') : tr('Đang tải...')}</Hint> : null}
          {events.recent.map((e, i) => {
            const l = EVENT_LABEL[e.type];
            return (
              <View key={e.id ?? i} style={o.evRow}>
                <View style={o.evRail}>
                  <View style={[o.evDot, { backgroundColor: l.tone }]} />
                  {i < events.recent.length - 1 ? <View style={o.evLine} /> : null}
                </View>
                <View style={{ flex: 1, paddingBottom: 14 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={[o.evKind, { color: l.tone === colors.muted ? colors.text : l.tone }]}>{l.text}</Text>
                    <Text style={o.evTime}>{hhmm(e.ts)}</Text>
                  </View>
                  <Text style={o.evMsg} numberOfLines={1}>{e.msg}</Text>
                </View>
              </View>
            );
          })}
        </HoverLift>
      </View>

      {isAdmin(device) ? (
        <View style={{ marginTop: 16 }}>
          {/* Tổng quan ra vào + doanh thu (chỉ admin) */}
          <Card title={tr('Kết nối')} collapsible defaultOpen={false}>
            {device.mode === 'backend' ? (
              <Row label="Máy chủ (Vercel)" sub={device.endpointLabel} right={<Tag text={device.apiOnline ? 'ĐÃ KẾT NỐI' : 'MẤT KẾT NỐI'} on={device.apiOnline} danger={!device.apiOnline} />} />
            ) : null}
            <Row label="MQTT Broker" sub={device.mode === 'mqtt' ? device.endpointLabel : 'Realtime từ EMQX Cloud (wss)'} right={<Tag text={device.brokerOnline ? 'ĐÃ KẾT NỐI' : 'MẤT KẾT NỐI'} on={device.brokerOnline} danger={!device.brokerOnline} />} />
            <Row label="ESP32" sub={'IP ' + (s.ip || '--')} right={<Tag text={device.deviceOnline ? 'ONLINE' : 'OFFLINE'} on={device.deviceOnline} danger={!device.deviceOnline} />} />
            {device.lastUpdate ? <Text style={styles.sub}>Bản tin gần nhất: {new Date(device.lastUpdate).toLocaleTimeString('vi-VN')}</Text> : null}
          </Card>
          <Card title={tr('Thiết bị & chân GPIO')} collapsible defaultOpen={false}>
            <Row label="Cảm biến DHT11" sub="GPIO 4" right={<Tag text={s.sensorError ? 'LỖI' : 'ONLINE'} on={!s.sensorError} danger={s.sensorError} />} />
            <Row label="Relay quạt" sub="GPIO 26" right={<Tag text={s.fan ? 'ON' : 'OFF'} on={s.fan} />} />
            <Row label="Vòng LED 12 bóng" sub={'GPIO 13 · ' + s.ringMode} right={<Tag text={s.ringOn ? 'SÁNG' : 'TẮT'} on={s.ringOn} />} />
            <Row label="Cảm biến ánh sáng" sub={'DO GPIO 34 = ' + s.lightRaw} right={<Tag text={s.dark ? 'TRỜI TỐI' : 'ĐỦ SÁNG'} on={s.dark} />} />
            <Row label="Cảm biến PIR" sub="GPIO 32" right={<Tag text={s.motion ? 'CHUYỂN ĐỘNG' : 'BÌNH THƯỜNG'} on={s.motion} />} />
            <Row label="Còi báo động" sub="GPIO 14" right={<Tag text={s.alarm ? 'ĐANG KÊU' : 'TẮT'} on={s.alarm} danger={s.alarm} />} />
            <Row label="Đèn tín hiệu cổng" sub="LED đỏ GPIO 25 · LED xanh GPIO 33"
              right={<Tag text={s.alarm ? 'ĐỎ NHÁY' : full ? 'ĐỎ · ĐẦY' : 'XANH · CÒN CHỖ'} on={!s.alarm && !full} danger={s.alarm || full} />} />
            <Row label="Mắt an toàn cửa (IR MH FC-51)" sub="OUT GPIO 35 · VCC 3V3" right={<Tag text={s.gate === null ? '--' : s.gate ? 'CÓ VẬT' : 'TRỐNG'} on={s.gate === false} danger={s.gate === true} />} />
            <Row label="Cảm biến chỗ đỗ P1 (Tracker)" sub="S GPIO 36 · V+ 3V3" right={<Tag text={s.slot === null ? '--' : s.slot ? 'CÓ XE' : 'TRỐNG'} on={s.slot === false} />} />
            <Row label="Cảm biến chỗ đỗ P2 (Tracker 2)" sub="S GPIO 39 · V+ 3V3" right={<Tag text={s.slot2 === null ? '--' : s.slot2 ? 'CÓ XE' : 'TRỐNG'} on={s.slot2 === false} />} />
            <Row label="Servo cửa gara" sub={'GPIO 15 · góc ' + (s.doorAngle ?? '--') + '°'} right={<Tag text={s.door || '--'} on={s.door === 'CLOSED'} />} />
          </Card>
        </View>
      ) : null}
    </View>
  );
}

const hhmm = (ts) => new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

// Vài sự kiện ra vào gần nhất (chế độ Cloud có API); tải lại khi trạng thái đổi
function useRecentEvents(device) {
  const [all, setAll] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const last = useRef(0);
  const s = device.state;
  const key = s ? `${s.slot}|${s.slot2}|${s.door}|${s.alarm}|${s.invalidCardCount}` : '';
  useEffect(() => {
    if (!device.api) { setLoaded(true); return; }
    const now = Date.now();
    if (now - last.current < 3000) return;
    last.current = now;
    device.api('/devices/esp32/events?limit=30')
      .then((r) => setAll(r.data || []))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [device.api, key]);
  return { recent: all.filter((e) => EVENT_LABEL[e.type]).slice(0, 5), loaded };
}

// Lượt giữ chỗ đang diễn ra / sắp tới (làm mới mỗi phút)
function useBooking(device) {
  const [data, setData] = useState({ current: null, next: null });
  useEffect(() => {
    if (!device.api) return undefined;
    const load = () => device.api('/reservations').then((r) => {
      const list = r.data || [];
      setData({ current: r.current || null, next: list.find((x) => !x.ongoing) || null });
    }).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [device.api]);
  return data;
}

// ---------- Ô chức năng: nền đổi màu khi bật + vệt sáng chạy ----------
function FnTile({ name, state, hint, fn, glyph, active, running, pulse, disabled, onPress, onMore, delay }) {
  const on = useRef(new Animated.Value(active ? 1 : 0)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const blink = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;
  const [w, setW] = useState(200);

  useEffect(() => {
    Animated.timing(on, { toValue: active ? 1 : 0, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [active, on]);

  // Vệt sáng chạy ngang liên tục khi thiết bị đang hoạt động
  useEffect(() => {
    if (!running) { sweep.stopAnimation(); sweep.setValue(0); return undefined; }
    const loop = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }));
    loop.start();
    return () => loop.stop();
  }, [running, sweep]);

  // Báo động: nền nhấp nháy
  useEffect(() => {
    if (!pulse) { blink.stopAnimation(); blink.setValue(0); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(blink, { toValue: 1, duration: 450, useNativeDriver: false }),
      Animated.timing(blink, { toValue: 0, duration: 450, useNativeDriver: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse, blink]);

  const bg = pulse
    ? blink.interpolate({ inputRange: [0, 1], outputRange: [fn[1], fn[0]] })
    : on.interpolate({ inputRange: [0, 1], outputRange: [colors.surface, fn[0]] });
  const border = on.interpolate({ inputRange: [0, 1], outputRange: [colors.line, fn[0]] });
  const fg = active ? '#FFFFFF' : colors.text;
  const sub = active ? 'rgba(255,255,255,0.78)' : colors.muted;
  const to = (x) => Animated.spring(press, { toValue: x, speed: 40, bounciness: 8, useNativeDriver: NATIVE }).start();

  return (
    <FadeIn delay={delay}>
      <Animated.View style={{ transform: [{ scale: press }] }}>
        <Pressable onPress={onPress} disabled={disabled} onPressIn={() => to(0.96)} onPressOut={() => to(1)} onLayout={(e) => setW(e.nativeEvent.layout.width)}
          style={({ hovered }) => [{ borderRadius: 22 }, hovered && !disabled && { opacity: 0.92 }, disabled && !active && { opacity: 0.5 }]}>
          <Animated.View style={[o.tile, { backgroundColor: bg, borderColor: border }]}>
            {/* lớp màu đậm phía dưới tạo chiều sâu */}
            <View pointerEvents="none" style={[o.tileOrb, { borderColor: active ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.03)' }]} />
            {running ? (
              <Animated.View pointerEvents="none" style={[o.sweep, { transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-120, w + 40] }) }, { rotate: '18deg' }] }]} />
            ) : null}

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={[o.glyphWrap, { backgroundColor: active ? 'rgba(255,255,255,0.2)' : colors.surfaceAlt }]}>
                <Glyph kind={glyph} color={active ? '#FFFFFF' : fn[0]} />
              </View>
              <Pressable onPress={onMore} hitSlop={10} style={[o.moreBtn, { backgroundColor: active ? 'rgba(0,0,0,0.18)' : colors.surfaceAlt }]}>
                <Text style={{ color: fg, fontSize: 15, fontWeight: '700', marginTop: -2 }}>›</Text>
              </Pressable>
            </View>
            <View style={{ marginTop: 22 }}>
              <Text style={[o.tileName, { color: sub }]}>{name}</Text>
              <Text style={[o.tileState, { color: fg }]} numberOfLines={1}>{state}</Text>
              <Text style={[o.tileHint, { color: sub }]} numberOfLines={1}>{hint}</Text>
            </View>
          </Animated.View>
        </Pressable>
      </Animated.View>
    </FadeIn>
  );
}

// Biểu tượng vẽ bằng khối đơn giản (không cần thư viện icon)
function Glyph({ kind, color }) {
  if (kind === 'door') {
    return (
      <View style={{ width: 22, height: 18, borderWidth: 2, borderColor: color, borderTopLeftRadius: 4, borderTopRightRadius: 4, borderBottomWidth: 0, paddingHorizontal: 2, paddingTop: 3, gap: 3 }}>
        <View style={{ height: 2, backgroundColor: color, borderRadius: 1 }} />
        <View style={{ height: 2, backgroundColor: color, borderRadius: 1 }} />
      </View>
    );
  }
  if (kind === 'fan') {
    return (
      <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', width: 22, height: 8, borderRadius: 4, backgroundColor: color, transform: [{ rotate: '45deg' }] }} />
        <View style={{ position: 'absolute', width: 22, height: 8, borderRadius: 4, backgroundColor: color, transform: [{ rotate: '-45deg' }] }} />
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.bg }} />
      </View>
    );
  }
  if (kind === 'light') {
    return (
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
      </View>
    );
  }
  if (kind === 'shield') {
    return (
      <View style={{ width: 18, height: 21, borderWidth: 2, borderColor: color, borderTopLeftRadius: 3, borderTopRightRadius: 3, borderBottomLeftRadius: 10, borderBottomRightRadius: 10, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 2, height: 8, backgroundColor: color, borderRadius: 1 }} />
      </View>
    );
  }
  // car
  return (
    <View style={{ width: 24, height: 18, justifyContent: 'flex-end' }}>
      <View style={{ position: 'absolute', top: 2, left: 5, width: 14, height: 8, borderTopLeftRadius: 5, borderTopRightRadius: 5, borderWidth: 2, borderBottomWidth: 0, borderColor: color }} />
      <View style={{ height: 8, borderRadius: 3, backgroundColor: color }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 3, marginTop: -2 }}>
        <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color }} />
        <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color }} />
      </View>
    </View>
  );
}

function BigStat({ label, value, unit, warn }) {
  return (
    <View>
      <Text style={o.bsLabel}>{label}</Text>
      <Text style={[o.bsValue, warn && { color: colors.red }]}>{value}<Text style={o.bsUnit}> {unit}</Text></Text>
    </View>
  );
}

// ---------- Thẻ lớn: hình nhà xe ----------
function Hero({ s, wide, offline, isOpen, onDoor, doorLocked, busy }) {
  const status = s.alarm ? tr('Đang báo động') : offline ? tr('Thiết bị offline') : s.slot !== null && s.slotsFree === 0 ? tr('Bãi đã đầy') : tr('Còn chỗ trống');
  const statusColor = s.alarm || offline ? colors.red : s.slot !== null && s.slotsFree === 0 ? colors.orange : colors.green;
  const doorText = { OPEN: tr('Cửa đang mở'), CLOSED: tr('Cửa đã đóng'), OPENING: 'Cửa đang mở...', CLOSING: 'Cửa đang đóng...' }[s.door] || 'Chưa có cửa';
  const showArt = true; // web: ảnh SVG động; điện thoại: react-native-svg
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 1400, useNativeDriver: NATIVE }),
      Animated.timing(glow, { toValue: 0, duration: 1400, useNativeDriver: NATIVE }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [glow]);

  return (
    <FadeIn style={[o.hero, !wide && { flexDirection: 'column', alignItems: 'stretch' }]}>
      <View style={[o.heroCopy, !wide && { padding: 22, paddingBottom: 6 }]}>
        <View style={o.statusChip}>
          <Animated.View style={[o.statusDot, { backgroundColor: statusColor, opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }) }]} />
          <Text style={[o.statusChipText, { color: statusColor }]}>{offline ? 'OFFLINE' : tr('TRỰC TIẾP')}</Text>
        </View>
        <Text style={[o.heroTitle, !wide && { fontSize: 30, lineHeight: 36 }]}>{status}</Text>
        <Text style={o.heroSub}>{doorText} · {s.armed ? tr('Bảo vệ đang bật') : tr('Bảo vệ đang tắt')}</Text>
        <View style={o.heroStats}>
          <View>
            <Text style={[o.heroStatNum, { color: s.slotsFree === 0 ? '#FF8A8A' : colors.goldLight }]}>
              {s.slot === null ? '–' : s.slotsFree}<Text style={o.heroStatUnit}>/{s.slotsTotal}</Text>
            </Text>
            <Text style={o.heroStatLabel}>{tr('chỗ trống')}</Text>
          </View>
          <View style={o.heroStatSep} />
          <View>
            <Text style={o.heroStatNum}>{s.temp === null ? '--' : Number(s.temp).toFixed(1)}<Text style={o.heroStatUnit}>°C</Text></Text>
            <Text style={o.heroStatLabel}>{tr('Nhiệt độ')}</Text>
          </View>
          <View style={o.heroStatSep} />
          <View>
            <Text style={o.heroStatNum}>{s.hum === null ? '--' : Math.round(s.hum)}<Text style={o.heroStatUnit}>%</Text></Text>
            <Text style={o.heroStatLabel}>{tr('Độ ẩm')}</Text>
          </View>
        </View>
        <Pressable onPress={onDoor} disabled={doorLocked}
          style={({ hovered, pressed }) => [o.heroBtn, isOpen && o.heroBtnAlt, hovered && !doorLocked && { opacity: 0.9 }, pressed && { transform: [{ scale: 0.97 }] }, doorLocked && { opacity: 0.4 }]}>
          <Text style={[o.heroBtnText, isOpen && { color: colors.onDark }]}>{busy ? tr('Đang gửi...') : isOpen ? tr('Đóng cửa') : tr('Mở cửa gara')}</Text>
        </Pressable>
        {s.gate && isOpen ? <Text style={{ color: colors.orange, marginTop: 10, fontSize: 13 }}>Có xe ở cửa — chờ xe qua rồi mới đóng</Text> : null}
      </View>
      {showArt ? (
        <View style={[o.heroArtWrap, !wide && { height: 210, width: '100%' }]}>
          {Platform.OS === 'web' ? (
            <Image source={{ uri: garageUri(s, isOpen, !offline) }} style={{ position: 'absolute', top: 8, left: 8, right: 8, bottom: 8 }} resizeMode="contain" />
          ) : (
            // Điện thoại: vẽ cùng hình bằng react-native-svg (bỏ phần hoạt ảnh SMIL không hỗ trợ)
            <SvgXml xml={garageSvg(s, isOpen, !offline).replace(/<animate[^>]*\/>/g, '')} width="100%" height="100%" />
          )}
        </View>
      ) : null}
    </FadeIn>
  );
}

// Nhà xe vẽ SVG theo trạng thái thật:
//   - 2 khoang đỗ P1 / P2 (có xe thì vẽ xe, trống thì vẽ khung nét đứt)
//   - cửa cuốn kéo lên khi mở, đèn báo từng chỗ phía trên cửa
//   - ăng-ten trên nóc phát sóng liên tục (xanh = bình thường, đỏ = báo động, xám = offline)
function carSvg(dx) {
  return `<g transform="translate(${dx},124) scale(0.6)">
    <ellipse cx="340" cy="312" rx="150" ry="10" fill="#000" opacity=".5"/>
    <path d="M200 300 L206 270 Q214 246 252 240 L300 224 Q340 212 392 222 L436 244 Q474 248 484 266 L488 300 Z" fill="#E9EDF2"/>
    <path d="M262 244 L300 228 Q338 218 382 226 L414 246 Z" fill="#1B2430"/>
    <rect x="200" y="282" width="288" height="8" fill="#C9D0D9"/>
    <rect x="470" y="262" width="16" height="6" rx="3" fill="#FFD27A"/>
    <rect x="200" y="266" width="12" height="6" rx="3" fill="#FF4D57"/>
    <circle cx="262" cy="302" r="22" fill="#0B0C0F"/><circle cx="262" cy="302" r="10" fill="#5A626E"/>
    <circle cx="430" cy="302" r="22" fill="#0B0C0F"/><circle cx="430" cy="302" r="10" fill="#5A626E"/>
  </g>`;
}
function emptyBay(x, label) {
  return `<rect x="${x + 16}" y="250" width="158" height="62" rx="14" fill="none" stroke="#3A414C" stroke-width="2" stroke-dasharray="7 7"/>
    <text x="${x + 95}" y="289" fill="#4A525E" font-family="Arial" font-weight="700" font-size="20" text-anchor="middle" letter-spacing="5">${label}</text>`;
}
function bayLamp(x, label, taken) {
  const c = taken === null ? '#5A626E' : taken ? '#FF4D57' : '#2BD576';
  return `<rect x="${x}" y="66" width="56" height="20" rx="10" fill="#0B0C0F" opacity=".75"/>
    <circle cx="${x + 13}" cy="76" r="5" fill="${c}"><animate attributeName="opacity" values="1;.45;1" dur="2s" repeatCount="indefinite"/></circle>
    <text x="${x + 36}" y="81" fill="#E9EDF2" font-family="Arial" font-weight="700" font-size="12" text-anchor="middle">${label}</text>`;
}
function garageSvg(s, isOpen, online) {
  const doorH = s.door === 'OPEN' ? 26 : s.door === 'OPENING' || s.door === 'CLOSING' ? 120 : 236;
  const slats = [];
  for (let y = 104 + 20; y < 104 + doorH; y += 20) slats.push(`<line x1="150" y1="${y}" x2="530" y2="${y}"/>`);
  const two = s.slot2 !== null && s.slot2 !== undefined;
  const bays = two
    ? (s.slot ? carSvg(38) : emptyBay(150, 'P1')) + (s.slot2 ? carSvg(228) : emptyBay(340, 'P2'))
      + '<line x1="340" y1="236" x2="340" y2="320" stroke="#2A303A" stroke-width="2" stroke-dasharray="6 6"/>'
    : (s.slot ? carSvg(133) : emptyBay(245, 'P1'));
  const wave = s.alarm ? '#FF4D57' : online ? '#2BD576' : '#7A828E';
  // Sóng ăng-ten: 3 vòng tròn lan toả nối tiếp + quầng sáng quanh đầu ăng-ten
  const ring = (delay) => `<circle cx="340" cy="10" r="6" fill="none" stroke="${wave}" stroke-width="2.5">
      <animate attributeName="r" values="6;34" dur="2.4s" begin="${delay}s" repeatCount="indefinite" calcMode="spline" keySplines="0.2 0.6 0.4 1"/>
      <animate attributeName="stroke-width" values="3;0.6" dur="2.4s" begin="${delay}s" repeatCount="indefinite"/>
      <animate attributeName="opacity" values=".95;0" dur="2.4s" begin="${delay}s" repeatCount="indefinite"/></circle>`;
  const arcs = `<circle cx="340" cy="10" r="13" fill="${wave}" opacity=".18"><animate attributeName="r" values="11;15;11" dur="1.6s" repeatCount="indefinite"/></circle>
    <circle cx="340" cy="10" r="20" fill="none" stroke="${wave}" stroke-width="1.5" opacity=".35"/>`;
  // Đường viền nhà: tường trái lên mái, qua đỉnh, xuống tường phải (để chạy đèn LED)
  const HOUSE = 'M130 340 L130 104 L110 104 L340 40 L570 104 L550 104 L550 340';
  const led = s.alarm ? '#FF4D57' : '#D9BC7E';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -34 680 404">
    <defs>
      <radialGradient id="floor" cx="50%" cy="100%" r="60%"><stop offset="0" stop-color="${isOpen ? '#D9BC7E' : '#2A3340'}" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
      <linearGradient id="inside" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#11151B"/><stop offset="1" stop-color="#1A2230"/></linearGradient>
      <linearGradient id="door" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2A2F37"/><stop offset="1" stop-color="#1E2228"/></linearGradient>
      <linearGradient id="rgb" gradientUnits="userSpaceOnUse" x1="110" y1="0" x2="570" y2="0">${s.alarm
        ? '<stop offset="0" stop-color="#FF4D57"><animate attributeName="stop-color" values="#FF4D57;#7A0010;#FF4D57" dur="0.6s" repeatCount="indefinite"/></stop><stop offset="1" stop-color="#FF4D57"><animate attributeName="stop-color" values="#7A0010;#FF4D57;#7A0010" dur="0.6s" repeatCount="indefinite"/></stop>'
        : [0, 0.33, 0.66, 1].map((o, i) => {
          const cyc = ['#FF3B5C', '#FFB020', '#2BD576', '#14C8E0', '#3E8BFF', '#B05CFF', '#FF3B5C'];
          const vals = cyc.slice(i).concat(cyc.slice(1, i + 1)).join(';');
          return `<stop offset="${o}" stop-color="${cyc[i]}"><animate attributeName="stop-color" values="${vals}" dur="4s" repeatCount="indefinite"/></stop>`;
        }).join('')}</linearGradient>
      <linearGradient id="roof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2C323B"/><stop offset="1" stop-color="#1A1E24"/></linearGradient>
    </defs>
    <ellipse cx="340" cy="346" rx="320" ry="40" fill="url(#floor)"/>
    <!-- ăng-ten + sóng -->
    ${arcs}${ring(0)}${ring(0.8)}${ring(1.6)}
    <line x1="340" y1="12" x2="340" y2="44" stroke="#3A414C" stroke-width="3"/>
    <circle cx="340" cy="10" r="5" fill="${wave}"><animate attributeName="opacity" values="1;.5;1" dur="1.2s" repeatCount="indefinite"/></circle>
    <path d="M110 104 L340 40 L570 104 Z" fill="url(#roof)"/>
    <rect x="130" y="104" width="420" height="236" rx="6" fill="#1D2127"/>
    <rect x="150" y="104" width="380" height="236" fill="url(#inside)"/>
    <rect x="160" y="116" width="360" height="3" rx="1.5" fill="#FFFFFF" opacity="${isOpen ? '.5' : '.15'}"/>
    <g transform="translate(0,20)">${bays}</g>
    <rect x="150" y="104" width="380" height="${doorH}" fill="url(#door)"/>
    <g stroke="#14171C" stroke-width="2">${slats.join('')}</g>
    <rect x="300" y="${104 + doorH - 12}" width="80" height="5" rx="2.5" fill="#3A414C"/>
    <!-- vệt sáng LED RGB chạy vòng quanh mái + tường nhà (không vẽ viền tĩnh) -->
    <path d="${HOUSE}" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="70 930" opacity=".95">
      <animate attributeName="stroke-dashoffset" values="0;-1000" dur="2.6s" repeatCount="indefinite"/>
    </path>
    <path d="${HOUSE}" fill="none" stroke="url(#rgb)" stroke-width="12" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="70 930" opacity=".45">
      <animate attributeName="stroke-dashoffset" values="0;-1000" dur="2.6s" repeatCount="indefinite"/>
    </path>
    <rect x="96" y="340" width="488" height="3" rx="1.5" fill="#2A303A"/>
    <rect x="150" y="338" width="380" height="3" fill="${s.gate ? '#FFB020' : '#D9BC7E'}" opacity=".9"/>
  </svg>`;
  return svg;
}
// Web: ảnh base64 (giữ được hoạt ảnh SMIL: sóng ăng-ten, LED chạy)
function garageUri(s, isOpen, online) {
  const svg = garageSvg(s, isOpen, online);
  const b64 = typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(svg))) : '';
  return 'data:image/svg+xml;base64,' + b64;
}

const o = {
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, marginBottom: 22 },
  greet: { color: colors.muted, fontSize: 14, fontWeight: '500' },
  title: { color: colors.text, fontSize: 32, fontWeight: '800', letterSpacing: -1, marginTop: 2 },
  weather: { alignItems: 'flex-end' },
  wTemp: { color: colors.text, fontSize: 30, fontWeight: '300', letterSpacing: -1 },
  wHum: { color: colors.muted, fontSize: 12.5, marginTop: -2 },

  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.accentSoft, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 13, marginBottom: 16 },
  noticeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  noticeText: { flex: 1, color: colors.text, fontWeight: '600', fontSize: 13.5 },
  noticeLink: { color: colors.accent, fontWeight: '700', fontSize: 13 },
  error: { color: colors.red, marginTop: 10, fontWeight: '600' },

  hero: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.dark, borderRadius: 28, borderWidth: 1, borderColor: colors.darkLine, overflow: 'hidden', minHeight: 300 },
  heroCopy: { flex: 1, padding: 36, minWidth: 260 },
  heroArtWrap: { flex: 1.2, alignSelf: 'stretch', minHeight: 300 },
  statusChip: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusChipText: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  heroTitle: { color: colors.onDark, fontSize: 40, lineHeight: 46, fontWeight: '800', letterSpacing: -1.2, marginTop: 16 },
  heroSub: { color: colors.onDarkMuted, fontSize: 15, marginTop: 8 },
  heroStats: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 18 },
  heroStatNum: { color: colors.onDark, fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  heroStatUnit: { color: colors.onDarkMuted, fontSize: 14, fontWeight: '600' },
  heroStatLabel: { color: colors.onDarkMuted, fontSize: 12, marginTop: 1 },
  heroStatSep: { width: 1, height: 34, backgroundColor: colors.darkLine },
  heroBtn: { alignSelf: 'flex-start', marginTop: 24, backgroundColor: colors.goldLight, borderRadius: 16, paddingHorizontal: 26, paddingVertical: 15 },
  heroBtnAlt: { backgroundColor: 'transparent', borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' },
  heroBtnText: { color: colors.dark, fontSize: 15, fontWeight: '700' },

  section: { color: colors.text, fontSize: 18, fontWeight: '700', letterSpacing: -0.3, marginTop: 30, marginBottom: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
  tile: { borderRadius: 22, borderWidth: 1, padding: 16, minHeight: 168, overflow: 'hidden' },
  tileShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '55%' },
  tileOrb: { position: 'absolute', right: -40, bottom: -50, width: 150, height: 150, borderRadius: 75, borderWidth: 18 },
  sweep: { position: 'absolute', top: -40, bottom: -40, width: 46, backgroundColor: 'rgba(255,255,255,0.18)' },
  glyphWrap: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  moreBtn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tileName: { fontSize: 12.5, fontWeight: '600' },
  tileState: { fontSize: 19, fontWeight: '800', letterSpacing: -0.4, marginTop: 2 },
  tileHint: { fontSize: 12, marginTop: 3 },

  panel: { backgroundColor: colors.surface, borderRadius: 22, borderWidth: 1, borderColor: colors.line, padding: 20 },
  panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  panelTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  more: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  bsLabel: { color: colors.muted, fontSize: 12.5 },
  bsValue: { color: colors.text, fontSize: 30, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  bsUnit: { color: colors.faint, fontSize: 14, fontWeight: '500' },

  evRow: { flexDirection: 'row', gap: 12 },
  evRail: { width: 12, alignItems: 'center', paddingTop: 5 },
  evDot: { width: 10, height: 10, borderRadius: 5 },
  evLine: { flex: 1, width: 2, backgroundColor: colors.line, marginTop: 4 },
  evKind: { fontSize: 14, fontWeight: '700' },
  evTime: { color: colors.faint, fontSize: 12.5, fontVariant: ['tabular-nums'] },
  evMsg: { color: colors.muted, fontSize: 13, marginTop: 2 },
};
