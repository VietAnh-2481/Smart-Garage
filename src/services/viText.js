// viText.js — đổi tin nhắn ESP32 (OLED/firmware viết không dấu) sang tiếng Việt có dấu để hiện trong app
// Tin nhắn ESP32 (không dấu) -> tiếng Việt có dấu cho dễ đọc
const VI = [
  [/^PHAT HIEN CHUYEN DONG khi dang bat bao ve!?/i, 'Phát hiện chuyển động trong gara khi đang bật bảo vệ'],
  [/^Xe roi cho do (P\d) khi dang bat bao ve!?/i, 'Xe rời chỗ đỗ $1 khi đang bật bảo vệ'],
  [/^Co xe vao cho do (P\d) \(con (\d+)\/(\d+) cho trong\)/i, 'Có xe vào chỗ đỗ $1 (còn $2/$3 chỗ trống)'],
  [/^Xe roi cho do (P\d) \(do (\d+) phut\)/i, 'Xe rời chỗ đỗ $1 (đã đỗ $2 phút)'],
  [/^Mo cua gara \((.*)\)/i, 'Mở cửa gara ($1)'],
  [/^Dong cua gara \((.*)\)/i, 'Đóng cửa gara ($1)'],
  [/^Khong dong cua \((.*)\): co vat can o loi vao/i, 'Không đóng cửa ($1): có vật cản ở lối vào'],
  [/^Phat hien vat can khi dang dong cua - MO LAI \(chong kep\)/i, 'Có vật cản khi đang đóng cửa — tự mở lại (chống kẹp)'],
  [/^Tam tat bao ve khi mo cua.*/i, 'Tạm tắt bảo vệ khi mở cửa'],
  [/^Tu dong BAT LAI BAO VE sau khi dong cua/i, 'Tự bật lại bảo vệ sau khi đóng cửa'],
  [/^Bat bao ve tu xa.*/i, 'Bật bảo vệ từ xa'],
  [/^Tat bao ve \/ tat coi tu xa/i, 'Tắt bảo vệ / tắt còi từ xa'],
  [/^(.*) \(the (.*)\) da TAT BAO DONG/i, '$1 (thẻ $2) đã tắt báo động'],
  [/^(.*) \(the (.*)\) - QUET THE/i, '$1 quẹt thẻ $2'],
  [/^The KHONG hop le (\S+ \S+ \S+ \S+) - canh bao lan (\d+).*/i, 'Thẻ không hợp lệ $1 — cảnh báo lần $2'],
  [/^Quet the KHONG hop le (\S+ \S+ \S+ \S+) lan (\d+) - BAO DONG!?/i, 'Quẹt thẻ không hợp lệ $1 lần $2 — báo động!'],
  [/^Da cap nhat danh sach the: (\d+) the hop le/i, 'Đã cập nhật danh sách thẻ: $1 thẻ hợp lệ'],
  [/^ESP32 da ket noi broker/i, 'ESP32 đã kết nối máy chủ MQTT'],
  [/^Da tat quat theo lich hen/i, 'Đã tắt quạt theo lịch hẹn'],
  [/^Da tat den theo lich hen/i, 'Đã tắt đèn theo lịch hẹn'],
  [/^Da thuc hien lenh tu .*/i, 'Thiết bị đã thực hiện lệnh từ app'],
  [/^Bo qua lenh khong hop le.*/i, 'Thiết bị bỏ qua một lệnh không hợp lệ'],
];
export const viMsg = (m) => { for (const [re, out] of VI) if (re.test(m)) return m.replace(re, out); return m; };
