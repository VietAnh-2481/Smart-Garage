// Tab "Đèn": vòng LED AUTO/ON/OFF và hẹn giờ
import React, { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Button, Card, Hint, isAdmin, Row, Segmented, Tag, styles } from '../components/ui';
import { ControlRequestsCard } from '../components/ControlRequests';
import { colors } from '../theme';
import { validateSchedule } from '../services/validators';
import OffTimerCard from '../components/OffTimerCard';
import { TimeWheel } from '../components/WheelPicker';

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

  if (!s) return <Card title="Chưa có dữ liệu"><Hint>Đang chờ thiết bị...</Hint></Card>;

  return (
    <View>
      {device.mode === 'backend' && device.api ? <ControlRequestsCard device={device} compact /> : null}
      <Card title="Vòng LED" right={<Tag text={s.ringOn ? 'ĐANG SÁNG' : 'TẮT'} on={s.ringOn} />}>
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
        <Hint>AUTO: tự sáng khi trời tối hoặc có người ra vào.</Hint>
        {isAdmin(device) ? (
          <Row label="Cảm biến ánh sáng" sub={'DO GPIO 34 = ' + s.lightRaw} right={<Tag text={s.dark ? 'TRỜI TỐI' : 'ĐỦ SÁNG'} on={s.dark} />} />
        ) : null}
      </Card>

      <Card title="Lịch bật/tắt hằng ngày" right={<Tag text={s.scheduleEnabled ? 'ĐANG BẬT' : 'ĐANG TẮT'} on={s.scheduleEnabled} />}>
        <Hint style={{ marginBottom: 10 }}>
          {s.scheduleEnabled ? `Đèn sáng từ ${s.scheduleStart} đến ${s.scheduleEnd}.` : 'Đặt giờ bật/tắt đèn mỗi ngày.'}
        </Hint>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <View style={{ flexGrow: 1, flexBasis: 200 }}>
            <Text style={[styles.sub, { marginBottom: 6 }]}>Bật lúc</Text>
            <TimeWheel value={start} onChange={(v) => { setEdited(true); setStart(v); }} />
          </View>
          <View style={{ flexGrow: 1, flexBasis: 200 }}>
            <Text style={[styles.sub, { marginBottom: 6 }]}>Tắt lúc</Text>
            <TimeWheel value={end} onChange={(v) => { setEdited(true); setEnd(v); }} />
          </View>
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

      <OffTimerCard device={device} field="lightOffAt" name="Đèn" disabled={disabled} />
    </View>
  );
}
