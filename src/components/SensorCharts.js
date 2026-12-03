// =====================================================================
// SensorCharts.js — Biểu đồ SÓNG cho từng cảm biến (mỗi cảm biến 1 ô riêng, 2 ô cạnh nhau)
//   Nhiệt độ · Độ ẩm · Quạt · Đèn LED · Xe trong bãi · Chuyển động (PIR)
//   Dữ liệu: GET /devices/esp32/telemetry/series?hours=6|24|168 (máy chủ gom ~48 khung)
//   Nút gạt Biểu đồ ⇄ Bảng đổi cả khu tại chỗ; bảng cao cố định, cuộn bên trong.
// =====================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { WaveChart } from './Charts';
import { colors } from '../theme';

const p2 = (n) => String(n).padStart(2, '0');
const hm = (t) => { const d = new Date(t * 1000); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const dhm = (t) => { const d = new Date(t * 1000); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const pct = (v) => Math.round(v) + '%';

// Mỗi cảm biến: lấy giá trị hiện tại từ trạng thái realtime, đường sóng từ lịch sử
const SENSORS = [
  { key: 'temp', name: 'Nhiệt độ', color: () => colors.orange, fmt: (v) => Number(v).toFixed(1) + '°C',
    now: (s) => (s.temp === null ? '--' : Number(s.temp).toFixed(1) + '°C'), warn: (s) => s.sensorError || s.temp >= s.onTemp },
  { key: 'hum', name: 'Độ ẩm', color: () => colors.fn.door[0], fmt: (v) => Math.round(v) + '%', min: 0, max: 100,
    now: (s) => (s.hum === null ? '--' : Math.round(s.hum) + '%') },
  { key: 'fan', name: 'Quạt', color: () => colors.fn.fan[0], fmt: pct, min: 0, max: 100, share: true,
    now: (s) => (s.fan ? 'Đang chạy' : 'Đang tắt') },
  { key: 'light', name: 'Đèn LED', color: () => colors.fn.light[0], fmt: pct, min: 0, max: 100, share: true,
    now: (s) => (s.ringOn ? 'Đang sáng' : 'Đang tắt') },
  { key: 'cars', name: 'Bãi đỗ', color: () => colors.fn.parking[0], fmt: (v) => Number(v).toFixed(1).replace('.0', '') + ' xe', min: 0, maxOf: (s) => s.slotsTotal || 2,
    now: (s) => (s.slot === null ? '--' : `${(s.slotsTotal || 2) - (s.slotsFree ?? 0)}/${s.slotsTotal || 2}`) },
  { key: 'motion', name: 'Chuyển động', color: () => colors.purple, fmt: pct, min: 0, max: 100, share: true,
    now: (s) => (s.motion ? 'Có người' : 'Yên tĩnh') },
];

export default function SensorCharts({ device, wide }) {
  const [hours, setHours] = useState(24);
  const [series, setSeries] = useState(null);
  const [asTable, setAsTable] = useState(false);
  const [sel, setSel] = useState(null);
  const s = device.state || {};

  const load = useCallback(() => {
    if (!device.api) return;
    device.api('/devices/esp32/telemetry/series?hours=' + hours).then((r) => {
      // Lưới khung đầy đủ (khung không có dữ liệu = null -> ngắt đường)
      const by = new Map(r.data.map((x) => [x.t, x]));
      const end = Math.floor(r.now / r.step) * r.step;
      const grid = [];
      for (let t = end - r.step * 47; t <= end; t += r.step) grid.push(by.get(t) || { t });
      setSeries(grid);
    }).catch(() => {});
  }, [device.api, hours]);
  useEffect(() => { load(); const id = setInterval(load, 60000); return () => clearInterval(id); }, [load]);

  if (!device.api) return null;
  const label = hours > 24 ? dhm : hm;
  const pts = (k) => (series || []).map((x) => ({ t: x.t, v: x[k] ?? null }));
  const stats = (k) => {
    const v = (series || []).map((x) => x[k]).filter((x) => x !== null && x !== undefined);
    if (!v.length) return null;
    return { min: Math.min(...v), max: Math.max(...v), avg: v.reduce((a, b) => a + b, 0) / v.length };
  };

  return (
    <View style={st.wrap}>
      <View style={st.head}>
        <View style={{ flexGrow: 1, flexBasis: 170 }}>
          <Text style={st.title}>Cảm biến</Text>
          <Text style={st.sub}>{hours === 168 ? '7 ngày qua' : `${hours} giờ qua`} · cập nhật mỗi phút</Text>
        </View>
        <View style={st.seg}>
          {[[6, '6 giờ'], [24, '24 giờ'], [168, '7 ngày']].map(([h, t]) => (
            <Pressable key={h} onPress={() => setHours(h)} style={[st.segItem, hours === h && st.segOn]}>
              <Text style={[st.segText, hours === h && { color: '#FFFFFF' }]}>{t}</Text>
            </Pressable>
          ))}
        </View>
        <View style={st.seg}>
          {[[false, 'Biểu đồ'], [true, 'Bảng']].map(([v, t]) => (
            <Pressable key={t} onPress={() => setAsTable(v)} style={[st.segItem, asTable === v && st.segOn]} accessibilityLabel={'Xem dạng ' + t.toLowerCase()}>
              <Text style={[st.segText, asTable === v && { color: '#FFFFFF' }]}>{t}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {!series ? <Text style={st.sub}>Đang tải số liệu cảm biến...</Text> : asTable ? (
        <SensorTable series={series} label={label} />
      ) : (
        <View style={st.grid}>
          {SENSORS.map((x) => {
            const sum = stats(x.key);
            const warn = x.warn ? x.warn(s) : false;
            const at = sel && sel.key === x.key ? sel.p : null; // điểm đang chạm trên biểu đồ của ô này
            return (
              <View key={x.key} style={[st.cell, { flexBasis: wide ? '31%' : '46%' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={[st.dot, { backgroundColor: x.color() }]} />
                  <Text style={st.name} numberOfLines={1}>{x.name}</Text>
                </View>
                <Text style={[st.value, warn && { color: colors.red }]} numberOfLines={1}>{x.now(s)}</Text>
                <Text style={[st.meta, at && { color: colors.text, fontWeight: '700' }]} numberOfLines={1}>
                  {at ? `${label(at.t)}: ${at.v === null || at.v === undefined ? 'không có dữ liệu' : x.fmt(at.v)}`
                    : !sum ? 'Chưa có dữ liệu' : x.share ? `TB ${pct(sum.avg)} thời gian` : `${x.fmt(sum.min)} – ${x.fmt(sum.max)}`}
                </Text>
                <WaveChart data={pts(x.key)} color={x.color()} format={x.fmt} timeLabel={label} height={56} compact
                  onSelect={(p) => setSel(p ? { key: x.key, p } : null)}
                  min={x.min} max={x.maxOf ? x.maxOf(s) : x.max} />
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

// Bảng: mỗi dòng 1 khung giờ (mới nhất trước), mỗi cột 1 cảm biến; cao cố định, cuộn bên trong
function SensorTable({ series, label }) {
  const cols = [['t', 'Lúc'], ['temp', '°C'], ['hum', 'Ẩm'], ['fan', 'Quạt'], ['light', 'Đèn'], ['cars', 'Xe'], ['motion', 'PIR']];
  const cell = (k, x) => {
    if (k === 't') return label(x.t);
    const v = x[k];
    if (v === null || v === undefined) return '–';
    if (k === 'temp') return Number(v).toFixed(1);
    if (k === 'hum') return Math.round(v) + '%';
    if (k === 'cars') return String(v);
    return v + '%';
  };
  return (
    <View style={st.table}>
      <View style={[st.tr, st.th]}>
        {cols.map(([k, h]) => <Text key={k} style={[st.td, st.thText, k === 't' && { flex: 1.6, textAlign: 'left' }]}>{h}</Text>)}
      </View>
      <ScrollView nestedScrollEnabled>
        {series.slice().reverse().filter((x) => x.n).map((x) => (
          <View key={x.t} style={st.tr}>
            {cols.map(([k]) => <Text key={k} style={[st.td, k === 't' && { flex: 1.6, textAlign: 'left', color: colors.muted }]}>{cell(k, x)}</Text>)}
          </View>
        ))}
      </ScrollView>
      <Text style={st.note}>Quạt, đèn, PIR: % thời gian bật / có chuyển động trong khung đó</Text>
    </View>
  );
}

const st = {
  wrap: { backgroundColor: colors.surface, borderRadius: 20, borderWidth: 1, borderColor: colors.line, padding: 16, marginTop: 8, marginBottom: 16 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 },
  title: { color: colors.text, fontSize: 16, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  seg: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 3, borderWidth: 1, borderColor: colors.line },
  segItem: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  segOn: { backgroundColor: colors.accent },
  segText: { color: colors.text, fontWeight: '700', fontSize: 11.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { flexGrow: 1, minWidth: 140, backgroundColor: colors.sunken, borderRadius: 14, borderWidth: 1, borderColor: colors.line, padding: 12 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  name: { color: colors.muted, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  value: { color: colors.text, fontSize: 19, fontWeight: '900', marginTop: 4 },
  meta: { color: colors.faint, fontSize: 11, marginTop: 1, marginBottom: 2 },
  table: { height: 300, borderWidth: 1, borderColor: colors.line, borderRadius: 12, overflow: 'hidden' },
  tr: { flexDirection: 'row', paddingHorizontal: 10, paddingVertical: 7, borderTopWidth: 1, borderTopColor: colors.line },
  th: { backgroundColor: colors.surfaceAlt, borderTopWidth: 0 },
  thText: { color: colors.muted, fontWeight: '800', fontSize: 11.5 },
  td: { flex: 1, color: colors.text, fontSize: 12, textAlign: 'right' },
  note: { color: colors.faint, fontSize: 11, padding: 8, borderTopWidth: 1, borderTopColor: colors.line },
};
