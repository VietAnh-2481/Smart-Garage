import { registerRootComponent } from 'expo';
import React, { useEffect, useState } from 'react';
import { applyPalette } from './src/theme';
import { setLang } from './src/i18n';
import { loadPrefs } from './src/services/prefs';

// Đọc bộ màu + ngôn ngữ đã lưu, áp dụng xong mới nạp App (require trễ)
// -> mọi StyleSheet trong các màn hình được tạo với đúng màu đã chọn.
function Boot() {
  const [App, setApp] = useState(null);
  useEffect(() => {
    loadPrefs().then((p) => {
      applyPalette(p.theme);
      setLang(p.lang);
      setApp(() => require('./App').default);
    });
  }, []);
  return App ? <App /> : null;
}

registerRootComponent(Boot);
