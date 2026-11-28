// Tab "Tổng quan": cửa gara, số liệu chính, biểu đồ nhiệt độ
import React from 'react';
import { Text, View } from 'react-native';
import { Card, Hint, isAdmin, Metric, Row, Tag, styles } from '../components/ui';
import MiniChart from '../components/MiniChart';
import DoorCard from '../components/DoorCard';
import { colors } from '../theme';

export default function OverviewScreen({ device }) {
  const s = device.state;
  if (!s) {
    return (
      <Card title="Chưa có dữ liệu">
        <Hint>
          {!device.configured
            ? 'Vào ⚙️ Cài đặt để kết nối.'
            : device.brokerOnline
            ? 'Đang chờ thiết bị gửi dữ liệu...'
            : 'Đang kết nối...'}
        </Hint>
      </Card>
    );
  }

  const tempText = s.temp === null ? '--' : Number(s.temp).toFixed(1);
  const humText = s.hum === null ? '--' : Math.round(s.hum);
  let tempSub = 'DHT11';
  if (s.sensorError) tempSub = 'LỖI CẢM BIẾN';
  else if (s.temp >= s.onTemp) tempSub = 'Nhiệt độ cao';
  else if (s.temp <= s.offTemp) tempSub = 'Trong ngưỡng';

  return (
    <View>
      {device.user?.role === 'admin' && device.pendingCount > 0 ? (
        <Card title={`📥 ${device.pendingCount} yêu cầu đăng ký chờ duyệt`}>
          <Hint>Xem ở ⚙️ Cài đặt.</Hint>
        </Card>
      ) : null}
      <DoorCard device={device} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <Metric label="NHIỆT ĐỘ" value={tempText} unit="°C" sub={tempSub} color={s.sensorError ? colors.red : colors.orange} />
        <Metric label="ĐỘ ẨM" value={humText} unit="%" sub="Không khí" color={colors.cyan} />
        <Metric label="QUẠT" value={s.fan ? 'BẬT' : 'TẮT'} sub={'Chế độ ' + s.mode} color={s.fan ? colors.green : colors.muted} />
        <Metric
          label="AN NINH"
          value={s.alarm ? 'BÁO ĐỘNG' : s.armed ? 'BẬT' : 'TẮT'}
          sub={s.motion ? 'Có chuyển động' : 'Không chuyển động'}
          color={s.alarm ? colors.red : s.armed ? colors.green : colors.muted}
        />
      </View>

      {isAdmin(device) ? (
      <Card title="🔌 Kết nối" collapsible defaultOpen={false}>
        {device.mode === 'backend' ? (
          <Row label="Máy chủ (Vercel)" sub={device.endpointLabel} right={<Tag text={device.apiOnline ? 'ĐÃ KẾT NỐI' : 'MẤT KẾT NỐI'} on={device.apiOnline} danger={!device.apiOnline} />} />
        ) : null}
        <Row label="MQTT Broker" sub={device.mode === 'mqtt' ? device.endpointLabel : 'Realtime từ EMQX Cloud (wss)'} right={<Tag text={device.brokerOnline ? 'ĐÃ KẾT NỐI' : 'MẤT KẾT NỐI'} on={device.brokerOnline} danger={!device.brokerOnline} />} />
        <Row label="ESP32" sub={'IP ' + (s.ip || '--')} right={<Tag text={device.deviceOnline ? 'ONLINE' : 'OFFLINE'} on={device.deviceOnline} danger={!device.deviceOnline} />} />
        {device.lastUpdate ? <Text style={styles.sub}>Bản tin gần nhất: {new Date(device.lastUpdate).toLocaleTimeString('vi-VN')}</Text> : null}
      </Card>
      ) : null}

      <Card title="🌡 Nhiệt độ gần đây" right={<Tag text="TRỰC TIẾP" />}>
        <MiniChart data={device.history} />
      </Card>

      {isAdmin(device) ? (
      <Card title="🧩 Thiết bị & chân GPIO" collapsible defaultOpen={false}>
        <Row label="Cảm biến DHT11" sub="GPIO 4" right={<Tag text={s.sensorError ? 'LỖI' : 'ONLINE'} on={!s.sensorError} danger={s.sensorError} />} />
        <Row label="Relay quạt" sub="GPIO 26" right={<Tag text={s.fan ? 'ON' : 'OFF'} on={s.fan} />} />
        <Row label="Vòng LED 12 bóng" sub={'GPIO 13 · ' + s.ringMode} right={<Tag text={s.ringOn ? 'SÁNG' : 'TẮT'} on={s.ringOn} />} />
        <Row label="Cảm biến ánh sáng" sub={'DO GPIO 34 = ' + s.lightRaw} right={<Tag text={s.dark ? 'TRỜI TỐI' : 'ĐỦ SÁNG'} on={s.dark} />} />
        <Row label="Cảm biến PIR" sub="GPIO 32" right={<Tag text={s.motion ? 'CHUYỂN ĐỘNG' : 'BÌNH THƯỜNG'} on={s.motion} />} />
        <Row label="Còi báo động" sub="GPIO 14" right={<Tag text={s.alarm ? 'ĐANG KÊU' : 'TẮT'} on={s.alarm} danger={s.alarm} />} />
        <Row label="Servo cửa gara" sub={'GPIO 15 · góc ' + (s.doorAngle ?? '--') + '°'} right={<Tag text={s.door || '--'} on={s.door === 'CLOSED'} />} />
      </Card>
      ) : null}
    </View>
  );
}
