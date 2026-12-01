# HƯỚNG DẪN — ESP32 Smart Garage (ESP32 · MQTT · Cloud · App React Native)

> Đồ án Lập trình di động 2. Hệ thống giám sát và điều khiển nhà xe: cắm điện ESP32 là chạy, điện thoại ở bất kỳ đâu đăng nhập tài khoản là dùng được.
> **Link app (web):** https://smart-garage-app.vercel.app · **Mã nguồn:** https://github.com/VietAnh-2481/Smart-Garage

---

## 1. Kiến trúc

```
 ┌──────────────┐  MQTT TLS 8883   ┌──────────────────────┐  WSS 8084 (realtime, tài khoản chỉ đọc)
 │ ESP32        │─────────────────▶│ EMQX Cloud (broker)  │──────────────────────────────┐
 │ cảm biến,    │◀─────────────────│ garage/esp32/...     │◀──── publish lệnh QoS 1 ───┐ │
 │ relay, RFID, │  lệnh, danh sách │                      │                             │ ▼
 │ servo cửa    │  thẻ (retain)    └──────────────────────┘                      ┌──────┴────────────┐
 └──────┬───────┘                                                                │ App React Native  │
        │ HTTPS 30 giây/lần + khi có sự kiện: POST /api/v1/ingest                │ (Expo: iPhone +   │
        ▼                                                                        │  web trên Vercel) │
 ┌──────────────────────────────────────────────┐   REST /api/v1 + JWT           └───────────────────┘
 │ Vercel: Backend serverless (Node.js/Express) │◀──────────────────────────────────────┘
 │ + Postgres (Neon): tài khoản, thẻ, lịch sử   │   đăng nhập · lệnh · lịch sử · quản lý thẻ/tài khoản
 └──────────────────────────────────────────────┘
```

| Luồng | Đường đi |
|---|---|
| Dữ liệu realtime | ESP32 → `garage/esp32/state` (2 giây/lần, retain) → EMQX → app (wss, tài khoản `viewer`) |
| Lệnh điều khiển | App → `POST /api/v1/devices/esp32/control` (JWT) → Vercel kiểm tra quyền, ghi lịch sử → publish QoS 1 `cmd/control` → ESP32 |
| Lịch sử | ESP32 → `POST /api/v1/ingest/state` và `/ingest/event` (header `X-Device-Key`) → Postgres |
| Thẻ RFID | Admin duyệt thẻ trên app → Vercel publish danh sách lên `cmd/cards` (retain) → ESP32 lưu vào flash |

**Vì sao app nhận realtime thẳng từ broker mà lệnh lại qua Vercel?** Vercel chỉ chạy hàm ngắn theo từng request, không giữ được kết nối MQTT/WebSocket lâu dài. Realtime đi thẳng broker cho nhanh (tài khoản chỉ đọc, chỉ cấp sau khi đăng nhập). Lệnh đi qua Vercel để kiểm tra quyền và ghi lịch sử ai đã điều khiển.

**Topic MQTT**

| Topic | Hướng | Nội dung | QoS / Retain |
|---|---|---|---|
| `garage/esp32/state` | ESP32 → app | JSON trạng thái: nhiệt độ, độ ẩm, quạt, đèn, bảo vệ, cửa, thẻ… | 0, **retain** |
| `garage/esp32/status` | ESP32 → app | `online` / `offline` (Last Will) | 1, **retain** |
| `garage/esp32/event` | ESP32 → app | Sự kiện: quẹt thẻ, cảnh báo, báo động, lệnh | 0 |
| `garage/esp32/cmd/control` | máy chủ/app → ESP32 | `{"fan":true}` `{"mode":"AUTO"}` `{"ringMode":"ON"}` `{"door":"OPEN"}` hẹn giờ | **1** |
| `garage/esp32/cmd/security` | máy chủ/app → ESP32 | `{"armed":true}` | **1** |
| `garage/esp32/cmd/cards` | máy chủ → ESP32 | Danh sách thẻ hợp lệ, mỗi dòng `UID\|Tên chủ thẻ` | 1, **retain** |

**Thư mục**

```
SmartGarageApp/
├── App.js, src/                ← LAB 3: app React Native (Expo) — chạy điện thoại và web
│   ├── screens/                ← Login, Tổng quan, Quạt, Đèn, An ninh, Thẻ, Lịch sử, Cài đặt
│   ├── components/             ← Card, Button, DoorCard, MiniChart...
│   ├── hooks/                  ← useBackendDevice (Cloud), useMqttDevice (MQTT trực tiếp)
│   └── services/               ← apiService, mqttService (Paho), validators, lưu trữ an toàn
├── api/index.js, vercel.json   ← điểm vào serverless trên Vercel
├── backend/src/                ← REST API (Express): auth, devices, ingest, cards, db (Postgres)
├── backend/tests/api.test.js   ← 17 test API tự động
├── broker/                     ← LAB 2: Mosquitto (mosquitto.conf, aclfile, tạo tài khoản)
├── esp32/                      ← LAB 1: firmware + secrets.example.h
├── docs/so-do-mach.svg/.png    ← sơ đồ đấu nối
└── TEST_CASES.md               ← test plan, 47 test case tiếng Anh, bug report, tổng kết
```

---

## 2. Tài khoản và phân quyền

| Vai trò | Được làm |
|---|---|
| **admin** | Mọi chức năng điều khiển · duyệt/từ chối đăng ký · tạo tài khoản admin/client · khoá, xoá, đổi quyền · duyệt/thêm/khoá thẻ RFID · xem toàn bộ lịch sử ra vào |
| **client** | Xem số liệu, điều khiển thiết bị, xem lịch sử · đăng ký thẻ của mình · xem lượt ra vào của mình |

- Người mới bấm **Đăng ký** → tài khoản *chờ duyệt* (chưa đăng nhập được) → admin bấm **Duyệt** ở Cài đặt.
- Admin khoá tài khoản → mất quyền **ngay lập tức** (máy chủ kiểm tra trạng thái ở mỗi request), thẻ của người đó cũng hết hiệu lực trên ESP32.
- Luôn phải còn ít nhất 1 admin; admin không tự hạ quyền/khoá chính mình.
- Mật khẩu lưu băm bcrypt; token JWT 7 ngày, lưu mã hoá (SecureStore) trên điện thoại.
- Tài khoản mặc định khi database trống: `admin` / mật khẩu đặt ở biến `ADMIN_PASS` — **đổi ngay** trong Cài đặt → Đổi mật khẩu.

---

## 3. Chạy demo (khi mọi thứ đã cài đặt)

1. **Cắm ESP32** vào củ sạc 5V ≥ 2A. Khoảng 20 giây: OLED hiện tên Wi-Fi và IP, mạch tự kết nối EMQX.
2. Mở **https://smart-garage-app.vercel.app** (hoặc Expo Go) → đăng nhập. Header hiện 3 chấm xanh **Máy chủ · Broker · ESP32**.
3. Kịch bản gợi ý:
   - Tổng quan: nhiệt độ/độ ẩm realtime, biểu đồ.
   - Quạt: MANUAL → bật quạt → relay đóng, LED đỏ sáng.
   - Quẹt **thẻ hợp lệ** → bíp 1 tiếng, OLED "XIN CHÀO <tên>", lịch sử ra vào ghi tên chủ thẻ.
   - Quẹt **thẻ lạ** lần 1 → bíp 2 tiếng, LED vàng (cảnh báo); lần 2 → còi hú, LED đỏ (báo động); quẹt thẻ hợp lệ để tắt.
   - Đăng ký tài khoản mới trên điện thoại khác → admin duyệt → đăng nhập được.
   - An ninh: bật bảo vệ → vẫy tay trước PIR → báo động.
   - Lịch sử: thống kê 24 giờ, biểu đồ từ database, lịch sử lệnh (ai gửi, lúc nào).

**Mang mạch tới nơi có Wi-Fi khác:** sau ~60 giây không vào được Wi-Fi cũ, ESP32 phát Wi-Fi **`SmartGarage-Setup`** (mật khẩu `12345678`). Điện thoại vào Wi-Fi đó → trang cài đặt tự mở (hoặc vào `192.168.4.1`) → chọn Wi-Fi, nhập mật khẩu. Giữ nút **BOOT 3 giây** để xoá Wi-Fi đã lưu. Mạng trường chặn thì dùng hotspot điện thoại (bật "Tối đa hoá tương thích" trên iPhone để phát 2.4 GHz).

---

## 4. Cài đặt từ đầu (làm 1 lần)

### 4.1 Broker EMQX Cloud
1. https://www.emqx.com/en/cloud → đăng ký → **EMQX Broker → New → Serverless**, vùng **Asia–Pacific**, Spend Limit **0** (chỉ dùng quota miễn phí).
2. Trang Overview: chép **Address** (`xxxx.ala.asia-southeast1.emqxsl.com`), cổng **8883** (MQTT TLS) và **8084** (WebSocket TLS).
3. **Access Control → Authentication**: tạo `esp32`, `backend`, `viewer` (thêm `app` nếu muốn demo chế độ MQTT trực tiếp).
4. **Access Control → Authorization** (khuyến nghị): `viewer` chỉ Subscribe `garage/esp32/#`, Deny Publish `#`.

### 4.2 Vercel + Neon
1. https://vercel.com → Import repo **Smart-Garage** (Root Directory = thư mục gốc; `vercel.json` đã cấu hình build `npx expo export -p web`, output `dist`, API ở `api/`).
2. Tab **Storage → Create Database → Neon** (Free, Singapore) → Connect vào project (tự thêm `DATABASE_URL`).
3. **Settings → Environment Variables** (Production):

| Biến | Giá trị |
|---|---|
| `JWT_SECRET` | chuỗi ngẫu nhiên dài |
| `ADMIN_USER` / `ADMIN_PASS` | tài khoản admin đầu tiên |
| `DEVICE_KEY` | chuỗi bí mật, giống `SECRET_DEVICE_KEY` trong firmware |
| `MQTT_URL` | `mqtts://<address>:8883` |
| `MQTT_USER` / `MQTT_PASS` | tài khoản `backend` |
| `MQTT_WS_URL` | `wss://<address>:8084/mqtt` |
| `MQTT_WEB_USER` / `MQTT_WEB_PASS` | tài khoản `viewer` (chỉ đọc) |

4. Deploy lại → mở `https://<tên>.vercel.app/api/v1/health` phải thấy `{"ok":true,"db":true}`. Bảng dữ liệu và tài khoản admin được tạo tự động.

Cập nhật sau này: `git push` (nếu đã nối GitHub) hoặc `npx vercel deploy --prod`.

### 4.3 Nạp firmware ESP32
1. Arduino IDE → Library Manager: **PubSubClient**, **WiFiManager** (tzapu), U8g2, DHT sensor library, MFRC522, Adafruit NeoPixel.
2. Copy `esp32/secrets.example.h` thành `esp32/secrets.h`, điền Address EMQX, mật khẩu `esp32`, `DEVICE_KEY`. (File này không đưa lên GitHub.)
3. Tools → Board **ESP32 Dev Module** · **Partition Scheme: Huge APP (3MB No OTA)** (bắt buộc, firmware có TLS + WiFiManager) · Port COMx → Upload.
4. Serial Monitor 115200 phải thấy `[MQTT] Dang ket noi ...emqxsl.com:8883 ... thanh cong` và `Da cap nhat danh sach the: N the hop le`.

Sơ đồ đấu nối: `docs/so-do-mach.png`.

### 4.4 App trên điện thoại (Expo Go)
```
npm install
npx expo start --tunnel
```
Quét QR bằng Expo Go → đăng nhập (địa chỉ máy chủ cloud đã gắn sẵn trong `src/config.js`).
Bản web: `npx expo export -p web` → thư mục `dist` (Vercel tự build khi deploy).

---

## 5. Bài lab 2 — Mosquitto trên laptop (trình bày cài đặt, cấu hình, ACL)

Mosquitto vẫn giữ để trình bày tiêu chí B (broker tự cài, phân quyền theo topic):
1. Cài Mosquitto → chạy `broker/mo_tuong_lua.bat` (Run as administrator).
2. `broker/tao_tai_khoan.bat` → tạo file `passwd` (băm) cho `esp32`, `app`, `backend`, `admin`.
3. `broker/chay_broker.bat` → nghe cổng **1883** (MQTT) và **9001** (WebSocket), log ở `broker/mosquitto.log`.
4. `mosquitto.conf`: `allow_anonymous false`, `password_file`, `acl_file`, persistence, log.
5. `aclfile`: `esp32` chỉ ghi `state/status/event`, đọc `cmd/#`; `app`/`backend` đọc `garage/esp32/#`, chỉ ghi `cmd/#`; `admin` toàn quyền `garage/#`.
6. Cho ESP32 dùng Mosquitto: trong firmware đặt `#define MQTT_DUNG_TLS 0`, sửa `MQTT_HOST` = IP laptop, nạp lại. App: giữ logo 3 giây ở màn hình đăng nhập → "MQTT trực tiếp" → IP laptop, cổng 9001, TLS tắt, `app/app123`.

Kiểm thử bằng MQTTX: đăng nhập sai bị từ chối; `app` publish vào `garage/esp32/state` bị ACL chặn (TC-BRK-002, TC-BRK-003).

---

## 6. Kiểm thử
- `TEST_CASES.md`: test plan, 47 test case (App, E2E, Broker, Firmware, API), 3 bug report, bảng tổng kết.
- Test API tự động:
  ```
  cd backend
  $env:BASE_URL="https://smart-garage-app.vercel.app"; $env:DEVICE_KEY="<device key>"; npm test
  ```
  Kết quả mong đợi `ℹ pass 17 · ℹ fail 0`. Test tự tạo và tự xoá tài khoản/thẻ thử.

---

## 7. Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| `/api/v1/health` báo `db:false` | Chưa gắn Neon hoặc chưa deploy lại sau khi gắn |
| App: chấm Broker đỏ | Sai `MQTT_WS_URL` (phải `wss://...:8084/mqtt`) hoặc `MQTT_WEB_USER/PASS` |
| Gửi lệnh báo "ESP32 đang offline" | ESP32 không gửi được lên `/ingest` 90 giây: xem Serial (`[BACKEND] ... HTTP 401` = sai `DEVICE_KEY`) |
| Gửi lệnh báo 502 | Sai `MQTT_URL/USER/PASS` trên Vercel |
| Serial `[MQTT] ... ma loi=5` | Sai tài khoản/mật khẩu MQTT trong `secrets.h` |
| Biên dịch báo "Sketch too big" | Chưa chọn Partition Scheme **Huge APP** |
| Upload báo "COM3 busy / Access denied" | Đóng Serial Monitor của Arduino IDE |
| ESP32 không vào Wi-Fi | Wi-Fi phải 2.4 GHz; cài lại qua `SmartGarage-Setup` |
| Quẹt thẻ đã duyệt vẫn báo thẻ lạ | Tab Thẻ → "Gửi lại danh sách thẻ xuống ESP32"; xem Serial có `Da cap nhat danh sach the` |
| Servo làm ESP32 khởi động lại | Thêm tụ 100–470µF giữa 5V–GND, dùng củ sạc ≥ 2A |

---

## 8. Đối chiếu phiếu chấm

| Tiêu chí | Đáp ứng bằng |
|---|---|
| A1 Giao diện | Màn hình đăng nhập/đăng ký, 7 tab, trạng thái kết nối luôn hiện, web căn giữa trên máy tính |
| A2 Kết nối broker | App subscribe `state/status/event` qua wss (Paho); chế độ MQTT trực tiếp publish QoS 1 `cmd/*` |
| A3 Realtime + điều khiển | ~2 giây/lần; quạt, LED, hẹn giờ, bảo vệ, còi, cửa gara, thẻ RFID |
| A4 Mã nguồn | Tách `services/` `hooks/` `components/` `screens/`, chú thích tiếng Việt |
| A5 Xử lý lỗi | Tự kết nối lại 2→15 giây, giữ dữ liệu cuối, kiểm tra dữ liệu nhập, chặn lệnh khi offline, LWT |
| B1 Cài đặt broker | Mosquitto (`mosquitto.conf`) + EMQX Cloud |
| B2 Pub/Sub, QoS, retain | QoS 1 cho lệnh, retain cho state/status/cards, LWT, nhiều client đồng thời |
| B3 Bảo mật | Không cho ẩn danh, mật khẩu băm, ACL theo topic (Mosquitto), TLS 8883/8084 (EMQX), JWT + phân quyền admin/client |
| B4 Kiểm thử | `TEST_CASES.md`, 17 test API tự động, `mosquitto.log`, log Vercel |
| C1 Phần cứng | `docs/so-do-mach.png` |
| C2 Cảm biến/điều khiển | DHT11, PIR, ánh sáng, RC522, relay, LED, còi, vòng LED, servo, OLED |
| C3 Wi-Fi + broker | WiFiManager, MQTT TLS, tự kết nối lại, gửi lịch sử HTTPS |
| C4 Mã nguồn, xử lý lỗi | Không dùng `delay()` trong loop, lưu thẻ vào flash, tự mở trang cài Wi-Fi khi mất mạng |

---

## 9. Câu hỏi thường gặp khi bảo vệ
- **Retain là gì?** Broker giữ bản tin cuối của topic; client mới subscribe nhận ngay (app mở là có số liệu, ESP32 khởi động là có danh sách thẻ).
- **Last Will (LWT)?** ESP32 đăng ký sẵn bản tin `offline` khi kết nối; mất điện/mạng thì broker tự gửi thay.
- **QoS 0 vs 1?** 0: gửi một lần, có thể mất (state 2 giây/lần, mất 1 bản không sao). 1: chờ broker xác nhận PUBACK, đảm bảo tới ít nhất 1 lần (lệnh điều khiển).
- **`setInsecure()` có an toàn?** Kết nối vẫn được mã hoá TLS nhưng ESP32 không kiểm tra chứng chỉ máy chủ. Bản thương mại sẽ nạp chứng chỉ CA (EMQX cho tải ở trang Overview).
- **Vì sao 2 broker?** Mosquitto để trình bày việc tự cài đặt/cấu hình/ACL (Bài lab 2); EMQX Cloud để thiết bị dùng được qua Internet mà không cần bật laptop.
- **Hướng phát triển:** thông báo đẩy về điện thoại, camera ESP32-CAM, nhận diện biển số, cập nhật firmware từ xa (OTA), pin dự phòng.
