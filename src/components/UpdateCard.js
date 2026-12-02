// =====================================================================
// UpdateCard.js — "Phiên bản & cập nhật" (cập nhật qua mạng bằng EAS Update)
//   - Hiện phiên bản app + bản cập nhật đang chạy
//   - Bấm "Kiểm tra cập nhật": có bản mới -> tải về -> bấm "Cập nhật ngay" để khởi động lại vào bản mới
//   - Không cần build lại / cài lại APK khi chỉ đổi giao diện, chữ, logic JS
//     (đổi thư viện native, quyền, icon, app.json phần native -> vẫn phải build bản mới)
// =====================================================================
import React, { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import * as Updates from 'expo-updates';
import Constants from 'expo-constants';
import appJson from '../../app.json';
import { Button, Card, Hint } from './ui';
import { colors } from '../theme';

// Lấy từ app.json ("2.1.0" -> hiện "2.1"; "2.1.1" giữ nguyên). Mọi chỗ hiện phiên bản đều dùng biến này.
export const APP_VERSION = (Constants.expoConfig?.version || appJson.expo.version).replace(/\.0$/, '');

function fmt(d) {
  if (!d) return '';
  try { return new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); } catch (e) { return ''; }
}

export default function UpdateCard() {
  const [state, setState] = useState('idle'); // idle | checking | downloading | ready | latest | error
  const [err, setErr] = useState('');
  const enabled = Platform.OS !== 'web' && Updates.isEnabled && !__DEV__;
  const running = Updates.isEmbeddedLaunch ? 'Bản gốc khi cài app' : `Bản cập nhật ${fmt(Updates.createdAt)}`;

  const check = async () => {
    setErr('');
    try {
      setState('checking');
      const r = await Updates.checkForUpdateAsync();
      if (!r.isAvailable) { setState('latest'); return; }
      setState('downloading');
      await Updates.fetchUpdateAsync();
      setState('ready');
    } catch (e) {
      setErr(e?.message || String(e));
      setState('error');
    }
  };

  return (
    <Card title="Phiên bản & cập nhật">
      <View style={st.row}>
        <View style={{ flex: 1 }}>
          <Text style={st.ver}>SmartGarage · Version {APP_VERSION}</Text>
          <Text style={st.sub}>{enabled ? running : Platform.OS === 'web' ? 'Bản web luôn là mới nhất khi tải lại trang' : 'Bản phát triển (Expo Go / dev) — không dùng cập nhật qua mạng'}</Text>
        </View>
      </View>

      {enabled ? (
        <View style={{ marginTop: 12 }}>
          {state === 'ready' ? (
            <>
              <Text style={[st.msg, { color: colors.green }]}>Đã tải xong bản mới. Bấm để khởi động lại và dùng ngay.</Text>
              <Button title="Cập nhật ngay" onPress={() => Updates.reloadAsync()} />
            </>
          ) : (
            <>
              {state === 'latest' ? <Text style={[st.msg, { color: colors.green }]}>Bạn đang dùng bản mới nhất.</Text> : null}
              {state === 'error' ? <Text style={[st.msg, { color: colors.red }]}>Không kiểm tra được: {err}</Text> : null}
              <Button title={state === 'checking' ? 'Đang kiểm tra...' : state === 'downloading' ? 'Đang tải bản mới...' : 'Kiểm tra cập nhật'}
                onPress={check} loading={state === 'checking' || state === 'downloading'} disabled={state === 'checking' || state === 'downloading'} />
            </>
          )}
          <Hint style={{ marginTop: 8 }}>App cũng tự tải bản mới mỗi lần mở; lần mở sau sẽ dùng bản đó.</Hint>
        </View>
      ) : null}
    </Card>
  );
}

const st = {
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ver: { color: colors.text, fontWeight: '900', fontSize: 15 },
  sub: { color: colors.muted, fontSize: 12.5, marginTop: 2 },
  msg: { fontWeight: '700', fontSize: 13, marginBottom: 8 },
};
