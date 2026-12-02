// =====================================================================
// AdminStats.js — Tổng quan bãi xe cho ADMIN: ra vào + doanh thu
//   - Ô số liệu: doanh thu hôm nay / tháng / tổng, xe đang trong bãi, lượt vào / ra hôm nay, thời gian gửi TB, đang nợ
//   - Biểu đồ cột (mỗi biểu đồ 1 dữ liệu, 1 màu, không có trục kép):
//       Doanh thu theo ngày · Lượt xe vào theo ngày · Giờ cao điểm hôm nay
//     bấm vào cột để xem số chính xác; "Xem dạng bảng" để đọc số liệu không cần nhìn màu
// =====================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, Hint } from './ui';
import { colors } from '../theme';

const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const vndShort = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',') + 'tr' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n));
const dm = (day) => { const [, m, d] = day.split('-'); return `${d}/${m}`; };
const durText = (m) => (m >= 60 ? `${Math.floor(m / 60)}g ${m % 60}p` : `${m} phút`);

export default function AdminStats({ device }) {
  const [days, setDays] = useState(14);
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [table, setTable] = useState(false);
  const load = useCallback(() => {
    device.api('/parking/stats?days=' + days).then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message));
  }, [device.api, days]);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  if (!d) return <Card title="Thống kê bãi xe"><Hint>{err || 'Đang tải thống kê...'}</Hint></Card>;
  const t = d.totals;
  const total = (device.state?.slotsTotal) || 2;
  const step = d.daily.length > 14 ? 5 : d.daily.length > 7 ? 2 : 1; // thưa nhãn trục ngang cho khỏi chồng
  const revenueBars = d.daily.map((x, i) => ({ key: x.day, value: x.revenue, label: i % step === 0 || i === d.daily.length - 1 ? dm(x.day) : '', title: dm(x.day) }));
  const entryBars = d.daily.map((x, i) => ({ key: x.day, value: x.entries, label: i % step === 0 || i === d.daily.length - 1 ? dm(x.day) : '', title: dm(x.day) }));
  const hourBars = d.byHour.map((n, h) => ({ key: String(h), value: n, label: h % 6 === 0 ? h + 'h' : '', title: `${h}:00–${h + 1}:00` }));
  const sumRange = d.daily.reduce((a, x) => a + x.revenue, 0);
  const entriesRange = d.daily.reduce((a, x) => a + x.entries, 0);

  return (
    <Card title="Thống kê bãi xe (quản trị)" right={
      <View style={st.rangeBar}>
        {[7, 14, 30].map((n) => (
          <Pressable key={n} onPress={() => setDays(n)} style={[st.rangeSeg, days === n && st.rangeOn]}>
            <Text style={[st.rangeText, days === n && { color: '#FFFFFF' }]}>{n} ngày</Text>
          </Pressable>
        ))}
      </View>
    }>
      {/* Con số chính */}
      <View style={st.hero}>
        <Text style={st.heroLabel}>DOANH THU THÁNG NÀY</Text>
        <Text style={st.heroValue}>{vnd(t.revenueMonth)}</Text>
        <Text style={st.heroSub}>Hôm nay {vnd(t.revenueToday)} · Tổng cộng {vnd(t.revenueAll)} ({t.paymentsAll} giao dịch)</Text>
      </View>
      <View style={st.tiles}>
        <Tile label="Xe trong bãi" value={`${t.parkedNow}/${total}`} sub={t.wrongNow ? `${t.wrongNow} xe đỗ sai chỗ` : 'đang gửi'} warn={!!t.wrongNow} />
        <Tile label="Lượt vào hôm nay" value={String(t.entriesToday)} sub={`ra ${t.exitsToday} lượt`} />
        <Tile label="Thời gian gửi TB" value={t.avgMinutes ? durText(t.avgMinutes) : '—'} sub="30 ngày qua" />
        <Tile label="Đang nợ" value={vnd(t.debt)} sub={t.debt ? 'cần thu' : 'không có'} warn={t.debt > 0} />
      </View>

      {/* Biểu đồ */}
      <ChartBlock title={`Doanh thu theo ngày · ${days} ngày: ${vnd(sumRange)}`}>
        <BarChart data={revenueBars} color={colors.accent} format={vnd} short={vndShort} />
      </ChartBlock>
      <ChartBlock title={`Lượt xe vào theo ngày · ${days} ngày: ${entriesRange} lượt`}>
        <BarChart data={entryBars} color={colors.gold} format={(v) => v + ' lượt'} short={String} />
      </ChartBlock>
      <ChartBlock title="Giờ cao điểm hôm nay (lượt vào theo giờ)">
        <BarChart data={hourBars} color={colors.green} format={(v) => v + ' lượt'} short={String} height={96} />
      </ChartBlock>
      <Text style={st.split}>30 ngày qua: tự động qua ngân hàng {vnd(t.autoMonth)} · admin xác nhận {vnd(t.manualMonth)}</Text>

      {/* Bảng số liệu (đọc không cần nhìn biểu đồ) */}
      <Pressable onPress={() => setTable((v) => !v)} style={({ hovered }) => [st.tableBtn, hovered && { backgroundColor: colors.hover }]}>
        <Text style={st.tableBtnText}>{table ? 'Ẩn bảng ▴' : 'Xem dạng bảng ▾'}</Text>
      </Pressable>
      {table ? (
        <View style={st.table}>
          <View style={[st.tr, st.th]}>
            <Text style={[st.td, st.thText, { flex: 1.2 }]}>Ngày</Text>
            <Text style={[st.td, st.thText]}>Vào</Text>
            <Text style={[st.td, st.thText]}>Ra</Text>
            <Text style={[st.td, st.thText, { flex: 1.6, textAlign: 'right' }]}>Doanh thu</Text>
          </View>
          {d.daily.slice().reverse().map((x) => (
            <View key={x.day} style={st.tr}>
              <Text style={[st.td, { flex: 1.2 }]}>{dm(x.day)}</Text>
              <Text style={st.td}>{x.entries}</Text>
              <Text style={st.td}>{x.exits}</Text>
              <Text style={[st.td, { flex: 1.6, textAlign: 'right', fontWeight: '800' }]}>{vnd(x.revenue)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

function Tile({ label, value, sub, warn }) {
  return (
    <View style={st.tile}>
      <Text style={st.tileLabel}>{label}</Text>
      <Text style={[st.tileValue, warn && { color: colors.red }]} numberOfLines={1}>{value}</Text>
      <Text style={[st.tileSub, warn && { color: colors.red }]}>{sub}</Text>
    </View>
  );
}

function ChartBlock({ title, children }) {
  return (
    <View style={st.chart}>
      <Text style={st.chartTitle}>{title}</Text>
      {children}
    </View>
  );
}

// Biểu đồ cột 1 dữ liệu: cột bo góc trên, khe 2px giữa các cột, lưới mờ; bấm cột -> hiện giá trị
function BarChart({ data, color, format, short, height = 130 }) {
  const [sel, setSel] = useState(null);
  const max = Math.max(1, ...data.map((x) => x.value));
  const maxIdx = data.findIndex((x) => x.value === max);
  const shown = sel !== null ? data[sel] : null;
  return (
    <View>
      <View style={st.tipRow}>
        {shown ? <Text style={st.tip}>{shown.title}: <Text style={{ fontWeight: '900', color: colors.text }}>{format(shown.value)}</Text></Text>
          : <Text style={st.tipHint}>Bấm vào cột để xem số liệu · cao nhất {format(data[maxIdx]?.value || 0)}</Text>}
      </View>
      <View style={{ height, flexDirection: 'row' }}>
        {/* nhãn trục dọc: chỉ mốc cao nhất và 0 */}
        <View style={st.yAxis}>
          <Text style={st.yText}>{short(max)}</Text>
          <Text style={st.yText}>0</Text>
        </View>
        <View style={{ flex: 1 }}>
          {/* lưới mờ */}
          <View pointerEvents="none" style={[st.grid, { top: 0 }]} />
          <View pointerEvents="none" style={[st.grid, { top: height / 2 }]} />
          <View pointerEvents="none" style={[st.grid, { top: height - 1, backgroundColor: colors.lineStrong }]} />
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
            {data.map((x, i) => {
              const h = x.value > 0 ? Math.max(3, (x.value / max) * (height - 4)) : 0;
              const on = sel === i;
              return (
                <Pressable key={x.key} onPress={() => setSel(on ? null : i)} accessibilityLabel={`${x.title}: ${format(x.value)}`}
                  style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}>
                  {i === maxIdx && x.value > 0 && sel === null ? <Text style={st.barLabel} numberOfLines={1}>{short(x.value)}</Text> : null}
                  <View style={{ height: h, backgroundColor: color, opacity: sel === null || on ? 1 : 0.35, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
      {/* nhãn trục ngang: đặt theo vị trí cột, không bị cắt chữ */}
      <View style={{ marginLeft: 34, marginTop: 4, height: 14 }}>
        {data.map((x, i) => (x.label ? (
          <Text key={x.key} style={[st.xText, { position: 'absolute', left: `${(i / data.length) * 100}%` }]}>{x.label}</Text>
        ) : null))}
      </View>
    </View>
  );
}

const st = {
  rangeBar: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 3, borderWidth: 1, borderColor: colors.line },
  rangeSeg: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  rangeOn: { backgroundColor: colors.accent },
  rangeText: { color: colors.text, fontWeight: '700', fontSize: 11.5 },
  hero: { backgroundColor: colors.dark, borderRadius: 18, padding: 16, marginBottom: 10 },
  heroLabel: { color: colors.goldLight, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  heroValue: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', marginTop: 4 },
  heroSub: { color: colors.onDarkMuted, fontSize: 12.5, marginTop: 4 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 6 },
  tile: { flexGrow: 1, flexBasis: 140, backgroundColor: colors.sunken, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: colors.line },
  tileLabel: { color: colors.muted, fontSize: 11.5, fontWeight: '700' },
  tileValue: { color: colors.text, fontSize: 20, fontWeight: '900', marginTop: 3 },
  tileSub: { color: colors.faint, fontSize: 11.5, marginTop: 1 },
  chart: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
  chartTitle: { color: colors.text, fontSize: 13.5, fontWeight: '800', marginBottom: 4 },
  tipRow: { minHeight: 20, justifyContent: 'center', marginBottom: 4 },
  tip: { color: colors.muted, fontSize: 12.5 },
  tipHint: { color: colors.faint, fontSize: 11.5 },
  yAxis: { width: 34, justifyContent: 'space-between', paddingRight: 6 },
  yText: { color: colors.faint, fontSize: 10, textAlign: 'right' },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.line },
  barLabel: { color: colors.text, fontSize: 10, fontWeight: '800', textAlign: 'center', marginBottom: 2 },
  xText: { color: colors.faint, fontSize: 9.5 },
  split: { color: colors.muted, fontSize: 12, marginTop: 12 },
  tableBtn: { alignSelf: 'center', marginTop: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  tableBtnText: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  table: { marginTop: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 12, overflow: 'hidden' },
  tr: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.line },
  th: { backgroundColor: colors.surfaceAlt, borderTopWidth: 0 },
  thText: { color: colors.muted, fontWeight: '800', fontSize: 12 },
  td: { flex: 1, color: colors.text, fontSize: 13 },
};
