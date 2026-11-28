// Tab "Lịch sử" (chỉ chế độ Qua Backend): thống kê 24h, biểu đồ, sự kiện, lệnh — đọc từ database backend
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Button, Card, Segmented, Tag, styles } from '../components/ui';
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
        device.api('/devices/esp32/events?limit=50'),
        device.api('/devices/esp32/commands?limit=30'),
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
        <Text style={styles.muted}>Lịch sử được lưu trong database của backend. Chuyển sang chế độ "Qua Backend" ở tab ⚙️ Cài đặt để xem.</Text>
      </Card>
    );
  }
  if (!device.configured) {
    return <Card title="Lịch sử"><Text style={styles.muted}>Đăng nhập backend ở tab ⚙️ Cài đặt.</Text></Card>;
  }

  const s = data.stats;
  return (
    <View>
      <Card title="Thống kê 24 giờ" right={loading ? <ActivityIndicator color={colors.cyan} /> : null}>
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

      <Card title="Nhiệt độ (database, ~10 giây/điểm)">
        <MiniChart data={data.telemetry.map((r) => ({ t: r.temp, h: r.hum }))} />
      </Card>

      <Card title="Nhật ký">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { label: 'Sự kiện', value: 'events' },
            { label: 'Lệnh', value: 'commands' },
          ]}
        />
        {tab === 'events'
          ? data.events.map((e) => (
              <Line key={'e' + e.id} time={e.ts} tag={e.type} danger={e.type === 'BAO_DONG' || e.type === 'LOI' || e.type === 'CANH_BAO'} text={e.msg} />
            ))
          : data.commands.map((c) => (
              <Line key={'c' + c.id} time={c.ts} tag={c.status} danger={c.status !== 'sent'} text={`${c.username}: ${c.payload}${c.error ? ' — ' + c.error : ''}`} />
            ))}
        <View style={{ height: 10 }} />
        <Button title="Tải lại" onPress={load} loading={loading} />
      </Card>
    </View>
  );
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
    <View style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#202d45' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: '#70809c', fontSize: 11 }}>{time}</Text>
        <Tag text={tag} on={!danger} danger={danger} />
      </View>
      <Text style={{ color: colors.text, fontSize: 13, marginTop: 4 }}>{text}</Text>
    </View>
  );
}
