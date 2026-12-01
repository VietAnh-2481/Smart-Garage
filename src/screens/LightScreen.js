// Tab "Đèn": vòng LED AUTO/ON/OFF và hẹn giờ
import React, { useEffect, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import {
  faLightbulb,
  faClock,
  faSun,
  faMoon,
  faPowerOff,
  faFloppyDisk,
} from '@fortawesome/free-solid-svg-icons';
import { Button, Card, EmptyState, Row, Segmented, Tag, useStyles } from '../components/ui';
import Icon from '../components/Icon';
import { radius, useTheme } from '../theme';
import { validateSchedule } from '../services/validators';

export default function LightScreen({ device }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const s = device.state;
  const [start, setStart] = useState('18:00');
  const [end, setEnd] = useState('23:00');
  const [edited, setEdited] = useState(false);

  useEffect(() => {
    if (s && !edited) {
      setStart(s.scheduleStart || '18:00');
      setEnd(s.scheduleEnd || '23:00');
    }
  }, [s, edited]);

  const disabled = !s || !device.deviceOnline || device.busy;

  const send = async (body, label) => {
    try {
      await device.control(body, label, 'LED');
      return true;
    } catch (e) {
      Alert.alert('Không gửi được lệnh', e.message);
      return false;
    }
  };

  const saveSchedule = async () => {
    const err = validateSchedule(start, end);
    if (err) {
      Alert.alert('Giờ không hợp lệ', err);
      return;
    }
    const ok = await send(
      { scheduleStart: start, scheduleEnd: end, scheduleEnabled: true },
      `Lưu lịch LED ${start} → ${end}`
    );
    if (ok) setEdited(false);
  };

  if (!s) {
    return <EmptyState icon={faLightbulb} title="Chưa có dữ liệu" message="Hãy kết nối ESP32 ở tab Cài đặt." />;
  }

  return (
    <View>
      <Card
        title="Vòng LED"
        icon={faLightbulb}
        accent={s.ringOn ? colors.orange : colors.muted}
        right={<Tag text={s.ringOn ? 'ĐANG SÁNG' : 'TẮT'} on={s.ringOn} />}
      >
        <Segmented
          disabled={disabled}
          value={s.ringMode}
          onChange={(m) => send({ ringMode: m }, 'Vòng LED: ' + m)}
          options={[
            { label: 'AUTO', value: 'AUTO', icon: faSun },
            { label: 'BẬT', value: 'ON', icon: faLightbulb },
            { label: 'TẮT', value: 'OFF', icon: faPowerOff },
          ]}
        />
        <Text style={[styles.muted, { marginBottom: 8 }]}>
          AUTO: sáng khi trời tối, khi quét thẻ hoặc có chuyển động (giữ 15 giây). Khi lịch hẹn giờ đang bật, lịch được ưu tiên.
        </Text>
        <Row
          label="Cảm biến ánh sáng"
          sub={'Tín hiệu DO = ' + s.lightRaw}
          icon={s.dark ? faMoon : faSun}
          iconColor={s.dark ? colors.purple : colors.orange}
          right={<Tag text={s.dark ? 'TRỜI TỐI' : 'ĐỦ SÁNG'} on={s.dark} />}
        />
      </Card>

      <Card
        title="Hẹn giờ"
        icon={faClock}
        accent={colors.cyan}
        right={<Tag text={s.scheduleEnabled ? 'ĐANG BẬT' : 'ĐANG TẮT'} on={s.scheduleEnabled} />}
      >
        <Text style={[styles.muted, { marginBottom: 12 }]}>
          {s.scheduleEnabled
            ? `Đèn sáng từ ${s.scheduleStart} đến ${s.scheduleEnd} (giờ Internet trên ESP32).`
            : 'Lịch đang tắt — AUTO dùng cảm biến ánh sáng.'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
          <TimeBox label="Bật lúc" value={start} icon={faSun} onChange={(v) => { setEdited(true); setStart(v); }} />
          <TimeBox label="Tắt lúc" value={end} icon={faMoon} onChange={(v) => { setEdited(true); setEnd(v); }} />
        </View>
        <Button title="Lưu lịch hẹn giờ" icon={faFloppyDisk} variant="primary" disabled={disabled} onPress={saveSchedule} />
        <Segmented
          disabled={disabled}
          value={s.scheduleEnabled ? 'on' : 'off'}
          onChange={(v) => send({ scheduleEnabled: v === 'on' }, v === 'on' ? 'Bật lịch LED' : 'Tắt lịch LED')}
          options={[
            { label: 'Bật lịch', value: 'on', icon: faClock },
            { label: 'Tắt lịch', value: 'off', icon: faPowerOff },
          ]}
        />
      </Card>
    </View>
  );
}

function TimeBox({ label, value, onChange, icon }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {icon ? <Icon icon={icon} size={11} color={colors.muted} /> : null}
        <Text style={styles.sub}>{label}</Text>
      </View>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="HH:MM"
        placeholderTextColor={colors.mutedSoft}
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        style={{
          marginTop: 6,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.cardDark,
          color: colors.text,
          borderRadius: radius.sm,
          padding: 14,
          fontSize: 20,
          fontWeight: '700',
          textAlign: 'center',
          letterSpacing: 1,
        }}
      />
    </View>
  );
}
