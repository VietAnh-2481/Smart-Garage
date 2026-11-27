// Tab "Đèn": vòng LED AUTO/ON/OFF và hẹn giờ
import React, { useEffect, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { Button, Card, Row, Segmented, Tag, styles } from '../components/ui';
import { colors } from '../theme';
import { validateSchedule } from '../services/validators';

export default function LightScreen({ device }) {
  const s = device.state;
  const [start, setStart] = useState('18:00');
  const [end, setEnd] = useState('23:00');
  const [edited, setEdited] = useState(false);

  // Lấy giờ đang lưu trên ESP32 (khi người dùng chưa sửa ô nhập)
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
    const ok = await send({ scheduleStart: start, scheduleEnd: end, scheduleEnabled: true }, `Lưu lịch LED ${start} → ${end}`);
    if (ok) setEdited(false);
  };

  if (!s) return <Card title="Chưa có dữ liệu"><Text style={styles.muted}>Hãy kết nối ESP32 ở tab Cài đặt.</Text></Card>;

  return (
    <View>
      <Card title="💡 Vòng LED" right={<Tag text={s.ringOn ? 'ĐANG SÁNG' : 'TẮT'} on={s.ringOn} />}>
        <Segmented
          disabled={disabled}
          value={s.ringMode}
          onChange={(m) => send({ ringMode: m }, 'Vòng LED: ' + m)}
          options={[
            { label: 'AUTO', value: 'AUTO' },
            { label: 'BẬT', value: 'ON' },
            { label: 'TẮT', value: 'OFF' },
          ]}
        />
        <Text style={styles.muted}>
          AUTO: sáng khi trời tối, khi quét thẻ hoặc có chuyển động (giữ 15 giây). Khi lịch hẹn giờ đang bật, lịch được ưu tiên.
        </Text>
        <Row label="Cảm biến ánh sáng" sub={'Tín hiệu DO = ' + s.lightRaw} right={<Tag text={s.dark ? 'TRỜI TỐI' : 'ĐỦ SÁNG'} on={s.dark} />} />
      </Card>

      <Card title="⏰ Hẹn giờ" right={<Tag text={s.scheduleEnabled ? 'ĐANG BẬT' : 'ĐANG TẮT'} on={s.scheduleEnabled} />}>
        <Text style={[styles.muted, { marginBottom: 10 }]}>
          {s.scheduleEnabled ? `Đèn sáng từ ${s.scheduleStart} đến ${s.scheduleEnd} (giờ Internet trên ESP32).` : 'Lịch đang tắt — AUTO dùng cảm biến ánh sáng.'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
          <TimeBox label="Bật lúc" value={start} onChange={(v) => { setEdited(true); setStart(v); }} />
          <TimeBox label="Tắt lúc" value={end} onChange={(v) => { setEdited(true); setEnd(v); }} />
        </View>
        <Button title="Lưu lịch hẹn giờ" variant="primary" disabled={disabled} onPress={saveSchedule} />
        <Segmented
          disabled={disabled}
          value={s.scheduleEnabled ? 'on' : 'off'}
          onChange={(v) => send({ scheduleEnabled: v === 'on' }, v === 'on' ? 'Bật lịch LED' : 'Tắt lịch LED')}
          options={[
            { label: 'Bật lịch', value: 'on' },
            { label: 'Tắt lịch', value: 'off' },
          ]}
        />
      </Card>
    </View>
  );
}

function TimeBox({ label, value, onChange }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.sub}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="HH:MM"
        placeholderTextColor={colors.muted}
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        style={{
          marginTop: 6,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: '#0b1221',
          color: colors.text,
          borderRadius: 10,
          padding: 12,
          fontSize: 18,
          textAlign: 'center',
        }}
      />
    </View>
  );
}
