// =====================================================================
// SlotTimePicker.js — Chọn khung giờ giữ chỗ (thay bánh xe cuộn bằng thẻ bấm, gọn và dễ nhìn)
//   1. Ngày: dải thẻ 14 ngày (Hôm nay · Ngày mai · T5 04/12 ...)
//   2. Giờ: chia buổi Sáng / Chiều / Tối / Đêm, mỗi ô 30 phút; giờ đã qua thì mờ đi; có ô "Bây giờ"
//   3. Thời lượng: thẻ 30 phút → 7 ngày (trên 24 giờ có nhãn "cọc")
//   4. Tóm tắt: ngày, giờ vào → giờ ra, thời lượng, phí ước tính
// =====================================================================
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { colors } from '../theme';

const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const WD_FULL = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const PERIODS = [
  { key: 'morning', label: 'Sáng', from: 6, to: 12 },
  { key: 'afternoon', label: 'Chiều', from: 12, to: 18 },
  { key: 'evening', label: 'Tối', from: 18, to: 24 },
  { key: 'night', label: 'Đêm', from: 0, to: 6 },
];
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const sameDay = (a, b) => dayStart(a).getTime() === dayStart(b).getTime();
const roundUp15 = (ms) => { const d = new Date(ms); d.setSeconds(0, 0); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15); return d; };
const periodOf = (h) => (PERIODS.find((p) => h >= p.from && h < p.to) || PERIODS[0]).key;
const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';

// Phí ước tính (giống công thức máy chủ)
export function estimateFee(minutes, p) {
  if (!p || !p.enabled) return 0;
  if (minutes <= p.freeMinutes) return 0;
  const block = (m) => (m <= 0 ? 0 : p.firstPrice + Math.max(0, Math.ceil(m / 60) - 1) * p.nextPrice);
  if (!(p.dailyCap > 0)) return block(minutes);
  const days = Math.floor(minutes / 1440);
  return days * p.dailyCap + Math.min(block(minutes - days * 1440), p.dailyCap);
}
export const durLabel = (m) => (m >= 1440 && m % 1440 === 0 ? `${m / 1440} ngày` : m >= 1440 ? `${Math.floor(m / 1440)} ngày ${Math.round((m % 1440) / 60)} giờ`
  : m >= 60 ? `${Math.floor(m / 60)} giờ${m % 60 ? ' ' + (m % 60) + ' phút' : ''}` : `${m} phút`);

export default function SlotTimePicker({ start, onStart, dur, onDur, durations, depositOverMin = 1440, depositOn = true, depositPercent = 30, pricing, days = 14 }) {
  const [period, setPeriod] = useState(periodOf(start.getHours()));
  const now = Date.now();
  const today = dayStart(new Date());
  const dayList = Array.from({ length: days }, (_, i) => new Date(today.getTime() + i * 86400000));
  const isToday = sameDay(start, today);
  const end = new Date(start.getTime() + dur * 60000);

  const pickDay = (d) => {
    // Giữ nguyên giờ đã chọn; nếu là hôm nay mà giờ đó đã qua -> lấy mốc gần nhất
    const x = new Date(d); x.setHours(start.getHours(), start.getMinutes(), 0, 0);
    if (x.getTime() < now) { const r = roundUp15(now + 5 * 60000); onStart(r); setPeriod(periodOf(r.getHours())); } else onStart(x);
  };
  const pickTime = (h, m) => { const x = new Date(start); x.setHours(h, m, 0, 0); onStart(x); };
  const pickNow = () => { const r = roundUp15(now + 5 * 60000); onStart(r); setPeriod(periodOf(r.getHours())); };

  const P = PERIODS.find((x) => x.key === period);
  const times = [];
  for (let h = P.from; h < P.to; h++) for (const m of [0, 30]) times.push([h, m]);
  const nowPeriod = periodOf(new Date().getHours());
  const fee = estimateFee(dur, pricing);
  const needDep = depositOn && pricing?.enabled && dur > depositOverMin;
  const deposit = needDep ? Math.max(10000, Math.round((fee * depositPercent) / 100 / 1000) * 1000) : 0;

  return (
    <View>
      {/* 1. Ngày */}
      <Text style={st.label}>Ngày</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
        {dayList.map((d, i) => {
          const on = sameDay(d, start);
          return (
            <Pressable key={i} onPress={() => pickDay(d)} style={({ hovered }) => [st.day, on && st.dayOn, hovered && !on && { backgroundColor: colors.hover }]}>
              <Text style={[st.dayTop, on && { color: colors.goldLight }]}>{i === 0 ? 'Hôm nay' : i === 1 ? 'Ngày mai' : WD[d.getDay()]}</Text>
              <Text style={[st.dayNum, on && { color: '#FFFFFF' }]}>{pad(d.getDate())}</Text>
              <Text style={[st.dayMon, on && { color: 'rgba(255,255,255,0.7)' }]}>Th{d.getMonth() + 1}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* 2. Giờ vào */}
      <Text style={st.label}>Giờ vào</Text>
      <View style={st.periodBar}>
        {PERIODS.map((p) => (
          <Pressable key={p.key} onPress={() => setPeriod(p.key)} style={[st.periodSeg, period === p.key && st.periodOn]}>
            <Text style={[st.periodText, period === p.key && { color: colors.accent, fontWeight: '900' }]}>{p.label}</Text>
            <Text style={st.periodSub}>{pad(p.from)}–{pad(p.to % 24 || 24)}h</Text>
          </Pressable>
        ))}
      </View>
      <View style={st.timeGrid}>
        {isToday && period === nowPeriod ? (
          <Pressable onPress={pickNow} style={({ hovered }) => [st.time, st.timeNow, hovered && { opacity: 0.9 }]}>
            <Text style={[st.timeText, { color: colors.green }]}>Bây giờ</Text>
          </Pressable>
        ) : null}
        {times.map(([h, m]) => {
          const t = new Date(start); t.setHours(h, m, 0, 0);
          const past = isToday && t.getTime() < now - 5 * 60000;
          const on = start.getHours() === h && start.getMinutes() === m;
          return (
            <Pressable key={h + ':' + m} disabled={past} onPress={() => pickTime(h, m)}
              style={({ hovered }) => [st.time, on && st.timeOn, past && st.timePast, hovered && !on && !past && { backgroundColor: colors.hover }]}>
              <Text style={[st.timeText, on && { color: '#FFFFFF' }, past && { color: colors.faint }]}>{pad(h)}:{pad(m)}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* 3. Thời lượng */}
      <Text style={st.label}>Giữ trong</Text>
      <View style={st.durWrap}>
        {durations.map((d) => {
          const on = dur === d.value;
          const dep = d.value > depositOverMin;
          return (
            <Pressable key={d.value} onPress={() => onDur(d.value)} style={({ hovered }) => [st.dur, on && st.durOn, hovered && !on && { backgroundColor: colors.hover }]}>
              <Text style={[st.durText, on && { color: '#FFFFFF' }]}>{d.label}</Text>
              {dep ? <Text style={[st.depTag, on && { color: colors.goldLight }]}>cọc</Text> : null}
            </Pressable>
          );
        })}
      </View>

      {/* 4. Tóm tắt */}
      <View style={st.sum}>
        <View style={{ flex: 1 }}>
          <Text style={st.sumDay}>{WD_FULL[start.getDay()]}, {pad(start.getDate())}/{pad(start.getMonth() + 1)}</Text>
          <Text style={st.sumTime}>{hhmm(start)} <Text style={st.sumArrow}>→</Text> {hhmm(end)}{sameDay(start, end) ? '' : ` (${pad(end.getDate())}/${pad(end.getMonth() + 1)})`}</Text>
          <Text style={st.sumDur}>{durLabel(dur)}</Text>
        </View>
        {pricing ? (
          <View style={st.feeBox}>
            <Text style={st.feeLabel}>Phí ước tính</Text>
            <Text style={st.feeValue}>{fee ? vnd(fee) : 'Miễn phí'}</Text>
            {needDep ? <Text style={st.depValue}>Cọc {depositPercent}%: {vnd(deposit)}</Text> : null}
          </View>
        ) : null}
      </View>
      {needDep ? <Text style={st.depHint}>Giữ chỗ trên {Math.round(depositOverMin / 60)} giờ: trả cọc {vnd(deposit)} xong mới nhận chỗ. Tiền cọc trừ vào phí khi xe tới.</Text> : null}
    </View>
  );
}

const st = {
  label: { color: colors.faint, fontSize: 11.5, fontWeight: '900', letterSpacing: 1.5, textTransform: 'uppercase', marginTop: 14, marginBottom: 8 },
  day: { width: 62, alignItems: 'center', paddingVertical: 9, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  dayOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  dayTop: { color: colors.muted, fontSize: 11, fontWeight: '800' },
  dayNum: { color: colors.text, fontSize: 20, fontWeight: '900', marginTop: 2 },
  dayMon: { color: colors.faint, fontSize: 10.5, fontWeight: '700' },
  periodBar: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 14, padding: 4, borderWidth: 1, borderColor: colors.line, marginBottom: 10 },
  periodSeg: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 10 },
  periodOn: { backgroundColor: colors.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  periodText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  periodSub: { color: colors.faint, fontSize: 10, marginTop: 1 },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  time: { flexBasis: '22.5%', flexGrow: 0, alignItems: 'center', paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  timeOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  timeNow: { borderColor: colors.greenLine, backgroundColor: colors.greenSoft },
  timePast: { backgroundColor: colors.sunken, borderColor: colors.sunken },
  timeText: { color: colors.text, fontWeight: '800', fontSize: 13.5 },
  durWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dur: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  durOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  durText: { color: colors.text, fontWeight: '800', fontSize: 13 },
  depTag: { color: colors.orange, fontSize: 10, fontWeight: '900' },
  sum: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, padding: 14, borderRadius: 18, backgroundColor: colors.dark },
  sumDay: { color: colors.goldLight, fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  sumTime: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', marginTop: 2 },
  sumArrow: { color: colors.onDarkMuted, fontWeight: '700' },
  sumDur: { color: colors.onDarkMuted, fontSize: 12.5, marginTop: 2 },
  feeBox: { alignItems: 'flex-end', paddingLeft: 12, borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.12)' },
  feeLabel: { color: colors.onDarkMuted, fontSize: 11, fontWeight: '700' },
  feeValue: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', marginTop: 2 },
  depValue: { color: colors.goldLight, fontSize: 12, fontWeight: '800', marginTop: 3 },
  depHint: { color: colors.orange, fontSize: 12.5, fontWeight: '700', marginTop: 8, lineHeight: 18 },
};
