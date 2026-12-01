// Tab "Tổng quan": số liệu chính + biểu đồ nhiệt độ
import React from 'react';
import { Text, View } from 'react-native';
import {
  faTemperatureHalf,
  faDroplet,
  faFan,
  faShieldHalved,
  faPlug,
  faMicrochip,
  faServer,
  faChartArea,
  faCircleNodes,
  faLightbulb,
  faSun,
  faPersonWalking,
  faBell,
  faWifi,
} from '@fortawesome/free-solid-svg-icons';
import { Card, EmptyState, Metric, Row, Tag, useStyles } from '../components/ui';
import MiniChart from '../components/MiniChart';
import { useTheme } from '../theme';

export default function OverviewScreen({ device }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const s = device.state;
  if (!s) {
    return (
      <EmptyState
        icon={faWifi}
        title="Chưa có dữ liệu"
        message={
          !device.configured
            ? 'Vào tab Cài đặt để chọn chế độ kết nối và đăng nhập.'
            : device.brokerOnline
            ? 'Đã kết nối, đang chờ ESP32 gửi trạng thái...'
            : 'Đang kết nối ' + device.endpointLabel + '... ' + (device.conn.detail || '')
        }
      />
    );
  }

  const tempText = s.temp === null ? '--' : Number(s.temp).toFixed(1);
  const humText = s.hum === null ? '--' : Math.round(s.hum);
  let tempSub = 'DHT11';
  if (s.sensorError) tempSub = 'Lỗi cảm biến';
  else if (s.temp >= s.onTemp) tempSub = 'Nhiệt độ cao';
  else if (s.temp <= s.offTemp) tempSub = 'Trong ngưỡng';

  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <Metric
          label="NHIỆT ĐỘ"
          value={tempText}
          unit="°C"
          sub={tempSub}
          color={s.sensorError ? colors.red : colors.orange}
          icon={faTemperatureHalf}
        />
        <Metric label="ĐỘ ẨM" value={humText} unit="%" sub="Không khí" color={colors.cyan} icon={faDroplet} />
        <Metric
          label="QUẠT"
          value={s.fan ? 'BẬT' : 'TẮT'}
          sub={'Chế độ ' + s.mode}
          color={s.fan ? colors.green : colors.muted}
          icon={faFan}
        />
        <Metric
          label="AN NINH"
          value={s.alarm ? 'BÁO ĐỘNG' : s.armed ? 'BẬT' : 'TẮT'}
          sub={s.motion ? 'Có chuyển động' : 'Không chuyển động'}
          color={s.alarm ? colors.red : s.armed ? colors.green : colors.muted}
          icon={faShieldHalved}
        />
      </View>

      <Card title="Kết nối" icon={faPlug} accent={colors.cyan}>
        {device.mode === 'backend' ? (
          <Row
            label="Backend"
            sub={device.endpointLabel}
            icon={faServer}
            iconColor={colors.purple}
            right={<Tag text={device.wsOnline ? 'ĐÃ KẾT NỐI' : 'MẤT KẾT NỐI'} on={device.wsOnline} danger={!device.wsOnline} />}
          />
        ) : null}
        <Row
          label="MQTT Broker"
          sub={device.mode === 'mqtt' ? device.endpointLabel : 'Backend ⇄ Mosquitto'}
          icon={faCircleNodes}
          iconColor={colors.cyan}
          right={<Tag text={device.brokerOnline ? 'ĐÃ KẾT NỐI' : 'MẤT KẾT NỐI'} on={device.brokerOnline} danger={!device.brokerOnline} />}
        />
        <Row
          label="ESP32"
          sub={'IP ' + (s.ip || '--')}
          icon={faMicrochip}
          iconColor={colors.green}
          right={<Tag text={device.deviceOnline ? 'ONLINE' : 'OFFLINE'} on={device.deviceOnline} danger={!device.deviceOnline} />}
        />
        {device.lastUpdate ? (
          <Text style={[styles.sub, { marginTop: 10 }]}>
            Bản tin gần nhất: {new Date(device.lastUpdate).toLocaleTimeString('vi-VN')}
          </Text>
        ) : null}
      </Card>

      <Card
        title="Lịch sử nhiệt độ"
        icon={faChartArea}
        accent={colors.orange}
        right={<Text style={styles.sub}>{device.history.length} điểm · 2s</Text>}
      >
        <MiniChart data={device.history} />
      </Card>

      <Card title="Thiết bị trong hệ thống" icon={faMicrochip} accent={colors.green}>
        <Row
          label="Cảm biến DHT11"
          sub="GPIO 4"
          icon={faTemperatureHalf}
          iconColor={colors.orange}
          right={<Tag text={s.sensorError ? 'LỖI' : 'ONLINE'} on={!s.sensorError} danger={s.sensorError} />}
        />
        <Row
          label="Relay quạt"
          sub="GPIO 26"
          icon={faFan}
          iconColor={colors.cyan}
          right={<Tag text={s.fan ? 'ON' : 'OFF'} on={s.fan} />}
        />
        <Row
          label="Vòng LED 12 bóng"
          sub={'GPIO 13 · ' + s.ringMode}
          icon={faLightbulb}
          iconColor={colors.orange}
          right={<Tag text={s.ringOn ? 'SÁNG' : 'TẮT'} on={s.ringOn} />}
        />
        <Row
          label="Cảm biến ánh sáng"
          sub={'DO GPIO 34 = ' + s.lightRaw}
          icon={faSun}
          iconColor={colors.orange}
          right={<Tag text={s.dark ? 'TRỜI TỐI' : 'ĐỦ SÁNG'} on={s.dark} />}
        />
        <Row
          label="Cảm biến PIR"
          sub="GPIO 32"
          icon={faPersonWalking}
          iconColor={colors.purple}
          right={<Tag text={s.motion ? 'CHUYỂN ĐỘNG' : 'BÌNH THƯỜNG'} on={s.motion} />}
        />
        <Row
          label="Còi báo động"
          sub="GPIO 14"
          icon={faBell}
          iconColor={colors.red}
          right={<Tag text={s.alarm ? 'ĐANG KÊU' : 'TẮT'} on={s.alarm} danger={s.alarm} />}
        />
      </Card>
    </View>
  );
}
