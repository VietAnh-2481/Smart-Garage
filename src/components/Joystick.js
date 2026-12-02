// =====================================================================
// Joystick.js — Cần điều khiển tròn (kiểu điều khiển camera / game)
//   Đặt ngón tay (hoặc chuột) vào núm và kéo: bản đồ trượt liên tục theo hướng kéo,
//   kéo càng xa tâm thì trượt càng nhanh; thả tay -> núm bật về giữa, bản đồ dừng.
//   <Joystick onMove={(dx, dy) => map.send({ type: 'pan', dx, dy })} />
// =====================================================================
import React, { useEffect, useRef } from 'react';
import { Animated, PanResponder, View } from 'react-native';
import { colors } from '../theme';

const NATIVE = false; // Animated.ValueXY + transform: dùng JS driver cho mượt trên cả web lẫn điện thoại

export default function Joystick({ onMove, size = 104, maxSpeed = 18 }) {
  const knob = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const vec = useRef({ x: 0, y: 0 });
  const timer = useRef(null);
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const R = size / 2 - 22; // bán kính núm được kéo

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    vec.current = { x: 0, y: 0 };
    Animated.spring(knob, { toValue: { x: 0, y: 0 }, friction: 5, tension: 120, useNativeDriver: NATIVE }).start();
  };
  useEffect(() => stop, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pr = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => true,
    onMoveShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponderCapture: () => true,
    onPanResponderTerminationRequest: () => false, // không nhường cho cuộn trang khi đang kéo
    onPanResponderGrant: () => {
      if (timer.current) clearInterval(timer.current);
      // ~30 lần/giây gửi lệnh di chuyển; tốc độ tăng dần theo độ lệch (mịn khi kéo nhẹ)
      timer.current = setInterval(() => {
        const { x, y } = vec.current;
        const m = Math.hypot(x, y);
        if (m < 0.08) return;
        const k = maxSpeed * Math.pow(m, 1.6) / m;
        moveRef.current?.(Math.round(x * k), Math.round(y * k));
      }, 33);
    },
    onPanResponderMove: (e, g) => {
      let { dx, dy } = g;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
      knob.setValue({ x: dx, y: dy });
      vec.current = { x: dx / R, y: dy / R };
    },
    onPanResponderRelease: stop,
    onPanResponderTerminate: stop,
  })).current;

  const k = size * 0.42;
  return (
    <View {...pr.panHandlers} accessibilityLabel="Cần điều khiển di chuyển bản đồ"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.line,
        alignItems: 'center', justifyContent: 'center', cursor: 'grab', userSelect: 'none', touchAction: 'none' }}>
      {/* 4 vạch hướng */}
      {[[0, -1], [1, 0], [0, 1], [-1, 0]].map(([x, y]) => (
        <View key={x + ',' + y} pointerEvents="none" style={{ position: 'absolute', left: size / 2 - 4 + x * (size / 2 - 11), top: size / 2 - 4 + y * (size / 2 - 11),
          width: 8, height: 8, borderRadius: 2, backgroundColor: colors.lineStrong, transform: [{ rotate: '45deg' }] }} />
      ))}
      <View pointerEvents="none" style={{ position: 'absolute', width: size - 34, height: size - 34, borderRadius: size, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed' }} />
      <Animated.View pointerEvents="none"
        style={{ width: k, height: k, borderRadius: k / 2, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center',
          shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6,
          transform: knob.getTranslateTransform() }}>
        <View style={{ width: k * 0.42, height: k * 0.42, borderRadius: k, borderWidth: 2, borderColor: 'rgba(255,255,255,0.7)' }} />
      </Animated.View>
    </View>
  );
}
