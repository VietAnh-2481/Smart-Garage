// =====================================================================
// i18n.js — Đa ngôn ngữ Việt / Anh.
//   tr('Tổng quan') -> 'Overview' khi chọn English; tiếng Việt là bản gốc.
//   Ngôn ngữ được đặt lúc mở app (index.js) trước khi nạp các màn hình.
// =====================================================================
let lang = 'vi';
export const setLang = (l) => { lang = l === 'en' ? 'en' : 'vi'; };
export const getLang = () => lang;

const EN = {
  // Menu & khung
  'Tổng quan': 'Overview', 'Quạt thông gió': 'Ventilation', 'Chiếu sáng': 'Lighting', 'An ninh': 'Security',
  'Đặt chỗ đỗ': 'Parking booking', 'Bãi đỗ & đặt chỗ': 'Parking & booking', 'Thẻ ra vào': 'Access cards', 'Lịch sử': 'History', 'Cài đặt': 'Settings',
  'Giới thiệu & liên hệ': 'About & contact', 'Điều khiển': 'Controls', 'Ra vào': 'Access', 'Tài khoản': 'Account',
  'Trực tuyến': 'Online', 'Mất kết nối': 'Offline', 'Quản trị viên': 'Administrator', 'Người dùng': 'User',
  'Thoát': 'Sign out', 'Máy chủ': 'Server', 'Không đăng nhập': 'Not signed in',
  'Mất kết nối — đang thử lại...': 'Connection lost — retrying...', 'Thiết bị đang offline.': 'Device is offline.',
  'Xem thêm': 'More', 'Thu gọn': 'Less', 'Thanh toán': 'Payment',

  // Tổng quan
  'Điều khiển nhanh': 'Quick controls', 'Khí hậu trong nhà xe': 'Garage climate', 'Ra vào gần đây': 'Recent activity',
  'Tất cả ›': 'All ›', 'Nhiệt độ': 'Temperature', 'Độ ẩm': 'Humidity', 'Cửa gara': 'Garage door', 'Quạt': 'Fan',
  'Đèn': 'Light', 'Bảo vệ': 'Security', 'Bãi đỗ P1': 'Parking P1', 'Đang mở': 'Open', 'Đã đóng': 'Closed',
  'Đang mở...': 'Opening...', 'Đang đóng...': 'Closing...', 'Đang chạy': 'Running', 'Đang tắt': 'Off',
  'Đang sáng': 'On', 'Đang bật': 'Armed', 'BÁO ĐỘNG!': 'ALARM!', 'Còn trống': 'Available', 'Đã có xe': 'Occupied',
  'Chạm để mở': 'Tap to open', 'Thủ công': 'Manual', 'Yên tĩnh': 'Quiet', 'Có chuyển động': 'Motion detected',
  'Chạm để tắt còi': 'Tap to silence', 'Chạm để đặt chỗ': 'Tap to book', 'Bãi đầy': 'Full',
  'Còn chỗ trống': 'Spaces available', 'Bãi đã đầy': 'Parking full', 'Đang báo động': 'Alarm active',
  'Thiết bị offline': 'Device offline', 'Mở cửa gara': 'Open garage', 'Đóng cửa': 'Close door', 'Đang gửi...': 'Sending...',
  'Cửa đang mở': 'Door open', 'Cửa đã đóng': 'Door closed', 'Bảo vệ đang bật': 'Security armed', 'Bảo vệ đang tắt': 'Security off',
  'TRỰC TIẾP': 'LIVE', 'Xe vào': 'Car in', 'Xe ra': 'Car out', 'Quẹt thẻ': 'Card scan', 'Thẻ lạ': 'Unknown card',
  'Báo động': 'Alarm', 'Bãi xe': 'Parking', 'Chưa có lượt ra vào.': 'No activity yet.', 'Đang tải...': 'Loading...',
  'Nhà xe N7-ST23A': 'Garage N7-ST23A', 'Chào buổi sáng': 'Good morning', 'Chào buổi trưa': 'Good afternoon',
  'Chào buổi chiều': 'Good afternoon', 'Chào buổi tối': 'Good evening', 'Tự đóng khi xe qua': 'Closes after the car passes',
  'Có xe ở cửa': 'Car at the door', 'Tự động theo trời': 'Auto by daylight', 'Luôn bật': 'Always on',
  'QUẠT ĐANG CHẠY': 'FAN RUNNING', 'ỔN ĐỊNH': 'STABLE', 'Kết nối': 'Connection', 'Thiết bị & chân GPIO': 'Devices & GPIO pins',
  'Chưa có': 'N/A', 'chỗ trống': 'spaces free', 'Bản đồ & địa chỉ': 'Map & address', 'Hồ sơ': 'Profile', 'Tài khoản của tôi': 'My account', 'Thông báo': 'Notifications', 'Bản đồ': 'Map', 'Bãi đỗ': 'Parking', 'Đã đầy': 'Full', 'Còn': '', 'chỗ': 'free', 'có xe': 'taken', 'trống': 'free', 'Chưa có dữ liệu': 'No data yet', 'Sẵn sàng cho xe vào': 'Ready for a car',

  // Trang trước đăng nhập
  'Tiện ích': 'Features', 'Quy trình': 'How it works', 'Liên hệ': 'Contact', 'Đăng ký': 'Sign up', 'Đăng nhập': 'Sign in',
  'Chào mừng trở lại': 'Welcome back', 'Tạo tài khoản mới': 'Create an account', 'Khôi phục mật khẩu': 'Recover password',
  'Đăng nhập để điều khiển nhà xe của bạn.': 'Sign in to control your garage.',
  'Gửi yêu cầu, quản trị viên duyệt xong là dùng được.': 'Send a request — you can use it once an admin approves.',
  'Nhận mã 6 số qua email hoặc từ quản trị viên.': 'Get a 6-digit code by email or from an admin.',
  'Quên mật khẩu?': 'Forgot password?', 'Tên đăng nhập': 'Username', 'Mật khẩu': 'Password',
  'Nhập tên đăng nhập': 'Enter your username', 'Nhập mật khẩu': 'Enter your password', 'Hiện': 'Show', 'Ẩn': 'Hide',
  'Nhà xe thông minh N7-ST23A': 'Smart garage N7-ST23A', 'NHÀ XE THÔNG MINH · N7-ST23A': 'SMART GARAGE · N7-ST23A',
  'TIỆN ÍCH NỔI BẬT': 'FEATURES', 'QUY TRÌNH 3 BƯỚC': '3 EASY STEPS', 'LIÊN HỆ': 'CONTACT',
  'Bắt đầu chỉ trong vài phút': 'Get started in minutes', 'Mọi thứ một nhà xe hiện đại cần có': 'Everything a modern garage needs',
  'Đăng ký ngay': 'Sign up now', 'Cần duyệt tài khoản nhanh?': 'Need fast approval?',
  'Đỗ xe an tâm,': 'Park with peace of mind,', 'ra vào sang trọng.': 'arrive in style.',
  'Mở cửa bằng một lần quẹt thẻ, giữ chỗ trước khi về, canh chừng nhà xe 24/7 — tất cả trong một ứng dụng duy nhất trên điện thoại của bạn.':
    'Open the door with one card tap, reserve your spot before you arrive, and keep watch 24/7 — all in one app on your phone.',
  'mở cửa bằng thẻ': 'door opens by card', 'giám sát an ninh': 'security monitoring', 'điều khiển từ xa': 'remote control',
  '1 giây': '1 second', 'Mọi nơi': 'Anywhere',
  'Ra vào bằng thẻ': 'Card access', 'Đặt chỗ trước': 'Book ahead', 'An ninh 24/7': '24/7 security',
  'Quạt & đèn tự động': 'Auto fan & lights', 'Điều khiển mọi nơi': 'Control anywhere',
  'Quẹt thẻ là cửa mở, màn hình cổng chào đúng tên chủ xe.': 'Tap your card and the door opens — the gate screen greets you by name.',
  'Giữ chỗ đỗ theo giờ, biết ngay còn chỗ hay đã kín.': 'Reserve a spot by the hour and see availability instantly.',
  'Cảm biến chuyển động, thẻ lạ bị cảnh báo, còi báo động tức thì.': 'Motion sensing, unknown-card warnings and an instant siren.',
  'Nóng thì quạt chạy, tối thì đèn sáng, hẹn giờ tắt tiết kiệm điện.': 'Fan runs when hot, lights turn on when dark, timers save power.',
  'Mở cửa, xem lịch sử, nhận cảnh báo ngay trên điện thoại.': 'Open the door, check history and get alerts on your phone.',
  'Đăng ký tài khoản': 'Create an account', 'Quản trị viên duyệt': 'Admin approval', 'Dùng ngay': 'Start using it',
  'Điền họ tên, email hoặc số điện thoại — chỉ mất 1 phút.': 'Enter your name, email or phone — takes a minute.',
  'Liên hệ hotline để được duyệt nhanh và cấp thẻ ra vào.': 'Call the hotline for fast approval and an access card.',
  'Đăng nhập trên mọi điện thoại, máy tính và bắt đầu điều khiển.': 'Sign in on any phone or computer and take control.',
  'Thiết kế cho gia đình, khu trọ và văn phòng nhỏ — đơn giản để dùng, đủ thông minh để yên tâm.':
    'Built for homes, shared housing and small offices — simple to use, smart enough to trust.',
  'Gọi, nhắn Zalo hoặc gửi email kèm tên đăng nhập của bạn — quản trị viên phản hồi trong thời gian sớm nhất.':
    'Call, message on Zalo or email with your username — an admin will reply as soon as possible.',
  'Gọi điện': 'Call', 'Email': 'Email', 'Zalo': 'Zalo', 'Quản trị viên · Người phát triển': 'Administrator · Developer',

  // Giao diện & ngôn ngữ
  'Giao diện & ngôn ngữ': 'Appearance & language', 'Bộ màu': 'Color theme', 'Ngôn ngữ': 'Language',
  'Áp dụng': 'Apply', 'App sẽ tải lại để áp dụng.': 'The app will reload to apply.',
};

export function tr(s) {
  return lang === 'en' && EN[s] !== undefined ? EN[s] : s;
}
