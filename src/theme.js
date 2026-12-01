// =====================================================================
// theme.js — Bảng màu đặt tên theo vai trò (không ghi cứng mã màu trong màn hình).
// Phong cách showroom xe sang: nền trắng ngà sáng sủa, xanh navy đậm làm màu chủ đạo,
// điểm nhấn vàng champagne; mỗi chức năng có màu riêng, ô chức năng đổi nền khi bật.
// =====================================================================
export const colors = {
  // Khối tối (thanh bên, ảnh bìa) — xanh navy đêm
  dark: '#0E1A2E',
  dark2: '#18263D',
  darkLine: '#24344F',
  onDark: '#FFFFFF',
  onDarkMuted: '#A9B4C6',

  // Nền và bề mặt
  bg: '#F5F3EE',          // trắng ngà
  surface: '#FFFFFF',
  surfaceAlt: '#F3F1EC',
  sunken: '#F7F6F2',
  hover: '#EFECE5',
  line: '#E6E1D7',
  lineStrong: '#CFC8BA',

  // Chữ
  text: '#141B26',
  muted: '#677080',
  faint: '#9AA0AA',

  // Màu chủ đạo (nút chính, mục đang chọn)
  accent: '#16305A',
  accentDark: '#0E2244',
  accentSoft: 'rgba(22,48,90,0.08)',
  accentLine: 'rgba(22,48,90,0.22)',

  // Vàng champagne (điểm nhấn sang trọng)
  gold: '#B8924A',
  goldLight: '#D9BC7E',
  goldSoft: 'rgba(184,146,74,0.14)',
  goldGlow: 'rgba(217,188,126,0.12)', // vệt sáng trên nền tối / mục menu đang chọn

  // Trạng thái
  green: '#1F8A55',
  greenSoft: 'rgba(31,138,85,0.10)',
  greenLine: 'rgba(31,138,85,0.30)',
  red: '#C7363F',
  redSoft: 'rgba(199,54,63,0.09)',
  redLine: 'rgba(199,54,63,0.30)',
  orange: '#B9731A',
  orangeSoft: 'rgba(185,115,26,0.11)',

  // Màu riêng từng chức năng (ô chức năng đổi sang màu này khi bật)
  fn: {
    door: ['#1E4E8C', '#163A69'],
    fan: ['#0E8FA3', '#0A6F7F'],
    light: ['#C9962E', '#A87A1E'],
    security: ['#C7363F', '#9E2730'],
    parking: ['#1F8A55', '#176B42'],
  },

  // Tên cũ (giữ để màn hình cũ không lỗi) -> trỏ sang màu mới
  card: '#FFFFFF',
  cardDark: '#F3F1EC',
  cyan: '#16305A',
  purple: '#5B4BB7',
  button: '#FFFFFF',
  buttonActive: '#16305A',
};

// ---------------------------------------------------------------------
// Các bộ màu người dùng chọn trong Cài đặt → Giao diện.
// Chỉ ghi những màu khác bộ "Sáng sang trọng" (mặc định ở trên).
// Áp dụng lúc mở app (index.js) TRƯỚC khi nạp các màn hình, nên StyleSheet dùng đúng màu.
// ---------------------------------------------------------------------
const LIGHT = { ...colors, fn: { ...colors.fn } };

export const PALETTES = {
  light: { name: 'Sáng', nameEn: 'Light', preview: ['#F5F3EE', '#16305A', '#B8924A'] },
  dark: {
    name: 'Tối', nameEn: 'Dark', preview: ['#0B0C0F', '#15171C', '#3E8BFF'], statusBar: 'light',
    dark: '#07080A', dark2: '#15181D', darkLine: '#1E2228', onDark: '#FFFFFF', onDarkMuted: '#8B93A0',
    bg: '#0B0C0F', surface: '#15171C', surfaceAlt: '#1B1E24', sunken: '#0F1115', hover: '#1E2128', line: '#23272E', lineStrong: '#363C46',
    text: '#F3F5F8', muted: '#9AA2AE', faint: '#626A76',
    accent: '#3E8BFF', accentDark: '#2A6FE0', accentSoft: 'rgba(62,139,255,0.14)', accentLine: 'rgba(62,139,255,0.35)',
    gold: '#3E8BFF', goldLight: '#7DB2FF', goldSoft: 'rgba(62,139,255,0.14)', goldGlow: 'rgba(62,139,255,0.14)',
    green: '#2BD576', greenSoft: 'rgba(43,213,118,0.13)', greenLine: 'rgba(43,213,118,0.35)',
    red: '#FF4D57', redSoft: 'rgba(255,77,87,0.13)', redLine: 'rgba(255,77,87,0.38)', orange: '#FFB020', orangeSoft: 'rgba(255,176,32,0.13)',
    fn: { door: ['#3E8BFF', '#1F5FD1'], fan: ['#14C8E0', '#0A8FB0'], light: ['#FFB020', '#E07A00'], security: ['#FF4D57', '#C21F3A'], parking: ['#2BD576', '#119A55'] },
    card: '#15171C', cardDark: '#0F1115', cyan: '#3E8BFF', button: '#15171C', buttonActive: '#3E8BFF',
  },
  graphite: {
    name: 'Xám', nameEn: 'Gray', preview: ['#E8EAED', '#2E333B', '#9AA6B8'],
    dark: '#23272E', dark2: '#2E333B', darkLine: '#3A4049', onDark: '#FFFFFF', onDarkMuted: '#AEB6C2',
    bg: '#E8EAED', surface: '#F8F9FA', surfaceAlt: '#EEF0F2', sunken: '#F2F3F5', hover: '#E3E6EA', line: '#D7DBE0', lineStrong: '#BCC2CA',
    text: '#1B1F26', muted: '#5F6773', faint: '#959CA6',
    accent: '#2E333B', accentDark: '#1B1F26', accentSoft: 'rgba(46,51,59,0.08)', accentLine: 'rgba(46,51,59,0.24)',
    gold: '#7C8796', goldLight: '#C9D1DC', goldSoft: 'rgba(124,135,150,0.16)', goldGlow: 'rgba(201,209,220,0.12)',
    fn: { door: ['#3D5A80', '#2C4461'], fan: ['#3A8C9E', '#2A6B79'], light: ['#B08D3C', '#8C6F2C'], security: ['#B23A48', '#8C2C38'], parking: ['#3E8E63', '#2E6C4B'] },
    card: '#F8F9FA', cardDark: '#EEF0F2', cyan: '#2E333B', button: '#F8F9FA', buttonActive: '#2E333B',
  },
  green: {
    name: 'Xanh rêu', nameEn: 'Forest green', preview: ['#F4F3EC', '#1F5A45', '#C2A15A'],
    dark: '#10261E', dark2: '#18342A', darkLine: '#24463A', onDark: '#FFFFFF', onDarkMuted: '#A9C2B6',
    bg: '#F4F3EC', surface: '#FFFFFF', surfaceAlt: '#EEF1EA', sunken: '#F7F8F3', hover: '#E7ECE3', line: '#DDE3D8', lineStrong: '#C2CCBD',
    text: '#14211C', muted: '#5E6E66', faint: '#95A39B',
    accent: '#1F5A45', accentDark: '#154533', accentSoft: 'rgba(31,90,69,0.09)', accentLine: 'rgba(31,90,69,0.24)',
    gold: '#B8924A', goldLight: '#DCC189', goldSoft: 'rgba(184,146,74,0.15)', goldGlow: 'rgba(220,193,137,0.13)',
    fn: { door: ['#1F5A45', '#154533'], fan: ['#2E7D8C', '#225F6B'], light: ['#C2962E', '#9E7A22'], security: ['#B83A3F', '#922D31'], parking: ['#3E8E5C', '#2E6C45'] },
    card: '#FFFFFF', cardDark: '#EEF1EA', cyan: '#1F5A45', button: '#FFFFFF', buttonActive: '#1F5A45',
  },
};

// Ghi đè màu vào object `colors` dùng chung (gọi trước khi nạp các màn hình)
export function applyPalette(key) {
  const p = PALETTES[key] && key !== 'light' ? PALETTES[key] : null;
  Object.assign(colors, LIGHT, { fn: { ...LIGHT.fn } });
  if (p) {
    const { name, nameEn, preview, statusBar, ...vals } = p; // eslint-disable-line no-unused-vars
    Object.assign(colors, vals);
  }
  colors.statusBar = p?.statusBar || 'dark';
}

export const radius = { card: 20, tile: 22, control: 14, pill: 999 };
