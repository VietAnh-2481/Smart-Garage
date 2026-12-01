// Các khối giao diện dùng chung — theo theme light/dark
import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { darkColors, radius, spacing, useTheme } from '../theme';
import Icon from './Icon';

function useUiStyles() {
  const { colors } = useTheme();
  return useMemo(() => makeStyles(colors), [colors]);
}

export function Card({ title, icon, right, children, style, accent }) {
  const { colors } = useTheme();
  const styles = useUiStyles();
  return (
    <View style={[styles.card, colors.shadow, accent && { borderColor: accent }, style]}>
      {(title || right || icon) && (
        <View style={styles.cardHead}>
          <View style={styles.cardTitleRow}>
            {icon ? (
              <View style={[styles.iconBadge, accent && { backgroundColor: accent + '22', borderColor: accent + '55' }]}>
                <Icon icon={icon} size={13} color={accent || colors.cyan} />
              </View>
            ) : null}
            {title ? <Text style={styles.cardTitle}>{title}</Text> : null}
          </View>
          {right}
        </View>
      )}
      {children}
    </View>
  );
}

export function Tag({ text, on = true, danger = false }) {
  const { colors } = useTheme();
  const styles = useUiStyles();
  const bg = danger ? colors.redSoft : on ? colors.greenSoft : colors.tagIdleBg;
  const fg = danger ? colors.red : on ? colors.green : colors.muted;
  const border = danger ? colors.redBorder : on ? colors.greenBorder : colors.line;
  return (
    <View style={[styles.tag, { backgroundColor: bg, borderColor: border }]}>
      <View style={[styles.tagDot, { backgroundColor: fg }]} />
      <Text style={[styles.tagText, { color: fg }]}>{text}</Text>
    </View>
  );
}

export function Metric({ label, value, unit, sub, color, icon }) {
  const { colors } = useTheme();
  const styles = useUiStyles();
  const valueColor = color || colors.text;
  return (
    <View style={[styles.metric, colors.shadow]}>
      <View style={styles.metricTop}>
        {icon ? (
          <View style={[styles.metricIcon, { backgroundColor: valueColor + '18' }]}>
            <Icon icon={icon} size={14} color={valueColor} />
          </View>
        ) : null}
        <Text style={styles.metricLabel}>{label}</Text>
      </View>
      <Text style={[styles.metricValue, { color: valueColor }]} numberOfLines={1}>
        {value}
        {unit ? <Text style={styles.metricUnit}> {unit}</Text> : null}
      </Text>
      {sub ? <Text style={styles.sub} numberOfLines={1}>{sub}</Text> : null}
    </View>
  );
}

export function Segmented({ options, value, onChange, disabled }) {
  const { colors } = useTheme();
  const styles = useUiStyles();
  return (
    <View style={styles.segment}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            style={[styles.segmentBtn, active && styles.segmentActive, disabled && { opacity: 0.45 }]}
          >
            {o.icon ? (
              <Icon
                icon={o.icon}
                size={12}
                color={active ? colors.text : colors.muted}
                style={{ marginRight: 6 }}
              />
            ) : null}
            <Text style={[styles.segmentText, active && { color: colors.text }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Button({ title, onPress, disabled, variant = 'normal', loading, icon }) {
  const { colors } = useTheme();
  const styles = useUiStyles();
  const isPrimary = variant === 'primary';
  const isDanger = variant === 'danger';
  const bg = isDanger ? colors.buttonDanger : isPrimary ? colors.buttonPrimary : colors.button;
  const border = isDanger ? colors.redBorder : isPrimary ? colors.greenBorder : colors.line;
  const fg = isDanger ? colors.buttonDangerText : isPrimary ? colors.buttonPrimaryText : colors.text;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.4 : pressed ? 0.78 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.buttonInner}>
          {icon ? <Icon icon={icon} size={14} color={fg} /> : null}
          <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Row({ label, sub, right, icon, iconColor }) {
  const { colors } = useTheme();
  const styles = useUiStyles();
  const tint = iconColor || colors.cyan;
  return (
    <View style={styles.row}>
      {icon ? (
        <View style={[styles.rowIcon, { backgroundColor: tint + '18' }]}>
          <Icon icon={icon} size={13} color={tint} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Toggle({ value, onValueChange, disabled }) {
  const { colors } = useTheme();
  return (
    <Switch
      value={!!value}
      onValueChange={onValueChange}
      disabled={disabled}
      trackColor={{ false: colors.switchTrackOff, true: colors.green }}
      thumbColor="#fff"
      ios_backgroundColor={colors.switchTrackOff}
    />
  );
}

export function Field({ label, error, icon, ...props }) {
  const { colors } = useTheme();
  const styles = useUiStyles();
  return (
    <View style={styles.field}>
      <View style={styles.fieldLabelRow}>
        {icon ? <Icon icon={icon} size={11} color={colors.muted} style={{ marginRight: 6 }} /> : null}
        <Text style={styles.sub}>{label}</Text>
      </View>
      <TextInput
        {...props}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={colors.mutedSoft}
        style={[styles.input, error && { borderColor: colors.red }]}
      />
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

export function EmptyState({ icon, title, message }) {
  const { colors } = useTheme();
  const styles = useUiStyles();
  return (
    <Card>
      <View style={styles.empty}>
        {icon ? (
          <View style={styles.emptyIcon}>
            <Icon icon={icon} size={22} color={colors.cyan} />
          </View>
        ) : null}
        {title ? <Text style={styles.emptyTitle}>{title}</Text> : null}
        {message ? <Text style={styles.muted}>{message}</Text> : null}
      </View>
    </Card>
  );
}

export function AlertBanner({ icon, title, message, tone = 'danger' }) {
  const { colors } = useTheme();
  const styles = useUiStyles();
  const isWarn = tone === 'warning';
  const bg = isWarn ? colors.orangeSoft : colors.redSoft;
  const border = isWarn ? colors.orangeBorder : colors.redBorder;
  const fg = isWarn ? colors.orange : colors.red;
  return (
    <View style={[styles.alert, { backgroundColor: bg, borderColor: border }]}>
      <View style={styles.alertHead}>
        {icon ? <Icon icon={icon} size={16} color={fg} /> : null}
        {title ? <Text style={[styles.alertTitle, { color: fg }]}>{title}</Text> : null}
      </View>
      {message ? (
        <Text style={[styles.alertMsg, { color: isWarn ? colors.alertWarnText : colors.alertDangerText }]}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

/** Hook styles theo theme — dùng ở screen khi cần styles.muted / styles.sub */
export function useStyles() {
  return useUiStyles();
}

/** Giữ export `styles` tĩnh tối thiểu cho import cũ — ưu tiên useStyles() */
export const styles = makeStyles(darkColors);

function makeStyles(colors) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: radius.lg,
      padding: spacing.lg,
      marginBottom: spacing.md,
    },
    cardHead: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.md,
      gap: 10,
    },
    cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
    cardTitle: { color: colors.text, fontSize: 15, fontWeight: '700', flexShrink: 1 },
    iconBadge: {
      width: 28,
      height: 28,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.cyanSoft,
      borderWidth: 1,
      borderColor: colors.cyanBorder,
    },
    tag: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: radius.full,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderWidth: 1,
      gap: 6,
    },
    tagDot: { width: 6, height: 6, borderRadius: 3 },
    tagText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
    metric: {
      flexBasis: '48%',
      flexGrow: 1,
      backgroundColor: colors.card,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: radius.md,
      padding: 14,
      minHeight: 108,
    },
    metricTop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
    metricIcon: {
      width: 28,
      height: 28,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
    },
    metricLabel: {
      color: colors.muted,
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 1,
      flex: 1,
    },
    metricValue: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
    metricUnit: { fontSize: 13, color: colors.muted, fontWeight: '600' },
    sub: { color: colors.muted, fontSize: 12, marginTop: 2, lineHeight: 17 },
    segment: {
      flexDirection: 'row',
      backgroundColor: colors.cardDark,
      borderRadius: radius.md,
      padding: 4,
      gap: 4,
      marginBottom: spacing.md,
      borderWidth: 1,
      borderColor: colors.lineSoft,
    },
    segmentBtn: {
      flex: 1,
      flexDirection: 'row',
      paddingVertical: 11,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    segmentActive: {
      backgroundColor: colors.buttonActive,
      borderWidth: 1,
      borderColor: colors.line,
    },
    segmentText: { color: colors.muted, fontWeight: '700', fontSize: 13 },
    button: {
      borderRadius: radius.md,
      paddingVertical: 13,
      alignItems: 'center',
      marginBottom: 10,
      borderWidth: 1,
    },
    buttonInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    buttonText: { fontWeight: '700', fontSize: 14 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.lineSoft,
      gap: 12,
    },
    rowIcon: {
      width: 32,
      height: 32,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowLabel: { color: colors.text, fontSize: 14, fontWeight: '600' },
    muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
    field: { marginBottom: 12 },
    fieldLabelRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
    input: {
      marginTop: 5,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.cardDark,
      color: colors.text,
      borderRadius: radius.sm,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 15,
    },
    fieldError: { color: colors.red, fontSize: 12, marginTop: 4 },
    empty: { alignItems: 'center', paddingVertical: 18, paddingHorizontal: 8 },
    emptyIcon: {
      width: 52,
      height: 52,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.cyanSoft,
      borderWidth: 1,
      borderColor: colors.cyanBorder,
      marginBottom: 14,
    },
    emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 6 },
    alert: {
      borderWidth: 1,
      borderRadius: radius.lg,
      padding: spacing.lg,
      marginBottom: spacing.md,
    },
    alertHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    alertTitle: { fontSize: 16, fontWeight: '800' },
    alertMsg: { marginTop: 6, fontSize: 13, lineHeight: 18 },
  });
}
