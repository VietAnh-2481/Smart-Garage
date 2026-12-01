// =====================================================================
// Logo.js — Logo SmartGarage (xe thể thao trong ô đỏ) + chữ "SMART GARAGE" kiểu racing.
//   <Logo size={40} />                       chỉ biểu tượng
//   <Logo size={40} wordmark onDark />       biểu tượng + chữ (trên nền tối)
//   <Logo size={40} wordmark tagline />      thêm dòng "IOT CONTROL SYSTEM"
// Ảnh: assets/logo/logo-mark.png (dùng chung cho web và điện thoại)
// =====================================================================
import React from 'react';
import { Image, Text, View } from 'react-native';
import { colors } from '../theme';

const MARK = require('../../assets/logo/logo-mark.png');
export const LOGO_RED = '#C9A45C'; // vàng champagne (đồng bộ logo navy-vàng)

export default function Logo({ size = 40, wordmark = false, onDark = false, tagline = false, sub, style }) {
  const fs = Math.round(size * 0.46);
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: Math.round(size * 0.28) }, style]}>
      <Image source={MARK} style={{ width: size, height: size, borderRadius: size * 0.23 }} resizeMode="contain" accessibilityLabel="SmartGarage" />
      {wordmark ? (
        <View>
          <Text style={{ fontSize: fs, fontWeight: '900', fontStyle: 'italic', letterSpacing: 0.3, lineHeight: fs * 1.1 }} numberOfLines={1}>
            <Text style={{ color: LOGO_RED }}>SMART</Text>
            <Text style={{ color: onDark ? '#FFFFFF' : colors.text }}>GARAGE</Text>
          </Text>
          {tagline ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <View style={{ width: 14, height: 2, backgroundColor: LOGO_RED }} />
              <Text style={{ color: onDark ? colors.onDarkMuted : colors.muted, fontSize: Math.max(8, fs * 0.42), fontWeight: '800', fontStyle: 'italic', letterSpacing: 2 }}>IOT CONTROL SYSTEM</Text>
            </View>
          ) : sub ? (
            <View style={{ marginTop: 2 }}>{typeof sub === 'string' ? <Text style={{ color: onDark ? colors.onDarkMuted : colors.muted, fontSize: 12 }}>{sub}</Text> : sub}</View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
