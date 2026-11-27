// Các khối giao diện dùng chung cho mọi màn hình
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { colors } from '../theme';

export function Card({ title, right, children, style }) {
  return (
    <View style={[styles.card, style]}>
      {(title || right) && (
        <View style={styles.cardHead}>
          {title ? <Text style={styles.cardTitle}>{title}</Text> : <View />}
          {right}
        </View>
      )}
      {children}
    </View>
  );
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
export function Metric({ label, value, unit, sub, color = colors.text }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, { color }]}>
        {value}
        {unit ? <Text style={styles.metricUnit}> {unit}</Text> : null}
      </Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  );
}

// Nhóm nút chọn 1 trong nhiều (AUTO / MANUAL ...)
export function Segmented({ options, value, onChange, disabled }) {
  return (
    <View style={styles.segment}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            style={[styles.segmentBtn, active && styles.segmentActive]}
          >
            <Text style={[styles.segmentText, active && { color: '#fff' }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Button({ title, onPress, disabled, variant = 'normal', loading }) {
  const bg = variant === 'danger' ? '#5a2232' : variant === 'primary' ? '#1f5e4b' : colors.button;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
      ]}
    >
      {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{title}</Text>}
    </Pressable>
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
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  tag: { borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4 },
  tagText: { fontSize: 11, fontWeight: '800' },
  metric: {
    flexBasis: '48%',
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
  button: { borderRadius: 11, paddingVertical: 13, alignItems: 'center', marginBottom: 10, borderWidth: 1, borderColor: '#344c70' },
  buttonText: { color: '#e4eeff', fontWeight: '700', fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#202d45', gap: 10 },
  rowLabel: { color: colors.text, fontSize: 14, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
});
