// Tab "Quạt": AUTO/MANUAL và bật/tắt quạt
import React from 'react';
import { Alert, Text, View } from 'react-native';
import { Button, Card, Hint, isAdmin, Row, Segmented, Toggle, styles } from '../components/ui';
import { colors } from '../theme';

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

  const toggleFan = (on) => {
    if (s.mode !== 'MANUAL') {
      Alert.alert('Đang ở chế độ AUTO', 'Chuyển sang MANUAL trước khi bật/tắt quạt bằng tay.');
      return;
    }
    send({ fan: on }, on ? 'Bật quạt thủ công' : 'Tắt quạt thủ công');
  };

  if (!s) return <Card title="Chưa có dữ liệu"><Hint>Đang chờ thiết bị...</Hint></Card>;

  return (
    <View>
      <Card title="Chế độ quạt">
        <Segmented
          disabled={disabled}
          value={s.mode}
          onChange={(m) => send({ mode: m }, 'Chuyển quạt sang ' + m)}
          options={[
            { label: '⚙ AUTO', value: 'AUTO' },
            { label: '☝ MANUAL', value: 'MANUAL' },
          ]}
        />
        <Hint>{s.mode === 'AUTO' ? `Tự bật ≥ ${s.onTemp}°C, tự tắt ≤ ${s.offTemp}°C.` : 'Bật/tắt bằng công tắc bên dưới.'}</Hint>
      </Card>

      <Card title="🌀 Quạt">
        <Row
          label={s.fan ? 'Đang chạy' : 'Đang tắt'}
          sub={s.mode === 'AUTO' ? 'Tự động theo nhiệt độ' : 'Thủ công'}
          right={<Toggle value={s.fan} disabled={disabled || s.mode !== 'MANUAL'} onValueChange={toggleFan} />}
        />
        {s.sensorError ? (
          <Text style={{ color: colors.red, fontSize: 13 }}>
            ⚠ Cảm biến nhiệt độ lỗi — quạt tự tắt để an toàn.
          </Text>
        ) : null}
      </Card>

      {isAdmin(device) ? (
      <Card title="🎚 Ngưỡng nhiệt độ" collapsible defaultOpen={false}>
        <Row label="Bật quạt khi" right={<Text style={{ color: colors.orange, fontWeight: '800' }}>≥ {s.onTemp}°C</Text>} />
        <Row label="Tắt quạt khi" right={<Text style={{ color: colors.cyan, fontWeight: '800' }}>≤ {s.offTemp}°C</Text>} />
        <Hint style={{ marginTop: 8 }}>Đặt trong firmware: NHiet_DO_BAT / NHiet_DO_TAT · relay GPIO 26.</Hint>
      </Card>
      ) : null}
    </View>
  );
}
