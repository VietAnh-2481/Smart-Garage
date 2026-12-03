// =====================================================================
// AdminStats.js — Tổng quan bãi xe cho ADMIN: ra vào + doanh thu (đặt ĐẦU trang Tổng quan của admin)
//   - Doanh thu tháng (nổi bật) + 4 ô số liệu
//   - 4 biểu đồ cột xếp 2 cái cạnh nhau: doanh thu / lượt vào theo ngày, giờ cao điểm, nguồn tiền
//     mỗi biểu đồ 1 dữ liệu, 1 màu; nút gạt Biểu đồ ⇄ Bảng đổi tại chỗ (không dài trang)
// =====================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, Hint } from './ui';
import { BarChart, ChartCard } from './Charts';
import { colors } from '../theme';

const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const vndShort = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',') + 'tr' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n));
const dm = (day) => { const [, m, d] = day.split('-'); return `${d}/${m}`; };
const durText = (m) => (m >= 60 ? `${Math.floor(m / 60)}g ${m % 60}p` : `${m} phút`);

export default function AdminStats({ device }) {
  const [days, setDays] = useState(14);
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => {
    device.api('/parking/stats?days=' + days).then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message));
  }, [device.api, days]);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  if (!d) return <Card title="Thống kê bãi xe"><Hint>{err || 'Đang tải thống kê...'}</Hint></Card>;
  const t = d.totals;
  const total = (device.state?.slotsTotal) || 2;
  const step = d.daily.length > 14 ? 5 : d.daily.length > 7 ? 2 : 1; // thưa nhãn trục ngang cho khỏi chồng
  // nhãn ngày thưa theo bước; ngày cuối chỉ thêm nhãn khi không sát nhãn trước (tránh chồng chữ)
  const last = d.daily.length - 1;
  const lab = (i, day) => (i % step === 0 || (i === last && last % step >= Math.ceil(step * 0.8)) ? dm(day) : '');
  const revenueBars = d.daily.map((x, i) => ({ key: x.day, value: x.revenue, label: lab(i, x.day), title: dm(x.day) }));
  const entryBars = d.daily.map((x, i) => ({ key: x.day, value: x.entries, label: lab(i, x.day), title: dm(x.day) }));
  const hourBars = d.byHour.map((n, h) => ({ key: String(h), value: n, label: h % 6 === 0 ? h + 'h' : '', title: `${h}:00–${h + 1}:00` }));
  const sumRange = d.daily.reduce((a, x) => a + x.revenue, 0);
  const entriesRange = d.daily.reduce((a, x) => a + x.entries, 0);
  const exitsRange = d.daily.reduce((a, x) => a + x.exits, 0);
  const newest = d.daily.slice().reverse();
  const srcBars = [
    { key: 'auto', value: t.autoMonth || 0, label: 'Ngân hàng', title: 'Tự động qua ngân hàng' },
    { key: 'manual', value: t.manualMonth || 0, label: 'Admin', title: 'Admin xác nhận' },
  ];

  return (
    <Card title="Thống kê bãi xe" right={
      <View style={st.rangeBar}>
        {[7, 14, 30].map((n) => (
          <Pressable key={n} onPress={() => setDays(n)} style={[st.rangeSeg, days === n && st.rangeOn]}>
            <Text style={[st.rangeText, days === n && { color: '#FFFFFF' }]}>{n} ngày</Text>
          </Pressable>
        ))}
      </View>
    }>
      {/* Con số chính */}
      <View style={st.top}>
        <View style={st.hero}>
          <Text style={st.heroLabel}>DOANH THU THÁNG NÀY</Text>
          <Text style={st.heroValue} numberOfLines={1}>{vnd(t.revenueMonth)}</Text>
          <Text style={st.heroSub}>Hôm nay {vnd(t.revenueToday)} · Tổng {vnd(t.revenueAll)} ({t.paymentsAll} giao dịch)</Text>
        </View>
        <View style={st.tiles}>
          <Tile label="Xe trong bãi" value={`${t.parkedNow}/${total}`} sub={t.wrongNow ? `${t.wrongNow} xe đỗ sai chỗ` : 'đang gửi'} warn={!!t.wrongNow} />
          <Tile label="Lượt vào hôm nay" value={String(t.entriesToday)} sub={`ra ${t.exitsToday} lượt`} />
          <Tile label="Gửi trung bình" value={t.avgMinutes ? durText(t.avgMinutes) : '—'} sub="30 ngày qua" />
          <Tile label="Đang nợ" value={vnd(t.debt)} sub={t.debt ? 'cần thu' : 'không có'} warn={t.debt > 0} />
        </View>
      </View>

      {/* Biểu đồ: 2 cái cạnh nhau, mỗi cái có nút gạt Biểu đồ / Bảng */}
      <View style={st.grid}>
        <ChartCard style={st.cell} title="Doanh thu theo ngày" sub={`${days} ngày: ${vnd(sumRange)}`}
          table={{ cols: ['Ngày', 'Doanh thu'], rows: newest.map((x) => [dm(x.day), vnd(x.revenue)]) }}>
          <BarChart data={revenueBars} color={colors.accent} format={vnd} short={vndShort} />
        </ChartCard>
        <ChartCard style={st.cell} title="Lượt xe vào theo ngày" sub={`${days} ngày: ${entriesRange} vào · ${exitsRange} ra`}
          table={{ cols: ['Ngày', 'Ra', 'Vào'], rows: newest.map((x) => [dm(x.day), String(x.exits), String(x.entries)]) }}>
          <BarChart data={entryBars} color={colors.gold} format={(v) => v + ' lượt'} short={String} />
        </ChartCard>
        <ChartCard style={st.cell} title="Giờ cao điểm hôm nay" sub="Lượt xe vào theo từng giờ"
          table={{ cols: ['Giờ', 'Lượt vào'], rows: d.byHour.map((n, h) => [`${h}:00–${h + 1}:00`, String(n)]).filter((r) => r[1] !== '0') }}>
          <BarChart data={hourBars} color={colors.green} format={(v) => v + ' lượt'} short={String} />
        </ChartCard>
        <ChartCard style={st.cell} title="Nguồn tiền 30 ngày" sub={`Tổng ${vnd((t.autoMonth || 0) + (t.manualMonth || 0))}`}
          table={{ cols: ['Cách thu', 'Số tiền'], rows: srcBars.map((x) => [x.title, vnd(x.value)]) }}>
          <BarChart data={srcBars} color={colors.purple} format={vnd} short={vndShort} />
        </ChartCard>
      </View>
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

const st = {
  rangeBar: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 3, borderWidth: 1, borderColor: colors.line },
  rangeSeg: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  rangeOn: { backgroundColor: colors.accent },
  rangeText: { color: colors.text, fontWeight: '700', fontSize: 11.5 },
  top: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  hero: { flexGrow: 1, flexBasis: 280, backgroundColor: colors.dark, borderRadius: 18, padding: 16, justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cell: { flexGrow: 1, flexBasis: '45%', minWidth: 280 }, // 2 biểu đồ cạnh nhau (điện thoại: 1 cột)
  heroLabel: { color: colors.goldLight, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  heroValue: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', marginTop: 4 },
  heroSub: { color: colors.onDarkMuted, fontSize: 12.5, marginTop: 4 },
  tiles: { flexGrow: 2, flexBasis: 300, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: 130, backgroundColor: colors.sunken, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: colors.line },
  tileLabel: { color: colors.muted, fontSize: 11.5, fontWeight: '700' },
  tileValue: { color: colors.text, fontSize: 20, fontWeight: '900', marginTop: 3 },
  tileSub: { color: colors.faint, fontSize: 11.5, marginTop: 1 },
};
