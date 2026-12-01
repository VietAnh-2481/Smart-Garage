// =====================================================================
// ParkingCard.js — Chỗ đỗ xe P1 (cảm biến tracker KY-033 trên ESP32).
//   Hiển thị Có xe / Trống, giờ xe vào và thời gian đã đỗ (cập nhật mỗi phút).
// =====================================================================
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Card, Hint, isAdmin, Tag } from './ui';
import { colors } from '../theme';

function thoiGianDo(giay) {
  const phut = Math.max(0, Math.floor(giay / 60));
  if (phut < 1) return 'vừa vào';
  if (phut < 60) return `${phut} phút`;
  return `${Math.floor(phut / 60)} giờ ${phut % 60} phút`;
}

export default function ParkingCard({ device }) {
  const s = device.state;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  if (!s || s.slot === null) return null; // firmware cũ chưa có cảm biến chỗ đỗ

  const coXe = s.slot;
  const since = coXe && s.slotSince > 0 ? new Date(s.slotSince * 1000) : null;
  const gioVao = since ? since.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : null;

  return (
    <Card title="Chỗ đỗ P1" right={<Tag text={coXe ? 'CÓ XE' : 'TRỐNG'} on={!coXe} danger={coXe} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: coXe ? colors.red : colors.green }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: 22, fontWeight: '700', letterSpacing: -0.4 }}>
            {coXe ? 'Đang có xe' : 'Còn trống'}
          </Text>
          <Hint>
            {coXe
              ? gioVao ? `Vào lúc ${gioVao} · đã đỗ ${thoiGianDo(now / 1000 - s.slotSince)}` : 'Xe đang đỗ'
              : 'Sẵn sàng cho xe vào'}
          </Hint>
        </View>
      </View>
      {isAdmin(device) ? <Hint style={{ marginTop: 8 }}>Cảm biến tracker (KY-033) · S GPIO 36 · V+ 3V3</Hint> : null}
    </Card>
  );
}
