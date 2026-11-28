// =====================================================================
// DoorCard.js — Điều khiển cửa gara (servo SG90 trên ESP32).
//   Gửi lệnh {"door":"OPEN"} / {"door":"CLOSE"} lên topic cmd/control.
//   Trạng thái hiển thị theo bản tin THẬT từ ESP32 (OPEN/CLOSED/OPENING/CLOSING),
//   không đổi ngay khi bấm -> người dùng thấy đúng tình trạng cửa.
// =====================================================================
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Tag, styles } from './ui';
import { colors } from '../theme';

const LABEL = {
  OPEN: { text: 'ĐANG MỞ', icon: '🔓', color: colors.orange },
  CLOSED: { text: 'ĐÃ ĐÓNG', icon: '🔒', color: colors.green },
  OPENING: { text: 'ĐANG MỞ...', icon: '⏫', color: colors.orange },
  CLOSING: { text: 'ĐANG ĐÓNG...', icon: '⏬', color: colors.cyan },
};

export default function DoorCard({ device }) {
  const s = device.state;
  const [error, setError] = useState('');
  if (!s) return null;

  // Firmware cũ chưa có cửa -> báo cần nạp firmware mới
  if (!s.door) {
    return (
      <Card title="🚪 Cửa gara">
        <Text style={styles.muted}>ESP32 chưa gửi trạng thái cửa. Nạp firmware mới có điều khiển servo (GPIO 15).</Text>
      </Card>
    );
  }

  const info = LABEL[s.door];
  const moving = s.door === 'OPENING' || s.door === 'CLOSING';
  const isOpen = s.door === 'OPEN' || s.door === 'OPENING';
  const disabled = !device.deviceOnline || device.busy || moving;

  const send = async (door) => {
    setError('');
    try {
      await device.control({ door }, door === 'OPEN' ? 'Mở cửa gara' : 'Đóng cửa gara', 'CUA');
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <Card title="🚪 Cửa gara" right={<Tag text={info.text} on={s.door === 'CLOSED'} danger={false} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 12 }}>
        <View style={{ width: 64, height: 64, borderRadius: 16, backgroundColor: '#172b3b', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 30 }}>{info.icon}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: info.color, fontSize: 22, fontWeight: '800' }}>{info.text}</Text>
          <Text style={styles.sub}>
            {isOpen && s.doorAutoCloseSec ? `Tự đóng sau ${s.doorAutoCloseSec} giây · ` : ''}Quẹt thẻ hợp lệ để mở/đóng
          </Text>
        </View>
      </View>
      {error ? <Text style={{ color: colors.red, marginBottom: 10 }}>⚠ {error}</Text> : null}
      <Button
        title={isOpen ? 'Đóng cửa' : 'Mở cửa'}
        variant={isOpen ? 'normal' : 'primary'}
        disabled={disabled}
        loading={device.busy}
        onPress={() => send(isOpen ? 'CLOSE' : 'OPEN')}
      />
      {!device.deviceOnline ? <Text style={styles.sub}>ESP32 offline — không thể điều khiển cửa.</Text> : null}
    </Card>
  );
}
