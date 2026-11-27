// Tab "An ninh": bảo vệ, PIR, còi, thẻ NFC
import React from 'react';
import { Alert, Text, View } from 'react-native';
import { Button, Card, Row, Tag, styles } from '../components/ui';
import { colors } from '../theme';

export default function SecurityScreen({ device }) {
  const s = device.state;
  const disabled = !s || !device.deviceOnline || device.busy;

  const send = async (armed) => {
    try {
      await device.security(armed);
    } catch (e) {
      Alert.alert('Lỗi an ninh', e.message);
    }
  };

  if (!s) return <Card title="Chưa có dữ liệu"><Text style={styles.muted}>Hãy kết nối ESP32 ở tab Cài đặt.</Text></Card>;

  return (
    <View>
      {s.alarm ? (
        <View style={{ backgroundColor: '#421d2a', borderColor: '#743447', borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 14 }}>
          <Text style={{ color: '#ffabb6', fontSize: 20, fontWeight: '900' }}>🚨 BÁO ĐỘNG!</Text>
          <Text style={{ color: '#ffd5db', marginTop: 4 }}>PIR phát hiện chuyển động khi đang bật bảo vệ.</Text>
        </View>
      ) : null}

      <Card title="🔐 Chế độ bảo vệ" right={<Tag text={s.alarm ? 'BÁO ĐỘNG' : s.armed ? 'ĐÃ BẬT' : 'CHƯA BẬT'} on={s.armed} danger={s.alarm} />}>
        <Text style={[styles.muted, { marginBottom: 12 }]}>
          Quét thẻ RC522 hợp lệ hoặc dùng nút bên dưới. Sau khi bật, ESP32 chờ 10 giây rồi mới bắt đầu giám sát PIR.
        </Text>
        <Button title={s.armed ? 'Bảo vệ đang bật' : 'Bật bảo vệ'} variant="primary" disabled={disabled || s.armed} loading={device.busy} onPress={() => send(true)} />
        <Button title="Tắt còi / tắt bảo vệ" variant="danger" disabled={disabled || (!s.armed && !s.alarm)} onPress={() => send(false)} />
      </Card>

      <Card title="Trạng thái cảm biến">
        <Row label="Cảm biến PIR" sub="OUT · GPIO 32" right={<Tag text={s.motion ? 'PHÁT HIỆN!' : 'BÌNH THƯỜNG'} on={s.motion} danger={s.motion && s.armed} />} />
        <Row label="Còi báo động" sub="GPIO 14 · tối đa 30 giây/lần" right={<Tag text={s.alarm ? 'ĐANG KÊU' : 'TẮT'} on={s.alarm} danger={s.alarm} />} />
        <Row label="Đầu đọc RC522" sub="SPI · SS GPIO 5" right={<Tag text="SẴN SÀNG" />} />
      </Card>

      <Card title="💳 Thẻ NFC gần nhất">
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{s.cardMessage || 'Chưa quét thẻ'}</Text>
      </Card>
    </View>
  );
}
