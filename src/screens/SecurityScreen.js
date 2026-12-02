// Tab "An ninh": bảo vệ, PIR, còi, thẻ NFC
import React from 'react';
import { Alert, Text, View } from 'react-native';
import { Button, Card, FadeIn, Hint, isAdmin, Row, Tag, styles } from '../components/ui';
import { ControlRequestsCard } from '../components/ControlRequests';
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

  if (!s) return <Card title="Chưa có dữ liệu"><Hint>Đang chờ thiết bị...</Hint></Card>;

  return (
    <View>
      {device.mode === 'backend' && device.api ? <ControlRequestsCard device={device} compact /> : null}
      {s.alarm ? (
        <FadeIn style={{ backgroundColor: colors.redSoft, borderColor: colors.redLine, borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 14 }}>
          <Text style={{ color: colors.red, fontSize: 20, fontWeight: '900' }}>BÁO ĐỘNG</Text>
          <Text style={{ color: colors.red, marginTop: 4 }}>
            {s.invalidCardCount >= 2 ? 'Thẻ lạ quét nhiều lần.' : 'Phát hiện chuyển động.'} Quẹt thẻ hợp lệ hoặc bấm "Tắt còi".
          </Text>
        </FadeIn>
      ) : null}

      <Card title="Chế độ bảo vệ" right={<Tag text={s.alarm ? 'BÁO ĐỘNG' : s.armed ? 'ĐÃ BẬT' : 'CHƯA BẬT'} on={s.armed} danger={s.alarm} />}>
        <Hint style={{ marginBottom: 12 }}>Có chuyển động khi đang bảo vệ sẽ báo động.</Hint>
        <Button title={s.armed ? 'Bảo vệ đang bật' : 'Bật bảo vệ'} variant="primary" disabled={disabled || s.armed} loading={device.busy} onPress={() => send(true)} />
        <Button title="Tắt còi / tắt bảo vệ" variant="danger" disabled={disabled || (!s.armed && !s.alarm)} onPress={() => send(false)} />
      </Card>

      {isAdmin(device) ? (
      <Card title="Cảm biến an ninh" collapsible defaultOpen={false}>
        <Row label="Cảm biến PIR" sub="OUT · GPIO 32" right={<Tag text={s.motion ? 'PHÁT HIỆN!' : 'BÌNH THƯỜNG'} on={s.motion} danger={s.motion && s.armed} />} />
        <Row label="Còi báo động" sub="GPIO 14 · tối đa 30 giây/lần" right={<Tag text={s.alarm ? 'ĐANG KÊU' : 'TẮT'} on={s.alarm} danger={s.alarm} />} />
        <Row label="Đầu đọc RC522" sub="SPI · SS GPIO 5" right={<Tag text="SẴN SÀNG" />} />
        <Hint style={{ marginTop: 8 }}>Bật bảo vệ: chờ 10 giây mới giám sát PIR. Mở cửa sẽ tạm tắt bảo vệ, tự bật lại 15 giây sau khi cửa đóng. Còi kêu tối đa 30 giây.</Hint>
      </Card>
      ) : (
        <Card title="Cảm biến chuyển động" right={<Tag text={s.motion ? 'CÓ NGƯỜI' : 'YÊN TĨNH'} on={!s.motion} danger={s.motion && s.armed} />} />
      )}

      <Card title="Thẻ ra vào" right={s.invalidCardCount > 0 ? <Tag text={`THẺ LẠ ${Math.min(s.invalidCardCount, 2)}/2`} danger /> : <Tag text="BÌNH THƯỜNG" />}>
        <Text style={{ color: s.invalidCardCount > 0 ? colors.red : colors.text, fontSize: 15, fontWeight: '700' }}>{s.cardMessage || 'Chưa quét thẻ'}</Text>
        {s.invalidCardCount === 1 ? (
          <Hint style={{ marginTop: 6, color: colors.orange }}>Quét thẻ lạ thêm 1 lần nữa sẽ báo động.</Hint>
        ) : null}
        {isAdmin(device) ? (
          <Hint style={{ marginTop: 8 }}>Thẻ lạ: lần 1 bíp 2 tiếng + đèn vàng, lần 2 còi hú + đèn đỏ (trong 2 phút).</Hint>
        ) : null}
      </Card>
    </View>
  );
}
