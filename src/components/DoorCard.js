// =====================================================================
// DoorCard.js — Điều khiển cửa gara (servo SG90 trên ESP32).
//   Gửi lệnh {"door":"OPEN"} / {"door":"CLOSE"} lên topic cmd/control.
//   Trạng thái hiển thị theo bản tin THẬT từ ESP32 (OPEN/CLOSED/OPENING/CLOSING),
//   không đổi ngay khi bấm -> người dùng thấy đúng tình trạng cửa.
// =====================================================================
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Hint, Tag, styles } from './ui';
import { colors } from '../theme';

const LABEL = {
  OPEN: { text: 'ĐANG MỞ', color: colors.orange },
  CLOSED: { text: 'ĐÃ ĐÓNG', color: colors.green },
  OPENING: { text: 'ĐANG MỞ...', color: colors.orange },
  CLOSING: { text: 'ĐANG ĐÓNG...', color: colors.accent },
};

export default function DoorCard({ device }) {
  const s = device.state;
  const [error, setError] = useState('');
  if (!s) return null;

  // Firmware cũ chưa có cửa -> báo cần nạp firmware mới
  if (!s.door) {
    return (
      <Card title="Cửa gara">
        <Hint>Thiết bị chưa hỗ trợ cửa.</Hint>
      </Card>
    );
  }

  const info = LABEL[s.door];
  const moving = s.door === 'OPENING' || s.door === 'CLOSING';
  const isOpen = s.door === 'OPEN' || s.door === 'OPENING';
  const blocked = s.gate === true && isOpen;   // có xe/vật ở khe cửa -> không cho đóng
  const disabled = !device.deviceOnline || device.busy || moving || blocked;

  const send = async (door) => {
    setError('');
    try {
      await device.control({ door }, door === 'OPEN' ? 'Mở cửa gara' : 'Đóng cửa gara', 'CUA');
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <Card title="Cửa gara" right={<Tag text={info.text} on={s.door === 'CLOSED'} danger={false} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 12 }}>
        <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: info.color }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: 22, fontWeight: '700', letterSpacing: -0.4 }}>{info.text.charAt(0) + info.text.slice(1).toLowerCase()}</Text>
          <Hint>{isOpen ? (s.gate !== null ? 'Tự đóng khi xe đã qua cửa' : `Tự đóng sau ${s.doorAutoCloseSec} giây`) : 'Bấm nút hoặc quẹt thẻ'}</Hint>
        </View>
      </View>
      {s.gate ? <Text style={{ color: colors.orange, marginBottom: 10, fontWeight: '700' }}>Có xe đang qua cửa — cửa sẽ không đóng</Text> : null}
      {error ? <Text style={{ color: colors.red, marginBottom: 10 }}>⚠ {error}</Text> : null}
      <Button
        title={isOpen ? 'Đóng cửa' : 'Mở cửa'}
        variant={isOpen ? 'normal' : 'primary'}
        disabled={disabled}
        loading={device.busy}
        onPress={() => send(isOpen ? 'CLOSE' : 'OPEN')}
      />
      {!device.deviceOnline ? <Hint>Thiết bị đang offline.</Hint> : null}
    </Card>
  );
}
