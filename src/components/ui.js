// =====================================================================
// ui.js — Các khối giao diện dùng chung (tông sáng).
//   Card     : thẻ nội dung, hiện dần; collapsible = bấm tiêu đề để mở/thu gọn;
//              square = góc gần vuông (dùng cho bảng/danh sách), mặc định bo 14 px
//   Button   : primary (màu nhấn) · normal (viền) · danger (chữ đỏ); nhún nhẹ khi bấm
//   Hint     : 1 dòng gợi ý ngắn
//   isAdmin  : người đang dùng có quyền xem chi tiết kỹ thuật không
//   ShowMore : danh sách dài chỉ hiện vài dòng đầu + nút "Xem thêm (n)" / "Thu gọn"
//   DayGroups: nhật ký gom theo NGÀY (Hôm nay / Hôm qua / Thứ Hai 30/11), bấm tiêu đề để mở / thu gọn
// =====================================================================
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, LayoutAnimation, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, UIManager, View } from 'react-native';
import { colors, radius } from '../theme';
import { tr } from '../i18n';

const NATIVE = Platform.OS !== 'web';
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// Chi tiết kỹ thuật (chân GPIO, kết nối, nhật ký...) chỉ dành cho admin.
// Chế độ MQTT trực tiếp không có đăng nhập -> coi như người phát triển.
export const isAdmin = (device) => device?.mode === 'mqtt' || device?.user?.role === 'admin';

// Hiện dần + trượt nhẹ lên khi xuất hiện
export function FadeIn({ children, delay = 0, style }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 280, delay, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [a, delay]);
  return (
    <Animated.View style={[style, { opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

// Rê chuột vào (máy tính): khối nổi nhẹ lên + bóng đổ + một vệt sáng lướt qua ĐÚNG 1 LẦN.
// Di chuột bên trong khối (qua các nút con) không chạy lại; phải rê ra ngoài rồi rê vào lại mới lướt tiếp.
// Điện thoại không có rê chuột nên không ảnh hưởng.
export function HoverLift({ children, style, outerStyle, lift = 5, disabled = false }) {
  const v = useRef(new Animated.Value(0)).current;
  const shine = useRef(new Animated.Value(0)).current;
  const [w, setW] = useState(260);
  const [hover, setHover] = useState(false);
  const inside = useRef(false);   // chuột đang ở trong khối
  const leaveTimer = useRef(null);
  const enter = () => {
    if (disabled) return;
    // Rê qua nút con: trình duyệt báo "ra" rồi "vào" lại liền -> huỷ lần "ra" đó, không lướt lại
    if (leaveTimer.current) { clearTimeout(leaveTimer.current); leaveTimer.current = null; }
    if (inside.current) return;
    inside.current = true;
    setHover(true);
    Animated.spring(v, { toValue: 1, speed: 18, bounciness: 7, useNativeDriver: NATIVE }).start();
    shine.setValue(0);
    Animated.timing(shine, { toValue: 1, duration: 750, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  };
  const leave = () => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => {
      leaveTimer.current = null;
      inside.current = false;
      setHover(false);
      Animated.spring(v, { toValue: 0, speed: 18, bounciness: 4, useNativeDriver: NATIVE }).start();
    }, 120);
  };
  useEffect(() => () => leaveTimer.current && clearTimeout(leaveTimer.current), []);
  return (
    <Pressable onHoverIn={enter} onHoverOut={leave} style={[{ cursor: 'auto' }, outerStyle]}>
      <Animated.View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={[style, { overflow: 'hidden', transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -lift] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.012] }) }] },
          hover && styles.hoverShadow]}
      >
        {children}
        <Animated.View pointerEvents="none" style={[styles.shine, {
          opacity: shine.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0, 1, 1, 0] }),
          transform: [{ translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-140, w + 80] }) }, { rotate: '18deg' }],
        }]} />
      </Animated.View>
    </Pressable>
  );
}

// Thẻ nội dung (rê chuột: nổi nhẹ + lướt sáng)
export function Card({ title, right, children, style, collapsible = false, defaultOpen = true, square = false }) {
  const [open, setOpen] = useState(!collapsible || defaultOpen);
  const toggle = () => {
    if (NATIVE) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((v) => !v);
  };
  const head = (title || right) && (
    <View style={[styles.cardHead, !open && { marginBottom: 0 }]}>
      {title ? (
        <View style={{ flexShrink: 1, flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {collapsible ? <Chevron open={open} /> : null}
          <Text style={styles.cardTitle}>{title}</Text>
        </View>
      ) : <View />}
      {right ? (
        // Không đủ chỗ thì phần bên phải (số liệu, nút) xuống dòng, nằm sát phải — tiêu đề không bị ép chữ
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginLeft: 'auto', flexShrink: 1 }}>
          {right}
        </View>
      ) : null}
    </View>
  );
  return (
    <FadeIn style={{ marginBottom: (StyleSheet.flatten(style)?.marginBottom ?? 16) }}>
      <HoverLift lift={3} style={[styles.card, square && styles.cardSquare, style, { marginBottom: 0 }]}>
        {collapsible ? <Pressable onPress={toggle} hitSlop={6} style={{ outlineStyle: 'none' }} accessibilityRole="button" accessibilityState={{ expanded: open }}>{head}</Pressable> : head}
        {open ? <FadeIn>{children}</FadeIn> : null}
      </HoverLift>
    </FadeIn>
  );
}

// Mũi tên đóng/mở: ▸ khi đóng, xoay xuống ▾ khi mở
export function Chevron({ open, size = 24 }) {
  const r = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(r, { toValue: open ? 1 : 0, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }).start();
  }, [open, r]);
  return (
    <View style={[styles.chevBox, { width: size, height: size, borderRadius: size / 2 }]}>
      <Animated.View style={{ width: 12, height: 12, transform: [{ rotate: r.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) }] }}>
        {/* chữ ">" vẽ bằng 2 nét: nhìn rõ trên mọi máy, không phụ thuộc font */}
        <View style={[styles.chevBar, { top: 2.6, transform: [{ rotate: '45deg' }] }]} />
        <View style={[styles.chevBar, { top: 6.6, transform: [{ rotate: '-45deg' }] }]} />
      </Animated.View>
    </View>
  );
}

// Viên "Xem thêm / Thu gọn": khi bấm lật ngược theo chiều dọc (như lật thẻ) rồi hiện chữ mới
export function FlipPill({ open }) {
  const flip = useRef(new Animated.Value(open ? 1 : 0)).current;
  const [shown, setShown] = useState(open);
  useEffect(() => {
    if (shown === open) return;
    Animated.timing(flip, { toValue: 0.5, duration: 140, easing: Easing.in(Easing.quad), useNativeDriver: NATIVE }).start(() => {
      setShown(open);
      flip.setValue(0.5);
      Animated.timing(flip, { toValue: open ? 1 : 0, duration: 160, easing: Easing.out(Easing.back(2)), useNativeDriver: NATIVE }).start();
    });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const rotateX = flip.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '90deg', '0deg'] });
  return (
    <Animated.View style={[styles.pill, shown && styles.pillOpen, { transform: [{ perspective: 400 }, { rotateX }] }]}>
      <Text style={[styles.pillText, shown && { color: colors.muted }]}>{shown ? tr('Thu gọn') : tr('Xem thêm')}</Text>
      <View style={[styles.pillArrow, shown && { transform: [{ scaleY: -1 }], borderTopColor: colors.muted }]} />
    </Animated.View>
  );
}

// 1 dòng gợi ý thao tác ngắn
// Danh sách dài: hiện `initial` dòng đầu, mỗi lần "Xem thêm" mở thêm `step` dòng, "Thu gọn" về như cũ.
//   render(item, index, shownList) -> phần tử của từng dòng (nhớ đặt key)
export function ShowMore({ items, initial = 6, step = 10, render, style }) {
  const [n, setN] = useState(initial);
  const list = items || [];
  const shown = list.slice(0, n);
  const anim = () => { if (NATIVE) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); };
  return (
    <View style={style}>
      {shown.map((it, i) => render(it, i, shown))}
      {list.length > initial ? (
        <View style={styles.moreRow}>
          {n < list.length ? (
            <Pressable onPress={() => { anim(); setN(n + step); }} hitSlop={6} style={({ hovered }) => [styles.moreBtn, hovered && { backgroundColor: colors.hover }]}>
              <Text style={styles.moreText}>{tr('Xem thêm')} ({list.length - n}) ▾</Text>
            </Pressable>
          ) : null}
          {n > initial ? (
            <Pressable onPress={() => { anim(); setN(initial); }} hitSlop={6} style={({ hovered }) => [styles.moreBtn, hovered && { backgroundColor: colors.hover }]}>
              <Text style={[styles.moreText, { color: colors.muted }]}>{tr('Thu gọn')} ▴</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

// ---- Nhật ký gom theo ngày ----
const WEEKDAY = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const vnDate = (d) => d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }); // "2026-12-02"
// ts dạng "2026-12-02 08:15:00" (giờ VN từ máy chủ) hoặc ISO -> "2026-12-02"
const dayOf = (ts) => (typeof ts === 'string' && /^\d{4}-\d{2}-\d{2} /.test(ts) ? ts.slice(0, 10) : vnDate(new Date(ts)));
function dayLabel(key) {
  const today = vnDate(new Date());
  const yest = vnDate(new Date(Date.now() - 86400000));
  if (key === today) return tr('Hôm nay');
  if (key === yest) return tr('Hôm qua');
  const [y, m, d] = key.split('-').map(Number);
  const wd = WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${wd}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}${y !== new Date().getFullYear() ? '/' + y : ''}`;
}

//   items đã sắp mới nhất trước; getTs(item) -> thời gian; render(item, i, shown) -> 1 dòng
//   alertOf(item) (tuỳ chọn) -> true nếu là sự kiện cần chú ý (đếm và tô đỏ trên tiêu đề ngày)
//   Bấm nhãn đỏ "N cảnh báo" -> bật cửa sổ chỉ liệt kê đúng các cảnh báo của ngày đó
export function DayGroups({ items, getTs = (x) => x.ts, render, initial = 5, alertOf, emptyText }) {
  const [open, setOpen] = useState({});
  const [pop, setPop] = useState(null); // { key, items } nhóm cảnh báo đang mở trong cửa sổ
  const groups = [];
  for (const it of items || []) {
    const k = dayOf(getTs(it));
    const g = groups[groups.length - 1];
    if (g && g.key === k) g.items.push(it); else groups.push({ key: k, items: [it] });
  }
  if (!groups.length) return emptyText ? <Text style={styles.muted}>{emptyText}</Text> : null;
  const toggle = (k, cur) => {
    if (NATIVE) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((o) => ({ ...o, [k]: !cur }));
  };
  return (
    <View style={{ gap: 8 }}>
      {groups.map((g, gi) => {
        const isOpen = open[g.key] ?? gi === 0; // ngày mới nhất mở sẵn
        const alerts = alertOf ? g.items.filter(alertOf).length : 0;
        return (
          <View key={g.key} style={[styles.dayBox, isOpen && styles.dayBoxOpen]}>
            <Pressable onPress={() => toggle(g.key, isOpen)} style={({ hovered }) => [styles.dayHead, hovered && { backgroundColor: colors.hover }]}>
              <Text style={styles.dayChev}>{isOpen ? '▾' : '▸'}</Text>{/* mục con: mũi tên nhỏ */}
              <Text style={styles.dayTitle}>{dayLabel(g.key)}</Text>
              {alerts ? (
                <Pressable onPress={() => setPop({ key: g.key, items: g.items.filter(alertOf) })} hitSlop={6}
                  accessibilityLabel={`Xem ${alerts} cảnh báo ${dayLabel(g.key)}`}
                  style={({ hovered, pressed }) => [styles.dayCount, styles.alertPill, (hovered || pressed) && { backgroundColor: colors.red }]}>
                  {({ hovered, pressed }) => <Text style={[styles.dayCountText, { color: hovered || pressed ? '#FFFFFF' : colors.red }]}>{alerts} cảnh báo ›</Text>}
                </Pressable>
              ) : null}
              <View style={styles.dayCount}><Text style={styles.dayCountText}>{g.items.length}</Text></View>
            </Pressable>
            {isOpen ? (
              <View style={{ paddingHorizontal: 12, paddingBottom: 10 }}>
                <ShowMore key={g.key} items={g.items} initial={initial} render={render} />
              </View>
            ) : null}
          </View>
        );
      })}
      {pop ? (
        <Modal transparent visible animationType="fade" onRequestClose={() => setPop(null)}>
          <Pressable style={styles.popBackdrop} onPress={() => setPop(null)}>
            <Pressable style={styles.popBox} onPress={() => {}}>
              <View style={styles.popHead}>
                <View style={styles.popIcon}><Text style={styles.popIconText}>!</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.popTitle}>{pop.items.length} cảnh báo</Text>
                  <Text style={styles.popSub}>{dayLabel(pop.key)}</Text>
                </View>
                <Pressable onPress={() => setPop(null)} hitSlop={10} style={styles.popX} accessibilityLabel="Đóng"><Text style={styles.popXText}>✕</Text></Pressable>
              </View>
              <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ padding: 14, paddingTop: 8 }}>
                {pop.items.map((it, i) => render(it, i, pop.items))}
              </ScrollView>
              <Pressable onPress={() => setPop(null)} style={styles.popBtn}><Text style={styles.popBtnText}>Đóng</Text></Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

export function Hint({ children, style }) {
  return <Text style={[styles.hint, style]}>{children}</Text>;
}

// Nhãn trạng thái nhỏ: chấm màu + chữ
export function Tag({ text, on = true, danger = false }) {
  const fg = danger ? colors.red : on ? colors.green : colors.muted;
  const bg = danger ? colors.redSoft : on ? colors.greenSoft : colors.sunken;
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      <View style={[styles.tagDot, { backgroundColor: fg }]} />
      <Text style={[styles.tagText, { color: fg }]}>{text}</Text>
    </View>
  );
}

// Ô số liệu (góc gần vuông, số to)
export function Metric({ label, value, unit, sub, color = colors.text }) {
  return (
    <FadeIn style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, { color }]}>
        {value}
        {unit ? <Text style={styles.metricUnit}> {unit}</Text> : null}
      </Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </FadeIn>
  );
}

// Nhóm nút chọn 1 trong nhiều (AUTO / MANUAL ...) kiểu "segmented control"
export function Segmented({ options, value, onChange, disabled }) {
  return (
    <View style={[styles.segment, disabled && { opacity: 0.55 }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            style={({ hovered }) => [styles.segmentBtn, active && styles.segmentActive, hovered && !active && { backgroundColor: colors.hover }]}
          >
            <Text style={[styles.segmentText, active && { color: colors.onDark }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// Nút: primary = nền màu nhấn · normal = viền · danger = chữ đỏ
export function Button({ title, onPress, disabled, variant = 'normal', loading }) {
  const v = {
    primary: { bg: colors.accent, border: colors.accent, fg: '#FFFFFF' },
    danger: { bg: colors.redSoft, border: colors.redLine, fg: colors.red },
    normal: { bg: colors.surfaceAlt, border: colors.lineStrong, fg: colors.text },
  }[variant] || {};
  const scale = useRef(new Animated.Value(1)).current;
  const to = (x) => Animated.spring(scale, { toValue: x, speed: 40, bounciness: 6, useNativeDriver: NATIVE }).start();
  return (
    <Animated.View style={{ transform: [{ scale }], marginBottom: 10 }}>
      <Pressable
        onPress={onPress}
        onPressIn={() => to(0.98)}
        onPressOut={() => to(1)}
        disabled={disabled || loading}
        style={({ hovered }) => [styles.button, { backgroundColor: v.bg, borderColor: v.border, opacity: disabled ? 0.45 : hovered ? 0.88 : 1 }]}
      >
        {loading ? <ActivityIndicator color={v.fg} /> : <Text style={[styles.buttonText, { color: v.fg }]}>{title}</Text>}
      </Pressable>
    </Animated.View>
  );
}

export function Row({ label, sub, right }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Toggle({ value, onValueChange, disabled }) {
  return (
    <Switch
      value={!!value}
      onValueChange={onValueChange}
      disabled={disabled}
      trackColor={{ false: colors.lineStrong, true: colors.accent }}
      thumbColor="#FFFFFF"
      activeThumbColor="#FFFFFF"
    />
  );
}

export const styles = StyleSheet.create({
  dayBox: { borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, overflow: 'hidden' },
  dayBoxOpen: { borderColor: colors.accentLine },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 11 },
  dayChev: { color: colors.accent, fontSize: 13, width: 14 },
  chevBox: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  chevBar: { position: 'absolute', left: 2.5, width: 7.5, height: 2.4, borderRadius: 1.2, backgroundColor: colors.accent },
  dayTitle: { flex: 1, color: colors.text, fontWeight: '800', fontSize: 14 },
  dayCount: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: colors.accentSoft },
  dayCountText: { color: colors.accent, fontWeight: '800', fontSize: 11.5 },
  alertPill: { backgroundColor: colors.redSoft, borderWidth: 1, borderColor: colors.redLine, outlineStyle: 'none' },
  popBackdrop: { flex: 1, backgroundColor: 'rgba(10,14,22,0.55)', alignItems: 'center', justifyContent: 'center', padding: 18 },
  popBox: { width: '100%', maxWidth: 520, backgroundColor: colors.surface, borderRadius: 22, overflow: 'hidden', borderWidth: 2, borderColor: colors.red, cursor: 'auto' },
  popHead: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.red, paddingHorizontal: 16, paddingVertical: 14 },
  popIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  popIconText: { color: colors.red, fontWeight: '900', fontSize: 20 },
  popTitle: { color: '#FFFFFF', fontWeight: '900', fontSize: 17 },
  popSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12.5, fontWeight: '600', marginTop: 1 },
  popX: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  popXText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14 },
  popBtn: { margin: 14, marginTop: 4, backgroundColor: colors.red, borderRadius: 14, paddingVertical: 13, alignItems: 'center', outlineStyle: 'none' },
  popBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15 },
  moreRow: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginTop: 10 },
  moreBtn: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.surface },
  moreText: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  hoverShadow: { shadowColor: '#0E1A2E', shadowOpacity: 0.16, shadowRadius: 22, shadowOffset: { width: 0, height: 12 }, elevation: 8 },
  shine: { position: 'absolute', top: -60, bottom: -60, width: 70, backgroundColor: 'rgba(255,255,255,0.22)' },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: 20,
    marginBottom: 16,
  },
  cardSquare: { borderRadius: 16 },
  cardHead: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 10, rowGap: 6, marginBottom: 16 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '700', letterSpacing: -0.2 },
  cardTitleBar: { display: 'none' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accentLine, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  pillOpen: { backgroundColor: colors.surfaceAlt, borderColor: colors.line },
  pillText: { color: colors.accent, fontSize: 11.5, fontWeight: '700' },
  pillArrow: { width: 0, height: 0, borderLeftWidth: 4, borderRightWidth: 4, borderTopWidth: 5, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: colors.accent },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 2 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  tagDot: { width: 6, height: 6, borderRadius: 3 },
  tagText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  metric: {
    flexBasis: '46%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
  },
  metricLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  metricValue: { fontSize: 30, fontWeight: '700', letterSpacing: -0.8, marginTop: 8, marginBottom: 2, fontVariant: ['tabular-nums'] },
  metricUnit: { fontSize: 14, color: colors.muted, fontWeight: '500', letterSpacing: 0 },
  sub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  segment: { flexDirection: 'row', backgroundColor: colors.sunken, borderWidth: 1, borderColor: colors.line, borderRadius: radius.control, padding: 4, marginBottom: 12, gap: 4 },
  segmentBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10 },
  segmentActive: { backgroundColor: colors.accent },
  segmentText: { color: colors.muted, fontWeight: '700', fontSize: 13 },
  button: { borderRadius: radius.control, paddingVertical: 14, alignItems: 'center', borderWidth: 1 },
  buttonText: { fontWeight: '700', fontSize: 14, letterSpacing: 0.2 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line, gap: 10 },
  rowLabel: { color: colors.text, fontSize: 14, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
});
