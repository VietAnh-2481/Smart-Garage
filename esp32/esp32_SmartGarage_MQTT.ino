#include <WiFi.h>
#include <WiFiClientSecure.h>   // ket noi ma hoa TLS (HiveMQ Cloud, Vercel HTTPS)
#include <HTTPClient.h>         // gui lich su len backend Vercel
#include <WiFiManager.h>        // cai Wi-Fi bang dien thoai: thu vien "WiFiManager" (tzapu)
#include <PubSubClient.h>   // Thu vien MQTT: cai "PubSubClient" (Nick O'Leary) trong Library Manager
#include <Wire.h>
#include <U8g2lib.h>
#include <DHT.h>
#include <SPI.h>
#include <MFRC522.h>
#include <Adafruit_NeoPixel.h>
#include <Preferences.h>          // luu danh sach the vao bo nho flash (NVS)
#include "secrets.h"            // mat khau MQTT, DEVICE_KEY (khong dua len GitHub; mau: secrets.example.h)

// ===== WI-FI: KHONG ghi cung trong code (WiFiManager) =====
// Lan dau cam dien, hoac khong vao duoc Wi-Fi da luu: ESP32 tu phat Wi-Fi "SmartGarage-Setup".
// Dien thoai ket noi vao do -> trang cai dat tu mo (hoac vao 192.168.4.1) -> chon Wi-Fi, nhap mat khau.
// ESP32 nho Wi-Fi cho cac lan sau. Muon doi Wi-Fi: giu nut BOOT 3 giay.
const char* WIFI_SETUP_AP = "SmartGarage-Setup";
const char* WIFI_SETUP_PASS = "12345678";            // mat khau Wi-Fi cai dat (>= 8 ky tu)
#define NUT_RESET_WIFI 0                             // nut BOOT tren board ESP32
const unsigned long MAT_WIFI_MO_CAI_DAT = 60000;     // mat Wi-Fi qua 60 giay -> tu mo lai trang cai dat

// ===== MQTT BROKER =====
// 1 = HiveMQ Cloud (Internet, TLS cong 8883) -> dung o bat ky dau
// 0 = Mosquitto tren may tinh (mang LAN, cong 1883) -> trinh bay Bai lab 2
#define MQTT_DUNG_TLS 1
#if MQTT_DUNG_TLS
const char* MQTT_HOST = SECRET_MQTT_HOST;            // HiveMQ -> Overview -> Cluster URL (trong secrets.h)
const uint16_t MQTT_PORT = 8883;
const char* MQTT_USER = "esp32";                     // HiveMQ -> Access Management
const char* MQTT_PASS = SECRET_MQTT_PASS;            // trong secrets.h
#else
const char* MQTT_HOST = "192.168.2.3";               // IPv4 may tinh chay Mosquitto (lenh ipconfig)
const uint16_t MQTT_PORT = 1883;
const char* MQTT_USER = "esp32";                     // tai khoan trong file broker/passwd
const char* MQTT_PASS = "esp32pass";
#endif
const char* MQTT_CLIENT_ID = "esp32-smartgarage-01";

// ===== BACKEND (Vercel): ESP32 gui trang thai + su kien de LUU LICH SU vao database =====
const char* BACKEND_URL = "https://smart-garage-app.vercel.app";  // KHONG co dau / o cuoi; "" = tat
const char* DEVICE_KEY = SECRET_DEVICE_KEY;          // giong bien DEVICE_KEY tren Vercel (trong secrets.h)
const unsigned long CHU_KY_GUI_BACKEND = 30000;      // gui trang thai 30 giay/lan (va ngay khi doi quan trong)

// ===== TOPIC MQTT (phai trung voi app va file aclfile) =====
#define TOPIC_BASE "garage/esp32"
const char* TOPIC_STATE        = TOPIC_BASE "/state";        // ESP32 -> app : JSON trang thai (retain)
const char* TOPIC_STATUS       = TOPIC_BASE "/status";       // ESP32 -> app : "online"/"offline" (retain + LWT)
const char* TOPIC_EVENT        = TOPIC_BASE "/event";        // ESP32 -> app : su kien RFID, bao dong, lenh
const char* TOPIC_CMD_CONTROL  = TOPIC_BASE "/cmd/control";  // app -> ESP32 : quat, che do, LED, hen gio
const char* TOPIC_CMD_SECURITY = TOPIC_BASE "/cmd/security"; // app -> ESP32 : bat/tat bao ve
const char* TOPIC_CMD_CARDS    = TOPIC_BASE "/cmd/cards";    // may chu -> ESP32 : danh sach the hop le (retain)
const unsigned long CHU_KY_GUI_TRANG_THAI = 2000;  // gui trang thai dinh ky 2 giay
const unsigned long CHU_KY_THU_LAI_MQTT = 3000;    // mat broker: thu ket noi lai moi 3 giay
const unsigned long CHU_KY_THU_LAI_WIFI = 10000;   // mat Wi-Fi: thu ket noi lai moi 10 giay

// ===== CHAN PHAN CUNG theo file relayAutoOnOffFan.ino =====
#define DHT_PIN       4
#define DHT_TYPE      DHT11
#define LED_DO        25
#define LED_XANH      33
#define RELAY_PIN     26

// RC522 dung SPI VSPI mac dinh; PIR va buzzer dung chan rieng
#define RFID_SS_PIN   5
#define RFID_RST_PIN  27
#define PIR_PIN       32
#define BUZZER_PIN    14
// GIA DINH: vong LED la WS2812B 12 LED (5V, GND, DIN)
#define RING_LED_PIN  13
#define RING_LED_COUNT 12
// Cam bien anh sang 3 chan VCC/GND/DO: dung ngo ra so DO
#define LIGHT_SENSOR_PIN 34

// ===== CUA GARA: servo SG90 =====
// Day cam (tin hieu) -> GPIO15 ; do -> 5V (VIN) ; nau -> GND chung voi ESP32
#define SERVO_PIN 15
const int GOC_CUA_DONG = 0;                        // goc servo khi cua dong (chinh theo mo hinh)
const int GOC_CUA_MO = 90;                         // goc servo khi cua mo
const unsigned long THOI_GIAN_TU_DONG_CUA = 20000; // mo qua 20 giay -> tu dong (0 = tat)
// Coi va servo dung 2 kenh PWM thuoc 2 bo dinh thoi khac nhau (kenh 0 -> timer 0, kenh 2 -> timer 1)
// de tieng coi (doi tan so) khong lam servo bi giat.
const uint8_t KENH_PWM_COI = 0;
const uint8_t KENH_PWM_SERVO = 2;

U8G2_SH1106_128X64_NONAME_F_HW_I2C oled(U8G2_R0, U8X8_PIN_NONE);
DHT dht(DHT_PIN, DHT_TYPE);
MFRC522 rfid(RFID_SS_PIN, RFID_RST_PIN);
Adafruit_NeoPixel ring(RING_LED_COUNT, RING_LED_PIN, NEO_GRB + NEO_KHZ800);
#if MQTT_DUNG_TLS
WiFiClientSecure wifiClient;   // MQTT ma hoa TLS
#else
WiFiClient wifiClient;         // MQTT thuong trong mang LAN
#endif
PubSubClient mqtt(wifiClient);
WiFiManager wm;
bool dangCaiDatWiFi = false;   // dang phat Wi-Fi "SmartGarage-Setup" cho nguoi dung cai dat
void hienThiCaiDatWiFi();
void hangDoiSuKienBackend(const char* loai, const String& noiDung, const String& uid);
String chuoiJsonAnToan(const String& v);
bool canGuiTrangThaiNgay = false;   // dat = true khi trang thai vua doi -> gui MQTT ngay
String jsonDaGuiCuoi = "";          // de chi gui khi co thay doi
void guiSuKien(const char* loai, const String& noiDung, const String& uid = "");   // uid: ma the (neu la su kien quet the)
void moCua(const String& nguon);
void dongCua(const String& nguon);
String trangThaiCua();
bool cuaMo = false;                 // muc tieu hien tai: true = mo
int gocCua = GOC_CUA_DONG;          // goc servo hien tai
int gocCuaMucTieu = GOC_CUA_DONG;   // goc servo dang quay toi
unsigned long lucMoCua = 0, lucDongCua = 0;
void guiTrangThai(bool batBuoc);

// ===== THE RFID HOP LE: quan ly tren APP (khong ghi cung nua) =====
// May chu gui danh sach the xuong topic cmd/cards (moi dong "UID|Ten chu the"), ESP32 luu vao flash.
// UID_THE_HOP_LE chi dung tam khi ESP32 CHUA TUNG nhan danh sach tu may chu (lan dau nap firmware).
const char* UID_THE_HOP_LE = "1D 34 E9 00";
const int SO_THE_TOI_DA = 20;
String theUid[SO_THE_TOI_DA];
String theTen[SO_THE_TOI_DA];
int soThe = 0;
bool daNhanDanhSachThe = false;
Preferences boNho;
bool baoVeBat = false;
bool dangBaoDong = false;
bool coChuyenDong = false;
unsigned long batBaoVeLuc = 0;
bool choTuBatBaoVe = false;
const unsigned long THOI_GIAN_TU_BAT_BAO_VE = 15000; // Tu bat lai bao ve 15 giay sau khi cua dong
unsigned long lanDocPIR = 0;
unsigned long lanBaoDong = 0;
unsigned long lanQuetThe = 0;
const unsigned long THOI_GIAN_CHO_BAO_VE = 10000;
const unsigned long THOI_GIAN_CHONG_NHAY_THE = 1200;
// The KHONG hop le: lan 1 -> canh bao (bip 2 tieng, vong LED vang); lan 2 -> BAO DONG (coi hu, LED do)
const int SO_LAN_THE_LA_BAO_DONG = 2;
const unsigned long THOI_GIAN_DEM_THE_LA = 120000;   // qua 2 phut khong quet the la -> dem lai tu dau
const unsigned long THOI_GIAN_BO_QUA_CUNG_THE = 3000; // giu nguyen the tren dau doc chi tinh 1 lan
int soLanTheLa = 0;
unsigned long lanTheLaCuoi = 0;
String uidTheLaCuoi = "";
unsigned long hetBipCanhBao = 0;   // dang phat tieng bip canh bao den thoi diem nay
unsigned long batDauBip = 0;
bool bipHopLe = false;             // true: bip ngan 1 tieng (the hop le); false: bip 2 tieng (canh bao)
const unsigned long THOI_GIAN_CHONG_NHAY_PIR = 250;
const unsigned long THOI_GIAN_HU_TOI_DA = 30000;
const unsigned long THOI_GIAN_DEN_SAU_SU_KIEN = 15000; // Giu den 15 giay sau khi quet the/phat hien chuyen dong
// Doi thanh false neu Serial cho thay DO=HIGH khi toi.
const bool DO_LOW_KHI_TOI = false; // theo phep thu: che cam bien=1, sang=0
unsigned long denSuKienLuc = 0;
int giaTriAnhSang = 0;
bool troiToi = false;
bool denDangBat = false;
// AUTO: theo cam bien/su kien; ON/OFF: dieu khien tu app qua MQTT
String cheDoVongLED = "AUTO";
bool henGioLEDEnabled = false;
String gioBatLED = "18:00";
String gioTatLED = "23:00";
unsigned long lanGhiLogSensor = 0;
bool trangThaiHenGioTruoc = false;

String thongBaoThe = "Chua quet the";
unsigned long hetThongBaoThe = 0;

// Giu nguong theo file ban gui: bat 40C, tat 35C.
// Neu muon bat 33C/tat 32C, doi hai gia tri ben duoi.
const float NHiet_DO_BAT = 40.0;
const float NHiet_DO_TAT = 35.0;

// Relay trong file goc dang dung kich LOW.
const int RELAY_ON = LOW;
const int RELAY_OFF = HIGH;

bool quatDangBat = false;
bool cheDoTuDong = true;
bool camBienLoi = false;
float nhietDo = NAN;
float doAm = NAN;
unsigned long lanDocCuoi = 0;
const unsigned long CHU_KY_DOC = 2000;

bool namTrongKhoangHenGio(const String& bat, const String& tat) {
  struct tm ti; if (!getLocalTime(&ti, 5)) return false;
  int a=bat.substring(0,2).toInt()*60+bat.substring(3,5).toInt();
  int b=tat.substring(0,2).toInt()*60+tat.substring(3,5).toInt();
  int n=ti.tm_hour*60+ti.tm_min;
  if(a<b)return n>=a&&n<b; if(a>b)return n>=a||n<b; return false;
}

void capNhatDenVong() {
  giaTriAnhSang = digitalRead(LIGHT_SENSOR_PIN);
  troiToi = DO_LOW_KHI_TOI ? (giaTriAnhSang == LOW) : (giaTriAnhSang == HIGH);
  bool suKienConHieuLuc = (millis() - denSuKienLuc) < THOI_GIAN_DEN_SAU_SU_KIEN;
  bool trongLich = henGioLEDEnabled && namTrongKhoangHenGio(gioBatLED, gioTatLED);
  bool canBatDen = henGioLEDEnabled ? trongLich : (troiToi || suKienConHieuLuc);
  if (cheDoVongLED == "ON") canBatDen = true;
  else if (cheDoVongLED == "OFF") canBatDen = false;
  if (trongLich != trangThaiHenGioTruoc) { trangThaiHenGioTruoc=trongLich; Serial.printf("[HEN_GIO] %s; lich %s-%s\n",trongLich?"BAT LED":"TAT LED",gioBatLED.c_str(),gioTatLED.c_str()); }
  bool dangCanhBaoThe = soLanTheLa > 0 && soLanTheLa < SO_LAN_THE_LA_BAO_DONG && millis() - lanTheLaCuoi < 10000;
  if (dangCanhBaoThe) canBatDen = true;   // canh bao the la: vong LED sang vang 10 giay
  denDangBat = canBatDen;
  uint32_t mau = dangBaoDong ? ring.Color(255, 0, 0) : dangCanhBaoThe ? ring.Color(255, 140, 0) : ring.Color(255, 210, 120);
  for (int i = 0; i < RING_LED_COUNT; i++) ring.setPixelColor(i, canBatDen ? mau : 0);
  ring.show();
}

void ghiNhanSuKienDen() {
  denSuKienLuc = millis();
}

void capNhatTrangThai(bool batQuat) {
  if (quatDangBat != batQuat) Serial.printf("[QUAT][%s] Relay GPIO26; LED do GPIO25=%s; LED xanh GPIO33=%s\n",batQuat?"BAT":"TAT",batQuat?"ON":"OFF",batQuat?"OFF":"ON");
  quatDangBat = batQuat;
  digitalWrite(RELAY_PIN, batQuat ? RELAY_ON : RELAY_OFF);
  digitalWrite(LED_DO, batQuat ? HIGH : LOW);
  digitalWrite(LED_XANH, batQuat ? LOW : HIGH);
}

void veKhungTrangThai(const char* nhan) {
  // Tieu de ngan, khong chen lan voi du lieu ben duoi.
  oled.drawRFrame(0, 0, 128, 64, 4);
  oled.setFont(u8g2_font_5x8_tf);
  oled.drawStr(7, 10, "SMART FAN");
  oled.drawStr(77, 10, nhan);
  oled.drawHLine(5, 14, 118);
}

void hienThi(float t, float h) {
  oled.clearBuffer();
  oled.drawRFrame(0, 0, 128, 64, 3);
  oled.setFont(u8g2_font_6x10_tf);
  oled.drawStr(6, 10, "ESP32 SMART FAN");
  oled.drawHLine(5, 14, 118);
  oled.setFont(u8g2_font_5x8_tf);
  oled.drawStr(7, 25, "Nhiet do:");
  oled.setFont(u8g2_font_6x10_tf);
  if (isnan(t)) oled.drawStr(65, 25, "--.- C");
  else { oled.setCursor(65,25); oled.print(t,1); oled.print(" C"); }
  oled.setFont(u8g2_font_5x8_tf);
  oled.drawStr(7, 36, "Do am:");
  oled.setFont(u8g2_font_6x10_tf);
  if (isnan(h)) oled.drawStr(65,36,"-- %");
  else { oled.setCursor(65,36); oled.print((int)round(h)); oled.print(" %"); }
  oled.drawHLine(5, 40, 118);
  oled.setFont(u8g2_font_5x8_tf);
  oled.drawStr(7, 50, quatDangBat ? "QUAT: BAT" : "QUAT: TAT");
  oled.drawStr(76, 50, cheDoTuDong ? "AUTO" : "MANUAL");
  oled.drawStr(7, 60, baoVeBat ? (dangBaoDong ? "BAO DONG!" : "BAO VE: BAT") : "BAO VE: TAT");
  oled.drawStr(78, 60, cuaMo ? "CUA: MO" : "CUA: DONG");
  oled.sendBuffer();
}

void hienThiLoiCamBien() {
  oled.clearBuffer();
  oled.drawRFrame(0, 0, 128, 64, 4);
  oled.setFont(u8g2_font_6x10_tf);
  oled.drawStr(8, 13, "CANH BAO CAM BIEN");
  oled.drawHLine(6, 18, 116);
  oled.setFont(u8g2_font_unifont_t_vietnamese2);
  oled.drawUTF8(8, 36, "Lỗi cảm biến");
  oled.setFont(u8g2_font_5x8_tf);
  oled.drawStr(8, 49, "Kiem tra DHT11");
  oled.drawStr(8, 59, "DATA / VCC / GND");
  oled.sendBuffer();
}

void docCamBien() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  camBienLoi = isnan(t) || isnan(h);
  if (camBienLoi) {
    // An toan cho ban demo: neu mat cam bien, tat quat.
    capNhatTrangThai(false);
    hienThiLoiCamBien();
    Serial.println("[LOI][CAM_BIEN] Khong doc duoc DHT11; quat tat de an toan.");
    return;
  }
  nhietDo = t; doAm = h;
  if (cheDoTuDong) {
    if (!quatDangBat && nhietDo >= NHiet_DO_BAT) capNhatTrangThai(true);
    else if (quatDangBat && nhietDo <= NHiet_DO_TAT) capNhatTrangThai(false);
  }
  if (dangCaiDatWiFi) hienThiCaiDatWiFi(); else hienThi(nhietDo, doAm);
  if (millis()-lanGhiLogSensor >= 10000) { lanGhiLogSensor=millis(); Serial.printf("[CAM_BIEN] DHT11 T=%.1f C H=%.1f%%; QUAT=%s; MODE=%s; LED_RING=%s\n",nhietDo,doAm,quatDangBat?"BAT":"TAT",cheDoTuDong?"AUTO":"MANUAL",denDangBat?"BAT":"TAT"); }
  Serial.printf("Nhiet do: %.1f C | Do am: %.1f %% | Quat: %s | Mode: %s\n",
                nhietDo, doAm, quatDangBat ? "BAT" : "TAT",
                cheDoTuDong ? "AUTO" : "MANUAL");
}

// Tao chuoi JSON trang thai. Gui len MQTT topic state.
String taoJsonTrangThai() {
  String json = "{";
  json += "\"temp\":" + String(camBienLoi ? "null" : String(nhietDo, 1)) + ",";
  json += "\"hum\":" + String(camBienLoi ? "null" : String(doAm, 1)) + ",";
  json += "\"fan\":" + String(quatDangBat ? "true" : "false") + ",";
  json += "\"mode\":\"" + String(cheDoTuDong ? "AUTO" : "MANUAL") + "\",";
  json += "\"onTemp\":" + String(NHiet_DO_BAT, 1) + ",";
  json += "\"offTemp\":" + String(NHiet_DO_TAT, 1) + ",";
  json += "\"sensorError\":" + String(camBienLoi ? "true" : "false") + ",";
  json += "\"armed\":" + String(baoVeBat ? "true" : "false") + ",";
  json += "\"alarm\":" + String(dangBaoDong ? "true" : "false") + ",";
  json += "\"motion\":" + String(coChuyenDong ? "true" : "false") + ",";
  json += "\"lightRaw\":" + String(giaTriAnhSang) + ",";
  json += "\"dark\":" + String(troiToi ? "true" : "false") + ",";
  json += "\"ringOn\":" + String(denDangBat ? "true" : "false") + ",";
  json += "\"ringMode\":\"" + cheDoVongLED + "\",";
  json += "\"scheduleEnabled\":" + String(henGioLEDEnabled ? "true" : "false") + ",";
  json += "\"scheduleStart\":\"" + gioBatLED + "\",";
  json += "\"scheduleEnd\":\"" + gioTatLED + "\",";
  json += "\"cardMessage\":\"" + thongBaoThe + "\",";
  json += "\"invalidCardCount\":" + String(millis() - lanTheLaCuoi > THOI_GIAN_DEM_THE_LA ? 0 : soLanTheLa) + ",";
  json += "\"door\":\"" + trangThaiCua() + "\",";
  json += "\"doorAngle\":" + String(gocCua) + ",";
  json += "\"doorAutoCloseSec\":" + String(THOI_GIAN_TU_DONG_CUA / 1000) + ",";
  json += "\"ip\":\"" + WiFi.localIP().toString() + "\"";
  json += "}";
  return json;
}

// Xu ly lenh dieu khien. Nhan tu MQTT topic cmd/control.
// Tra ve false neu noi dung khong phai JSON hop le.
bool xuLyLenhDieuKhien(const String& body) {
  if (!body.startsWith("{") || !body.endsWith("}")) return false;
  if (body.indexOf("\"scheduleStart\"") >= 0 && body.indexOf("\"scheduleEnd\"") >= 0) {
    int p1=body.indexOf("\"scheduleStart\""); int c1=body.indexOf(':',p1); int q1=body.indexOf('"',c1+1); int q2=body.indexOf('"',q1+1);
    int p2=body.indexOf("\"scheduleEnd\""); int c2=body.indexOf(':',p2); int q3=body.indexOf('"',c2+1); int q4=body.indexOf('"',q3+1);
    if(q1>=0&&q2>q1&&q3>=0&&q4>q3){String a=body.substring(q1+1,q2),b=body.substring(q3+1,q4);if(a.length()==5&&b.length()==5&&a.charAt(2)==':'&&b.charAt(2)==':'){gioBatLED=a;gioTatLED=b;Serial.printf("[HEN_GIO] Da luu lich %s -> %s\n",gioBatLED.c_str(),gioTatLED.c_str());}}
  }
  if(body.indexOf("\"scheduleEnabled\":true")>=0){henGioLEDEnabled=true;Serial.println("[HEN_GIO] Bat lich LED");}
  if(body.indexOf("\"scheduleEnabled\":false")>=0){henGioLEDEnabled=false;Serial.println("[HEN_GIO] Tat lich LED");}
  if (body.indexOf("\"ringMode\":\"AUTO\"") >= 0) cheDoVongLED = "AUTO";
  else if (body.indexOf("\"ringMode\":\"ON\"") >= 0) { cheDoVongLED = "ON"; denSuKienLuc = millis(); }
  else if (body.indexOf("\"ringMode\":\"OFF\"") >= 0) cheDoVongLED = "OFF";
  if (body.indexOf("\"door\":\"OPEN\"") >= 0) moCua("app");
  else if (body.indexOf("\"door\":\"CLOSE\"") >= 0) dongCua("app");
  if (body.indexOf("\"mode\":\"AUTO\"") >= 0) {
    cheDoTuDong = true;
    if (!camBienLoi) {
      if (nhietDo >= NHiet_DO_BAT) capNhatTrangThai(true);
      else if (nhietDo <= NHiet_DO_TAT) capNhatTrangThai(false);
    }
  } else if (body.indexOf("\"mode\":\"MANUAL\"") >= 0) {
    cheDoTuDong = false;
  }
  if (body.indexOf("\"fan\":true") >= 0) {
    cheDoTuDong = false;
    capNhatTrangThai(true);
  } else if (body.indexOf("\"fan\":false") >= 0) {
    cheDoTuDong = false;
    capNhatTrangThai(false);
  }
  hienThi(nhietDo, doAm);
  canGuiTrangThaiNgay = true;
  return true;
}


// =====================================================================
// CUA GARA (servo SG90)
// =====================================================================
// SG90: xung 500 us = 0 do ... 2400 us = 180 do, chu ky 20 ms (50 Hz), PWM 14 bit
void ghiGocServo(int goc) {
  uint32_t xungUs = map(goc, 0, 180, 500, 2400);
  ledcWrite(SERVO_PIN, xungUs * 16384UL / 20000UL);
}

// Mo cua: dong thoi bat den; neu dang bao ve thi tam tat (chu nha dang vao),
// bao ve tu bat lai sau khi cua dong (xem xuLyAnNinh)
void moCua(const String& nguon) {
  if (cuaMo) return;
  cuaMo = true;
  gocCuaMucTieu = GOC_CUA_MO;
  lucMoCua = millis();
  ghiNhanSuKienDen();
  guiSuKien("CUA", "Mo cua gara (" + nguon + ")");
  if (baoVeBat) {
    baoVeBat = false;
    tatBaoDong();
    choTuBatBaoVe = true;
    guiSuKien("AN_NINH", "Tam tat bao ve khi mo cua; tu bat lai sau khi cua dong");
  }
  canGuiTrangThaiNgay = true;
}

void dongCua(const String& nguon) {
  if (!cuaMo) return;
  cuaMo = false;
  gocCuaMucTieu = GOC_CUA_DONG;
  lucDongCua = millis();
  guiSuKien("CUA", "Dong cua gara (" + nguon + ")");
  canGuiTrangThaiNgay = true;
}

// OPEN / CLOSED khi da quay xong; OPENING / CLOSING khi servo dang quay
String trangThaiCua() {
  if (gocCua == gocCuaMucTieu) return cuaMo ? "OPEN" : "CLOSED";
  return cuaMo ? "OPENING" : "CLOSING";
}

// Goi lien tuc trong loop(): quay servo tu tu 2 do / 15 ms (~0,7 giay cho 90 do)
// de do giat va do sut ap; tu dong cua khi mo qua lau.
void capNhatCua() {
  static unsigned long lanBuoc = 0;
  if (gocCua != gocCuaMucTieu && millis() - lanBuoc >= 15) {
    lanBuoc = millis();
    if (gocCuaMucTieu > gocCua) gocCua += min(2, gocCuaMucTieu - gocCua);
    else gocCua -= min(2, gocCua - gocCuaMucTieu);
    ghiGocServo(gocCua);
    if (gocCua == gocCuaMucTieu) canGuiTrangThaiNgay = true;   // bao app: da mo/dong xong
  }
  if (cuaMo && THOI_GIAN_TU_DONG_CUA > 0 && gocCua == GOC_CUA_MO && millis() - lucMoCua >= THOI_GIAN_TU_DONG_CUA) {
    dongCua("tu dong sau " + String(THOI_GIAN_TU_DONG_CUA / 1000) + " giay");
  }
}

// ---------------- Danh sach the hop le ----------------
// Doc chuoi "UID|Ten\nUID|Ten..." ("-" = khong co the nao)
void napDanhSachThe(const String& ds) {
  soThe = 0;
  int batDau = 0;
  while (batDau < (int)ds.length() && soThe < SO_THE_TOI_DA) {
    int ketThuc = ds.indexOf('\n', batDau);
    if (ketThuc < 0) ketThuc = ds.length();
    String dong = ds.substring(batDau, ketThuc);
    dong.trim();
    int vach = dong.indexOf('|');
    if (vach > 0) {
      theUid[soThe] = dong.substring(0, vach);
      theTen[soThe] = dong.substring(vach + 1);
      soThe++;
    }
    batDau = ketThuc + 1;
  }
}

// Vi tri the trong danh sach; -2 = the tam (chua co danh sach); -1 = khong hop le
int timThe(const String& uid) {
  for (int i = 0; i < soThe; i++) if (theUid[i] == uid) return i;
  if (!daNhanDanhSachThe && uid == UID_THE_HOP_LE) return -2;
  return -1;
}

String uidTheDangQuet() {
  String uid = "";
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (rfid.uid.uidByte[i] < 0x10) uid += "0";
    uid += String(rfid.uid.uidByte[i], HEX);
    if (i + 1 < rfid.uid.size) uid += " ";
  }
  uid.toUpperCase();
  return uid;
}

void tatCoi() {
  // Arduino-ESP32 Core 3.x: dung PWM am thanh ngay lap tuc
  ledcWriteTone(BUZZER_PIN, 0);
  digitalWrite(BUZZER_PIN, LOW);
}

void tatBaoDong() {
  dangBaoDong = false;
  tatCoi();
}

// Phat tieng bip ngan: the hop le = 1 tieng cao; canh bao the la = 2 tieng
void batDauTiengBip(bool hopLe) {
  bipHopLe = hopLe;
  batDauBip = millis();
  hetBipCanhBao = millis() + (hopLe ? 150 : 650);
}

void capNhatCoiHuy() {
  if (!dangBaoDong || millis() - lanBaoDong >= THOI_GIAN_HU_TOI_DA) {
    if (millis() < hetBipCanhBao) {
      unsigned long t = millis() - batDauBip;
      if (bipHopLe) ledcWriteTone(BUZZER_PIN, 2700);                   // bip 150 ms
      else if (t < 250 || (t >= 400 && t < 650)) ledcWriteTone(BUZZER_PIN, 1800);  // bip - nghi - bip
      else ledcWriteTone(BUZZER_PIN, 0);
    } else {
      tatCoi();
    }
    return;
  }

  // Huy len xuong cao do theo chu ky 1.6 giay, khong dung delay()
  // de MQTT, RFID va PIR van duoc xu ly lien tuc.
  const unsigned long CHU_KY_HUY = 1600;
  const unsigned long nuaChuKy = CHU_KY_HUY / 2;
  unsigned long pha = (millis() - lanBaoDong) % CHU_KY_HUY;
  unsigned int tanSo;
  if (pha < nuaChuKy) {
    tanSo = map(pha, 0, nuaChuKy, 900, 2400);
  } else {
    tanSo = map(pha - nuaChuKy, 0, nuaChuKy, 2400, 900);
  }
  ledcWriteTone(BUZZER_PIN, tanSo);
}

void xuLyTheNFC() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  String uid = uidTheDangQuet();
  Serial.print("[RFID] UID: "); Serial.println(uid);
  if (millis() - lanQuetThe > THOI_GIAN_CHONG_NHAY_THE) {
    lanQuetThe = millis();
    int viTriThe = timThe(uid);
    if (viTriThe != -1) {
      String ten = viTriThe >= 0 ? theTen[viTriThe] : String("Quan tri");
      // THE HOP LE: moi vao. Tat bao dong (neu dang hu), xoa bo dem the la,
      // cua dong -> mo cua (tam tat bao ve) ; cua dang mo -> dong cua
      ghiNhanSuKienDen();
      batDauTiengBip(true);
      soLanTheLa = 0;
      uidTheLaCuoi = "";
      if (dangBaoDong) {
        tatBaoDong();
        guiSuKien("AN_NINH", ten + " (the " + uid + ") da TAT BAO DONG", uid);
      }
      guiSuKien("RFID", ten + " (the " + uid + ") - MOI VAO", uid);
      if (!cuaMo) {
        moCua(ten);
        thongBaoThe = "XIN CHAO " + ten;
      } else {
        dongCua(ten);
        thongBaoThe = ten + " - DONG CUA";
      }
      hetThongBaoThe = millis() + 5000;
    } else if (uid == uidTheLaCuoi && millis() - lanTheLaCuoi < THOI_GIAN_BO_QUA_CUNG_THE) {
      // Cung mot the la van dang de tren dau doc -> khong tinh them lan quet
      lanTheLaCuoi = millis();
    } else {
      // THE KHONG HOP LE: lan 1 canh bao, lan 2 bao dong
      if (millis() - lanTheLaCuoi > THOI_GIAN_DEM_THE_LA) soLanTheLa = 0;
      soLanTheLa++;
      lanTheLaCuoi = millis();
      uidTheLaCuoi = uid;
      ghiNhanSuKienDen();
      if (soLanTheLa < SO_LAN_THE_LA_BAO_DONG) {
        batDauTiengBip(false);
        thongBaoThe = "THE LA - CANH BAO " + String(soLanTheLa) + "/" + String(SO_LAN_THE_LA_BAO_DONG);
        guiSuKien("CANH_BAO", "The KHONG hop le " + uid + " - canh bao lan " + String(soLanTheLa) +
                  ", quet them se BAO DONG", uid);
      } else if (!dangBaoDong) {
        dangBaoDong = true;
        lanBaoDong = millis();
        thongBaoThe = "THE LA - BAO DONG!";
        guiSuKien("BAO_DONG", "Quet the KHONG hop le " + uid + " lan " + String(soLanTheLa) + " - BAO DONG!", uid);
      }
      hetThongBaoThe = millis() + 5000;
    }
  }
  hienThi(nhietDo, doAm);
  oled.setDrawColor(0); oled.drawBox(2, 39, 124, 23); oled.setDrawColor(1);
  oled.drawRFrame(2, 39, 124, 23, 3); oled.setFont(u8g2_font_5x8_tf);
  int viTri = timThe(uid);
  if (viTri != -1) {
    oled.drawStr(7, 47, "THE HOP LE - XIN CHAO");
    oled.setFont(u8g2_font_unifont_t_vietnamese2);
    oled.drawUTF8(7, 61, (viTri >= 0 ? theTen[viTri] : String("Quan tri")).substring(0, 30).c_str());
    oled.setFont(u8g2_font_5x8_tf);
  } else if (dangBaoDong) {
    oled.drawStr(7, 49, "THE LA - BAO DONG!");
    oled.drawStr(7, 58, "Dung the hop le de tat");
  } else {
    oled.drawStr(7, 49, ("THE LA - CANH BAO " + String(soLanTheLa) + "/" + String(SO_LAN_THE_LA_BAO_DONG)).c_str());
    oled.drawStr(7, 58, "Quet them se bao dong!");
  }
  oled.sendBuffer();
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  canGuiTrangThaiNgay = true;
}

void xuLyAnNinh() {
  xuLyTheNFC();

  // Bao ve bi tam tat khi mo cua -> tu bat lai 15 giay sau khi cua da dong han.
  if (choTuBatBaoVe && !cuaMo && gocCua == GOC_CUA_DONG && millis() - lucDongCua >= THOI_GIAN_TU_BAT_BAO_VE) {
    choTuBatBaoVe = false;
    baoVeBat = true;
    batBaoVeLuc = millis();
    tatBaoDong();
    thongBaoThe = "TU DONG BAT BAO VE";
    hetThongBaoThe = millis() + 5000;
    guiSuKien("AN_NINH", "Tu dong BAT LAI BAO VE sau khi dong cua");
    canGuiTrangThaiNgay = true;
  }

  if (millis() - lanDocPIR >= THOI_GIAN_CHONG_NHAY_PIR) {
    lanDocPIR = millis();
    bool chuyenDongCu = coChuyenDong;
    coChuyenDong = digitalRead(PIR_PIN) == HIGH;
    // Bat den 60 giay moi khi PIR phat hien chuyen dong, ke ca khi chua bat che do bao ve.
    if (coChuyenDong && !chuyenDongCu) ghiNhanSuKienDen();
  }
  if (baoVeBat && millis() - batBaoVeLuc >= THOI_GIAN_CHO_BAO_VE && coChuyenDong && !dangBaoDong) {
    dangBaoDong = true;
    ghiNhanSuKienDen();
    lanBaoDong = millis();
    guiSuKien("BAO_DONG", "PHAT HIEN CHUYEN DONG khi dang bat bao ve!");
    canGuiTrangThaiNgay = true;
  }
  // Buzzer thu dong: huy thay doi cao do, toi da 30 giay moi lan bao dong.
  // Tat bao ve bang the/app se goi tatBaoDong() va dung coi ngay.
  capNhatCoiHuy();
}

// Xu ly lenh an ninh. Nhan tu MQTT topic cmd/security.
bool xuLyLenhAnNinh(const String& body) {
  if (body.indexOf("\"armed\":true") >= 0) {
    choTuBatBaoVe = false;
    baoVeBat = true; batBaoVeLuc = millis(); tatBaoDong();
    guiSuKien("AN_NINH", "Bat bao ve tu xa; cho 10 giay truoc khi giam sat PIR");
  } else if (body.indexOf("\"armed\":false") >= 0) {
    choTuBatBaoVe = false;
    baoVeBat = false; tatBaoDong();
    soLanTheLa = 0; uidTheLaCuoi = "";   // tat coi tu app -> dem lai the la tu dau
    guiSuKien("AN_NINH", "Tat bao ve / tat coi tu xa");
  } else {
    return false;
  }
  canGuiTrangThaiNgay = true;
  return true;
}

// =====================================================================
// MQTT
// =====================================================================

// Gui mot su kien (khong retain) de app ghi vao nhat ky
void guiSuKien(const char* loai, const String& noiDung, const String& uid) {
  Serial.printf("[%s] %s\n", loai, noiDung.c_str());
  hangDoiSuKienBackend(loai, noiDung, uid);   // luu lich su tren Vercel (gui trong loop)
  if (!mqtt.connected()) return;
  String json = "{\"type\":\"" + String(loai) + "\",\"msg\":\"" + chuoiJsonAnToan(noiDung) + "\"" +
                (uid.length() ? ",\"uid\":\"" + uid + "\"" : String("")) + ",\"uptime\":" + String(millis() / 1000) + "}";
  mqtt.publish(TOPIC_EVENT, json.c_str(), false);
}

// Gui trang thai len broker voi co RETAIN: app vua ket noi la nhan ngay trang thai moi nhat
void guiTrangThai(bool batBuoc) {
  if (!mqtt.connected()) return;
  String json = taoJsonTrangThai();
  if (!batBuoc && json == jsonDaGuiCuoi) return;
  if (mqtt.publish(TOPIC_STATE, json.c_str(), true)) jsonDaGuiCuoi = json;
  else Serial.println("[MQTT] Gui trang thai that bai (kiem tra setBufferSize)");
}

// Ham duoc goi khi co tin nhan tren topic da subscribe
void mqttCallback(char* topic, byte* payload, unsigned int length) {
  String body;
  body.reserve(length);
  for (unsigned int i = 0; i < length; i++) body += (char)payload[i];
  body.trim();
  Serial.printf("[MQTT] Nhan %s: %s\n", topic, body.c_str());

  // Danh sach the hop le tu may chu -> nap vao bo nho + luu flash
  if (strcmp(topic, TOPIC_CMD_CARDS) == 0) {
    napDanhSachThe(body == "-" ? String("") : body);
    daNhanDanhSachThe = true;
    boNho.putString("the", body);
    guiSuKien("HE_THONG", "Da cap nhat danh sach the: " + String(soThe) + " the hop le");
    return;
  }

  bool ok = false;
  if (strcmp(topic, TOPIC_CMD_CONTROL) == 0) ok = xuLyLenhDieuKhien(body);
  else if (strcmp(topic, TOPIC_CMD_SECURITY) == 0) ok = xuLyLenhAnNinh(body);

  if (ok) guiSuKien("LENH", String("Da thuc hien lenh tu ") + topic);
  else guiSuKien("LOI", String("Bo qua lenh khong hop le tren ") + topic);
  guiTrangThai(true);   // phan hoi trang thai moi ngay lap tuc
}

// Ket noi broker: dang nhap + LWT "offline" + subscribe topic lenh
void ketNoiMQTT() {
  Serial.printf("[MQTT] Dang ket noi %s:%u ... ", MQTT_HOST, MQTT_PORT);
  // LWT (Last Will): neu ESP32 mat dien/mat mang, broker tu gui "offline" len TOPIC_STATUS
  bool ok = mqtt.connect(MQTT_CLIENT_ID, MQTT_USER, MQTT_PASS, TOPIC_STATUS, 1, true, "offline");
  if (!ok) {
    // -4 het thoi gian, -2 khong toi duoc broker, 4 sai tai khoan, 5 khong duoc phep
    Serial.printf("that bai, ma loi=%d. Thu lai sau %lu giay\n", mqtt.state(), CHU_KY_THU_LAI_MQTT / 1000);
    return;
  }
  Serial.println("thanh cong");
  mqtt.publish(TOPIC_STATUS, "online", true);
  mqtt.subscribe(TOPIC_CMD_CONTROL, 1);   // QoS 1: lenh duoc dam bao toi it nhat 1 lan
  mqtt.subscribe(TOPIC_CMD_SECURITY, 1);
  mqtt.subscribe(TOPIC_CMD_CARDS, 1);     // danh sach the (retain: nhan ngay khi ket noi)
  guiSuKien("HE_THONG", "ESP32 da ket noi broker");
  guiTrangThai(true);
}

// Goi lien tuc trong loop(): giu Wi-Fi va MQTT, tu ket noi lai khi mat, KHONG dung delay()
void duyTriKetNoi() {
  static unsigned long lanThuWiFi = 0, lanThuMQTT = 0, matWiFiLuc = 0;
  static bool daBaoMatWiFi = false;

  wm.process();   // phuc vu trang cai dat Wi-Fi (khi dang mo), khong chan chuong trinh

  if (WiFi.status() != WL_CONNECTED) {
    if (!daBaoMatWiFi) { Serial.println("[WIFI] Mat ket noi Wi-Fi"); daBaoMatWiFi = true; matWiFiLuc = millis(); }
    if (dangCaiDatWiFi) return;   // nguoi dung dang chon Wi-Fi moi
    if (millis() - matWiFiLuc >= MAT_WIFI_MO_CAI_DAT) {
      // Mang cu khong con (doi cho dat thiet bi?) -> mo trang cai dat, van tiep tuc thu mang cu
      Serial.printf("[WIFI] Mat Wi-Fi qua %lu giay -> phat Wi-Fi cai dat %s\n", MAT_WIFI_MO_CAI_DAT / 1000, WIFI_SETUP_AP);
      wm.startConfigPortal(WIFI_SETUP_AP, WIFI_SETUP_PASS);
      dangCaiDatWiFi = true;
      hienThiCaiDatWiFi();
      return;
    }
    if (millis() - lanThuWiFi >= CHU_KY_THU_LAI_WIFI) {
      lanThuWiFi = millis();
      Serial.println("[WIFI] Thu ket noi lai Wi-Fi da luu...");
      WiFi.reconnect();
    }
    return;
  }
  if (daBaoMatWiFi || dangCaiDatWiFi) {
    daBaoMatWiFi = false;
    if (dangCaiDatWiFi) { dangCaiDatWiFi = false; wm.stopConfigPortal(); }
    Serial.printf("[WIFI] Da ket noi %s, IP: %s\n", WiFi.SSID().c_str(), WiFi.localIP().toString().c_str());
  }

  if (!mqtt.connected()) {
    if (millis() - lanThuMQTT >= CHU_KY_THU_LAI_MQTT) { lanThuMQTT = millis(); ketNoiMQTT(); }
    return;
  }
  mqtt.loop();
}

// Man hinh OLED huong dan cai Wi-Fi
void hienThiCaiDatWiFi() {
  oled.clearBuffer();
  oled.drawRFrame(0, 0, 128, 64, 4);
  oled.setFont(u8g2_font_6x10_tf);
  oled.drawStr(8, 12, "CAI DAT WI-FI");
  oled.drawHLine(5, 16, 118);
  oled.setFont(u8g2_font_5x8_tf);
  oled.drawStr(6, 27, "1. Dien thoai vao Wi-Fi:");
  oled.drawStr(12, 36, WIFI_SETUP_AP);
  oled.drawStr(6, 45, "   Mat khau: ");
  oled.drawStr(66, 45, WIFI_SETUP_PASS);
  oled.drawStr(6, 56, "2. Mo 192.168.4.1 -> chon");
  oled.sendBuffer();
}

// ---------------- Gui lich su len backend Vercel (HTTPS) ----------------
// Su kien duoc xep hang doi, gui dan trong loop() de khong lam cham RFID/PIR.
const int SO_SU_KIEN_TOI_DA = 8;
String hangDoiSuKien[SO_SU_KIEN_TOI_DA];
int soSuKienCho = 0;

String chuoiJsonAnToan(const String& v) {   // thoat dau " va \ trong chuoi JSON
  String r; r.reserve(v.length() + 4);
  for (unsigned int i = 0; i < v.length(); i++) { char c = v[i]; if (c == '"' || c == '\\') r += '\\'; r += c; }
  return r;
}

void hangDoiSuKienBackend(const char* loai, const String& noiDung, const String& uid) {
  if (!BACKEND_URL[0]) return;
  if (soSuKienCho >= SO_SU_KIEN_TOI_DA) return;   // day hang doi -> bo qua (van co tren MQTT)
  hangDoiSuKien[soSuKienCho++] = "{\"type\":\"" + String(loai) + "\",\"msg\":\"" + chuoiJsonAnToan(noiDung) + "\"" +
                                 (uid.length() ? ",\"uid\":\"" + uid + "\"" : String("")) + "}";
}

// POST JSON len BACKEND_URL + duongDan. Tra ve ma HTTP (200 = thanh cong, <0 = loi mang)
int postBackend(const char* duongDan, const String& json) {
  WiFiClientSecure tls;
  tls.setInsecure();          // khong kiem tra chung chi (du an hoc tap); ket noi van duoc ma hoa
  HTTPClient http;
  http.setTimeout(5000);
  if (!http.begin(tls, String(BACKEND_URL) + duongDan)) return -1;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);
  int ma = http.POST(json);
  http.end();
  if (ma != 200) Serial.printf("[BACKEND] POST %s -> HTTP %d\n", duongDan, ma);
  return ma;
}

// Goi trong loop(): moi lan toi da 1 yeu cau HTTPS (~1 giay) de cac viec khac van chay
void guiBackendKhiCan() {
  static unsigned long lanGuiTrangThai = 0, lanThuGanNhat = 0;
  static String khoaQuanTrongTruoc = "";
  if (!BACKEND_URL[0] || WiFi.status() != WL_CONNECTED) return;
  if (millis() - lanThuGanNhat < 1500) return;   // gian cach giua 2 yeu cau

  if (soSuKienCho > 0) {
    lanThuGanNhat = millis();
    postBackend("/api/v1/ingest/event", hangDoiSuKien[0]);
    // Gui xong (ke ca loi) deu bo khoi hang doi de khong ket; su kien van co tren MQTT
    for (int i = 1; i < soSuKienCho; i++) hangDoiSuKien[i - 1] = hangDoiSuKien[i];
    soSuKienCho--;
    return;
  }
  // Trang thai quan trong doi (quat, che do, bao ve, bao dong, LED) -> gui ngay
  String khoa = String(quatDangBat) + cheDoTuDong + baoVeBat + dangBaoDong + cheDoVongLED + trangThaiCua();
  bool doi = khoa != khoaQuanTrongTruoc;
  if (doi || lanGuiTrangThai == 0 || millis() - lanGuiTrangThai >= CHU_KY_GUI_BACKEND) {
    lanThuGanNhat = millis();
    if (postBackend("/api/v1/ingest/state", taoJsonTrangThai()) == 200) {
      lanGuiTrangThai = millis();
      khoaQuanTrongTruoc = khoa;
    } else {
      lanGuiTrangThai = millis() - CHU_KY_GUI_BACKEND + 10000;   // loi -> thu lai sau 10 giay
    }
  }
}

// Giu nut BOOT 3 giay -> xoa Wi-Fi da luu, khoi dong lai de cai Wi-Fi moi
void kiemTraNutResetWiFi() {
  static unsigned long nhanLuc = 0;
  if (digitalRead(NUT_RESET_WIFI) == LOW) {
    if (nhanLuc == 0) nhanLuc = millis();
    if (millis() - nhanLuc >= 3000) {
      Serial.println("[WIFI] Xoa Wi-Fi da luu, khoi dong lai...");
      oled.clearBuffer(); oled.setFont(u8g2_font_6x10_tf); oled.drawStr(10, 35, "XOA WI-FI DA LUU..."); oled.sendBuffer();
      wm.resetSettings();
      delay(800);
      ESP.restart();
    }
  } else {
    nhanLuc = 0;
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(NUT_RESET_WIFI, INPUT_PULLUP);
  // Danh sach the da luu tu lan truoc (mat mang van nhan dung the)
  boNho.begin("garage", false);
  String dsThe = boNho.getString("the", "");
  if (dsThe.length()) {
    napDanhSachThe(dsThe == "-" ? String("") : dsThe);
    daNhanDanhSachThe = true;
  }
  Serial.printf("[RFID] %d the hop le trong bo nho%s\n", soThe, daNhanDanhSachThe ? "" : " (chua dong bo, dung the tam)");
  pinMode(LED_DO, OUTPUT);
  pinMode(LED_XANH, OUTPUT);
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, RELAY_OFF);
  digitalWrite(LED_DO, LOW);
  digitalWrite(LED_XANH, HIGH);

  Wire.begin(21, 22);
  oled.begin();
  oled.enableUTF8Print();
  dht.begin();
  pinMode(PIR_PIN, INPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);
  // Arduino-ESP32 Core 3.x: gan PWM cho buzzer thu dong GPIO14.
  // Dung ledcWriteTone(GPIO, 0) de tat tieng.
  if (!ledcAttachChannel(BUZZER_PIN, 2000, 8, KENH_PWM_COI)) {
    Serial.println("LOI: Khong the gan PWM cho buzzer GPIO14");
  }
  ledcWriteTone(BUZZER_PIN, 0);
  // Servo cua gara: 50 Hz, 14 bit, khoi dong o vi tri DONG
  if (!ledcAttachChannel(SERVO_PIN, 50, 14, KENH_PWM_SERVO)) {
    Serial.println("LOI: Khong the gan PWM cho servo GPIO15");
  }
  ghiGocServo(GOC_CUA_DONG);
  pinMode(LIGHT_SENSOR_PIN, INPUT);
  ring.begin();
  ring.setBrightness(45); // giam do sang va dong dien
  ring.clear();
  ring.show();
  SPI.begin(18, 19, 23, RFID_SS_PIN); // SCK, MISO, MOSI, SS
  rfid.PCD_Init();
  Serial.println("RC522 da khoi dong. Them/duyet the tren app (Tab The).");
  oled.clearBuffer();
  oled.drawRFrame(0, 0, 128, 64, 5);
  oled.setFont(u8g2_font_6x10_tf);
  oled.drawStr(17, 20, "ESP32 SMART FAN");
  oled.drawHLine(10, 27, 108);
  oled.setFont(u8g2_font_unifont_t_vietnamese2);
  oled.drawUTF8(13, 43, "Đang kết nối");
  oled.setFont(u8g2_font_5x8_tf);
  oled.drawStr(34, 56, "WI-FI...");
  oled.sendBuffer();

  // Cau hinh MQTT
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(mqttCallback);
  mqtt.setBufferSize(2048);   // QUAN TRONG: mac dinh 256 byte, JSON trang thai dai ~500 byte
  mqtt.setKeepAlive(15);      // broker biet ESP32 mat ket noi sau ~22 giay -> gui LWT "offline"
  mqtt.setSocketTimeout(3);   // khong treo qua 3 giay khi broker khong tra loi
#if MQTT_DUNG_TLS
  wifiClient.setInsecure();   // TLS ma hoa; khong kiem tra chung chi (du an hoc tap)
#endif

  // Wi-Fi bang WiFiManager: thu Wi-Fi da luu toi da 20 giay; khong duoc -> phat "SmartGarage-Setup"
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  wm.setConfigPortalBlocking(false);   // khong chan: RFID, PIR, cam bien van chay trong luc cho cai dat
  wm.setConnectTimeout(20);
  wm.setTitle("Smart Garage - Cai dat Wi-Fi");
  Serial.println("Dang ket noi Wi-Fi da luu...");
  if (!wm.autoConnect(WIFI_SETUP_AP, WIFI_SETUP_PASS)) {
    dangCaiDatWiFi = true;
    Serial.printf("Chua co Wi-Fi -> dang phat Wi-Fi cai dat \"%s\" (mat khau %s), mo 192.168.4.1\n", WIFI_SETUP_AP, WIFI_SETUP_PASS);
  }
  // Dong bo gio Internet (cho hen gio LED). Neu chua co mang, SNTP tu thu lai khi co mang.
  configTime(7 * 3600, 0, "pool.ntp.org", "time.google.com", "time.nist.gov");
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nWi-Fi da ket noi; dang dong bo gio NTP");
    Serial.print("IP cua ESP32: ");
    Serial.println(WiFi.localIP());
    oled.clearBuffer();
    oled.drawRFrame(0, 0, 128, 64, 5);
    oled.setFont(u8g2_font_unifont_t_vietnamese2);
    oled.drawUTF8(8, 14, "Đã kết nối");
    oled.drawHLine(7, 18, 114);
    oled.setFont(u8g2_font_5x8_tf);
    oled.drawStr(9, 30, WiFi.SSID().c_str());
    oled.setFont(u8g2_font_6x10_tf);
    oled.setCursor(9, 43); oled.print(WiFi.localIP());
    oled.setFont(u8g2_font_5x8_tf);
    oled.drawStr(9, 56, "DIEU KHIEN TREN APP");
    oled.sendBuffer();
  } else {
    hienThiCaiDatWiFi();   // huong dan cai Wi-Fi tren OLED
  }

  lanDocCuoi = millis() - CHU_KY_DOC;
}

void loop() {
  kiemTraNutResetWiFi();   // giu BOOT 3 giay -> cai lai Wi-Fi
  duyTriKetNoi();          // Wi-Fi + MQTT, tu ket noi lai
  guiBackendKhiCan();      // luu lich su len Vercel (HTTPS)
  xuLyAnNinh();
  capNhatCua();            // quay servo cua gara, tu dong cua
  static unsigned long lanCapNhatDen = 0;
  if (millis() - lanCapNhatDen >= 250) { lanCapNhatDen = millis(); capNhatDenVong(); }
  if (millis() - lanDocCuoi >= CHU_KY_DOC) {
    lanDocCuoi = millis();
    docCamBien();
  }
  // Gui trang thai MQTT: bat buoc moi 2 giay (nhip tim), va gui ngay khi co thay doi
  // (kiem tra thay doi moi 300 ms: PIR, den, RFID... app thay gan nhu tuc thi)
  static unsigned long lanGuiTrangThai = 0, lanKiemTraThayDoi = 0;
  if (millis() - lanGuiTrangThai >= CHU_KY_GUI_TRANG_THAI) {
    lanGuiTrangThai = lanKiemTraThayDoi = millis();
    canGuiTrangThaiNgay = false;
    guiTrangThai(true);
  } else if (canGuiTrangThaiNgay || millis() - lanKiemTraThayDoi >= 300) {
    lanKiemTraThayDoi = millis();
    canGuiTrangThaiNgay = false;
    guiTrangThai(false);
  }
}
