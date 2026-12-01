// Tab "Quạt": AUTO/MANUAL và bật/tắt quạt
import React from 'react';
import { Alert, Text, View } from 'react-native';
import {
  faFan,
  faGear,
  faHandPointer,
  faTemperatureHigh,
  faTemperatureLow,
  faTriangleExclamation,
  faPowerOff,
} from '@fortawesome/free-solid-svg-icons';
import { AlertBanner, Button, Card, EmptyState, Row, Segmented, Toggle, useStyles } from '../components/ui';
import { useTheme } from '../theme';

export default function ControlScreen({ device }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const s = device.state;
  const disabled = !s || !device.deviceOnline || device.busy;

  const send = async (body, label) => {
    try {
      await device.control(body, label, 'QUAT');
    } catch (e) {
      Alert.alert('Không gửi được lệnh', e.message);
    }
  };

  const toggleFan = (on) => {
    if (s.mode !== 'MANUAL') {
      Alert.alert('Đang ở chế độ AUTO', 'Chuyển sang MANUAL trước khi bật/tắt quạt bằng tay.');
      return;
    }
    send({ fan: on }, on ? 'Bật quạt thủ công' : 'Tắt quạt thủ công');
  };

  if (!s) {
    return <EmptyState icon={faFan} title="Chưa có dữ liệu" message="Hãy kết nối ESP32 ở tab Cài đặt." />;
  }

  return (
    <View>
      <Card title="Chế độ quạt" icon={faGear} accent={colors.cyan}>
        <Segmented
          disabled={disabled}
          value={s.mode}
          onChange={(m) => send({ mode: m }, 'Chuyển quạt sang ' + m)}
          options={[
            { label: 'AUTO', value: 'AUTO', icon: faGear },
            { label: 'MANUAL', value: 'MANUAL', icon: faHandPointer },
          ]}
        />
        <Text style={styles.muted}>
          {s.mode === 'AUTO'
            ? `AUTO: quạt tự bật khi ≥ ${s.onTemp}°C và tự tắt khi ≤ ${s.offTemp}°C.`
            : 'MANUAL: bạn điều khiển quạt trực tiếp bằng công tắc bên dưới.'}
        </Text>
      </Card>

      <Card title="Quạt (relay GPIO 26)" icon={faFan} accent={s.fan ? colors.green : colors.muted}>
        <Row
          label={s.fan ? 'Quạt đang chạy' : 'Quạt đang tắt'}
          sub={s.mode === 'AUTO' ? 'Điều khiển theo nhiệt độ' : 'Điều khiển thủ công'}
          icon={faFan}
          iconColor={s.fan ? colors.green : colors.muted}
          right={<Toggle value={s.fan} disabled={disabled || s.mode !== 'MANUAL'} onValueChange={toggleFan} />}
        />
        <View style={{ height: 12 }} />
        <Button
          title={s.fan ? 'Tắt quạt thủ công' : 'Bật quạt thủ công'}
          icon={faPowerOff}
          disabled={disabled || s.mode !== 'MANUAL'}
          loading={device.busy}
          onPress={() => toggleFan(!s.fan)}
        />
        {s.sensorError ? (
          <AlertBanner
            icon={faTriangleExclamation}
            title="Cảm biến DHT11 lỗi"
            message="Firmware tự tắt quạt để an toàn."
            tone="warning"
          />
        ) : null}
      </Card>

      <Card title="Ngưỡng nhiệt độ" icon={faTemperatureHigh} accent={colors.orange}>
        <Row
          label="Bật quạt khi"
          icon={faTemperatureHigh}
          iconColor={colors.orange}
          right={<Text style={{ color: colors.orange, fontWeight: '800', fontSize: 15 }}>≥ {s.onTemp}°C</Text>}
        />
        <Row
          label="Tắt quạt khi"
          icon={faTemperatureLow}
          iconColor={colors.cyan}
          right={<Text style={{ color: colors.cyan, fontWeight: '800', fontSize: 15 }}>≤ {s.offTemp}°C</Text>}
        />
        <Text style={[styles.muted, { marginTop: 10 }]}>
          Ngưỡng được đặt cứng trong firmware (NHiet_DO_BAT / NHiet_DO_TAT).
        </Text>
      </Card>
    </View>
  );
}
