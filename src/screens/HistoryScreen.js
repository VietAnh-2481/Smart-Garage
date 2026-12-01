// Tab "Lịch sử" (chỉ chế độ Qua Backend)
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import {
  faClockRotateLeft,
  faChartColumn,
  faTemperatureHalf,
  faBolt,
  faListUl,
  faRotateRight,
  faServer,
} from '@fortawesome/free-solid-svg-icons';
import { Button, Card, EmptyState, Segmented, Tag, useStyles } from '../components/ui';
import MiniChart from '../components/MiniChart';
import { radius, useTheme } from '../theme';

export default function HistoryScreen({ device }) {
  const { colors } = useTheme();
  const styles = useStyles();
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
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [device]);

  useEffect(() => {
    load();
  }, [device.mode, device.configured]); // eslint-disable-line react-hooks/exhaustive-deps

  if (device.mode !== 'backend') {
    return (
      <EmptyState
        icon={faServer}
        title="Cần chế độ Backend"
        message='Lịch sử được lưu trong database backend. Chuyển sang "Qua Backend" ở tab Cài đặt để xem.'
      />
    );
  }
  if (!device.configured) {
    return <EmptyState icon={faClockRotateLeft} title="Chưa đăng nhập" message="Đăng nhập backend ở tab Cài đặt." />;
  }

  const s = data.stats;
  return (
    <View>
      <Card
        title="Thống kê 24 giờ"
        icon={faChartColumn}
        accent={colors.cyan}
        right={loading ? <ActivityIndicator color={colors.cyan} /> : null}
      >
        {s && s.n ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Stat label="TB nhiệt độ" value={`${s.avgTemp}°C`} color={colors.orange} />
            <Stat label="Thấp / cao" value={`${s.minTemp} / ${s.maxTemp}°C`} color={colors.text} />
            <Stat label="TB độ ẩm" value={`${s.avgHum}%`} color={colors.cyan} />
            <Stat label="Báo động" value={String(s.alarms)} color={s.alarms ? colors.red : colors.green} />
          </View>
        ) : (
          <Text style={styles.muted}>Chưa có dữ liệu.</Text>
        )}
        {error ? <Text style={{ color: colors.red, fontSize: 12, marginTop: 10 }}>{error}</Text> : null}
      </Card>

      <Card title="Nhiệt độ (database)" icon={faTemperatureHalf} accent={colors.orange}>
        <Text style={[styles.sub, { marginBottom: 10 }]}>~10 giây/điểm</Text>
        <MiniChart data={data.telemetry.map((r) => ({ t: r.temp, h: r.hum }))} />
      </Card>

      <Card title="Nhật ký" icon={faListUl} accent={colors.purple}>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { label: 'Sự kiện', value: 'events', icon: faBolt },
            { label: 'Lệnh', value: 'commands', icon: faListUl },
          ]}
        />
        {tab === 'events'
          ? data.events.map((e) => (
              <Line key={'e' + e.id} time={e.ts} tag={e.type} danger={e.type === 'BAO_DONG' || e.type === 'LOI'} text={e.msg} />
            ))
          : data.commands.map((c) => (
              <Line
                key={'c' + c.id}
                time={c.ts}
                tag={c.status}
                danger={c.status !== 'sent'}
                text={`${c.username}: ${c.payload}${c.error ? ' — ' + c.error : ''}`}
              />
            ))}
        {(tab === 'events' ? data.events : data.commands).length === 0 ? (
          <Text style={[styles.muted, { marginTop: 4 }]}>Chưa có bản ghi.</Text>
        ) : null}
        <View style={{ height: 10 }} />
        <Button title="Tải lại" icon={faRotateRight} onPress={load} loading={loading} />
      </Card>
    </View>
  );
}

function Stat({ label, value, color }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View
      style={{
        minWidth: '45%',
        flexGrow: 1,
        backgroundColor: colors.cardDark,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.lineSoft,
        padding: 12,
      }}
    >
      <Text style={styles.sub}>{label}</Text>
      <Text style={{ color: color || colors.text, fontSize: 18, fontWeight: '800', marginTop: 4 }}>{value}</Text>
    </View>
  );
}

function Line({ time, tag, text, danger }) {
  const { colors } = useTheme();
  return (
    <View style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.lineSoft }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Text style={{ color: colors.mutedSoft, fontSize: 11 }}>{time}</Text>
        <Tag text={tag} on={!danger} danger={danger} />
      </View>
      <Text style={{ color: colors.text, fontSize: 13, marginTop: 6, lineHeight: 18 }}>{text}</Text>
    </View>
  );
}
