# HƯỚNG DẪN CHI TIẾT — ESP32 Smart Garage: ESP32 → MQTT → Backend → Website & App

> Dành cho người **chưa từng làm React Native và MQTT**. Làm **đúng thứ tự** Phần 1 → 6. Mỗi phần có bước *kiểm tra*, chỉ sang phần sau khi bước kiểm tra đạt.

---

## PHẦN 0. Kiến trúc hệ thống

```
 LAB 1                    LAB 2 (máy tính)                                         FRONTEND
┌─────────────┐  TCP   ┌──────────────┐ MQTT ┌───────────────────────────────┐  HTTP+WS  ┌─────────────────┐
│ ESP32       │──1883─▶│  Mosquitto   │◀────▶│ Backend Node.js (cổng 3000)   │──────────▶│ Website (trình  │
│ DHT11, relay│        │  MQTT Broker │      │ • subscribe garage/esp32/#    │           │ duyệt) :3000    │
│ RC522, PIR, │◀───────│  passwd + ACL│      │ • lưu lịch sử SQLite          │──────────▶│ App React Native│
│ còi, LED    │  lệnh  └──────┬───────┘      │ • REST /api/v1 + JWT          │           │ (Expo Go)       │
└─────────────┘               │ WS 9001      │ • WebSocket /ws realtime      │           └────────┬────────┘
                              └──────────────┼─── chế độ "MQTT trực tiếp" của app ◀────────────────┘
                                             └───────────────────────────────┘
        Tất cả ở CÙNG MỘT MẠNG Wi-Fi (khuyên dùng hotspot iPhone). Broker và backend chạy trên cùng laptop.
```
d
**Luồng dữ liệu:**
- **ESP32 → người dùng:** ESP32 publish `state` → Mosquitto → Backend (lưu DB) → đẩy qua WebSocket → Website/App cập nhật ngay.
- **Người dùng → ESP32:** Website/App gọi `POST /api/v1/devices/esp32/control` (kèm JWT) → Backend kiểm tra lệnh, ghi lịch sử → publish `cmd/control` QoS 1 → Mosquitto → ESP32 thực hiện → gửi `state` mới.

**App có 2 chế độ** (chọn ở tab Cài đặt):
| Chế độ | Đường đi | Khi nào dùng |
|---|---|---|
| 🖥 **Qua Backend** (mặc định) | App ⇄ Backend (REST + WebSocket) ⇄ MQTT ⇄ ESP32 | Bình thường: có đăng nhập, lịch sử, dùng chung dữ liệu với website |
| 📡 **MQTT trực tiếp** | App ⇄ Mosquitto (WebSocket 9001) ⇄ ESP32 | Demo tiêu chí A2 "app subscribe/publish topic", hoặc khi backend tắt |

**Thứ tự bật mỗi buổi demo:** ① hotspot iPhone, laptop vào hotspot, `ipconfig` lấy IP → ② `broker/chay_broker.bat` → ③ `cd backend` → `npm start` → ④ cấp nguồn ESP32 → ⑤ mở website `http://IP:3000` → ⑥ `npx expo start`, mở app.

**Topic MQTT** (phải giống nhau ở cả 3 nơi):

| Topic | Ai gửi → ai nhận | Nội dung | QoS / Retain |
|---|---|---|---|
| `garage/esp32/state` | ESP32 → App | JSON trạng thái đầy đủ, mỗi 2 giây + ngay khi thay đổi | QoS 0, **retain** |
| `garage/esp32/status` | ESP32 → App | `online` / `offline` (LWT – broker tự gửi khi ESP32 mất kết nối) | QoS 1, **retain** |
| `garage/esp32/event` | ESP32 → App | Sự kiện: quét thẻ, báo động, lệnh đã thực hiện | QoS 0 |
| `garage/esp32/cmd/control` | App → ESP32 | `{"fan":true}`, `{"mode":"AUTO"}`, `{"ringMode":"ON"}`, hẹn giờ | **QoS 1** |
| `garage/esp32/cmd/security` | App → ESP32 | `{"armed":true}` / `{"armed":false}` | **QoS 1** |

**Vì sao app dùng cổng 9001 (WebSocket) còn ESP32 dùng 1883 (TCP)?** App trên điện thoại (React Native/Expo Go) không mở được kết nối TCP thô, chỉ mở được WebSocket. Mosquitto hỗ trợ cả hai cùng lúc, cùng chung topic.

**Thư mục project:**
```
SmartGarageApp/
├── esp32/esp32_SmartGarage_MQTT.ino   ← LAB 1: code ESP32 của bạn + MQTT
├── backend/                           ← BACKEND Node.js + WEBSITE
│   ├── src/server.js                  ← khởi động Express, REST, WebSocket, phục vụ website
│   ├── src/mqttBridge.js              ← subscribe MQTT, lưu DB, publish lệnh
│   ├── src/db.js                      ← SQLite: users, telemetry, events, commands
│   ├── src/routes/                    ← API đăng nhập và thiết bị
│   ├── public/index.html              ← WEBSITE dashboard
│   └── tests/api.test.js              ← kiểm thử API tự động (npm test)
├── broker/                            ← LAB 2: cấu hình Mosquitto
│   ├── mosquitto.conf                 ← cổng 1883 + 9001, bắt đăng nhập, log, persistence
│   ├── aclfile                        ← phân quyền topic cho esp32 / app / admin
│   ├── tao_tai_khoan.bat / .sh        ← tạo file mật khẩu passwd
│   ├── mo_tuong_lua.bat               ← mở cổng trên Windows Firewall
│   └── chay_broker.bat                ← chạy broker
├── App.js, src/                       ← LAB 3: app React Native (2 chế độ)
├── mock-esp32/esp32-gia-lap.js        ← ESP32 giả lập (test app khi không cắm mạch)
├── HUONG_DAN.md                       ← file này
└── TEST_CASES.md                      ← test case tiếng Anh theo mẫu môn học
```

---

## PHẦN 1. Chuẩn bị mạng Wi-Fi (làm đầu tiên — lỗi số 1 của sinh viên IoT)

Wi-Fi trường (`UDA.STUDENT`) gần như chắc chắn **chặn các thiết bị nói chuyện với nhau** → ESP32 không tới được broker trên laptop. Dùng **hotspot iPhone**:

1. iPhone: **Cài đặt → Cài đặt chung → Giới thiệu → Tên** → đổi thành tên **không dấu, không cách**, ví dụ `SmartGarage`.
2. **Cài đặt → Điểm truy cập cá nhân** → bật **Cho phép người khác kết nối**, bật **Tối đa hóa tương thích** (bắt buộc: ESP32 chỉ bắt Wi-Fi 2.4 GHz). Đặt mật khẩu dễ gõ, ví dụ `12345678`.
3. **Laptop** kết nối vào hotspot đó.
4. Tìm **IP của laptop**: Windows mở CMD gõ `ipconfig` → dòng **IPv4 Address** của card Wi-Fi, thường dạng **`172.20.10.x`**. macOS: `ipconfig getifaddr en0`.
   👉 **Ghi lại IP này — gọi là `IP_BROKER`.** Dùng cho cả ESP32 và app.

> Mỗi lần laptop kết nối lại hotspot, IP có thể đổi. Đầu buổi demo hãy kiểm tra lại bằng `ipconfig`.

---

## PHẦN 2. LAB 2 — Cài và chạy MQTT Broker (Mosquitto)

### 2.1 Cài Mosquitto (Windows)
1. Vào https://mosquitto.org/download/ → tải **mosquitto-2.x.x-install-windows-x64.exe** → cài, để đường dẫn mặc định `C:\Program Files\mosquitto`.
2. Vào thư mục `broker` của project → **chuột phải `mo_tuong_lua.bat` → Run as administrator**.
   File này mở cổng 1883, 9001 trên tường lửa **và dừng dịch vụ Mosquitto chạy ngầm** (dịch vụ mặc định chiếm cổng 1883 nhưng chỉ nghe localhost, sẽ xung đột).

*(macOS: `brew install mosquitto`, các bước sau dùng file `.sh` và lệnh `mosquitto -c mosquitto.conf -v`.)*

### 2.2 Tạo tài khoản
Nhấp đúp **`tao_tai_khoan.bat`** → tạo file `passwd` (mật khẩu được băm, không lưu dạng chữ thường) với 4 tài khoản MQTT:

| Tài khoản | Mật khẩu | Dùng cho | Quyền (aclfile) |
|---|---|---|---|
| `esp32` | `esp32pass` | ESP32 | ghi `state/status/event`, chỉ đọc `cmd/#` |
| `app` | `app123` | App (chế độ MQTT trực tiếp) | đọc `garage/esp32/#`, chỉ ghi `cmd/#` |
| `backend` | `backend123` | Backend Node.js | đọc `garage/esp32/#`, chỉ ghi `cmd/#` |
| `admin` | `admin123` | Kiểm thử bằng MQTTX | đọc/ghi `garage/#` |

> Muốn đổi mật khẩu: sửa trong file `.bat`, chạy lại, và sửa tương ứng trong code ESP32 (`MQTT_PASS`) và app (tab Cài đặt).

### 2.3 Chạy broker
Nhấp đúp **`chay_broker.bat`**. Cửa sổ hiện IP máy và các dòng:
```
mosquitto version 2.0.x starting
Opening ipv4 listen socket on port 1883.
Opening websockets listen socket on port 9001.
```
**Giữ cửa sổ này mở suốt buổi demo.** Mọi kết nối/ngắt kết nối hiện ở đây và được ghi vào `broker/mosquitto.log` → dùng làm **minh chứng** trong báo cáo.

### 2.4 ✅ Kiểm tra broker bằng MQTTX (công cụ có giao diện)
1. Tải **MQTTX**: https://mqttx.app → cài.
2. **New Connection**: Host `mqtt://` `IP_BROKER`, Port `1883`, Username `admin`, Password `admin123` → **Connect**.
3. **New Subscription** → topic `garage/#`.
4. Publish thử topic `garage/esp32/cmd/control`, nội dung `{"fan":true}` → thấy tin nhắn hiện ở khung nhận là broker chạy đúng.
5. Thử kết nối với mật khẩu sai → bị từ chối **"Not authorized"** → bảo mật hoạt động (chụp ảnh cho báo cáo).

---

## PHẦN 3. LAB 1 — Nạp code ESP32 có MQTT

File: **`esp32/esp32_SmartGarage_MQTT.ino`**. Đây là **code gốc của bạn** (giữ nguyên chân, OLED, RFID, PIR, còi, LED, website), chỉ **thêm** phần MQTT:

- Gửi trạng thái lên `garage/esp32/state` (retain) mỗi 2 giây và ngay khi có thay đổi.
- Nhận lệnh từ `cmd/control` và `cmd/security` — dùng **chung hàm xử lý** với website cũ (`xuLyLenhDieuKhien`, `xuLyLenhAnNinh`).
- **LWT**: mất điện/mất mạng → broker tự báo `offline` cho app.
- **Tự kết nối lại** Wi-Fi (10 giây/lần) và MQTT (3 giây/lần), không dùng `delay()` nên RFID/PIR/còi vẫn chạy.
- Gửi sự kiện quét thẻ, báo động lên `garage/esp32/event`.

### 3.1 Cài thư viện
Arduino IDE → **Tools → Manage Libraries** → tìm **`PubSubClient`** (tác giả *Nick O'Leary*) → Install. Các thư viện cũ (U8g2, DHT, MFRC522, NeoPixel) giữ nguyên.

### 3.2 Sửa 4 dòng đầu file
```cpp
const char* WIFI_SSID = "SmartGarage";      // tên hotspot iPhone
const char* WIFI_PASSWORD = "12345678";     // mật khẩu hotspot
const char* MQTT_HOST = "172.20.10.2";      // IP_BROKER = IP laptop (Phần 1, bước 4)
const char* MQTT_PASS = "esp32pass";        // giữ nguyên nếu không đổi ở 2.2
```

### 3.3 Nạp và ✅ kiểm tra
1. Nạp code (board ESP32 Dev Module như trước).
2. Mở **Serial Monitor, baud 115200**. Phải thấy:
   ```
   Wi-Fi da ket noi; dang dong bo gio NTP
   [MQTT] Dang ket noi 172.20.10.2:1883 ... thanh cong
   [HE_THONG] ESP32 da ket noi broker
   ```
3. Cửa sổ broker hiện `New client connected ... as esp32-smartgarage-01 (... u'esp32')`.
4. Trong MQTTX (đang subscribe `garage/#`) thấy `garage/esp32/state` cập nhật mỗi 2 giây.
5. Trong MQTTX publish `garage/esp32/cmd/control` nội dung `{"fan":true}` → **relay đóng, LED đỏ sáng, OLED hiện "QUAT: BAT · MANUAL"**.

**Nếu Serial báo `that bai, ma loi=...`:**
| Mã | Nghĩa | Sửa |
|---|---|---|
| `-2` | Không tới được broker | Sai `MQTT_HOST`, broker chưa chạy, tường lửa (chạy lại `mo_tuong_lua.bat`), ESP32 khác mạng với laptop |
| `-4` | Hết thời gian | Như trên |
| `4` | Sai tài khoản/mật khẩu | Kiểm tra `MQTT_USER`/`MQTT_PASS` và đã chạy `tao_tai_khoan.bat` |
| `5` | Không được phép | Kiểm tra `aclfile` |

---

## PHẦN 3B. Chạy BACKEND và WEBSITE

### 3B.1 Cài và chạy (cần Node.js — xem Phần 4.1 nếu chưa cài)
1. Mở Terminal (VS Code) tại thư mục project, chạy:
   ```
   cd backend
   npm install
   npm start
   ```
2. Thấy các dòng sau là chạy đúng:
   ```
   [DB] Đã tạo tài khoản mặc định: admin / Admin@123
   Backend đang chạy cổng 3000. Mở trên trình duyệt / nhập vào app:
      http://172.20.10.2:3000
   [MQTT] Đã kết nối broker mqtt://localhost:1883
   [MQTT] Đã subscribe garage/esp32/#
   ```
   **Giữ Terminal này mở.** Mỗi request API được in ra dạng `[API] POST /api/v1/devices/esp32/control -> 202 (3 ms)` → dùng làm minh chứng.
3. Windows hỏi tường lửa cho Node.js → tích **Private networks** → **Allow** (để điện thoại vào được cổng 3000).

> Cần Node.js **22.13 trở lên** (bản LTS hiện tại đều được) vì backend dùng SQLite có sẵn trong Node, không phải cài database riêng.
> Muốn đổi mật khẩu admin, chuỗi bí mật JWT, tài khoản MQTT: copy `backend/.env.example` thành `backend/.env` rồi sửa. Đổi `ADMIN_PASS` chỉ có tác dụng khi xoá thư mục `backend/data` (database tạo lại).

### 3B.2 Mở website dashboard
- Trên laptop: http://localhost:3000
- Trên điện thoại/máy khác cùng mạng: `http://IP_BROKER:3000`

Đăng nhập **admin / Admin@123**. Website có: 4 thẻ số liệu realtime, biểu đồ nhiệt độ/độ ẩm từ database, thống kê 24h, điều khiển quạt/LED/hẹn giờ/bảo vệ, sự kiện realtime, bảng nhật ký sự kiện (lọc theo loại) và lịch sử lệnh (ai gửi, lúc nào, thành công hay không).

### 3B.3 Danh sách API (dùng cho báo cáo và Postman)
Tất cả trả JSON. Các API có 🔒 cần header `Authorization: Bearer <token>`.

| Method | Endpoint | Mô tả | Mã trả về |
|---|---|---|---|
| POST | `/api/v1/auth/login` | Body `{"username","password"}` → `token` | 200 / 400 / 401 |
| GET 🔒 | `/api/v1/auth/me` | Thông tin người đang đăng nhập | 200 / 401 |
| POST 🔒 | `/api/v1/auth/users` | (admin) tạo tài khoản `{"username","password","role"}` | 201 / 400 / 403 / 409 |
| GET | `/api/v1/health` | Backend, broker, ESP32 có online không | 200 |
| GET 🔒 | `/api/v1/devices/esp32/state` | Trạng thái mới nhất | 200 |
| GET 🔒 | `/api/v1/devices/esp32/telemetry?limit=100` | Lịch sử cảm biến | 200 |
| GET 🔒 | `/api/v1/devices/esp32/events?limit=50&type=RFID` | Nhật ký sự kiện | 200 |
| GET 🔒 | `/api/v1/devices/esp32/commands?limit=50` | Lịch sử lệnh | 200 |
| GET 🔒 | `/api/v1/devices/esp32/stats` | Thống kê 24 giờ | 200 |
| POST 🔒 | `/api/v1/devices/esp32/control` | `{"fan":true}` `{"mode":"AUTO"}` `{"ringMode":"ON"}` `{"scheduleStart":"18:00","scheduleEnd":"23:00","scheduleEnabled":true}` | 202 / 400 / 409 (ESP32 offline) / 503 (mất broker) |
| POST 🔒 | `/api/v1/devices/esp32/security` | `{"armed":true}` | 202 / 400 / 409 |
| WS | `ws://IP:3000/ws?token=<JWT>` | Realtime: `snapshot`, `state`, `event`, `health` | đóng mã 4401 nếu token sai |

Backend **từ chối lệnh không hợp lệ** (trường lạ, sai kiểu, giờ sai dạng) với mã 400, và từ chối gửi khi ESP32 offline (409).

### 3B.4 Database
File `backend/data/smartgarage.db` (SQLite), mở bằng **DB Browser for SQLite** (https://sqlitebrowser.org) để chụp ảnh cho báo cáo:

| Bảng | Nội dung |
|---|---|
| `users` | Tài khoản đăng nhập, mật khẩu băm bcrypt, vai trò admin/user |
| `telemetry` | Nhiệt độ, độ ẩm, quạt, chế độ, bảo vệ, báo động… lưu tối đa 10 giây/lần và ngay khi trạng thái quan trọng đổi |
| `events` | Sự kiện từ ESP32 (RFID, báo động, lệnh đã thực hiện) và hệ thống (ESP32 online/offline) |
| `commands` | Mỗi lệnh: thời gian, người gửi, topic, nội dung, `sent`/`failed` + lý do |

### 3B.5 ✅ Kiểm thử API tự động
Mở thêm một Terminal (broker, backend, ESP32 đang chạy):
```
cd backend
npm test
```
Kết quả mong đợi `# pass 8  # fail 0`. Chụp màn hình làm minh chứng (các test ứng với TC-API-001…008 trong TEST_CASES.md).

---

## PHẦN 4. LAB 3 — Chạy app React Native

### 4.1 Cài phần mềm (một lần)
1. **Node.js LTS**: https://nodejs.org → cài → mở CMD gõ `node -v` thấy số phiên bản là được (không thấy → khởi động lại máy).
2. **VS Code**: https://code.visualstudio.com.
3. Trên iPhone: App Store → cài **Expo Go**.

### 4.2 Mở project
1. Giải nén vào thư mục **không dấu, không dấu cách**, ví dụ `C:\code\SmartGarageApp`.
2. VS Code → **File → Open Folder** → chọn thư mục đó → **Terminal → New Terminal**.
3. Cài thư viện:
   ```
   npm install
   ```
4. Chạy:
   ```
   npx expo start
   ```
5. Mở **Camera iPhone** quét mã QR → **Mở trong Expo Go**. iPhone hỏi quyền **Mạng cục bộ** → **Cho phép**.
   *(Lỡ từ chối: Cài đặt → Quyền riêng tư & Bảo mật → Mạng cục bộ → bật Expo Go.)*

> Quét xong mà treo "Opening project..." → `Ctrl + C`, chạy lại `npx expo start --tunnel` (gõ `y` nếu hỏi cài ngrok).

### 4.3 Cấu hình trong app
App tự mở tab **⚙️ Cài đặt**. Ở trên cùng chọn chế độ:

**🖥 Qua Backend (khuyên dùng):**
| Ô | Giá trị |
|---|---|
| Địa chỉ backend | `IP_BROKER:3000` (ví dụ `172.20.10.2:3000`) |
| Tên đăng nhập | `admin` |
| Mật khẩu | `Admin@123` |

Bấm **Đăng nhập**. ✅ Đầu màn hình hiện 3 chấm xanh **Backend · Broker · ESP32**. Bấm lệnh trên app thì website cũng cập nhật theo và ngược lại.

**📡 MQTT trực tiếp:** IP `IP_BROKER`, cổng `9001`, tài khoản `app` / `app123`, topic `garage/esp32` → **Lưu và kết nối**. Dùng để trình bày tiêu chí A2 (app tự subscribe/publish topic).

App kiểm tra dữ liệu nhập: địa chỉ/IP sai định dạng, cổng ngoài 1–65535, topic chứa `#`/`+`, thiếu tài khoản… đều báo đỏ ngay dưới ô nhập.

### 4.4 Các tab
| Tab | Chức năng | MQTT phía sau |
|---|---|---|
| 📊 Tổng quan | Nhiệt độ, độ ẩm, quạt, an ninh, trạng thái kết nối broker/ESP32, biểu đồ nhiệt độ, 6 thiết bị | subscribe `state`, `status` |
| 🌀 Quạt | AUTO/MANUAL, bật/tắt quạt (chỉ khi MANUAL), ngưỡng nhiệt | publish `cmd/control` |
| 💡 Đèn | Vòng LED AUTO/BẬT/TẮT, hẹn giờ HH:MM, bật/tắt lịch | publish `cmd/control` |
| 🔐 An ninh | Bật bảo vệ, tắt còi, PIR, thẻ NFC gần nhất, khung đỏ khi báo động | publish `cmd/security` |
| 🗂 Lịch sử | (chế độ Backend) Thống kê 24h, biểu đồ từ database, nhật ký sự kiện, lịch sử lệnh | `GET /telemetry`, `/events`, `/commands`, `/stats` |
| ⚙️ Cài đặt | Chọn chế độ, đăng nhập backend hoặc cấu hình broker, trạng thái kết nối, nhật ký | subscribe `event` / WebSocket |

---

## PHẦN 5. Thử app khi KHÔNG cắm mạch (ESP32 giả lập)

Dùng khi chưa mang mạch, khi muốn quay video demo, hoặc chạy test case lặp lại:
1. Broker đang chạy (Phần 2.3), backend đang chạy (Phần 3B) nếu dùng chế độ Backend/website.
2. Mở Terminal mới trong VS Code:
   ```
   node mock-esp32/esp32-gia-lap.js localhost
   ```
   Nó đăng nhập broker bằng tài khoản `esp32`, gửi đúng topic/JSON như mạch thật, nhiệt độ dao động 32–42°C.
3. App kết nối như bình thường.

> Không chạy giả lập và mạch thật cùng lúc (cùng gửi `state` sẽ lẫn dữ liệu).

---

## PHẦN 6. Hiểu code app (để trả lời khi bảo vệ)

```
src/
├── config.js                 ← cấu hình mặc định, tên topic, thông số kết nối lại
├── services/                 ← TẦNG DỊCH VỤ (không chứa giao diện)
│   ├── apiService.js         ← gọi REST API backend (đăng nhập, lệnh, lịch sử), giới hạn thời gian chờ
│   ├── realtimeService.js    ← WebSocket nhận realtime từ backend, tự kết nối lại
│   ├── backendStorage.js     ← lưu chế độ, địa chỉ backend; token JWT lưu mã hoá
│   ├── mqttService.js        ← (chế độ MQTT) kết nối broker qua WebSocket (Paho), subscribe, publish QoS 1
│   ├── validators.js         ← kiểm tra dữ liệu nhập + kiểm tra JSON nhận từ ESP32
│   └── settingsStorage.js    ← lưu cấu hình; mật khẩu lưu mã hoá bằng SecureStore
├── hooks/
│   ├── useBackendDevice.js   ← chế độ Qua Backend: đăng nhập, realtime, lệnh REST, lịch sử
│   └── useMqttDevice.js      ← chế độ MQTT trực tiếp
│     (cả hai trả về cùng một "giao diện" → các màn hình dùng chung, không phân biệt chế độ)
├── components/               ← component dùng chung: Card, Tag, Button, Toggle, MiniChart
└── screens/                  ← 6 màn hình, mỗi file một tab
```

### 6.1 Luồng nhận dữ liệu (ESP32 → app)
1. ESP32 `guiTrangThai()` → publish JSON lên `garage/esp32/state` (retain).
2. Broker chuyển tới mọi client đã subscribe topic đó (app, MQTTX…).
3. `mqttService.onMessageArrived` → `useDevice` → `parseDeviceState()` kiểm tra JSON (đúng kiểu, nhiệt độ trong dải −20…80°C…). JSON hỏng → ghi nhật ký lỗi, **giữ dữ liệu cũ**.
4. `setState()` → React vẽ lại các màn hình.
5. Nhờ **retain**, app vừa mở là nhận ngay trạng thái mới nhất, không phải chờ 2 giây.

### 6.2 Luồng gửi lệnh (app → ESP32)
1. Bấm công tắc quạt → `device.control({fan:true})`.
2. `mqttService.publish('garage/esp32/cmd/control', {fan:true}, QoS 1)` → chờ broker gửi **PUBACK** (xác nhận). Quá 5 giây không có → báo lỗi.
3. ESP32 `mqttCallback()` → `xuLyLenhDieuKhien()` → relay đóng → publish ngay `state` mới.
4. App nhận `state` mới → công tắc chuyển ON theo **trạng thái thật** của thiết bị.

### 6.3 Xử lý lỗi và ổn định (tiêu chí A5)
| Tình huống | App xử lý |
|---|---|
| Sai mật khẩu / sai IP / broker tắt | Báo lỗi dễ hiểu, **tự kết nối lại** sau 2s → 4s → 8s → tối đa 15s |
| Mất kết nối giữa chừng | Thanh đỏ cảnh báo, giữ dữ liệu cuối, tự kết nối lại, **subscribe lại** toàn bộ topic |
| ESP32 mất điện | Broker gửi LWT `offline` → app báo "ESP32 offline", khoá nút điều khiển |
| ESP32 treo không gửi dữ liệu | Quá 8 giây không có `state` → coi như offline |
| App quay lại từ nền | Kết nối lại ngay (AppState) |
| Dữ liệu nhập sai (IP, cổng, topic, giờ) | Báo đỏ dưới ô nhập, không cho lưu |
| JSON từ ESP32 hỏng | Bỏ qua, ghi nhật ký, giữ dữ liệu cũ |
| Gửi lệnh khi offline | Từ chối và báo lý do |

### 6.4 Kiến thức React Native tối thiểu
| Khái niệm | Hiểu đơn giản | Ở đâu |
|---|---|---|
| Component | Hàm trả về giao diện | `screens/`, `components/` |
| `useState` | Biến đổi giá trị → màn hình tự vẽ lại | `useDevice.js` |
| `useEffect` | Chạy code khi mở màn hình / khi giá trị đổi (kết nối broker) | `useDevice.js` |
| Custom hook | Gom logic vào hàm `useXxx` để dùng lại | `useDevice.js` |
| props | Tham số truyền vào component: `<OverviewScreen device={device} />` | `App.js` |
| Service class | Lớp xử lý mạng tách khỏi giao diện | `mqttService.js` |

---

## PHẦN 7. Lỗi thường gặp

| Hiện tượng | Cách sửa |
|---|---|
| App/website: "Không kết nối được backend" | Backend chưa chạy (`npm start`), sai IP, tường lửa chặn cổng 3000 (cho phép Node.js), khác mạng |
| Backend: `[MQTT] Lỗi: Connection refused: Not authorized` | Chưa tạo tài khoản `backend` → chạy lại `tao_tai_khoan.bat`, khởi động lại broker |
| Backend: `No such built-in module: node:sqlite` | Node.js quá cũ → cài bản LTS mới |
| Website báo "Phiên đăng nhập hết hạn" | Đăng nhập lại (token 7 ngày, hoặc đã đổi `JWT_SECRET`) |
| App: "Không mở được WebSocket tới broker" | Sai IP, broker chưa chạy, chưa mở cổng 9001 (`mo_tuong_lua.bat`), điện thoại khác mạng với laptop |
| App: "Sai tài khoản/mật khẩu MQTT" | Dùng `app` / `app123`; đã chạy `tao_tai_khoan.bat`? |
| Broker đã kết nối nhưng ESP32 OFFLINE | Xem Serial Monitor của ESP32 (Phần 3.3) |
| Broker báo `Address already in use` | Dịch vụ Mosquitto chạy ngầm chiếm cổng → chạy `mo_tuong_lua.bat` bằng quyền admin |
| `Error: Unable to open pwfile "passwd"` | Chưa chạy `tao_tai_khoan.bat`, hoặc chạy broker không đứng trong thư mục `broker` (dùng `chay_broker.bat`) |
| Expo Go: *Project is incompatible* | `npx expo install expo@latest` rồi `npx expo install --fix` |
| iPhone vào được broker bằng MQTTX trên máy tính nhưng app không | Bật quyền **Mạng cục bộ** cho Expo Go |
| ESP32 không vào Wi-Fi | Bật **Tối đa hóa tương thích** trên hotspot, tên Wi-Fi không dấu |
| IP laptop đổi | Sửa `MQTT_HOST` trong ESP32 (nạp lại) và IP trong app |

---

## PHẦN 8. Đối chiếu phiếu chấm

| Tiêu chí | Điểm | Đáp ứng bằng |
|---|---|---|
| A1 Giao diện, điều hướng | 1,0 | 6 tab dưới cùng, cùng bảng màu với website, trạng thái kết nối luôn hiện ở đầu |
| A2 Kết nối Broker, subscribe/publish đúng topic | 1,0 | Chế độ MQTT trực tiếp: `mqttService.js` subscribe `state/status/event`, publish `cmd/*` QoS 1. Chế độ Backend: backend subscribe/publish thay app (`mqttBridge.js`) |
| A3 Hiển thị thời gian thực, điều khiển ESP32 | 1,5 | Trạng thái cập nhật ≤ 2 giây; quạt, chế độ, LED, hẹn giờ, bảo vệ, còi |
| A4 Chất lượng mã nguồn | 1,0 | Tách `services/`, `hooks/`, `components/`, `screens/`, `config.js`; 2 hook cùng giao diện; chú thích tiếng Việt từng file |
| A5 Xử lý lỗi, ổn định | 0,5 | Bảng 6.3 |
| B (bổ sung) Backend | — | Node.js/Express: MQTT bridge, SQLite, JWT, REST + WebSocket, website, 8 test API tự động |
| B1 Cài đặt, cấu hình broker | 0,5 | `mosquitto.conf`: 2 listener, persistence, log |
| B2 Pub/Sub, QoS, retain, nhiều client | 0,5 | QoS 1 cho lệnh, retain cho state/status, LWT; ESP32 + app + MQTTX kết nối cùng lúc |
| B3 Bảo mật, phân quyền | 0,4 | `allow_anonymous false`, `passwd` băm, `aclfile` 3 vai trò |
| B4 Kiểm thử, minh chứng | 0,2 | `TEST_CASES.md` mục C, E; `npm test`; `mosquitto.log`, log `[API]` của backend, ảnh MQTTX |
| C3 WiFi + Broker | 0,5 | PubSubClient, LWT, tự kết nối lại |
| C4 Xử lý mất kết nối | 0,2 | `duyTriKetNoi()` không dùng `delay()` |

**Phần chưa có trong gói này, cần tự làm:** báo cáo Word và slide cho cả 3 phần (A6, A7, B5, B6, C5, C6), sơ đồ mạch (C1), video demo.

### Minh chứng nên chụp khi chạy thử (dùng cho báo cáo)
1. Cửa sổ broker lúc ESP32, backend và app cùng kết nối (thấy `u'esp32'`, `u'backend'`, `u'app'`).
1b. Website và app mở cạnh nhau: bấm lệnh ở một bên, bên kia cập nhật; bảng lịch sử lệnh; `npm test` 8/8 đạt; database trong DB Browser.
2. MQTTX: kết nối sai mật khẩu bị từ chối; subscribe `garage/#` thấy `state` chạy.
3. MQTTX đăng nhập `app` publish vào `garage/esp32/state` → ESP32/app **không** nhận (ACL chặn).
4. App: 5 tab; thanh đỏ khi tắt broker; tự xanh lại khi bật broker.
5. Serial Monitor: `[MQTT] ... thanh cong`, `[MQTT] Nhan garage/esp32/cmd/control: {"fan":true}`.
6. Ảnh mạch: relay/LED thay đổi khi bấm trong app.

---

## PHẦN 9. (Tùy chọn) Xuất file .apk Android
1. `npx expo install expo-build-properties`, thêm vào `app.json` trong `"expo"`:
   ```json
   "plugins": [["expo-build-properties", { "android": { "usesCleartextTraffic": true } }]]
   ```
2. Tạo `eas.json`: `{ "build": { "preview": { "android": { "buildType": "apk" } } } }`
3. `npx eas-cli@latest login` → `npx eas-cli@latest build -p android --profile preview` → tải `.apk`.

iPhone: demo bằng Expo Go (cài app riêng cần tài khoản Apple Developer trả phí).
