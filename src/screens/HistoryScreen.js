// =====================================================================
// HistoryScreen.js — Trang "Lịch sử" (chế độ Cloud)
//   - 4 ô số liệu 24 giờ
//   - Biểu đồ sóng Nhiệt độ / Độ ẩm (2 cái cạnh nhau, nút gạt Biểu đồ ⇄ Bảng, chọn 6 giờ / 24 giờ / 7 ngày)
//   - Nhật ký viết thành câu dễ đọc (không hiện JSON / mã lệnh):
//       Cảnh báo (admin) · Ra vào & sự kiện · Lệnh điều khiển (ai, làm gì, kết quả)
// =====================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, DayGroups, Hint, isAdmin, Segmented, styles } from '../components/ui';
import { ChartCard, WaveChart } from '../components/Charts';
import { colors } from '../theme';
import { RefreshButton } from '../components/Icons';
import { viMsg } from '../services/viText';

// Loại sự kiện -> tiêu đề tiếng Việt + màu + nhóm
const KIND = {
  BAO_DONG: { title: 'Báo động', tone: 'red', alert: true },
  CANH_BAO: { title: 'Cảnh báo thẻ lạ', tone: 'orange', alert: true },
  LOI: { title: 'Lỗi thiết bị', tone: 'red', alert: true },
  AN_NINH: { title: 'An ninh', tone: 'accent' },
  RFID: { title: 'Quẹt thẻ', tone: 'green' },
  XE_VAO: { title: 'Xe vào bãi', tone: 'green' },
  XE_RA: { title: 'Xe ra khỏi bãi', tone: 'accent' },
  BAI_XE: { title: 'Chỗ đỗ', tone: 'muted' },
  CUA: { title: 'Cửa gara', tone: 'muted' },
  HEN_GIO: { title: 'Hẹn giờ', tone: 'muted' },
  HE_THONG: { title: 'Hệ thống', tone: 'muted' },
  LENH: { title: 'Lệnh', tone: 'muted' },
};
const toneColor = (t) => ({ red: colors.red, orange: colors.orange, green: colors.green, accent: colors.accent, muted: colors.faint }[t] || colors.faint);
const kindOf = (e) => (/^CẢNH BÁO TRỘM/.test(e.msg) ? { title: 'Cảnh báo trộm', tone: 'red', alert: true } : KIND[e.type] || { title: e.type, tone: 'muted' });

export default function HistoryScreen({ device }) {
  const admin = isAdmin(device);
  const [tab, setTab] = useState(admin ? 'alerts' : 'events');
  const [data, setData] = useState({ stats: null, events: [], commands: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (device.mode !== 'backend' || !device.configured) return;
    setLoading(true);
    setError('');
    try {
      const [st, ev, cm] = await Promise.all([
        device.api('/devices/esp32/stats'),
        device.api('/devices/esp32/events?limit=300'),
        device.api('/devices/esp32/commands?limit=150'),
      ]);
      setData({ stats: st.data, events: ev.data, commands: cm.data });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [device]);
  useEffect(() => { load(); }, [device.mode, device.configured]); // eslint-disable-line react-hooks/exhaustive-deps

  if (device.mode !== 'backend') return <Card title="Lịch sử"><Hint>Chỉ có ở chế độ Cloud.</Hint></Card>;
  if (!device.configured) return <Card title="Lịch sử"><Hint>Hãy đăng nhập.</Hint></Card>;

  const s = data.stats;
  const alerts = data.events.filter((e) => kindOf(e).alert);
  const normal = data.events.filter((e) => !kindOf(e).alert);
  const tabs = admin
    ? [{ label: `Cảnh báo${alerts.length ? ' (' + alerts.length + ')' : ''}`, value: 'alerts' }, { label: 'Ra vào & sự kiện', value: 'events' }, { label: 'Lệnh điều khiển', value: 'commands' }]
    : [{ label: 'Lượt ra vào', value: 'events' }, { label: 'Thao tác của tôi', value: 'commands' }];

  return (
    <View>
      {/* Số liệu 24 giờ */}
      <View style={st.tiles}>
        <Tile label="Nhiệt độ TB" value={s && s.n ? `${s.avgTemp}°C` : '--'} sub={s && s.n ? `${s.minTemp}–${s.maxTemp}°C` : '24 giờ qua'} />
        <Tile label="Độ ẩm TB" value={s && s.n ? `${s.avgHum}%` : '--'} sub="24 giờ qua" />
        <Tile label="Báo động" value={s ? String(s.alarms) : '--'} sub="24 giờ qua" warn={!!(s && s.alarms)} />
        <Tile label="Sự kiện" value={String(data.events.length)} sub={`${alerts.length} cảnh báo`} warn={alerts.length > 0} />
      </View>
      {error ? <Text style={{ color: colors.red, fontSize: 12.5, marginBottom: 8 }}>{error}</Text> : null}

      {/* Biểu đồ sóng nhiệt độ / độ ẩm */}
      <ClimateCharts device={device} />

      {/* Nhật ký */}
      <Card square title={admin ? 'Nhật ký toàn hệ thống' : 'Nhật ký của bạn'} right={
        <RefreshButton onPress={load} loading={loading} label="Tải lại" />
      }>
        {!admin ? <Hint style={{ marginBottom: 10 }}>Chỉ hiện lượt quẹt thẻ của bạn và lệnh bạn đã gửi.</Hint> : null}
        <Segmented value={tab} onChange={setTab} options={tabs} />
        <View style={{ height: 10 }} />
        {tab === 'alerts' ? (
          <DayGroups key="alerts" items={alerts} emptyText="Không có cảnh báo nào — gara an toàn." alertOf={() => true} render={(e) => <EventRow key={'a' + e.id} e={e} big />} />
        ) : tab === 'events' ? (
          <DayGroups key="events" items={admin ? normal : data.events} emptyText="Chưa có sự kiện." alertOf={(e) => kindOf(e).alert} render={(e) => <EventRow key={'e' + e.id} e={e} />} />
        ) : (
          <DayGroups key="commands" items={data.commands} emptyText="Chưa có lệnh nào." alertOf={(c) => c.status !== 'sent'} render={(c) => <CommandRow key={'c' + c.id} c={c} />} />
        )}
      </Card>
    </View>
  );
}

// ---------- Biểu đồ sóng nhiệt độ / độ ẩm (2 cái cạnh nhau) ----------
function ClimateCharts({ device }) {
  const [hours, setHours] = useState(24);
  const [series, setSeries] = useState(null);
  useEffect(() => {
    let stop = false;
    device.api('/devices/esp32/telemetry/series?hours=' + hours).then((r) => {
      if (stop) return;
      const by = new Map(r.data.map((x) => [x.t, x]));
      const end = Math.floor(r.now / r.step) * r.step;
      const g = [];
      for (let t = end - r.step * 47; t <= end; t += r.step) g.push(by.get(t) || { t });
      setSeries(g);
    }).catch(() => setSeries([]));
    return () => { stop = true; };
  }, [device.api, hours]); // eslint-disable-line react-hooks/exhaustive-deps
  const p2 = (n) => String(n).padStart(2, '0');
  const label = (t) => { const d = new Date(t * 1000); return (hours > 24 ? `${p2(d.getDate())}/${p2(d.getMonth() + 1)} ` : '') + `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const pts = (k) => (series || []).map((x) => ({ t: x.t, v: x[k] ?? null }));
  const range = (k, f) => {
    const v = (series || []).map((x) => x[k]).filter((x) => x !== null && x !== undefined);
    return v.length ? `Thấp nhất ${f(Math.min(...v))} · cao nhất ${f(Math.max(...v))}` : 'Chưa có dữ liệu';
  };
  const table = (k, f) => ({ cols: ['Lúc', k === 'temp' ? 'Nhiệt độ' : 'Độ ẩm'], rows: (series || []).slice().reverse().filter((x) => x[k] !== null && x[k] !== undefined).map((x) => [label(x.t), f(x[k])]) });
  const fT = (v) => Number(v).toFixed(1) + '°C';
  const fH = (v) => Math.round(v) + '%';
  return (
    <View style={{ marginBottom: 16 }}>
      <View style={st.rangeRow}>
        <Text style={st.section}>Khí hậu trong gara</Text>
        <View style={st.seg}>
          {[[6, '6 giờ'], [24, '24 giờ'], [168, '7 ngày']].map(([h, t]) => (
            <Pressable key={h} onPress={() => setHours(h)} style={[st.segItem, hours === h && st.segOn]}>
              <Text style={[st.segText, hours === h && { color: '#FFFFFF' }]}>{t}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {!series ? <Hint>Đang tải biểu đồ...</Hint> : (
        <View style={st.grid}>
          <ChartCard style={st.cell} title="Nhiệt độ" sub={range('temp', fT)} table={table('temp', fT)} height={150}>
            <WaveChart data={pts('temp')} color={colors.orange} format={fT} timeLabel={label} height={150} />
          </ChartCard>
          <ChartCard style={st.cell} title="Độ ẩm" sub={range('hum', fH)} table={table('hum', fH)} height={150}>
            <WaveChart data={pts('hum')} color={colors.fn.door[0]} format={fH} timeLabel={label} height={150} min={0} max={100} />
          </ChartCard>
        </View>
      )}
    </View>
  );
}

// ---------- Dòng sự kiện: tiêu đề tiếng Việt + nội dung + giờ ----------
function EventRow({ e, big }) {
  const k = kindOf(e);
  const c = toneColor(k.tone);
  return (
    <View style={[st.row, big && { backgroundColor: k.tone === 'red' ? colors.redSoft : colors.orangeSoft, borderRadius: 12, paddingHorizontal: 10, marginBottom: 6, borderBottomWidth: 0 }]}>
      <View style={[st.bar, { backgroundColor: c }]} />
      <View style={{ flex: 1 }}>
        <View style={st.rowHead}>
          <Text style={[st.rowTitle, k.alert && { color: c }]}>{k.title}</Text>
          <Text style={st.time}>{timeOf(e.ts)}</Text>
        </View>
        <Text style={st.rowText}>{viMsg(e.msg)}</Text>
      </View>
    </View>
  );
}

// ---------- Dòng lệnh: "ai · làm gì" + kết quả (không hiện JSON) ----------
function CommandRow({ c }) {
  const ok = c.status === 'sent';
  return (
    <View style={st.row}>
      <View style={[st.bar, { backgroundColor: ok ? colors.green : colors.red }]} />
      <View style={{ flex: 1 }}>
        <View style={st.rowHead}>
          <Text style={st.rowTitle}>{describeCommand(c.payload)}</Text>
          <Text style={st.time}>{timeOf(c.ts)}</Text>
        </View>
        <Text style={st.rowText}>
          {c.username} · <Text style={{ color: ok ? colors.green : colors.red, fontWeight: '700' }}>{ok ? 'Đã gửi tới thiết bị' : 'Không thực hiện được' + (c.error ? ': ' + viError(c.error) : '')}</Text>
        </Text>
      </View>
    </View>
  );
}

const timeOf = (ts) => {
  const m = /(\d{2}):(\d{2}):(\d{2})/.exec(String(ts));
  return m ? `${m[1]}:${m[2]}` : String(ts);
};
const viError = (e) => (/offline/i.test(e) ? 'thiết bị đang mất kết nối' : e);

// Lệnh JSON -> câu tiếng Việt
function describeCommand(payload) {
  try {
    const p = JSON.parse(payload);
    const parts = [];
    if ('door' in p) parts.push(p.door === 'OPEN' ? 'Mở cửa gara' : 'Đóng cửa gara');
    if ('fan' in p) parts.push(p.fan ? 'Bật quạt' : 'Tắt quạt');
    else if ('mode' in p) parts.push(p.mode === 'AUTO' ? 'Quạt chạy tự động' : 'Quạt chỉnh tay');
    if ('ringMode' in p) parts.push({ AUTO: 'Đèn tự động', ON: 'Bật đèn', OFF: 'Tắt đèn' }[p.ringMode] || 'Đèn');
    if ('scheduleStart' in p) parts.push(`Hẹn giờ đèn ${p.scheduleStart}–${p.scheduleEnd}`);
    else if ('scheduleEnabled' in p) parts.push(p.scheduleEnabled ? 'Bật lịch đèn' : 'Tắt lịch đèn');
    const at = (v) => new Date(v * 1000).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
    if ('fanOffAt' in p) parts.push(p.fanOffAt ? 'Hẹn tắt quạt lúc ' + at(p.fanOffAt) : 'Huỷ hẹn tắt quạt');
    if ('lightOffAt' in p) parts.push(p.lightOffAt ? 'Hẹn tắt đèn lúc ' + at(p.lightOffAt) : 'Huỷ hẹn tắt đèn');
    if ('armed' in p) parts.push(p.armed ? 'Bật bảo vệ' : 'Tắt bảo vệ / tắt còi');
    if ('notice' in p) parts.push('Hiện thông báo trên màn hình cổng');
    if ('payQr' in p) parts.push('Hiện mã QR thanh toán ở cổng');
    return parts.join(' · ') || 'Lệnh điều khiển';
  } catch (_) {
    return 'Lệnh điều khiển';
  }
}

function Tile({ label, value, sub, warn }) {
  return (
    <View style={st.tile}>
      <Text style={st.tileLabel}>{label}</Text>
      <Text style={[st.tileValue, warn && { color: colors.red }]}>{value}</Text>
      <Text style={st.tileSub}>{sub}</Text>
    </View>
  );
}

const st = {
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  tile: { flexGrow: 1, flexBasis: '45%', minWidth: 140, backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.line, padding: 14 },
  tileLabel: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  tileValue: { color: colors.text, fontSize: 22, fontWeight: '900', marginTop: 4 },
  tileSub: { color: colors.faint, fontSize: 11.5, marginTop: 1 },
  rangeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 },
  section: { color: colors.text, fontSize: 16, fontWeight: '800' },
  seg: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 3, borderWidth: 1, borderColor: colors.line },
  segItem: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  segOn: { backgroundColor: colors.accent },
  segText: { color: colors.text, fontWeight: '700', fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cell: { flexGrow: 1, flexBasis: '45%', minWidth: 280 },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.line },
  bar: { width: 3, borderRadius: 2 },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowTitle: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '800' },
  time: { color: colors.faint, fontSize: 12, fontWeight: '700' },
  rowText: { color: colors.muted, fontSize: 13, marginTop: 2, lineHeight: 18 },
};
