// Tab "Quạt": AUTO/MANUAL và bật/tắt quạt
import React from 'react';
import { Alert, Text, View } from 'react-native';
import { Button, Card, Hint, isAdmin, Row, Segmented, Toggle, styles } from '../components/ui';
import { ControlRequestsCard } from '../components/ControlRequests';
import { colors } from '../theme';
import OffTimerCard from '../components/OffTimerCard';

export default function ControlScreen({ device }) {
  const s = device.state;
  const disabled = !s || !device.deviceOnline || device.busy;

  const send = async (body, label) => {
    try {
      await device.control(body, label, 'QUAT');
    } catch (e) {
      Alert.alert('Không gửi được lệnh', e.message);
    }
  };

  // Bật/tắt tay luôn được phép: nếu đang AUTO, gửi kèm mode MANUAL (ESP32 chuyển sang thủ công)
  const toggleFan = (on) => {
    const body = s.mode === 'MANUAL' ? { fan: on } : { mode: 'MANUAL', fan: on };
    send(body, on ? 'Bật quạt thủ công' : 'Tắt quạt thủ công');
  };

  if (!s) return <Card title="Chưa có dữ liệu"><Hint>Đang chờ thiết bị...</Hint></Card>;

  return (
    <View>
      {device.mode === 'backend' && device.api ? <ControlRequestsCard device={device} compact /> : null}
      <Card title="Chế độ quạt">
        <Segmented
          disabled={disabled}
          value={s.mode}
          onChange={(m) => send({ mode: m }, 'Chuyển quạt sang ' + m)}
          options={[
            { label: 'Tự động', value: 'AUTO' },
            { label: 'Thủ công', value: 'MANUAL' },
          ]}
        />
        <Hint>{s.mode === 'AUTO' ? `Tự bật ≥ ${s.onTemp}°C, tự tắt ≤ ${s.offTemp}°C. Bật/tắt tay sẽ chuyển sang thủ công.` : 'Bật/tắt bằng công tắc bên dưới.'}</Hint>
      </Card>

      <Card title="Quạt">
        <Row
          label={s.fan ? 'Đang chạy' : 'Đang tắt'}
          sub={s.mode === 'AUTO' ? 'Tự động theo nhiệt độ' : 'Thủ công'}
          right={<Toggle value={s.fan} disabled={disabled} onValueChange={toggleFan} />}
        />
        {s.sensorError ? (
          <Text style={{ color: colors.red, fontSize: 13 }}>
            Cảm biến nhiệt độ lỗi — quạt tự tắt để an toàn.
          </Text>
        ) : null}
      </Card>

      <OffTimerCard device={device} field="fanOffAt" name="Quạt" disabled={disabled} />

      {isAdmin(device) ? (
      <Card title="Ngưỡng nhiệt độ" collapsible defaultOpen={false}>
        <Row label="Bật quạt khi" right={<Text style={{ color: colors.orange, fontWeight: '800' }}>≥ {s.onTemp}°C</Text>} />
        <Row label="Tắt quạt khi" right={<Text style={{ color: colors.cyan, fontWeight: '800' }}>≤ {s.offTemp}°C</Text>} />
        <Hint style={{ marginTop: 8 }}>Đặt trong firmware: NHiet_DO_BAT / NHiet_DO_TAT · relay GPIO 26.</Hint>
      </Card>
      ) : null}
    </View>
  );
}
