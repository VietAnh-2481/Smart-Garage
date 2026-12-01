// =====================================================================
// WheelPicker.js — Bộ chọn cuộn kiểu "báo thức" (vuốt / lăn chuột để chọn).
//   Wheel          : 1 cột cuộn, tự hít vào mục gần nhất, mục ở giữa sáng và to nhất
//   TimeWheel      : chọn giờ:phút  (value "HH:MM")
//   DateTimeWheel  : chọn ngày (hôm nay → 6 ngày tới) + giờ + phút (value = Date)
// Không cần thư viện ngoài, chạy được trên web, Android, iOS.
// =====================================================================
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import { colors } from '../theme';

const H = 44;          // chiều cao 1 mục
const VISIBLE = 5;     // số mục nhìn thấy (mục giữa là mục đang chọn)
const PAD = H * Math.floor(VISIBLE / 2);
const pad2 = (n) => String(n).padStart(2, '0');

export function Wheel({ items, value, onChange, width = 72 }) {
  const ref = useRef(null);
  const y = useRef(new Animated.Value(0)).current;
  const lastY = useRef(0);
  const timer = useRef(null);
  const settling = useRef(false);
  const index = Math.max(0, items.findIndex((it) => it.value === value));

  // Cuộn tới mục đang chọn (khi mở hoặc khi giá trị đổi từ bên ngoài)
  useEffect(() => {
    if (Math.round(lastY.current / H) === index) return;
    const t = setTimeout(() => {
      settling.current = true;
      ref.current?.scrollTo({ y: index * H, animated: false });
      lastY.current = index * H;
      y.setValue(index * H);
      setTimeout(() => { settling.current = false; }, 50);
    }, 0);
    return () => clearTimeout(t);
  }, [index, y]);

  const settle = () => {
    const i = Math.min(items.length - 1, Math.max(0, Math.round(lastY.current / H)));
    if (Math.abs(lastY.current - i * H) > 1) ref.current?.scrollTo({ y: i * H, animated: true });
    if (items[i] && items[i].value !== value) onChange(items[i].value);
  };

  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
    useNativeDriver: false,
    listener: (e) => {
      lastY.current = e.nativeEvent.contentOffset.y;
      if (settling.current) return;
      // Web không có sự kiện "cuộn xong" -> đợi ngừng cuộn 140 ms rồi hít vào mục gần nhất
      clearTimeout(timer.current);
      timer.current = setTimeout(settle, Platform.OS === 'web' ? 140 : 220);
    },
  });

  return (
    <View style={{ width, height: H * VISIBLE, overflow: 'hidden' }}>
      <Animated.ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        snapToInterval={H}
        decelerationRate="fast"
        onMomentumScrollEnd={settle}
        contentContainerStyle={{ paddingVertical: PAD }}
        style={Platform.OS === 'web' ? { scrollbarWidth: 'none' } : null}
      >
        {items.map((it, i) => {
          const dist = y.interpolate({
            inputRange: [(i - 2) * H, i * H, (i + 2) * H],
            outputRange: [0.25, 1, 0.25],
            extrapolate: 'clamp',
          });
          const scale = y.interpolate({
            inputRange: [(i - 2) * H, i * H, (i + 2) * H],
            outputRange: [0.82, 1, 0.82],
            extrapolate: 'clamp',
          });
          return (
            <Pressable key={String(it.value)} onPress={() => ref.current?.scrollTo({ y: i * H, animated: true })} style={{ height: H, justifyContent: 'center' }}>
              <Animated.Text style={[st.item, { opacity: dist, transform: [{ scale }] }]} numberOfLines={1}>{it.label}</Animated.Text>
            </Pressable>
          );
        })}
      </Animated.ScrollView>
    </View>
  );
}

// Khung chung: dải sáng ở giữa + các cột
function Frame({ children }) {
  return (
    <View style={st.frame}>
      <View pointerEvents="none" style={st.band} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>{children}</View>
    </View>
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => ({ label: pad2(i), value: i }));
const MINUTES = Array.from({ length: 60 }, (_, i) => ({ label: pad2(i), value: i }));
const Colon = () => <Text style={st.colon}>:</Text>;

// "HH:MM" -> chọn giờ, phút
export function TimeWheel({ value = '00:00', onChange }) {
  const [h, m] = value.split(':').map((x) => parseInt(x, 10) || 0);
  return (
    <Frame>
      <Wheel items={HOURS} value={h} onChange={(v) => onChange(pad2(v) + ':' + pad2(m))} />
      <Colon />
      <Wheel items={MINUTES} value={m} onChange={(v) => onChange(pad2(h) + ':' + pad2(v))} />
    </Frame>
  );
}

const THU = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

// Date -> chọn ngày (hôm nay + days-1 ngày tới), giờ, phút
export function DateTimeWheel({ value, onChange, days = 7 }) {
  const today = startOfDay(new Date());
  const dayItems = useMemo(() => Array.from({ length: days }, (_, i) => {
    const d = new Date(today); d.setDate(d.getDate() + i);
    const label = i === 0 ? 'Hôm nay' : i === 1 ? 'Ngày mai' : `${THU[d.getDay()]} ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
    return { label, value: i };
  }), [days, today.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = value instanceof Date ? value : new Date();
  const dayIdx = Math.max(0, Math.min(days - 1, Math.round((startOfDay(v) - today) / 86400000)));
  const build = (di, h, m) => { const d = new Date(today); d.setDate(d.getDate() + di); d.setHours(h, m, 0, 0); return d; };
  return (
    <Frame>
      <Wheel items={dayItems} value={dayIdx} width={112} onChange={(di) => onChange(build(di, v.getHours(), v.getMinutes()))} />
      <View style={{ width: 8 }} />
      <Wheel items={HOURS} value={v.getHours()} onChange={(h) => onChange(build(dayIdx, h, v.getMinutes()))} />
      <Colon />
      <Wheel items={MINUTES} value={v.getMinutes()} onChange={(m) => onChange(build(dayIdx, v.getHours(), m))} />
    </Frame>
  );
}

// Mô tả ngắn: "Hôm nay 22:30", "Ngày mai 06:00", "T5 04/12 07:15"
export function describeAt(date) {
  const d = date instanceof Date ? date : new Date(date);
  const today = startOfDay(new Date());
  const diff = Math.round((startOfDay(d) - today) / 86400000);
  const day = diff === 0 ? 'Hôm nay' : diff === 1 ? 'Ngày mai' : `${THU[d.getDay()]} ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
  return `${day} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

// Còn bao lâu: "còn 2 giờ 15 phút"
export function describeLeft(date) {
  const s = Math.max(0, Math.round(((date instanceof Date ? date : new Date(date)) - Date.now()) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  if (h === 0 && m === 0) return 'sắp tới giờ';
  return 'còn ' + (h ? `${h} giờ ` : '') + `${m} phút`;
}

const st = {
  frame: { backgroundColor: colors.sunken, borderRadius: 18, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 8, marginBottom: 14, overflow: 'hidden' },
  band: { position: 'absolute', left: 8, right: 8, top: PAD, height: H, borderRadius: 12, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accentLine },
  item: { color: colors.text, fontSize: 22, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
  colon: { color: colors.text, fontSize: 22, fontWeight: '700', marginHorizontal: 2, marginTop: -3 },
};
