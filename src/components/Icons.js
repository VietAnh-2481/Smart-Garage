// =====================================================================
// Icons.js — Bộ biểu tượng vẽ bằng khối (không cần thư viện icon, chạy cả web lẫn điện thoại)
//   HomeIcon (ngôi nhà) · ParkingIcon (chữ P trong ô) · BellIcon (chuông)
//   PinIcon (ghim vị trí bản đồ) · UserIcon (người đại diện kiểu Facebook) · WalletIcon (ví — thanh toán)
// =====================================================================
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../theme';

export function HomeIcon({ size = 22, color = '#fff', hole = 'rgba(0,0,0,0.55)' }) {
  const w = size, roof = size * 0.5;
  return (
    <View style={{ width: w, height: size, alignItems: 'center' }}>
      {/* mái: tam giác vẽ bằng viền */}
      <View style={{ width: 0, height: 0, borderLeftWidth: w / 2, borderRightWidth: w / 2, borderBottomWidth: roof * 0.9,
        borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: color }} />
      {/* thân nhà + cửa (hole = màu nền phía sau -> cửa trông như khoét rỗng) */}
      <View style={{ width: w * 0.72, height: size * 0.5, backgroundColor: color, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, alignItems: 'center', justifyContent: 'flex-end' }}>
        <View style={{ width: w * 0.22, height: size * 0.3, backgroundColor: hole, borderTopLeftRadius: 2, borderTopRightRadius: 2 }} />
      </View>
    </View>
  );
}

export function ParkingIcon({ size = 22, color = '#fff' }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.26, borderWidth: 2.2, borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color, fontSize: size * 0.62, fontWeight: '900', lineHeight: size * 0.74, marginTop: 1 }}>P</Text>
    </View>
  );
}

export function BellIcon({ size = 22, color = '#fff' }) {
  const s = size / 22;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 4 * s, height: 3 * s, borderRadius: 2 * s, backgroundColor: color }} />
      <View style={{ width: 15 * s, height: 13 * s, borderTopLeftRadius: 8 * s, borderTopRightRadius: 8 * s, backgroundColor: color }} />
      <View style={{ width: 20 * s, height: 2.6 * s, borderRadius: 2 * s, backgroundColor: color }} />
      <View style={{ width: 6 * s, height: 3 * s, borderBottomLeftRadius: 3 * s, borderBottomRightRadius: 3 * s, backgroundColor: color, marginTop: 1 * s }} />
    </View>
  );
}

// Ghim bản đồ: hình giọt nước (ô vuông bo 3 góc xoay 45°) + lỗ tròn ở giữa
export function PinIcon({ size = 22, color = '#fff', hole = '#FFFFFF' }) {
  const d = size * 0.72;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', paddingTop: size * 0.02 }}>
      <View style={{ width: d, height: d, backgroundColor: color, borderTopLeftRadius: d / 2, borderTopRightRadius: d / 2, borderBottomLeftRadius: d / 2, borderBottomRightRadius: 0,
        transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: d * 0.38, height: d * 0.38, borderRadius: d, backgroundColor: hole }} />
      </View>
    </View>
  );
}

// Người đại diện (giống ảnh mặc định Facebook): đầu tròn + vai bo tròn
export function UserIcon({ size = 22, color = '#fff' }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' }}>
      <View style={{ width: size * 0.44, height: size * 0.44, borderRadius: size, backgroundColor: color, marginBottom: size * 0.06 }} />
      <View style={{ width: size * 0.86, height: size * 0.4, borderTopLeftRadius: size * 0.43, borderTopRightRadius: size * 0.43, backgroundColor: color }} />
    </View>
  );
}

// Ảnh đại diện tròn mặc định kiểu Facebook (nền xám, hình người trắng)
export function AvatarDefault({ size = 72, bg = '#C9CED6', color = '#FFFFFF' }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' }}>
      <View style={{ width: size * 0.4, height: size * 0.4, borderRadius: size, backgroundColor: color, marginBottom: size * 0.05 }} />
      <View style={{ width: size * 0.78, height: size * 0.36, borderTopLeftRadius: size * 0.4, borderTopRightRadius: size * 0.4, backgroundColor: color }} />
    </View>
  );
}

// Thẻ ra vào RFID: thẻ bo góc + chip vàng + sóng không dây
export function CardIcon({ size = 22, color = '#fff', chip = '#D4B066' }) {
  const w = size, h = size * 0.7;
  return (
    <View style={{ width: w, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: w, height: h, borderRadius: size * 0.14, borderWidth: 2, borderColor: color, paddingLeft: w * 0.12, justifyContent: 'center' }}>
        <View style={{ width: w * 0.26, height: h * 0.36, borderRadius: 2, backgroundColor: chip }}>
          <View style={{ position: 'absolute', left: '45%', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} />
          <View style={{ position: 'absolute', top: '45%', left: 0, right: 0, height: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} />
        </View>
        {/* sóng không dây */}
        {[0.16, 0.27].map((r, i) => (
          <View key={i} style={{ position: 'absolute', right: w * (0.1 + i * 0.08) - w * r, top: h / 2 - w * r - 2, width: w * r * 2, height: w * r * 2, borderRadius: w,
            borderWidth: 1.6, borderColor: color, borderLeftColor: 'transparent', borderTopColor: 'transparent', borderBottomColor: 'transparent', opacity: 0.9 - i * 0.25 }} />
        ))}
      </View>
    </View>
  );
}

// Lịch: khung + 2 khoen + lưới ngày (1 ô tô màu)
export function CalendarIcon({ size = 22, color = '#fff', mark = '#D4B066' }) {
  const w = size * 0.9;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ position: 'absolute', top: 0, left: size * 0.28, width: 2.4, height: size * 0.24, borderRadius: 2, backgroundColor: color }} />
      <View style={{ position: 'absolute', top: 0, right: size * 0.28, width: 2.4, height: size * 0.24, borderRadius: 2, backgroundColor: color }} />
      <View style={{ width: w, height: size * 0.82, borderRadius: size * 0.16, borderWidth: 2, borderColor: color, overflow: 'hidden' }}>
        <View style={{ height: size * 0.18, backgroundColor: color }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', padding: size * 0.06, gap: size * 0.05 }}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <View key={i} style={{ width: size * 0.16, height: size * 0.12, borderRadius: 1.5, backgroundColor: i === 4 ? mark : color, opacity: i === 4 ? 1 : 0.55 }} />
          ))}
        </View>
      </View>
    </View>
  );
}

// Ví tiền (thanh toán): nắp ví phía sau + thân ví viền + khoá ví có chấm tròn — cùng kiểu nét với các icon khác
export function WalletIcon({ size = 22, color = '#fff' }) {
  const s = size / 22;
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', top: 2.5 * s, left: 4 * s, width: 13 * s, height: 6 * s, borderTopLeftRadius: 3 * s, borderTopRightRadius: 3 * s,
        borderWidth: 2 * s, borderBottomWidth: 0, borderColor: color, transform: [{ rotate: '-10deg' }] }} />
      <View style={{ position: 'absolute', top: 6.5 * s, left: 1 * s, width: 19 * s, height: 13.5 * s, borderRadius: 3.5 * s, borderWidth: 2.2 * s, borderColor: color }} />
      <View style={{ position: 'absolute', top: 10.5 * s, right: 0.5 * s, width: 8.5 * s, height: 5.5 * s, borderTopLeftRadius: 3 * s, borderBottomLeftRadius: 3 * s,
        borderWidth: 2 * s, borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 2.4 * s, height: 2.4 * s, borderRadius: 2 * s, backgroundColor: color }} />
      </View>
    </View>
  );
}

// Quét mã QR: 4 góc khung ngắm + vạch quét ở giữa (thanh dưới đáy: ra/vào cổng + thanh toán)
export function ScanQrIcon({ size = 22, color = '#fff' }) {
  const s = size / 22;
  const c = (pos) => (
    <View style={{ position: 'absolute', width: 7 * s, height: 7 * s, borderColor: color, ...pos }} />
  );
  const w = 2.2 * s, r = 2.5 * s;
  return (
    <View style={{ width: size, height: size }}>
      {c({ top: 1 * s, left: 1 * s, borderTopWidth: w, borderLeftWidth: w, borderTopLeftRadius: r })}
      {c({ top: 1 * s, right: 1 * s, borderTopWidth: w, borderRightWidth: w, borderTopRightRadius: r })}
      {c({ bottom: 1 * s, left: 1 * s, borderBottomWidth: w, borderLeftWidth: w, borderBottomLeftRadius: r })}
      {c({ bottom: 1 * s, right: 1 * s, borderBottomWidth: w, borderRightWidth: w, borderBottomRightRadius: r })}
      <View style={{ position: 'absolute', left: 3.5 * s, right: 3.5 * s, top: 10 * s, height: 2 * s, borderRadius: s, backgroundColor: color }} />
    </View>
  );
}

// Bánh răng (Cài đặt): 8 răng bo nhẹ + lỗ tròn giữa, vẽ bằng SVG cho nét đều
export function GearIcon({ size = 22, color = '#fff' }) {
  const Svg = require('react-native-svg').default;
  const { Path, Circle } = require('react-native-svg');
  const teeth = 8, ro = 10.2, ri = 7.7, cx = 12, cy = 12;
  let d = '';
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const w = Math.PI / teeth;               // nửa bước răng
    const pts = [[ri, a - w * 0.95], [ro, a - w * 0.45], [ro, a + w * 0.45], [ri, a + w * 0.95]];
    pts.forEach(([r, t], j) => {
      const x = (cx + r * Math.cos(t)).toFixed(2), y = (cy + r * Math.sin(t)).toFixed(2);
      d += (i === 0 && j === 0 ? 'M' : 'L') + x + ',' + y + ' ';
    });
  }
  d += 'Z';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
      <Circle cx={cx} cy={cy} r={3.2} fill="none" stroke={color} strokeWidth={2} />
    </Svg>
  );
}

// Hai mũi tên đuổi nhau thành vòng tròn "làm mới" (SVG, nét theo bộ Lucide — giấy phép ISC)
export function RefreshIcon({ size = 18, color = '#fff', strokeWidth = 2.2 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <Path d="M21 3v5h-5" />
      <Path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <Path d="M8 16H3v5" />
    </Svg>
  );
}

// Nút làm mới dùng chung: nút tròn nổi (nền trắng, viền mảnh, bóng đổ)
//   - Rê chuột: nút nhấc lên, bóng đậm hơn, icon đổi màu nhấn · Bấm: lún xuống
//   - Bấm -> icon quay cho tới khi tải xong (onPress trả Promise thì chờ Promise), quay ít nhất 1 vòng
//   - loading (tuỳ chọn): màn hình tự báo đang tải -> icon cũng quay
export function RefreshButton({ onPress, loading = false, color = colors.accent, size = 18, label = 'Làm mới', style }) {
  const [busy, setBusy] = useState(false);
  const spin = useRef(new Animated.Value(0)).current;
  const loop = useRef(null);
  const spinning = busy || loading;
  const native = Platform.OS !== 'web';

  useEffect(() => {
    if (spinning) {
      spin.setValue(0);
      loop.current = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 800, easing: Easing.linear, useNativeDriver: native }));
      loop.current.start();
    } else if (loop.current) {
      loop.current.stop(); loop.current = null;
      // quay nốt tới hết vòng cho mượt rồi mới dừng
      Animated.timing(spin, { toValue: 1, duration: 250, easing: Easing.out(Easing.quad), useNativeDriver: native }).start(() => spin.setValue(0));
    }
  }, [spinning, spin, native]);
  useEffect(() => () => loop.current && loop.current.stop(), []);

  const press = async () => {
    if (spinning) return;
    setBusy(true);
    const minSpin = new Promise((r) => setTimeout(r, 800));
    try { await Promise.all([Promise.resolve(onPress && onPress()), minSpin]); } catch (e) { await minSpin; } finally { setBusy(false); }
  };
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const box = size + 20;
  return (
    <Pressable onPress={press} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy: spinning }}
      style={({ pressed, hovered }) => [rb.btn, { width: box, height: box, borderRadius: box / 2 },
        (hovered || spinning) && rb.lift, pressed && rb.press, style]}>
      {({ hovered, pressed }) => (
        <Animated.View style={{ transform: [{ rotate }] }}>
          <RefreshIcon size={size} color={hovered || pressed || spinning ? colors.accentDark : color} strokeWidth={2.3} />
        </Animated.View>
      )}
    </Pressable>
  );
}

const rb = {
  btn: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, outlineStyle: 'none',
    shadowColor: '#0E1A2E', shadowOpacity: 0.10, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3,
    transitionProperty: 'transform, box-shadow, border-color', transitionDuration: '180ms' },
  lift: { borderColor: colors.accentLine, shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 7 }, elevation: 7, transform: [{ translateY: -2 }] },
  press: { shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1, transform: [{ translateY: 0 }, { scale: 0.94 }] },
};
