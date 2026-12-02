// =====================================================================
// cardSync.js — Gửi danh sách thẻ hợp lệ xuống ESP32 qua MQTT.
// Topic garage/esp32/cmd/cards, QoS 1, RETAIN: ESP32 kết nối lúc nào cũng nhận bản mới nhất,
// lưu vào bộ nhớ flash để mất mạng / khởi động lại vẫn nhận đúng thẻ.
// Định dạng gọn (ESP32 không cần thư viện JSON), mỗi dòng một thẻ:
//   1D 34 E9 00|Nguyễn Văn A
//   A1 B2 C3 D4|Trần Thị B
// Chỉ gồm thẻ đang dùng (active), chủ thẻ KHÔNG khoá, của tài khoản đang dùng (active).
// =====================================================================
const config = require('./config');
const { query } = require('./db');
const { publishOnce } = require('./mqttPublish');

const MAX_CARDS = 20; // vừa bộ đệm MQTT 2 KB của ESP32

// Bỏ ký tự phân cách và ký tự làm hỏng JSON trạng thái trên ESP32
const cleanName = (s) => String(s || '').replace(/[|\r\n"\\]/g, ' ').trim().slice(0, 24) || 'Khong ten';

async function buildCardList() {
  const rows = await query(
    `SELECT c.uid, COALESCE(NULLIF(u.full_name, ''), u.username) AS name
     FROM cards c JOIN users u ON u.id = c.owner_id
     WHERE c.status = 'active' AND u.status = 'active' AND c.locked = false
     ORDER BY c.id LIMIT $1`,
    [MAX_CARDS]
  );
  return rows.map((r) => `${r.uid}|${cleanName(r.name)}`).join('\n');
}

// Trả về { synced: true, count } hoặc { synced: false, error } — không ném lỗi,
// để thao tác chính (duyệt thẻ, khoá tài khoản...) vẫn thành công khi broker tạm lỗi.
async function syncCardsToDevice() {
  try {
    const list = await buildCardList();
    // Danh sách rỗng gửi "-" (MQTT retain với nội dung rỗng nghĩa là XOÁ bản tin giữ lại)
    await publishOnce(config.topics.cmdCards, list || '-', { retain: true });
    return { synced: true, count: list ? list.split('\n').length : 0 };
  } catch (e) {
    console.error('[THE] Không gửi được danh sách thẻ:', e.message);
    return { synced: false, error: e.message };
  }
}

module.exports = { syncCardsToDevice, MAX_CARDS };
