// Biểu đồ cột đơn giản vẽ bằng View — không cần cài thêm thư viện biểu đồ
import React from 'react';
import { Text, View } from 'react-native';
import { colors } from '../theme';

export default function MiniChart({ data, height = 110 }) {
  const temps = data.map((d) => d.t).filter((v) => Number.isFinite(v));
  if (temps.length < 2) {
    return <Text style={{ color: colors.muted, fontSize: 13 }}>Đang thu thập dữ liệu nhiệt độ...</Text>;
  }
  const min = Math.floor(Math.min(...temps) - 1);
  const max = Math.ceil(Math.max(...temps) + 1);
  const range = Math.max(max - min, 1);
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height, gap: 3 }}>
        {temps.map((t, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: Math.max(4, ((t - min) / range) * height),
              backgroundColor: i === temps.length - 1 ? colors.accent : colors.accentSoft,
              borderTopLeftRadius: 2,
              borderTopRightRadius: 2,
            }}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <Text style={{ color: colors.muted, fontSize: 11 }}>Thấp nhất {min}°C</Text>
        <Text style={{ color: colors.muted, fontSize: 11 }}>Cao nhất {max}°C</Text>
      </View>
    </View>
  );
}
