// Tab "Lịch sử" (chỉ chế độ Qua Backend): thống kê 24h, biểu đồ, sự kiện, lệnh — đọc từ database backend
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Button, Card, DayGroups, Hint, isAdmin, Segmented, Tag, styles } from '../components/ui';
import MiniChart from '../components/MiniChart';
import { colors } from '../theme';

export default function HistoryScreen({ device }) {
  const [tab, setTab] = useState('events');
  const [data, setData] = useState({ stats: null, telemetry: [], events: [], commands: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (device.mode !== 'backend' || !device.configured) return;
    setLoading(true);
    setError('');
    try {
      const [st, tl, ev, cm] = await Promise.all([
        device.api('/devices/esp32/stats'),
        device.api('/devices/esp32/telemetry?limit=60'),
        device.api('/devices/esp32/events?limit=200'),
        device.api('/devices/esp32/commands?limit=120'),
      ]);
      setData({ stats: st.data, telemetry: tl.data.slice().reverse(), events: ev.data, commands: cm.data });
    } catch (e) {
      setError(e.message); // giữ dữ liệu cũ
    } finally {
      setLoading(false);
    }
  }, [device]);

  useEffect(() => {
    load();
  }, [device.mode, device.configured]); // eslint-disable-line react-hooks/exhaustive-deps

  if (device.mode !== 'backend') {
    return (
      <Card title="Lịch sử">
        <Hint>Chỉ có ở chế độ Cloud.</Hint>
      </Card>
    );
  }
  if (!device.configured) {
    return <Card title="Lịch sử"><Hint>Hãy đăng nhập.</Hint></Card>;
  }

  const s = data.stats;
  return (
    <View>
      <Card square title="24 giờ qua" right={loading ? <ActivityIndicator color={colors.cyan} /> : null}>
        {s && s.n ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
            <Stat label="TB nhiệt độ" value={`${s.avgTemp}°C`} />
            <Stat label="Thấp / cao" value={`${s.minTemp} / ${s.maxTemp}°C`} />
            <Stat label="TB độ ẩm" value={`${s.avgHum}%`} />
            <Stat label="Báo động" value={String(s.alarms)} color={s.alarms ? colors.red : colors.text} />
          </View>
        ) : (
          <Text style={styles.muted}>Chưa có dữ liệu.</Text>
        )}
        {error ? <Text style={{ color: colors.red, fontSize: 12, marginTop: 8 }}>{error}</Text> : null}
      </Card>

      <Card square title="Nhiệt độ">
        <MiniChart data={data.telemetry.map((r) => ({ t: r.temp, h: r.hum }))} />
      </Card>

      <Card square title={isAdmin(device) ? 'Nhật ký toàn hệ thống' : 'Nhật ký của bạn'}>
        {!isAdmin(device) ? <Hint style={{ marginBottom: 10 }}>Chỉ hiện lượt quẹt thẻ của bạn và lệnh bạn đã gửi.</Hint> : null}
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { label: isAdmin(device) ? 'Sự kiện' : 'Lượt ra vào', value: 'events' },
            { label: isAdmin(device) ? 'Lệnh điều khiển' : 'Thao tác của tôi', value: 'commands' },
          ]}
        />
        {tab === 'events'
          ? <DayGroups key="events" items={data.events} emptyText="Chưa có sự kiện."
              alertOf={(e) => e.type === 'BAO_DONG' || e.type === 'LOI' || e.type === 'CANH_BAO'} render={(e) => (
              <Line key={'e' + e.id} time={e.ts} tag={e.type} danger={e.type === 'BAO_DONG' || e.type === 'LOI' || e.type === 'CANH_BAO'} text={e.msg} />
            )} />
          : <DayGroups key="commands" items={data.commands} emptyText="Chưa có lệnh nào." alertOf={(c) => c.status !== 'sent'} render={(c) => (
              <Line key={'c' + c.id} time={c.ts} tag={c.status === 'sent' ? 'ĐÃ GỬI' : 'LỖI'} danger={c.status !== 'sent'}
                text={isAdmin(device) ? `${c.username}: ${c.payload}${c.error ? ' — ' + c.error : ''}` : `${c.username}: ${describeCommand(c.payload)}`} />
            )} />}
        <View style={{ height: 10 }} />
        <Button title="Tải lại" onPress={load} loading={loading} />
      </Card>
    </View>
  );
}

// Lệnh JSON -> câu dễ hiểu cho người dùng (admin vẫn xem JSON gốc)
function describeCommand(payload) {
  try {
    const p = JSON.parse(payload);
    const parts = [];
    if ('fan' in p) parts.push(p.fan ? 'bật quạt' : 'tắt quạt');
    if ('mode' in p) parts.push('quạt ' + p.mode);
    if ('ringMode' in p) parts.push('đèn ' + ({ AUTO: 'tự động', ON: 'bật', OFF: 'tắt' }[p.ringMode] || p.ringMode));
    if ('scheduleStart' in p) parts.push(`hẹn giờ đèn ${p.scheduleStart}–${p.scheduleEnd}`);
    else if ('scheduleEnabled' in p) parts.push(p.scheduleEnabled ? 'bật lịch đèn' : 'tắt lịch đèn');
    if ('door' in p) parts.push(p.door === 'OPEN' ? 'mở cửa' : 'đóng cửa');
    const at = (v) => new Date(v * 1000).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
    if ('fanOffAt' in p) parts.push(p.fanOffAt ? 'hẹn tắt quạt ' + at(p.fanOffAt) : 'huỷ hẹn tắt quạt');
    if ('lightOffAt' in p) parts.push(p.lightOffAt ? 'hẹn tắt đèn ' + at(p.lightOffAt) : 'huỷ hẹn tắt đèn');
    if ('armed' in p) parts.push(p.armed ? 'bật bảo vệ' : 'tắt bảo vệ');
    return parts.join(', ') || payload;
  } catch (_) {
    return payload;
  }
}

function Stat({ label, value, color = colors.text }) {
  return (
    <View style={{ minWidth: '40%' }}>
      <Text style={styles.sub}>{label}</Text>
      <Text style={{ color, fontSize: 18, fontWeight: '800', marginTop: 2 }}>{value}</Text>
    </View>
  );
}

function Line({ time, tag, text, danger }) {
  return (
    <View style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: colors.faint, fontSize: 11 }}>{time}</Text>
        <Tag text={tag} on={!danger} danger={danger} />
      </View>
      <Text style={{ color: colors.text, fontSize: 13, marginTop: 4 }}>{text}</Text>
    </View>
  );
}
