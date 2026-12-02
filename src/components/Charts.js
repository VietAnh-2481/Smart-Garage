// =====================================================================
// Charts.js — các mảnh biểu đồ dùng chung (vẽ bằng View + SVG, không thêm thư viện)
//   <ChartCard title sub table={rows}>  khung 1 biểu đồ, nút gạt "Biểu đồ ⇄ Bảng" đổi NGAY TẠI CHỖ
//                                        (bảng cao bằng biểu đồ, cuộn bên trong -> trang không dài thêm)
//   <BarChart data color format short>  cột 1 dữ liệu, bấm cột xem số
//   <WaveChart data color format>       đường sóng + vùng tô mờ, chạm/rê để xem giá trị tại thời điểm đó
// Quy tắc: mỗi biểu đồ 1 dữ liệu, 1 màu (không trục kép), chữ dùng màu chữ, lưới mờ.
// =====================================================================
import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Path, Stop, Circle } from 'react-native-svg';
import { colors } from '../theme';

// ---------------------------------------------------------------------
// Khung biểu đồ + nút gạt Biểu đồ / Bảng
//   table = { cols: ['Ngày', 'Doanh thu'], rows: [['01/12', '10.000đ'], ...], align: ['left','right'] }
// ---------------------------------------------------------------------
export function ChartCard({ title, sub, table, height = 170, children, style }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <View style={[c.card, style]}>
      <View style={c.head}>
        <View style={{ flex: 1 }}>
          <Text style={c.title} numberOfLines={1}>{title}</Text>
          {sub ? <Text style={c.sub} numberOfLines={1}>{sub}</Text> : null}
        </View>
        {table ? <ViewToggle table={asTable} onChange={setAsTable} /> : null}
      </View>
      {asTable && table ? <DataTable table={table} height={height} /> : children}
    </View>
  );
}

// Nút gạt 2 biểu tượng: cột | bảng
function ViewToggle({ table, onChange }) {
  const seg = (on, glyph, label, v) => (
    <Pressable onPress={() => onChange(v)} accessibilityLabel={label} accessibilityState={{ selected: on }} hitSlop={4}
      style={[c.seg, on && c.segOn]}>{glyph(on ? '#FFFFFF' : colors.muted)}</Pressable>
  );
  return (
    <View style={c.toggle}>
      {seg(!table, (col) => <BarsGlyph color={col} />, 'Xem dạng biểu đồ', false)}
      {seg(table, (col) => <TableGlyph color={col} />, 'Xem dạng bảng', true)}
    </View>
  );
}
function BarsGlyph({ color }) {
  return (
    <View style={{ width: 14, height: 12, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
      {[6, 12, 8].map((h, i) => <View key={i} style={{ width: 3.3, height: h, borderTopLeftRadius: 1, borderTopRightRadius: 1, backgroundColor: color }} />)}
    </View>
  );
}
function TableGlyph({ color }) {
  return (
    <View style={{ width: 14, height: 12, justifyContent: 'space-between' }}>
      {[0, 1, 2].map((i) => <View key={i} style={{ height: 2.2, borderRadius: 1, backgroundColor: color }} />)}
    </View>
  );
}

function DataTable({ table, height }) {
  const al = (i) => ({ textAlign: (table.align && table.align[i]) || (i === 0 ? 'left' : 'right') });
  return (
    <View style={[c.table, { height: height + 24 }]}>
      <View style={[c.tr, c.th]}>
        {table.cols.map((h, i) => <Text key={h} style={[c.td, c.thText, al(i)]}>{h}</Text>)}
      </View>
      <ScrollView nestedScrollEnabled>
        {table.rows.map((r, j) => (
          <View key={j} style={c.tr}>
            {r.map((v, i) => <Text key={i} style={[c.td, al(i), i === r.length - 1 && { fontWeight: '800' }]}>{v}</Text>)}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------------
// Biểu đồ cột
// ---------------------------------------------------------------------
export function BarChart({ data, color, format, short, height = 130 }) {
  const [sel, setSel] = useState(null);
  const max = Math.max(1, ...data.map((x) => x.value));
  const maxIdx = data.findIndex((x) => x.value === max);
  const shown = sel !== null ? data[sel] : null;
  return (
    <View>
      <View style={c.tipRow}>
        {shown ? <Text style={c.tip}>{shown.title}: <Text style={{ fontWeight: '900', color: colors.text }}>{format(shown.value)}</Text></Text>
          : <Text style={c.tipHint} numberOfLines={1}>Bấm vào cột để xem · cao nhất {format(data[maxIdx]?.value || 0)}</Text>}
      </View>
      <View style={{ height, flexDirection: 'row' }}>
        <View style={c.yAxis}>
          <Text style={c.yText}>{short(max)}</Text>
          <Text style={c.yText}>0</Text>
        </View>
        <View style={{ flex: 1 }}>
          <View pointerEvents="none" style={[c.grid, { top: 0 }]} />
          <View pointerEvents="none" style={[c.grid, { top: height / 2 }]} />
          <View pointerEvents="none" style={[c.grid, { top: height - 1, backgroundColor: colors.lineStrong }]} />
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: data.length > 20 ? 1 : 2 }}>
            {data.map((x, i) => {
              const h = x.value > 0 ? Math.max(3, (x.value / max) * (height - 16)) : 0;
              const on = sel === i;
              return (
                <Pressable key={x.key} onPress={() => setSel(on ? null : i)} accessibilityLabel={`${x.title}: ${format(x.value)}`}
                  style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}>
                  {i === maxIdx && x.value > 0 && sel === null ? (
                    // nhãn cột cao nhất: rộng hơn cột (cột hẹp không cắt chữ), không tràn ra ngoài khung bên phải
                    <View pointerEvents="none" style={{ position: 'absolute', bottom: h + 2, width: 44, alignItems: i > data.length / 2 ? 'flex-end' : 'center',
                      ...(i > data.length / 2 ? { right: 0 } : { left: '50%', marginLeft: -22 }) }}>
                      <Text style={c.barLabel} numberOfLines={1}>{short(x.value)}</Text>
                    </View>
                  ) : null}
                  <View style={{ height: h, backgroundColor: color, opacity: sel === null || on ? 1 : 0.35, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
      <View style={{ marginLeft: 34, marginTop: 4, height: 14 }}>
        {data.map((x, i) => (x.label ? (
          <Text key={x.key} style={[c.xText, { position: 'absolute', left: `${(i / data.length) * 100}%` }]}>{x.label}</Text>
        ) : null))}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------
// Biểu đồ sóng (đường cong mượt + vùng tô nhạt dần)
//   data = [{ t: giây Unix, v: số | null }]  (null = mất dữ liệu -> ngắt đường)
//   min/max: cố định trục (vd 0..100 cho %), bỏ trống = tự co theo dữ liệu
// ---------------------------------------------------------------------
//   compact: ô nhỏ -> không có dòng gợi ý; giá trị đang chạm báo ra ngoài qua onSelect(điểm | null)
export function WaveChart({ data, color, format, height = 64, min, max, timeLabel, compact = false, onSelect }) {
  const [w, setW] = useState(0);
  const [sel, setSel] = useState(null);
  const vals = data.map((d) => d.v).filter((v) => v !== null && v !== undefined);
  let lo = min ?? (vals.length ? Math.min(...vals) : 0);
  let hi = max ?? (vals.length ? Math.max(...vals) : 1);
  if (hi - lo < 1e-6) { hi += 1; lo -= min === undefined ? 1 : 0; }
  const pad = 4;
  const X = (i) => (data.length <= 1 ? w / 2 : (i / (data.length - 1)) * w);
  const Y = (v) => pad + (1 - (v - lo) / (hi - lo)) * (height - pad * 2);
  // Tách thành các đoạn liền (bỏ qua khung không có dữ liệu)
  const runs = [];
  let cur = [];
  data.forEach((d, i) => {
    if (d.v === null || d.v === undefined) { if (cur.length) runs.push(cur); cur = []; }
    else cur.push([X(i), Y(d.v)]);
  });
  if (cur.length) runs.push(cur);
  const smooth = (pts) => {
    if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
    let s = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[Math.max(0, i - 1)], [x1, y1] = pts[i], [x2, y2] = pts[i + 1], [x3, y3] = pts[Math.min(pts.length - 1, i + 2)];
      const k = 0.18; // độ cong vừa phải (Catmull-Rom)
      s += ` C${x1 + (x2 - x0) * k},${clampY(y1 + (y2 - y0) * k)} ${x2 - (x3 - x1) * k},${clampY(y2 - (y3 - y1) * k)} ${x2},${y2}`;
    }
    return s;
  };
  const clampY = (y) => Math.min(height - 1, Math.max(1, y));
  const gid = 'g' + color.replace(/[^0-9a-z]/gi, '');

  const pick = (x) => {
    if (!w || data.length === 0) return;
    const i = Math.round((Math.min(Math.max(x, 0), w) / w) * (data.length - 1));
    setSel(i);
    onSelect?.(data[i]);
  };
  const clear = () => { setSel(null); onSelect?.(null); };
  const sd = sel !== null ? data[sel] : null;
  const hover = Platform.OS === 'web'
    ? { onMouseMove: (e) => pick(e.nativeEvent.offsetX ?? e.nativeEvent.locationX), onMouseLeave: clear }
    : {};

  return (
    <View>
      {compact ? null : <View style={c.tipRow}>
        {sd ? <Text style={c.tip} numberOfLines={1}>{timeLabel ? timeLabel(sd.t) : ''}: <Text style={{ fontWeight: '900', color: colors.text }}>{sd.v === null ? 'không có dữ liệu' : format(sd.v)}</Text></Text>
          : <Text style={c.tipHint} numberOfLines={1}>Chạm vào đường để xem từng thời điểm</Text>}
      </View>}
      <Pressable onLayout={(e) => setW(e.nativeEvent.layout.width)} onPressIn={(e) => pick(e.nativeEvent.locationX)}
        onPressOut={() => setTimeout(clear, 1800)} style={{ height }} accessibilityLabel="Biểu đồ sóng" {...hover}>
        {w > 0 ? (
          <Svg width={w} height={height} pointerEvents="none">
            <Defs>
              <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={color} stopOpacity="0.28" />
                <Stop offset="1" stopColor={color} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Line x1="0" y1={height / 2} x2={w} y2={height / 2} stroke={colors.line} strokeWidth="1" strokeDasharray="3 4" />
            <Line x1="0" y1={height - 0.5} x2={w} y2={height - 0.5} stroke={colors.line} strokeWidth="1" />
            {runs.map((pts, i) => {
              if (pts.length === 1) return <Circle key={i} cx={pts[0][0]} cy={pts[0][1]} r="2.5" fill={color} />; // khung lẻ 1 điểm
              const line = smooth(pts);
              const area = `${line} L${pts[pts.length - 1][0]},${height} L${pts[0][0]},${height} Z`;
              return (
                <React.Fragment key={i}>
                  <Path d={area} fill={`url(#${gid})`} />
                  <Path d={line} stroke={color} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </React.Fragment>
              );
            })}
            {sd ? <Line x1={X(sel)} y1="0" x2={X(sel)} y2={height} stroke={colors.lineStrong} strokeWidth="1" /> : null}
            {sd && sd.v !== null ? <Circle cx={X(sel)} cy={Y(sd.v)} r="4.5" fill={color} stroke={colors.surface} strokeWidth="2" /> : null}
          </Svg>
        ) : null}
      </Pressable>
    </View>
  );
}

const c = {
  card: { backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.line, padding: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  title: { color: colors.text, fontSize: 13.5, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 12, marginTop: 1 },
  toggle: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 9, padding: 2, borderWidth: 1, borderColor: colors.line },
  seg: { width: 30, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.accent },
  tipRow: { minHeight: 20, justifyContent: 'center', marginBottom: 4 },
  tip: { color: colors.muted, fontSize: 12.5 },
  tipHint: { color: colors.faint, fontSize: 11.5 },
  yAxis: { width: 34, justifyContent: 'space-between', paddingRight: 6 },
  yText: { color: colors.faint, fontSize: 10, textAlign: 'right' },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.line },
  barLabel: { color: colors.text, fontSize: 10, fontWeight: '800', textAlign: 'center', marginBottom: 2 },
  xText: { color: colors.faint, fontSize: 9.5 },
  table: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, overflow: 'hidden' },
  tr: { flexDirection: 'row', paddingHorizontal: 10, paddingVertical: 7, borderTopWidth: 1, borderTopColor: colors.line },
  th: { backgroundColor: colors.surfaceAlt, borderTopWidth: 0 },
  thText: { color: colors.muted, fontWeight: '800', fontSize: 12 },
  td: { flex: 1, color: colors.text, fontSize: 12.5 },
};
