// =====================================================================
// AlertCenter.js — Cửa sổ CẢNH BÁO ĐỎ bật lên giữa màn hình (mọi trang)
//   - CẢNH BÁO TRỘM: xe chưa thanh toán rời chỗ / đi qua cổng (tên chủ xe, số tiền nợ, mã lượt, chỗ đỗ)
//   - BÁO ĐỘNG AN NINH: chuyển động khi đang bảo vệ, quẹt thẻ lạ nhiều lần (từ ESP32)
//   - Thông báo mức nguy hiểm khác của máy chủ
//   Nguồn: GET /notifications/alerts?after=... (6 giây/lần) + trạng thái báo động realtime qua MQTT.
//   Điện thoại rung; nhiều cảnh báo thì xếp hàng, đóng cái này hiện cái tiếp.
// =====================================================================
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, Text, Vibration, View } from 'react-native';
import { colors } from '../theme';
import { viMsg } from '../services/viText';

const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + ' đ';
const hm = (t) => new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit', day: '2-digit', month: '2-digit' });

export default function AlertCenter({ device, go }) {
  const [queue, setQueue] = useState([]);
  const seen = useRef(new Set());
  const after = useRef(new Date().toISOString()); // chỉ báo cảnh báo MỚI kể từ lúc mở app
  const push = (a) => {
    if (seen.current.has(a.key)) return;
    seen.current.add(a.key);
    setQueue((q) => [...q, a].slice(-5));
    if (Platform.OS !== 'web') Vibration.vibrate([0, 500, 200, 500, 200, 800]);
  };

  // Hỏi máy chủ cảnh báo mới
  useEffect(() => {
    if (!device.api || !device.user) return undefined;
    let stop = false;
    const tick = () => device.api('/notifications/alerts?after=' + encodeURIComponent(after.current)).then((r) => {
      if (stop) return;
      if (r.now) after.current = r.now;
      (r.data || []).slice().reverse().forEach(push);
    }).catch(() => {});
    tick();
    const id = setInterval(tick, 6000);
    return () => { stop = true; clearInterval(id); };
  }, [device.api, device.user?.username]); // eslint-disable-line react-hooks/exhaustive-deps

  // Báo động realtime (MQTT) -> bật ngay cho ADMIN (người dùng nhận qua máy chủ, chỉ khi báo động liên quan tới mình)
  const alarm = !!device.state?.alarm && device.user?.role === 'admin';
  const wasAlarm = useRef(alarm);
  useEffect(() => {
    if (alarm && !wasAlarm.current) {
      push({
        key: 'live-' + Date.now(), kind: 'alarm', ts: new Date().toISOString(), target: 'security',
        title: 'BÁO ĐỘNG AN NINH!', body: device.state?.cardMessage && device.state?.invalidCardCount ? `Quẹt thẻ lạ: ${device.state.cardMessage}` : 'Phát hiện chuyển động trong gara khi đang bật bảo vệ',
        status: 'ĐANG BÁO ĐỘNG', live: true,
      });
    }
    wasAlarm.current = alarm;
  }, [alarm]); // eslint-disable-line react-hooks/exhaustive-deps

  const a = queue[0];
  if (!a) return null;
  const close = () => setQueue((q) => q.slice(1));
  const open = () => { close(); go?.(a.target); };
  return <AlertModal a={a} more={queue.length - 1} onClose={close} onOpen={open}
    onSilence={a.kind === 'alarm' && device.state?.alarm && device.user?.role === 'admin'
      ? () => { device.security?.(false).catch(() => {}); close(); } : null} />;
}

function AlertModal({ a, more, onClose, onOpen, onSilence }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0.85)).current;
  useEffect(() => {
    pop.setValue(0.85);
    Animated.spring(pop, { toValue: 1, speed: 14, bounciness: 10, useNativeDriver: Platform.OS !== 'web' }).start();
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 650, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(pulse, { toValue: 0, duration: 650, easing: Easing.in(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [a.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const theft = a.kind === 'theft';
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={st.backdrop}>
        <Animated.View style={[st.box, { transform: [{ scale: pop }] }]} accessibilityRole="alert">
          {/* Đầu đỏ: biểu tượng tam giác nhấp nháy + tiêu đề */}
          <View style={st.head}>
            <Animated.View style={[st.ring, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }] }]}>
              <View style={st.iconCircle}><Text style={st.iconText}>!</Text></View>
            </Animated.View>
            <Text style={st.title}>{a.title}</Text>
            <Text style={st.body}>{viMsg(a.body || '')}</Text>
          </View>
          {/* Chi tiết */}
          <View style={st.card}>
            {theft ? (
              <>
                <View style={st.rowTop}>
                  <Text style={st.who} numberOfLines={1}>{a.who}{a.username ? <Text style={st.user}>  @{a.username}</Text> : null}</Text>
                  <Text style={st.amount}>{vnd(a.amount)}</Text>
                </View>
                <Text style={st.meta}>Lượt {a.code} · chỗ {a.slot}{a.card ? ' · thẻ ' + a.card : ''}</Text>
                <Text style={st.meta}>Phát hiện lúc {hm(a.ts)}</Text>
              </>
            ) : (
              <>
                <Text style={st.meta}>Lúc {hm(a.ts)}{a.card ? ' · thẻ ' + a.card : ''}</Text>
                {a.kind === 'alarm' ? <Text style={st.meta}>Còi ở gara đang hú (tối đa 30 giây). Kiểm tra camera hoặc tới gara.</Text> : null}
              </>
            )}
            {a.status ? <View style={st.badge}><View style={st.badgeDot} /><Text style={st.badgeText}>{a.status}</Text></View> : null}
          </View>
          <View style={{ padding: 16, paddingTop: 4, gap: 10 }}>
            {onSilence ? (
              <Pressable onPress={onSilence} style={[st.btn, { backgroundColor: colors.dark }]}><Text style={st.btnText}>Tắt còi / tắt bảo vệ</Text></Pressable>
            ) : null}
            <Pressable onPress={onClose} style={({ pressed }) => [st.btn, pressed && { opacity: 0.85 }]}><Text style={st.btnText}>Đóng cảnh báo{more > 0 ? ` (còn ${more})` : ''}</Text></Pressable>
            <Pressable onPress={onOpen} style={st.link}><Text style={st.linkText}>Xem chi tiết ›</Text></Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const RED = '#D7263D';
const st = {
  backdrop: { flex: 1, backgroundColor: 'rgba(10,14,22,0.62)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  box: { width: '100%', maxWidth: 420, backgroundColor: '#FFFFFF', borderRadius: 26, overflow: 'hidden', borderWidth: 3, borderColor: RED,
    shadowColor: RED, shadowOpacity: 0.45, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 16 },
  head: { backgroundColor: RED, alignItems: 'center', paddingTop: 22, paddingBottom: 18, paddingHorizontal: 18 },
  ring: { width: 74, height: 74, borderRadius: 37, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  iconCircle: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  iconText: { color: RED, fontSize: 32, fontWeight: '900', lineHeight: 36 },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', letterSpacing: 0.5, textAlign: 'center' },
  body: { color: 'rgba(255,255,255,0.92)', fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 6, lineHeight: 20 },
  card: { margin: 16, marginBottom: 10, padding: 14, borderRadius: 16, backgroundColor: '#FFF1F2', borderWidth: 1, borderColor: 'rgba(215,38,61,0.25)', gap: 4 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  who: { flex: 1, color: '#141B26', fontSize: 16, fontWeight: '900' },
  user: { color: '#677080', fontSize: 12.5, fontWeight: '600' },
  amount: { color: RED, fontSize: 20, fontWeight: '900' },
  meta: { color: '#4A5260', fontSize: 13, lineHeight: 19 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: 'rgba(215,38,61,0.12)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginTop: 6 },
  badgeDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: RED },
  badgeText: { color: RED, fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
  btn: { outlineStyle: 'none', backgroundColor: RED, borderRadius: 16, paddingVertical: 15, alignItems: 'center' },
  btnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  link: { alignItems: 'center', paddingVertical: 4 },
  linkText: { color: '#677080', fontWeight: '800', fontSize: 13.5 },
};
