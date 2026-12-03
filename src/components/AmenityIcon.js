// =====================================================================
// AmenityIcon.js — Biểu tượng nét (line icon) cho tiện ích quanh bãi xe
//   - Vẽ bằng react-native-svg (khung 24x24, nét 2px), chạy cả web lẫn điện thoại
//   - amenitySvg(): cùng hình đó dưới dạng chuỗi <svg> để ghim lên bản đồ (WebView/iframe)
//   - Đường nét dựa theo bộ Lucide (giấy phép ISC)
// =====================================================================
import React from 'react';
import Svg, { Path } from 'react-native-svg';

const PATHS = {
  market: [ // xe đẩy siêu thị
    'M7 21a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
    'M18 21a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
    'M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12',
  ],
  cafe: [ // cốc cà phê
    'M10 2v2', 'M14 2v2', 'M6 2v2',
    'M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1',
  ],
  food: [ // dao nĩa
    'M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2', 'M7 2v20',
    'M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7',
  ],
  gas: [ // cây xăng
    'M3 22h12', 'M4 9h10', 'M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18',
    'M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5',
  ],
  wash: [ // giọt nước
    'M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z',
    'M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97',
  ],
  repair: [ // cờ lê
    'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
  ],
  ev: [ // tia sét
    'M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z',
  ],
  atm: [ // tờ tiền
    'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z',
    'M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0', 'M6 12h.01', 'M18 12h.01',
  ],
  pharmacy: [ // viên thuốc
    'm10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z', 'm8.5 8.5 7 7',
  ],
};

// Màu nhấn riêng cho từng tiện ích (nền ô = màu này nhạt đi)
export const AMENITY_TINT = {
  market: '#2E8B57', cafe: '#8B5A2B', food: '#E0782F', gas: '#D64545', wash: '#2F80ED',
  repair: '#5B6B82', ev: '#D9A400', atm: '#1F9D8B', pharmacy: '#D6457A',
};

export default function AmenityIcon({ name, size = 22, color, strokeWidth = 2 }) {
  const paths = PATHS[name] || [];
  const c = color || AMENITY_TINT[name] || '#16305A';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {paths.map((d, i) => <Path key={i} d={d} />)}
    </Svg>
  );
}

// Chuỗi SVG cho ghim trên bản đồ (HTML)
export function amenitySvg(name, color, size = 16) {
  const c = color || AMENITY_TINT[name] || '#16305A';
  const body = (PATHS[name] || []).map((d) => `<path d="${d}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}
