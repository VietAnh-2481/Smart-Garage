// =====================================================================
// AppearanceCard.js — Chọn bộ màu (Sáng sang trọng / Tối / Xám bóng / Hồng) và ngôn ngữ.
// Lựa chọn được lưu trên máy, app tải lại để áp dụng cho mọi màn hình.
// =====================================================================
import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, Hint, Segmented } from './ui';
import { colors, PALETTES } from '../theme';
import { getLang, tr } from '../i18n';
import { loadPrefs, restartApp, savePrefs } from '../services/prefs';

export default function AppearanceCard() {
  const [prefs, setPrefs] = useState({ theme: 'light', lang: getLang() });
  useEffect(() => { loadPrefs().then(setPrefs); }, []);

  const choose = async (patch) => {
    const next = await savePrefs(patch);
    setPrefs(next);
    setTimeout(restartApp, 250); // để người dùng thấy ô được chọn rồi mới tải lại
  };

  return (
    <Card title={tr('Giao diện & ngôn ngữ')}>
      <Text style={st.label}>{tr('Bộ màu')}</Text>
      <View style={st.grid}>
        {Object.entries(PALETTES).map(([key, p]) => {
          const active = prefs.theme === key;
          return (
            <Pressable key={key} onPress={() => !active && choose({ theme: key })}
              style={({ hovered }) => [st.swatch, active && st.swatchActive, hovered && !active && { backgroundColor: colors.hover }]}>
              <View style={[st.preview, { backgroundColor: p.preview[0] }]}>
                <View style={[st.previewBar, { backgroundColor: p.preview[1] }]} />
                <View style={[st.previewDot, { backgroundColor: p.preview[2] }]} />
                <View style={[st.previewLine, { backgroundColor: p.preview[1], opacity: 0.25 }]} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
                <View style={[st.radio, active && st.radioOn]}>{active ? <View style={st.radioDot} /> : null}</View>
                <Text style={[st.name, active && { color: colors.accent }]} numberOfLines={1}>{getLang() === 'en' ? p.nameEn : p.name}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <Text style={[st.label, { marginTop: 16 }]}>{tr('Ngôn ngữ')}</Text>
      <Segmented
        value={prefs.lang}
        onChange={(l) => l !== prefs.lang && choose({ lang: l })}
        options={[{ label: 'Tiếng Việt', value: 'vi' }, { label: 'English', value: 'en' }]} // không dùng cờ emoji: Windows hiện thành chữ "VN"/"GB"
      />
      <Hint>{tr('App sẽ tải lại để áp dụng.')}</Hint>
    </Card>
  );
}

const st = {
  label: { color: colors.muted, fontSize: 12.5, fontWeight: '700', marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: { flexGrow: 1, flexBasis: 120, borderWidth: 1, borderColor: colors.line, borderRadius: 16, padding: 10, backgroundColor: colors.surface },
  swatchActive: { borderColor: colors.accent, borderWidth: 2, padding: 9 },
  preview: { height: 64, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(0,0,0,0.06)' },
  previewBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 22 },
  previewDot: { position: 'absolute', left: 32, top: 12, width: 26, height: 26, borderRadius: 8 },
  previewLine: { position: 'absolute', left: 32, right: 10, bottom: 12, height: 8, borderRadius: 4 },
  radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.accent },
  radioDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent },
  name: { color: colors.text, fontSize: 13, fontWeight: '700', flexShrink: 1 },
};
