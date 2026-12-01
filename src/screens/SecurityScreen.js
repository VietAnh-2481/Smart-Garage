// Tab "An ninh": bảo vệ, PIR, còi, thẻ NFC
import React from 'react';
import { Alert, Text, View } from 'react-native';
import {
  faShieldHalved,
  faShield,
  faBell,
  faPersonWalking,
  faIdCard,
  faLock,
  faUnlock,
  faTowerBroadcast,
} from '@fortawesome/free-solid-svg-icons';
import { AlertBanner, Button, Card, EmptyState, Row, Tag, useStyles } from '../components/ui';
import Icon from '../components/Icon';
import { useTheme } from '../theme';

export default function SecurityScreen({ device }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const s = device.state;
  const disabled = !s || !device.deviceOnline || device.busy;

  const send = async (armed) => {
    try {
      await device.security(armed);
    } catch (e) {
      Alert.alert('Lỗi an ninh', e.message);
    }
  };

  if (!s) {
    return <EmptyState icon={faShieldHalved} title="Chưa có dữ liệu" message="Hãy kết nối ESP32 ở tab Cài đặt." />;
  }

  return (
    <View>
      {s.alarm ? (
        <AlertBanner
          icon={faBell}
          title="BÁO ĐỘNG"
          message="PIR phát hiện chuyển động khi đang bật bảo vệ."
          tone="danger"
        />
      ) : null}

      <Card
        title="Chế độ bảo vệ"
        icon={faShieldHalved}
        accent={s.alarm ? colors.red : s.armed ? colors.green : colors.muted}
        right={<Tag text={s.alarm ? 'BÁO ĐỘNG' : s.armed ? 'ĐÃ BẬT' : 'CHƯA BẬT'} on={s.armed} danger={s.alarm} />}
      >
        <Text style={[styles.muted, { marginBottom: 14 }]}>
          Quét thẻ RC522 hợp lệ hoặc dùng nút bên dưới. Sau khi bật, ESP32 chờ 10 giây rồi mới bắt đầu giám sát PIR.
        </Text>
        <Button
          title={s.armed ? 'Bảo vệ đang bật' : 'Bật bảo vệ'}
          icon={faLock}
          variant="primary"
          disabled={disabled || s.armed}
          loading={device.busy}
          onPress={() => send(true)}
        />
        <Button
          title="Tắt còi / tắt bảo vệ"
          icon={faUnlock}
          variant="danger"
          disabled={disabled || (!s.armed && !s.alarm)}
          onPress={() => send(false)}
        />
      </Card>

      <Card title="Trạng thái cảm biến" icon={faTowerBroadcast} accent={colors.purple}>
        <Row
          label="Cảm biến PIR"
          sub="OUT · GPIO 32"
          icon={faPersonWalking}
          iconColor={colors.purple}
          right={<Tag text={s.motion ? 'PHÁT HIỆN' : 'BÌNH THƯỜNG'} on={s.motion} danger={s.motion && s.armed} />}
        />
        <Row
          label="Còi báo động"
          sub="GPIO 14 · tối đa 30 giây/lần"
          icon={faBell}
          iconColor={colors.red}
          right={<Tag text={s.alarm ? 'ĐANG KÊU' : 'TẮT'} on={s.alarm} danger={s.alarm} />}
        />
        <Row
          label="Đầu đọc RC522"
          sub="SPI · SS GPIO 5"
          icon={faIdCard}
          iconColor={colors.cyan}
          right={<Tag text="SẴN SÀNG" />}
        />
      </Card>

      <Card title="Thẻ NFC gần nhất" icon={faIdCard} accent={colors.cyan}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.cyanSoft,
              borderWidth: 1,
              borderColor: colors.cyanBorder,
            }}
          >
            <Icon icon={faShield} size={18} color={colors.cyan} />
          </View>
          <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700', flex: 1 }}>
            {s.cardMessage || 'Chưa quét thẻ'}
          </Text>
        </View>
      </Card>
    </View>
  );
}
