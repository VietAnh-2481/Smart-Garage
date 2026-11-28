// =====================================================================
// ui.js — Các khối giao diện dùng chung cho mọi màn hình.
//   Card     : thẻ nội dung, hiện dần khi mở màn hình; có thể thu gọn (collapsible)
//   Button   : nút có hiệu ứng nhún khi bấm
//   Hint     : 1 dòng gợi ý ngắn cho người dùng
//   isAdmin  : người đang dùng có quyền xem chi tiết kỹ thuật không
// =====================================================================
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, LayoutAnimation, Platform, Pressable, StyleSheet, Switch, Text, UIManager, View } from 'react-native';
import { colors } from '../theme';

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
    Animated.timing(a, { toValue: 1, duration: 320, delay, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [a, delay]);
  return (
    <Animated.View style={[style, { opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

// Thẻ nội dung. collapsible: bấm tiêu đề để mở/thu gọn (mũi tên xoay mượt)
export function Card({ title, right, children, style, collapsible = false, defaultOpen = true }) {
  const [open, setOpen] = useState(!collapsible || defaultOpen);
  const rot = useRef(new Animated.Value(open ? 1 : 0)).current;
  const toggle = () => {
    if (NATIVE) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    Animated.timing(rot, { toValue: open ? 0 : 1, duration: 200, useNativeDriver: NATIVE }).start();
    setOpen((v) => !v);
  };
  const head = (title || right) && (
    <View style={[styles.cardHead, !open && { marginBottom: 0 }]}>
      {title ? <Text style={styles.cardTitle}>{title}</Text> : <View />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {right}
        {collapsible ? (
          <Animated.Text style={[styles.chevron, { transform: [{ rotate: rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }]}>⌄</Animated.Text>
        ) : null}
      </View>
    </View>
  );
  return (
    <FadeIn style={[styles.card, style]}>
      {collapsible ? <Pressable onPress={toggle} hitSlop={6}>{head}</Pressable> : head}
      {open ? <View>{children}</View> : null}
    </FadeIn>
  );
}

// 1 dòng gợi ý thao tác ngắn
export function Hint({ children, style }) {
  return <Text style={[styles.hint, style]}>{children}</Text>;
}

// Nhãn nhỏ kiểu "ĐANG BẬT" / "TẮT"
export function Tag({ text, on = true, danger = false }) {
  const bg = danger ? '#421d2a' : on ? '#12382f' : '#2a3041';
  const fg = danger ? '#ffabb6' : on ? '#75e6bd' : '#9aa9c4';
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      <Text style={[styles.tagText, { color: fg }]}>{text}</Text>
    </View>
  );
}

// Ô số liệu lớn (nhiệt độ, độ ẩm...)
export function Metric({ label, value, unit, sub, color = colors.text, icon }) {
  return (
    <FadeIn style={styles.metric}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={styles.metricLabel}>{label}</Text>
        {icon ? <Text style={{ fontSize: 16 }}>{icon}</Text> : null}
      </View>
      <Text style={[styles.metricValue, { color }]}>
        {value}
        {unit ? <Text style={styles.metricUnit}> {unit}</Text> : null}
      </Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </FadeIn>
  );
}

// Nhóm nút chọn 1 trong nhiều (AUTO / MANUAL ...)
export function Segmented({ options, value, onChange, disabled }) {
  return (
    <View style={[styles.segment, disabled && { opacity: 0.6 }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            style={({ hovered }) => [styles.segmentBtn, active && styles.segmentActive, hovered && !active && { backgroundColor: '#141f35' }]}
          >
            <Text style={[styles.segmentText, active && { color: '#fff' }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// Nút có hiệu ứng nhún nhẹ khi bấm
export function Button({ title, onPress, disabled, variant = 'normal', loading }) {
  const bg = variant === 'danger' ? '#5a2232' : variant === 'primary' ? '#1f5e4b' : colors.button;
  const border = variant === 'danger' ? '#7a3446' : variant === 'primary' ? '#2b7a62' : '#344c70';
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v) => Animated.spring(scale, { toValue: v, speed: 40, bounciness: 6, useNativeDriver: NATIVE }).start();
  return (
    <Animated.View style={{ transform: [{ scale }], marginBottom: 10 }}>
      <Pressable
        onPress={onPress}
        onPressIn={() => to(0.97)}
        onPressOut={() => to(1)}
        disabled={disabled || loading}
        style={({ hovered }) => [styles.button, { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.45 : hovered ? 0.9 : 1 }]}
      >
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{title}</Text>}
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
      trackColor={{ false: '#36435b', true: colors.green }}
      thumbColor="#fff"
    />
  );
}

export const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  chevron: { color: colors.muted, fontSize: 18, fontWeight: '800', lineHeight: 20 },
  hint: { color: colors.muted, fontSize: 12.5, lineHeight: 18, marginTop: 2 },
  tag: { borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4 },
  tagText: { fontSize: 11, fontWeight: '800' },
  metric: {
    flexBasis: '46%',
    flexGrow: 1,
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  metricLabel: { color: colors.muted, fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  metricValue: { fontSize: 28, fontWeight: '800', marginTop: 8, marginBottom: 4 },
  metricUnit: { fontSize: 14, color: colors.muted, fontWeight: '500' },
  sub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  segment: { flexDirection: 'row', backgroundColor: '#0b1221', borderRadius: 12, padding: 4, gap: 4, marginBottom: 12 },
  segmentBtn: { flex: 1, paddingVertical: 11, borderRadius: 9, alignItems: 'center' },
  segmentActive: { backgroundColor: colors.buttonActive },
  segmentText: { color: colors.muted, fontWeight: '700' },
  button: { borderRadius: 12, paddingVertical: 13, alignItems: 'center', borderWidth: 1 },
  buttonText: { color: '#e4eeff', fontWeight: '700', fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#202d45', gap: 10 },
  rowLabel: { color: colors.text, fontSize: 14, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
});
