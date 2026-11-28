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
          <Text style={{ color: '#ffd5db', marginTop: 4 }}>
            {s.invalidCardCount >= 2 ? 'Quét thẻ KHÔNG hợp lệ nhiều lần.' : 'PIR phát hiện chuyển động khi đang bật bảo vệ.'} Quẹt thẻ hợp lệ hoặc bấm "Tắt còi" để dừng.
          </Text>
        </View>
      ) : null}

      <Card title="🔐 Chế độ bảo vệ" right={<Tag text={s.alarm ? 'BÁO ĐỘNG' : s.armed ? 'ĐÃ BẬT' : 'CHƯA BẬT'} on={s.armed} danger={s.alarm} />}>
        <Text style={[styles.muted, { marginBottom: 12 }]}>
          Bật bằng nút bên dưới. Sau khi bật, ESP32 chờ 10 giây rồi mới giám sát PIR. Mở cửa gara (app hoặc thẻ) sẽ tạm tắt bảo vệ, tự bật lại 15 giây sau khi cửa đóng.
        </Text>
        <Button title={s.armed ? 'Bảo vệ đang bật' : 'Bật bảo vệ'} variant="primary" disabled={disabled || s.armed} loading={device.busy} onPress={() => send(true)} />
        <Button title="Tắt còi / tắt bảo vệ" variant="danger" disabled={disabled || (!s.armed && !s.alarm)} onPress={() => send(false)} />
      </Card>

      <Card title="Trạng thái cảm biến">
        <Row label="Cảm biến PIR" sub="OUT · GPIO 32" right={<Tag text={s.motion ? 'PHÁT HIỆN!' : 'BÌNH THƯỜNG'} on={s.motion} danger={s.motion && s.armed} />} />
        <Row label="Còi báo động" sub="GPIO 14 · tối đa 30 giây/lần" right={<Tag text={s.alarm ? 'ĐANG KÊU' : 'TẮT'} on={s.alarm} danger={s.alarm} />} />
        <Row label="Đầu đọc RC522" sub="SPI · SS GPIO 5" right={<Tag text="SẴN SÀNG" />} />
      </Card>

      <Card title="💳 Kiểm soát ra vào bằng thẻ" right={s.invalidCardCount > 0 ? <Tag text={`THẺ LẠ ${Math.min(s.invalidCardCount, 2)}/2`} danger /> : <Tag text="BÌNH THƯỜNG" />}>
        <Text style={{ color: s.invalidCardCount > 0 ? colors.red : colors.text, fontSize: 15, fontWeight: '700' }}>{s.cardMessage || 'Chưa quét thẻ'}</Text>
        {s.invalidCardCount === 1 ? (
          <Text style={[styles.muted, { marginTop: 6, color: colors.orange }]}>⚠ Vừa có thẻ không hợp lệ. Quét thẻ lạ thêm 1 lần nữa sẽ BÁO ĐỘNG.</Text>
        ) : null}
        <Text style={[styles.sub, { marginTop: 8 }]}>
          Thẻ hợp lệ: mời vào, mở cửa, tắt báo động. Thẻ lạ: lần 1 cảnh báo (bíp 2 tiếng, đèn vàng), lần 2 báo động (còi hú, đèn đỏ).
        </Text>
      </Card>
    </View>
  );
}
