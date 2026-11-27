# Test Cases — ESP32 Smart Garage (Mobile App · Backend · MQTT Broker · Firmware)

**Environment:** App v1.0.0 (React Native, Expo SDK 58, Expo Go) · Backend v1.0.0 (Node.js, Express, SQLite) on port 3000 · Mosquitto 2.0.x on laptop · Firmware `esp32_SmartGarage_MQTT.ino` on ESP32 DevKit · iPhone (iOS …)
**Network:** iPhone hotspot `SmartGarage` (2.4 GHz). Broker IP: `172.20.10.2` (replace with yours).
**MQTT accounts:** `esp32/esp32pass`, `app/app123`, `backend/backend123`, `admin/admin123`. **Web/App login:** `admin/Admin@123`.
**Note:** Section A cases TC-APP-001…003 apply to "MQTT trực tiếp" mode; section E covers "Qua Backend" mode and the website.
**Tools:** MQTTX, Arduino Serial Monitor (115200), broker console / `mosquitto.log`, phone screen recording.
**Status values:** Pass / Fail / Blocked / Not Run. Fill *Actual Result*, *Status* and *Evidence* when you run each case.

---

## A. Mobile App (Lab 3)

### TC-APP-001 – Connect to the broker with valid settings
| Field | Value |
|---|---|
| Title | Verify the app connects to the MQTT broker with valid settings |
| Module | Settings / Connection |
| Priority | High |
| Preconditions | Broker is running; phone and laptop are on the same Wi-Fi. |
| Test Data | Host `172.20.10.2`, port `9001`, user `app`, password `app123`, topic `garage/esp32` |
| Test Steps | 1. Open the app and go to the Settings tab.<br>2. Enter the test data.<br>3. Tap "Lưu và kết nối". |
| Expected Result | The "Broker" indicator turns green within 3 seconds.<br>The log shows "Đã kết nối broker ws://172.20.10.2:9001" and 3 lines "Đã subscribe …".<br>The broker console shows a new client with `u'app'`. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-APP-002 – Wrong password (negative)
| Field | Value |
|---|---|
| Title | Verify the app rejects the connection and retries when the password is wrong |
| Module | Settings / Connection |
| Priority | High |
| Test Data | Password `wrong123` |
| Test Steps | 1. In Settings, enter password `wrong123` and tap "Lưu và kết nối".<br>2. Wait 10 seconds. |
| Expected Result | The status shows "Sai tài khoản/mật khẩu MQTT hoặc không được phép".<br>The app retries with increasing delay (2 s, 4 s, 8 s) and does not crash.<br>The broker console shows "not authorised". |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-APP-003 – Input validation of settings (negative)
| Field | Value |
|---|---|
| Title | Verify the app does not save invalid broker settings |
| Module | Settings / Validation |
| Priority | Medium |
| Test Data | Host `999.1.1.1`; port `70000`; topic `garage/#` |
| Test Steps | 1. Enter the test data.<br>2. Tap "Lưu và kết nối". |
| Expected Result | Red error messages appear under the host, port and topic fields.<br>A dialog "Cấu hình chưa hợp lệ" is shown and no connection attempt is made. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-APP-004 – Real-time temperature display
| Field | Value |
|---|---|
| Title | Verify the Overview tab displays the latest temperature published by the ESP32 |
| Module | Overview |
| Priority | High |
| Preconditions | TC-APP-001 passed; ESP32 is online. |
| Test Steps | 1. Subscribe to `garage/esp32/state` in MQTTX (user `admin`).<br>2. Compare "temp" and "hum" in MQTTX with the app.<br>3. Hold the DHT11 in your hand for 20 seconds. |
| Expected Result | Values match (temperature to 0.1 °C, humidity to 1 %).<br>The app updates within 3 seconds after a new message arrives. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-APP-005 – Retained state on app start
| Field | Value |
|---|---|
| Title | Verify the app shows the device state immediately after opening |
| Module | Overview |
| Priority | Medium |
| Test Steps | 1. Close the app completely.<br>2. Open the app again and start a stopwatch. |
| Expected Result | Temperature and fan state appear in less than 2 seconds after the broker indicator turns green (retained message). |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-APP-006 – Fan switch blocked in AUTO mode (negative)
| Field | Value |
|---|---|
| Title | Verify the fan cannot be switched manually while the mode is AUTO |
| Module | Fan control |
| Priority | Medium |
| Preconditions | Fan mode is AUTO. |
| Test Steps | 1. Open the "Quạt" tab.<br>2. Try to tap the fan switch and the "Bật quạt thủ công" button. |
| Expected Result | Both controls are disabled.<br>No message appears on `garage/esp32/cmd/control` in MQTTX. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-APP-007 – Invalid schedule time (negative)
| Field | Value |
|---|---|
| Title | Verify the app rejects an invalid LED schedule |
| Module | LED schedule |
| Priority | Medium |
| Test Data | `25:00`–`23:00`; then `18:00`–`18:00` |
| Test Steps | 1. Open the "Đèn" tab.<br>2. Enter the first pair and tap "Lưu lịch hẹn giờ".<br>3. Enter the second pair and tap "Lưu lịch hẹn giờ". |
| Expected Result | Step 2 shows "Nhập theo dạng HH:MM, ví dụ 18:00"; step 3 shows "Giờ bật và giờ tắt phải khác nhau".<br>Nothing is published to `cmd/control`. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-APP-008 – Broker connection lost and recovered
| Field | Value |
|---|---|
| Title | Verify the app keeps the last data and reconnects automatically when the broker restarts |
| Module | Connection / Stability |
| Priority | High |
| Preconditions | App shows live data. |
| Test Steps | 1. Close the broker window (stop Mosquitto).<br>2. Observe the app for 10 seconds.<br>3. Start the broker again with `chay_broker.bat`.<br>4. Do not touch the app. |
| Expected Result | Step 2: a red banner "Mất kết nối MQTT Broker — đang tự kết nối lại" appears within 5 seconds; last values stay on screen; no crash.<br>Step 4: the broker indicator turns green within 15 seconds and data updates again. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-APP-009 – Device offline via Last Will (negative)
| Field | Value |
|---|---|
| Title | Verify the app shows the ESP32 as offline when the device loses power |
| Module | Connection / Stability |
| Priority | High |
| Test Steps | 1. Unplug the ESP32 power.<br>2. Observe the app and MQTTX topic `garage/esp32/status`. |
| Expected Result | Within 30 seconds `status` becomes `offline` and the app shows "ESP32 OFFLINE".<br>Control buttons are disabled. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-APP-010 – Command rejected when device is offline (negative)
| Field | Value |
|---|---|
| Title | Verify the app does not send commands when the ESP32 is offline |
| Module | Control |
| Priority | Medium |
| Preconditions | TC-APP-009 state (ESP32 offline). |
| Test Steps | 1. Open the "An ninh" tab and look at the buttons. |
| Expected Result | "Bật bảo vệ" and "Tắt còi / tắt bảo vệ" are disabled; nothing is published. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-APP-011 – UI on different screen sizes
| Field | Value |
|---|---|
| Title | Verify all tabs are readable on a small and a large phone |
| Module | UI / Usability |
| Priority | Low |
| Test Steps | 1. Open each of the 5 tabs on two phones of different size.<br>2. Scroll to the bottom of each tab. |
| Expected Result | No text is cut off or overlapping; the tab bar is not hidden by the home indicator. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

---

## B. End-to-End

### TC-E2E-001 – Turn the fan on from the app
| Field | Value |
|---|---|
| Title | Verify the relay turns on when the user switches the fan ON in MANUAL mode |
| Priority | High |
| Preconditions | App, broker and ESP32 are online; fan is OFF. |
| Test Steps | 1. Open the "Quạt" tab and tap "MANUAL".<br>2. Tap the fan switch to ON.<br>3. Observe MQTTX, the Serial Monitor, the relay and the app. |
| Expected Result | MQTTX shows `{"fan":true}` on `garage/esp32/cmd/control`.<br>Serial prints `[MQTT] Nhan garage/esp32/cmd/control`.<br>The relay clicks and the red LED turns on within 3 seconds; OLED shows "QUAT: BAT".<br>The app switch shows ON after the new `state` arrives. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-E2E-002 – Arm security and trigger the alarm
| Field | Value |
|---|---|
| Title | Verify the alarm is shown in the app when motion is detected after arming |
| Priority | High |
| Test Steps | 1. Tap "Bật bảo vệ" in the "An ninh" tab.<br>2. Wait 12 seconds.<br>3. Wave a hand in front of the PIR.<br>4. Tap "Tắt còi / tắt bảo vệ". |
| Expected Result | Step 3: buzzer sounds, LED ring turns red, app shows "🚨 BÁO ĐỘNG!" and log entry `BAO_DONG` within 3 s.<br>Step 4: buzzer stops within 3 s; tag shows "CHƯA BẬT". |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-E2E-003 – RFID card event reaches the app
| Field | Value |
|---|---|
| Title | Verify scanning an RFID card publishes an event shown in the app |
| Priority | Medium |
| Test Data | Valid UID `1D 34 E9 00`; any other card as invalid |
| Test Steps | 1. Scan the valid card.<br>2. Scan an invalid card.<br>3. Open the Settings tab log. |
| Expected Result | Step 1: within 3 s the security tag changes and the log shows "RFID · The hop le 1D 34 E9 00 …".<br>Step 2: the log shows "The KHONG hop le"; the security state does not change. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-E2E-004 – LED ring and schedule
| Field | Value |
|---|---|
| Title | Verify the LED ring follows the mode and schedule sent from the app |
| Priority | Medium |
| Test Steps | 1. In the "Đèn" tab tap "BẬT", then "TẮT".<br>2. Tap "AUTO"; save a schedule covering the current time (e.g. now−1 min to now+5 min). |
| Expected Result | Step 1: the 12 LEDs turn on/off within 2 s.<br>Step 2: the LEDs turn on within 2 s; Serial prints `[HEN_GIO] BAT LED`. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

---

## C. MQTT Broker (Lab 2)

### TC-BRK-001 – Broker starts with project config
| Field | Value |
|---|---|
| Title | Verify Mosquitto starts and listens on ports 1883 and 9001 |
| Priority | High |
| Test Steps | 1. Run `chay_broker.bat`. |
| Expected Result | Console shows "Opening ipv4 listen socket on port 1883" and "Opening websockets listen socket on port 9001" with no error. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-BRK-002 – Anonymous and wrong-password clients are rejected (negative)
| Field | Value |
|---|---|
| Title | Verify the broker rejects anonymous clients and wrong passwords |
| Priority | High |
| Test Steps | 1. In MQTTX connect to port 1883 without username.<br>2. Connect with `admin` / `wrong`. |
| Expected Result | Both connections fail with "Not authorized"; the broker log shows "not authorised". |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-BRK-003 – ACL blocks unauthorized publish (negative)
| Field | Value |
|---|---|
| Title | Verify the `app` account cannot publish to the device state topic |
| Priority | High |
| Test Steps | 1. MQTTX connection A: `admin`, subscribe `garage/#`.<br>2. MQTTX connection B: `app`, publish `FAKE` to `garage/esp32/state`.<br>3. Connection B publishes `{"fan":true}` to `garage/esp32/cmd/control`. |
| Expected Result | Step 2: connection A does not receive `FAKE`.<br>Step 3: connection A receives the command. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-BRK-004 – Retained message
| Field | Value |
|---|---|
| Title | Verify a new subscriber receives the retained device state immediately |
| Priority | Medium |
| Test Steps | 1. With the ESP32 online, open a new MQTTX connection (`admin`) and subscribe `garage/esp32/state`. |
| Expected Result | The latest state arrives immediately, marked as retained. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-BRK-005 – Multiple clients at the same time
| Field | Value |
|---|---|
| Title | Verify ESP32, the app and MQTTX are connected at the same time |
| Priority | Medium |
| Test Steps | 1. Connect the ESP32, the app and two MQTTX connections.<br>2. Toggle the fan from the app. |
| Expected Result | The broker log shows 4 connected clients with different IDs; both MQTTX connections receive the command and the new state. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

---

## D. Firmware (Lab 1)

### TC-FW-001 – Periodic state publishing
| Field | Value |
|---|---|
| Title | Verify the ESP32 publishes its state every 2 seconds |
| Priority | High |
| Test Steps | 1. Subscribe to `garage/esp32/state` in MQTTX.<br>2. Observe for 60 seconds. |
| Expected Result | At least 28 messages are received; each is valid JSON with fields `temp`, `hum`, `fan`, `mode`, `armed`. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-FW-002 – Wi-Fi reconnection (negative)
| Field | Value |
|---|---|
| Title | Verify the ESP32 reconnects to Wi-Fi and the broker after the hotspot is turned off |
| Priority | High |
| Test Steps | 1. Turn off the iPhone hotspot for 30 seconds.<br>2. Turn it back on.<br>3. Observe the Serial Monitor. |
| Expected Result | Serial prints "[WIFI] Mat ket noi Wi-Fi", then "[WIFI] Da ket noi lai" and "[MQTT] … thanh cong" within 60 seconds after the hotspot is back, without restarting the ESP32. RFID and buzzer keep working while offline. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

### TC-FW-003 – Invalid command payload (negative)
| Field | Value |
|---|---|
| Title | Verify the ESP32 ignores a non-JSON command |
| Priority | Medium |
| Test Steps | 1. In MQTTX (`admin`) publish `hello` to `garage/esp32/cmd/control`. |
| Expected Result | The relay does not change; `garage/esp32/event` receives `{"type":"LOI","msg":"Bo qua lenh khong hop le …"}`. |
| Actual Result | |
| Status | Not Run |
| Evidence / Bug ID | |

---

## E. Backend API, Website and App via Backend

> TC-API-001…008 are automated in `backend/tests/api.test.js` (`npm test`). Save the console output as evidence.

### TC-API-001 – Login with valid credentials
| Field | Value |
|---|---|
| Title | Verify a registered user can log in with valid credentials |
| Priority | High |
| Test Data | `POST /api/v1/auth/login` body `{"username":"admin","password":"Admin@123"}` |
| Test Steps | 1. Send the request with Postman (or run `npm test`). |
| Expected Result | Status code is 200; body contains a non-empty `token`; response time is less than 1 second. |
| Status | Not Run |

### TC-API-002 – Login with wrong password (negative)
| Field | Value |
|---|---|
| Title | Verify the system rejects a login request with a wrong password |
| Priority | High |
| Test Data | `{"username":"admin","password":"WrongPass"}` |
| Expected Result | Status code is 401; body contains an error message and no `token`. |
| Status | Not Run |

### TC-API-003 – Protected endpoint without token (negative)
| Field | Value |
|---|---|
| Title | Verify the telemetry history endpoint requires authentication |
| Priority | High |
| Test Steps | 1. Send `GET /api/v1/devices/esp32/telemetry` without the Authorization header. |
| Expected Result | Status code is 401; no telemetry data is returned. |
| Status | Not Run |

### TC-API-004 – Get device state
| Field | Value |
|---|---|
| Title | Verify the state endpoint returns the latest device state |
| Priority | High |
| Test Steps | 1. Send `GET /api/v1/devices/esp32/state` with a valid token. |
| Expected Result | Status code is 200; body contains `brokerOnline`, `deviceOnline` and `state.fan` (boolean). |
| Status | Not Run |

### TC-API-005 – Invalid command fields (negative)
| Field | Value |
|---|---|
| Title | Verify the system rejects a control command with unknown or wrong-type fields |
| Priority | High |
| Test Data | `{"fan":"yes","hack":1}` |
| Expected Result | Status code is 400 with message "Trường không hợp lệ: hack"; nothing is published to MQTT. |
| Status | Not Run |

### TC-API-006 – Malformed JSON (negative)
| Field | Value |
|---|---|
| Title | Verify the system rejects a request with malformed JSON |
| Priority | Medium |
| Test Data | Raw body `{fan` |
| Expected Result | Status code is 400 with message "JSON không hợp lệ"; the server keeps running. |
| Status | Not Run |

### TC-API-007 – Valid command is published and stored
| Field | Value |
|---|---|
| Title | Verify a valid command is published to MQTT and saved in the command history |
| Priority | High |
| Preconditions | ESP32 is online. MQTTX (`admin`) subscribes `garage/#`. |
| Test Data | `POST /api/v1/devices/esp32/control` body `{"ringMode":"AUTO"}` |
| Expected Result | Status code is 202; MQTTX receives the payload on `garage/esp32/cmd/control`; `GET /commands?limit=1` returns this payload with status `sent`. |
| Status | Not Run |

### TC-API-008 – History endpoints
| Field | Value |
|---|---|
| Title | Verify telemetry, events and commands endpoints return lists |
| Priority | Medium |
| Expected Result | Each endpoint returns status 200 and `data` is an array. |
| Status | Not Run |

### TC-API-009 – Command rejected when device is offline (negative)
| Field | Value |
|---|---|
| Title | Verify the backend rejects commands while the ESP32 is offline |
| Priority | High |
| Test Steps | 1. Unplug the ESP32 and wait 30 seconds.<br>2. Send `POST /api/v1/devices/esp32/control` body `{"fan":true}`. |
| Expected Result | Status code is 409 "ESP32 đang offline"; the command history shows status `failed`. |
| Status | Not Run |

### TC-API-010 – Telemetry is stored periodically
| Field | Value |
|---|---|
| Title | Verify the backend stores telemetry at most every 10 seconds |
| Priority | Medium |
| Test Steps | 1. Keep the system running for 2 minutes.<br>2. Send `GET /api/v1/devices/esp32/telemetry?limit=20`. |
| Expected Result | At least 11 rows from the last 2 minutes; the gap between rows is about 10 s (shorter when fan/mode/security changed). |
| Status | Not Run |

### TC-WEB-001 – Website login and live data
| Field | Value |
|---|---|
| Title | Verify the website shows live data after login |
| Priority | High |
| Test Steps | 1. Open `http://<IP>:3000`.<br>2. Log in with a wrong password, then with `admin/Admin@123`. |
| Expected Result | Wrong password shows "Sai tên đăng nhập hoặc mật khẩu".<br>After login, the three indicators Backend/MQTT Broker/ESP32 are green and the temperature matches the OLED. |
| Status | Not Run |

### TC-WEB-002 – Website and app stay in sync
| Field | Value |
|---|---|
| Title | Verify a command sent from the app is reflected on the website within 3 seconds |
| Priority | High |
| Preconditions | Website and app (mode "Qua Backend") are both logged in. |
| Test Steps | 1. In the app, set the LED ring to "BẬT".<br>2. Look at the website. |
| Expected Result | The website ring tag shows "ĐANG SÁNG" within 3 s; the command appears in "Lịch sử lệnh" with the user name. |
| Status | Not Run |

### TC-APP-012 – App login via backend
| Field | Value |
|---|---|
| Title | Verify the app logs in to the backend and shows live data |
| Priority | High |
| Test Data | Address `172.20.10.2:3000`; `admin` / `Admin@123` |
| Test Steps | 1. In Settings choose "Qua Backend".<br>2. Enter the test data and tap "Đăng nhập". |
| Expected Result | The header shows Backend, Broker and ESP32 in green within 3 s; Overview shows the temperature. |
| Status | Not Run |

### TC-APP-013 – App reconnects after backend restart
| Field | Value |
|---|---|
| Title | Verify the app reconnects automatically after the backend is restarted |
| Priority | High |
| Test Steps | 1. Stop the backend (Ctrl+C).<br>2. Observe the app for 10 s.<br>3. Run `npm start` again; do not touch the app. |
| Expected Result | Step 2: red banner "Mất kết nối Backend — đang tự kết nối lại", last data kept, no crash.<br>Step 3: the Backend indicator is green again within 20 s and data updates. |
| Status | Not Run |

### TC-APP-014 – History tab
| Field | Value |
|---|---|
| Title | Verify the History tab shows statistics, events and commands from the database |
| Priority | Medium |
| Test Steps | 1. Open the "Lịch sử" tab.<br>2. Switch between "Sự kiện" and "Lệnh". |
| Expected Result | 24-hour statistics and the temperature chart are shown; the lists match the website tables. |
| Status | Not Run |
