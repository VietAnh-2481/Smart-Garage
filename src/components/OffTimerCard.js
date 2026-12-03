// =====================================================================
// OffTimerCard.js — Hẹn ngày giờ TẮT thiết bị (quạt / đèn) bằng bộ chọn cuộn.
//   Gửi {"fanOffAt": <giây Unix>} hoặc {"lightOffAt": ...}; 0 = huỷ hẹn.
//   ESP32 tự đếm giờ (đồng bộ NTP) nên app tắt đi vẫn tắt đúng giờ.
// =====================================================================
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, Hint, Tag } from './ui';
import { DateTimeWheel, describeAt, describeLeft } from './WheelPicker';
import { colors } from '../theme';

const PRESETS = [
  { label: '+30 phút', min: 30 },
  { label: '+1 giờ', min: 60 },
  { label: '+2 giờ', min: 120 },
  { label: '+8 giờ', min: 480 },
];

const roundUp5 = (d) => { const x = new Date(d); x.setSeconds(0, 0); x.setMinutes(Math.ceil(x.getMinutes() / 5) * 5); return x; };

export default function OffTimerCard({ device, field, name, disabled }) {
  const s = device.state;
  const at = s?.[field] > 0 ? new Date(s[field] * 1000) : null;
  const [pick, setPick] = useState(() => roundUp5(Date.now() + 60 * 60000));
  const [msg, setMsg] = useState(null);

  const send = async (value, label) => {
    setMsg(null);
    try {
      const r = await device.control({ [field]: value }, label, 'HEN_GIO');
      if (r && r.pending) setMsg({ ok: true, text: 'Đã gửi yêu cầu hẹn giờ — chờ admin duyệt' });
      else setMsg({ ok: true, text: value ? 'Đã hẹn ' + describeAt(new Date(value * 1000)) : 'Đã huỷ hẹn giờ' });
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    }
  };
  const save = () => {
    if (pick.getTime() <= Date.now() + 30000) return setMsg({ ok: false, text: 'Hãy chọn thời điểm trong tương lai' });
    send(Math.floor(pick.getTime() / 1000), `Hẹn tắt ${name.toLowerCase()} ${describeAt(pick)}`);
  };

  return (
    <Card title={`Hẹn giờ tắt ${name.toLowerCase()}`} right={<Tag text={at ? 'ĐÃ HẸN' : 'CHƯA HẸN'} on={!!at} />}>
      {at ? (
        <View style={st.active}>
          <View style={{ flex: 1 }}>
            <Text style={st.activeLabel}>{name} sẽ tắt lúc</Text>
            <Text style={st.activeTime}>{describeAt(at)}</Text>
            <Text style={st.activeLeft}>{describeLeft(at)}</Text>
          </View>
          <Pressable onPress={() => send(0, `Huỷ hẹn tắt ${name.toLowerCase()}`)} disabled={disabled} style={st.cancel}>
            <Text style={{ color: colors.red, fontWeight: '700', fontSize: 13 }}>Huỷ hẹn</Text>
          </Pressable>
        </View>
      ) : (
        <Hint style={{ marginBottom: 12 }}>Vuốt để chọn ngày và giờ {name.toLowerCase()} tự tắt.</Hint>
      )}

      <DateTimeWheel value={pick} onChange={setPick} />
      <View style={st.chips}>
        {PRESETS.map((p) => (
          <Pressable key={p.label} onPress={() => setPick(roundUp5(Date.now() + p.min * 60000))}
            style={({ hovered }) => [st.chip, hovered && { backgroundColor: colors.hover }]}>
            <Text style={st.chipText}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
      {msg ? <Text style={{ color: msg.ok ? colors.green : colors.red, marginBottom: 10 }}>{msg.text}</Text> : null}
      <Button title={`Hẹn tắt lúc ${describeAt(pick)}`} variant="primary" onPress={save} disabled={disabled} loading={device.busy} />
    </Card>
  );
}

const st = {
  active: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.accentSoft, borderRadius: 16, padding: 14, marginBottom: 14 },
  activeLabel: { color: colors.muted, fontSize: 12.5 },
  activeTime: { color: colors.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.4, marginTop: 2 },
  activeLeft: { color: colors.accent, fontSize: 12.5, marginTop: 2, fontWeight: '600' },
  cancel: { backgroundColor: colors.redSoft, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surfaceAlt, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { color: colors.text, fontSize: 12.5, fontWeight: '600' },
};
