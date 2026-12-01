// Biểu đồ cột đơn giản — theo theme
import React from 'react';
import { Text, View } from 'react-native';
import { radius, useTheme } from '../theme';

export default function MiniChart({ data, height = 120 }) {
  const { colors } = useTheme();
  const temps = data.map((d) => d.t).filter((v) => Number.isFinite(v));
  if (temps.length < 2) {
    return (
      <View style={{ paddingVertical: 24, alignItems: 'center' }}>
        <Text style={{ color: colors.muted, fontSize: 13 }}>Đang thu thập dữ liệu nhiệt độ...</Text>
      </View>
    );
  }
  const min = Math.floor(Math.min(...temps) - 1);
  const max = Math.ceil(Math.max(...temps) + 1);
  const range = Math.max(max - min, 1);
  const latest = temps[temps.length - 1];

  return (
    <View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          height,
          gap: 3,
          paddingTop: 8,
          borderBottomWidth: 1,
          borderBottomColor: colors.lineSoft,
        }}
      >
        {temps.map((t, i) => {
          const isLast = i === temps.length - 1;
          const hot = t >= min + range * 0.7;
          return (
            <View
              key={i}
              style={{
                flex: 1,
                height: Math.max(6, ((t - min) / range) * (height - 8)),
                backgroundColor: isLast ? colors.orange : hot ? colors.chartHot : colors.chartCool,
                borderTopLeftRadius: 4,
                borderTopRightRadius: 4,
                opacity: isLast ? 1 : 0.85,
              }}
            />
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, alignItems: 'center' }}>
        <Text style={{ color: colors.muted, fontSize: 11 }}>Thấp {min}°C</Text>
        <View
          style={{
            backgroundColor: colors.orangeSoft,
            borderColor: colors.orangeBorder,
            borderWidth: 1,
            borderRadius: radius.full,
            paddingHorizontal: 10,
            paddingVertical: 3,
          }}
        >
          <Text style={{ color: colors.orange, fontSize: 11, fontWeight: '700' }}>
            Hiện tại {Number(latest).toFixed(1)}°C
          </Text>
        </View>
        <Text style={{ color: colors.muted, fontSize: 11 }}>Cao {max}°C</Text>
      </View>
    </View>
  );
}
