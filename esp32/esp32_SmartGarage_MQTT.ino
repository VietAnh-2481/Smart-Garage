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
#include <Preferences.h>
#include <esp_system.h>           // esp_reset_reason(): biet vi sao ESP32 khoi dong lai          // luu danh sach the vao bo nho flash (NVS)
#include "qrcode.h"             // tao ma QR (co san trong loi ESP32 3.x, khong can cai them)
#include "mbedtls/md.h"         // HMAC-SHA1 cho ma cong doi moi 30 giay (TOTP)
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
#define LED_DO        25   // den tin hieu cong bai xe: DO
#define LED_XANH      33   // den tin hieu cong bai xe: XANH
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

// ===== CHO DO XE P1: cam bien do line (Tracker KY-033 / TCRT5000) =====
// Dat o cuoi o do, mat huong vao duoi xe / can xe: xe do vao -> phan xa -> phat hien.
// S -> GPIO36 (VP, chan chi doc) ; V+ -> 3V3 (KHONG cap 5V) ; G -> GND
// Tam phat hien ngan (~1-3 cm): vặn bien tro va dat sat vi tri xe dung.
#define CHO_DO_PIN 36              // tracker cho P1
#define CHO_DO_2_PIN 39            // tracker cho P2: S -> GPIO39 (VN, chan chi doc) ; V+ -> 3V3 ; G -> GND
#define SO_CHO_DO 2
// true neu chan S = LOW khi co vat (den tren module SANG). Sai chieu thi doi thanh false.
const bool CHO_DO_CO_XE_KHI_LOW = true;
const char* TEN_CHO[SO_CHO_DO] = { "P1", "P2" };
const uint8_t CHAN_CHO[SO_CHO_DO] = { CHO_DO_PIN, CHO_DO_2_PIN };
const unsigned long THOI_GIAN_ON_DINH_CHO_DO = 1500;   // tin hieu phai on dinh 1,5 giay moi doi trang thai

// ===== LOI VAO / MAT AN TOAN CUA: cam bien hong ngoai MH (FC-51) =====
// Dat ngang khe cua, mat huong ngang qua loi vao: xe/nguoi di qua -> phat hien (tam 2-30 cm).
// OUT -> GPIO35 (chan chi doc) ; VCC -> 3V3 (KHONG cap 5V) ; GND -> GND
#define LOI_VAO_PIN 35
// Man OLED NHO 0.96" SSD1306 (bo kit) dat TRUOC CONG, sat dau doc the RC522:
//   hien MA QR VAO/RA (doi 30 giay) xen ke man thong tin gara; quet the -> hien ket qua.
// Chay tren bus I2C THU 2 (Wire1) -> khong trung dia chi 0x3C voi man lon SH1106 (GPIO21/22).
//   SDA -> GPIO16 ; SCL -> GPIO17 ; VCC -> 3V3 ; GND -> GND   (khong cam -> firmware tu bo qua)
#define OLED2_SDA 16
#define OLED2_SCL 17
// MH FC-51: OUT = LOW khi co vat can (den tren module SANG)
const bool LOI_VAO_CO_VAT_KHI_LOW = true;
const unsigned long THOI_GIAN_ON_DINH_LOI_VAO = 150;   // chong nhieu 150 ms (xe di qua nhanh)
const unsigned long DONG_CUA_SAU_KHI_XE_QUA = 3000;    // xe qua het cua -> 3 giay sau dong cua
const unsigned long THOI_GIAN_XAC_DINH_HUONG = 15000;  // qua cua roi trong 15 giay cho do doi -> biet VAO/RA

U8G2_SH1106_128X64_NONAME_F_HW_I2C oled(U8G2_R0, U8X8_PIN_NONE);   // man LON ben trong (Wire, GPIO21/22)

// Man NHO o cong: SSD1306 128x64 tren Wire1. Ban ESP32 core 3.x khong bat san "2ND_HW_I2C"
// cua U8g2 nen tu viet ham gui byte qua Wire1 (van la I2C phan cung, nhanh nhu man lon).
uint8_t guiByteWire1(u8x8_t* u8x8, uint8_t msg, uint8_t soByte, void* duLieu) {
  switch (msg) {
    case U8X8_MSG_BYTE_SEND:           Wire1.write((uint8_t*)duLieu, (int)soByte); break;
    case U8X8_MSG_BYTE_INIT:           break;   // Wire1.begin(16, 17) da goi trong setup()
    case U8X8_MSG_BYTE_SET_DC:         break;
    case U8X8_MSG_BYTE_START_TRANSFER: Wire1.beginTransmission(u8x8_GetI2CAddress(u8x8) >> 1); break;
    case U8X8_MSG_BYTE_END_TRANSFER:   Wire1.endTransmission(); break;
    default: return 0;
  }
  return 1;
}
class ManHinhCong : public U8G2 {
 public:
  ManHinhCong() : U8G2() {
    u8g2_Setup_ssd1306_i2c_128x64_noname_f(&u8g2, U8G2_R0, guiByteWire1, u8x8_gpio_and_delay_arduino);
  }
};
ManHinhCong oledCong;
bool coManCong = false;   // tim thay man nho luc khoi dong
U8G2* ve = &oled;         // man dang duoc ve: moi ham ve*() deu ve len man nay (2 man cung 128x64)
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
void hangDoiSuKienBackend(const char* loai, const String& noiDung, const String& uid);
String chuoiJsonAnToan(const String& v);
bool canGuiTrangThaiNgay = false;   // dat = true khi trang thai vua doi -> gui MQTT ngay
String jsonDaGuiCuoi = "";          // de chi gui khi co thay doi
void guiSuKien(const char* loai, const String& noiDung, const String& uid = "");   // uid: ma the (neu la su kien quet the)
void moCua(const String& nguon);
void dongCua(const String& nguon);
String trangThaiCua();
String hoiBackendQuetThe(const String& uid);   // hoi may chu: the nay vao/ra co duoc mo cong khong
String docChuoiJson(const String& body, const char* khoa);
void hienThongBaoCong(const String& dong1, const String& dong2, bool canhBao);
void hienManHinhThanhToan(const String& qr, const String& soTien, const String& ma, const String& tieuDe);
void veManHinhThanhToan();
bool choCoXe[SO_CHO_DO] = { false, false };   // trang thai tung cho (da chong nhieu)
time_t choXeVaoLuc[SO_CHO_DO] = { 0, 0 };     // gio Internet khi xe vao tung cho
unsigned long choLucXeVao[SO_CHO_DO] = { 0, 0 };
int soChoTrong() { int n = 0; for (int i = 0; i < SO_CHO_DO; i++) if (!choCoXe[i]) n++; return n; }
bool baiDay() { return soChoTrong() == 0; }
bool choDoCoXe = false;  // = bai day (giu ten cu cho cac phan khac)            // trang thai da on dinh (chong nhieu)
unsigned long lucXeVao = 0;        // millis() khi xe vao (tinh thoi gian do)
time_t xeVaoLuc = 0;               // gio Internet khi xe vao (gui len app hien "tu 16:20")
bool coVatDuoiCua = false;         // MH IR: dang co xe/vat o khe cua (da chong nhieu)
unsigned long lucXeQuaCua = 0;     // luc xe vua di qua het cua (de xac dinh VAO/RA)
bool choDoTruocKhiQua = false;     // trang thai cho do luc xe bat dau qua cua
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
// Hen gio TAT quat / den vao 1 thoi diem cu the (giay Unix, 0 = khong hen). Luu NVS -> mat dien van giu.
long henTatQuatLuc = 0;
long henTatDenLuc = 0;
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
  if (quatDangBat != batQuat) Serial.printf("[QUAT][%s] Relay GPIO26\n", batQuat ? "BAT" : "TAT");
  quatDangBat = batQuat;
  digitalWrite(RELAY_PIN, batQuat ? RELAY_ON : RELAY_OFF);
}

// =====================================================================
// HAI MAN HINH OLED 128x64 (cac ham ve*() ve len man ma con tro "ve" dang chi)
//   Man LON SH1106 1.3" (ben trong): thong tin gara + man tam + MA QR THANH TOAN
//   Man NHO SSD1306 0.96" (truoc cong): MA QR VAO/RA <-> thong tin gara, quet the hien ket qua
//   (khong co man nho -> man lon xen ke ma QR vao/ra nhu truoc)
//   Tieu de 2 dong: "SmartGarage N7-ST23A" can giua / cham ket noi + gio (trai), thu ngay (phai)
//   Man hinh chinh: nhiet do, do am (chu lon) + dong trang thai (chu chay)
//   Man hinh tam (4 giay): quet the hop le / the la / bao dong / da ket noi Wi-Fi
//   Dong nao dai qua khung -> tu dong chay chu (marquee)
// Ve lai ~12 khung hinh/giay trong loop() (capNhatOLED), khong dung delay().
// =====================================================================
const char* TEN_GARA = "SmartGarage";   // dong 1: ten he thong
const char* MA_GARA  = "N7-ST23A";      // dong 2: ma nha xe / vi tri dat thiet bi

// Man hinh tam: 1 = the hop le (ten chu the), 2 = the la canh bao (uid),
//               3 = bao dong (uid), 4 = da ket noi Wi-Fi (ten mang|IP),
//               5 = thong bao cong "dong1|dong2" (moi do vao P1, tam biet...),
//               6 = thong bao cong CANH BAO (chua thanh toan, do sai cho, the bi khoa...)
//               7 = MA QR THANH TOAN (VietQR) khi quet ra ma chua tra phi
int loaiManHinhThe = 0;
String noiDungManHinhThe = "";
unsigned long hetManHinhThe = 0;

void hienManHinhThe(int loai, const String& noiDung, unsigned long thoiGian = 4000) {
  loaiManHinhThe = loai;
  noiDungManHinhThe = noiDung;
  hetManHinhThe = millis() + thoiGian;
}

// Ve chuoi tai (x, y) trong vung rong w. Chuoi dai hon w thi chay ngang:
// dung 1,2 giay o dau, roi chay ~30 px/giay, lap lai lien tuc.
void veChuChay(int x, int y, int w, const String& s, bool utf8 = false) {
  int tw = utf8 ? ve->getUTF8Width(s.c_str()) : ve->getStrWidth(s.c_str());
  if (tw <= w) {
    if (utf8) ve->drawUTF8(x, y, s.c_str()); else ve->drawStr(x, y, s.c_str());
    return;
  }
  const int KHOANG_CACH = 28;              // khoang trong giua 2 lan lap
  const unsigned long DUNG = 1200, MS_MOI_PX = 33;
  unsigned long chuKy = (unsigned long)(tw + KHOANG_CACH) * MS_MOI_PX + DUNG;
  unsigned long pha = millis() % chuKy;
  int lech = pha < DUNG ? 0 : (int)((pha - DUNG) / MS_MOI_PX);
  ve->setClipWindow(x, y - ve->getAscent() - 1, x + w, y - ve->getDescent() + 1);
  for (int k = 0; k < 2; k++) {
    int xx = x - lech + k * (tw + KHOANG_CACH);
    if (utf8) ve->drawUTF8(xx, y, s.c_str()); else ve->drawStr(xx, y, s.c_str());
  }
  ve->setMaxClipWindow();
}

// Can giua 1 dong chu (chuoi ngan); dai qua thi chay chu
void veGiua(int y, const String& s, bool utf8 = false) {
  int tw = utf8 ? ve->getUTF8Width(s.c_str()) : ve->getStrWidth(s.c_str());
  if (tw <= 128) { int x = (128 - tw) / 2; if (utf8) ve->drawUTF8(x, y, s.c_str()); else ve->drawStr(x, y, s.c_str()); }
  else veChuChay(0, y, 128, s, utf8);
}

// Chu "dam" cho font khong co ban dam (vd. font tieng Viet): ve 2 lan lech nhau 1 px
void veGiuaDam(int y, const String& s, bool utf8 = false) {
  int tw = (utf8 ? ve->getUTF8Width(s.c_str()) : ve->getStrWidth(s.c_str())) + 1;
  if (tw <= 128) {
    int x = (128 - tw) / 2;
    for (int d = 0; d <= 1; d++) { if (utf8) ve->drawUTF8(x + d, y, s.c_str()); else ve->drawStr(x + d, y, s.c_str()); }
  } else {
    veChuChay(0, y, 127, s, utf8);
    veChuChay(1, y, 127, s, utf8);
  }
}

// Tieu de 2 dong (cao 25 px, vach ngan o y = 25):
//            SmartGarage N7-ST23A        <- can giua
//   ● 17:45                  T7 29/11
void veTieuDe() {
  char gio[6] = "--:--", ngay[10] = "--/--";
  struct tm ti;
  if (getLocalTime(&ti, 0)) {
    strftime(gio, sizeof(gio), "%H:%M", &ti);
    char thu[3];
    if (ti.tm_wday == 0) strcpy(thu, "CN"); else snprintf(thu, sizeof(thu), "T%d", ti.tm_wday + 1);
    snprintf(ngay, sizeof(ngay), "%s %02d/%02d", thu, ti.tm_mday, ti.tm_mon + 1);
  }
  // Dong 1 (can giua): "SmartGarage" in dam + "N7-ST23A" chu thuong, nho hon
  ve->setFont(u8g2_font_helvB08_tr);
  int w1 = ve->getStrWidth(TEN_GARA);
  ve->setFont(u8g2_font_5x8_tr);
  int w2 = ve->getStrWidth(MA_GARA);
  int x0 = max(0, (128 - (w1 + 4 + w2)) / 2);
  ve->drawStr(x0 + w1 + 4, 10, MA_GARA);
  ve->setFont(u8g2_font_helvB08_tr);
  ve->drawStr(x0, 10, TEN_GARA);
  // Dong 2: cham ket noi + gio (trai) · thu ngay/thang (phai)
  bool online = WiFi.status() == WL_CONNECTED && mqtt.connected();
  if (online) ve->drawDisc(2, 18, 2); else ve->drawCircle(2, 18, 2);
  ve->setFont(u8g2_font_6x10_tf);
  ve->drawStr(8, 22, gio);
  ve->drawStr(128 - ve->getStrWidth(ngay), 22, ngay);
  ve->drawHLine(0, 25, 128);
}

// Khung BAO DONG nhap nhay (dung chung cho PIR va the la)
void veBaoDong(const String& dongDuoi) {
  bool sang = (millis() / 350) % 2;
  if (sang) { ve->drawRBox(0, 27, 128, 23, 4); ve->setDrawColor(0); }
  else ve->drawRFrame(0, 27, 128, 23, 4);
  ve->setFont(u8g2_font_helvB12_tr);
  veGiua(44, "BAO DONG!");
  ve->setDrawColor(1);
  ve->setFont(u8g2_font_6x10_tf);
  veChuChay(0, 62, 128, dongDuoi);
}

// Man hinh chinh: nhiet do + do am + dong trang thai chay chu
void veManHinhChinh() {
  veTieuDe();
  if (dangBaoDong) {
    veBaoDong(soLanTheLa >= SO_LAN_THE_LA_BAO_DONG ? "The la quet nhieu lan - quet the hop le de tat"
                                                   : "Phat hien chuyen dong - quet the hop le de tat");
    return;
  }
  if (camBienLoi) {
    ve->setFont(u8g2_font_helvB08_tr);
    veGiua(37, "LOI CAM BIEN");
    ve->setFont(u8g2_font_6x10_tf);
    veChuChay(0, 48, 128, "Khong doc duoc DHT11 - kiem tra day DATA / VCC / GND");
  } else {
    // 3 cot: NHIET DO | DO AM | BAI XE (nhan nho + gia tri)
    ve->setFont(u8g2_font_5x7_tr);
    ve->drawStr(0, 34, "NHIET DO");
    ve->drawStr(47, 34, "DO AM");
    ve->drawStr(89, 34, "BAI XE");
    char t[8];
    if (isnan(nhietDo)) strcpy(t, "--.-"); else snprintf(t, sizeof(t), "%.1f", nhietDo);
    ve->setFont(u8g2_font_helvB10_tr);
    ve->drawStr(0, 47, t);
    int tw = ve->getStrWidth(t);
    ve->drawCircle(tw + 3, 38, 1);                 // ky hieu do
    char h[6];
    if (isnan(doAm)) strcpy(h, "--"); else snprintf(h, sizeof(h), "%d%%", (int)round(doAm));
    ve->drawStr(47, 47, h);
    char bx[8];
    snprintf(bx, sizeof(bx), "%d/%d", soChoTrong(), SO_CHO_DO);
    ve->drawStr(92, 47, bx);                       // so cho con trong / tong so cho
    ve->drawVLine(42, 28, 21);
    ve->drawVLine(84, 28, 21);
  }
  // Dong trang thai (chay chu khi dai qua man hinh)
  ve->drawHLine(0, 51, 128);
  String st = String("Quat ") + (quatDangBat ? "BAT" : "TAT") + (cheDoTuDong ? " (tu dong)" : " (tay)") +
              " \xc2\xb7 Cua " + (cuaMo ? "MO" : "DONG") +
              " \xc2\xb7 Bao ve " + (baoVeBat ? "BAT" : "TAT") +
              " \xc2\xb7 Den " + (denDangBat ? "BAT" : "TAT") +
              " \xc2\xb7 P1 " + (choCoXe[0] ? "co xe" : "trong") + " \xc2\xb7 P2 " + (choCoXe[1] ? "co xe" : "trong") +
              (coVatDuoiCua ? " \xc2\xb7 XE DANG QUA CUA" : "");
  ve->setFont(u8g2_font_6x10_tf);
  veChuChay(0, 62, 128, st, true);
}

// Man hinh tam sau khi quet the / ket noi Wi-Fi
void veManHinhThe() {
  veTieuDe();
  switch (loaiManHinhThe) {
    case 1:   // the hop le
      ve->setFont(u8g2_font_5x7_tr);
      veGiua(34, "THE HOP LE - XIN CHAO");
      ve->setFont(u8g2_font_unifont_t_vietnamese2);   // ten tieng Viet co dau
      veGiuaDam(50, noiDungManHinhThe, true);   // ten chu the in dam
      ve->setFont(u8g2_font_5x7_tr);
      // The hop le LUON mo cua (ke ca bai day) -> chi nhac tinh trang cho do
      veGiua(62, baiDay() ? "Bai day - moi lay xe ra" : (String("Con ") + soChoTrong() + " cho trong - moi vao").c_str());
      break;
    case 2:   // the la - canh bao
      ve->drawRBox(0, 27, 128, 23, 4);
      ve->setDrawColor(0);
      ve->setFont(u8g2_font_helvB08_tr);
      veGiua(37, "THE KHONG HOP LE");
      ve->setFont(u8g2_font_6x10_tf);
      veGiua(48, "Canh bao " + String(soLanTheLa) + "/" + String(SO_LAN_THE_LA_BAO_DONG));
      ve->setDrawColor(1);
      veChuChay(0, 62, 128, "Quet them 1 lan se bao dong - the " + noiDungManHinhThe);
      break;
    case 3:   // bao dong vi the la
      veBaoDong("The la " + noiDungManHinhThe + " - quet the hop le de tat");
      break;
    case 5:   // thong bao cong: chu lon + dong phu
    case 6: { // canh bao: nen dao mau
      int vach = noiDungManHinhThe.indexOf('|');
      String d1 = vach >= 0 ? noiDungManHinhThe.substring(0, vach) : noiDungManHinhThe;
      String d2 = vach >= 0 ? noiDungManHinhThe.substring(vach + 1) : String("");
      if (loaiManHinhThe == 6) {
        ve->drawRBox(0, 27, 128, 24, 4);
        ve->setDrawColor(0);
        ve->setFont(u8g2_font_helvB10_tr);
        veGiua(44, d1);
        ve->setDrawColor(1);
      } else {
        ve->setFont(u8g2_font_helvB10_tr);
        veGiua(44, d1);
      }
      ve->setFont(u8g2_font_6x10_tf);
      veGiua(62, d2);
      break;
    }
    case 4: { // da ket noi Wi-Fi: "ten mang|IP"
      int vach = noiDungManHinhThe.indexOf('|');
      ve->setFont(u8g2_font_helvB08_tr);
      veGiua(36, "DA KET NOI");
      ve->setFont(u8g2_font_6x10_tf);
      veGiua(48, "Wi-Fi: " + noiDungManHinhThe.substring(0, vach));
      ve->setFont(u8g2_font_5x7_tr);
      veGiua(60, noiDungManHinhThe.substring(vach + 1));
      break;
    }
  }
}

// ---------------------------------------------------------------------
// MA QR O CONG (thay the khi quen the)
//   Ma 6 so doi moi 30 giay = TOTP (HMAC-SHA1, khoa bi mat DEVICE_KEY) -> may chu kiem tra lai.
//   QR chua link "HTTPS://<BACKEND>/G/123456": quet bang app hoac camera dien thoai deu duoc.
//   Chi nguoi dung truoc cong moi thay ma dung -> khong mo cong tu xa duoc.
// ---------------------------------------------------------------------
const int BUOC_MA_CONG = 30;            // giay
const int QR_TOI_DA = 33;               // QR version 4 (du phong); thuc te version 2 = 25x25
uint8_t oQR[QR_TOI_DA * QR_TOI_DA];     // 1 = o den
int kichThuocQR = 0;
long khungMaCong = -1;                  // khung 30 giay cua ma dang hien
String maCongHienTai = "";

String tinhMaCong(long khung) {
  uint8_t buf[8];
  for (int i = 7; i >= 0; i--) { buf[i] = khung & 0xFF; khung >>= 8; }
  uint8_t h[20];
  const mbedtls_md_info_t* sha1 = mbedtls_md_info_from_type(MBEDTLS_MD_SHA1);
  mbedtls_md_hmac(sha1, (const unsigned char*)DEVICE_KEY, strlen(DEVICE_KEY), buf, 8, h);
  int o = h[19] & 0x0F;
  uint32_t n = ((uint32_t)(h[o] & 0x7F) << 24) | ((uint32_t)h[o + 1] << 16) | ((uint32_t)h[o + 2] << 8) | h[o + 3];
  char s[7];
  snprintf(s, sizeof(s), "%06lu", (unsigned long)(n % 1000000UL));
  return String(s);
}

// Ma QR thanh toan (VietQR ~125 ky tu): toi da version 7 = 45x45 o
const int QR_TT_TOI_DA = 45;
uint8_t oQRTT[QR_TT_TOI_DA * QR_TT_TOI_DA];
int kichThuocQRTT = 0;
bool dangTaoQRTT = false;   // true: luuOQR ghi vao bo dem thanh toan

void luuOQR(esp_qrcode_handle_t qr) {   // goi lai tu esp_qrcode_generate
  int n = esp_qrcode_get_size(qr);
  uint8_t* buf = dangTaoQRTT ? oQRTT : oQR;
  int toiDa = dangTaoQRTT ? QR_TT_TOI_DA : QR_TOI_DA;
  int& kt = dangTaoQRTT ? kichThuocQRTT : kichThuocQR;
  if (n > toiDa) { kt = 0; return; }
  kt = n;
  for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) buf[y * n + x] = esp_qrcode_get_module(qr, x, y) ? 1 : 0;
}

bool coMaCong() {   // can gio Internet + khoa thiet bi + dia chi may chu
  return DEVICE_KEY[0] && BACKEND_URL[0] && time(nullptr) > 1700000000;
}

void capNhatMaQR() {
  long khung = (long)(time(nullptr) / BUOC_MA_CONG);
  if (khung == khungMaCong) return;
  khungMaCong = khung;
  maCongHienTai = tinhMaCong(khung);
  String noiDung = String(BACKEND_URL) + "/G/" + maCongHienTai;
  noiDung.toUpperCase();   // chu HOA -> ma QR che do chu-so, nho gon (25x25)
  esp_qrcode_config_t cfg = { luuOQR, 4, ESP_QRCODE_ECC_LOW };
  if (esp_qrcode_generate(&cfg, noiDung.c_str()) != ESP_OK) kichThuocQR = 0;
}

void veManHinhQR() {
  capNhatMaQR();
  int n = kichThuocQR;
  if (n == 0) { veManHinhChinh(); return; }
  int vien = n * 2 + 8 <= 64 ? 4 : 2;          // le trang quanh QR
  int canh = n * 2 + vien * 2;
  int x0 = 1, y0 = (64 - canh) / 2;
  ve->drawBox(x0, y0, canh, canh);            // nen trang
  ve->setDrawColor(0);
  for (int y = 0; y < n; y++)
    for (int x = 0; x < n; x++)
      if (oQR[y * n + x]) ve->drawBox(x0 + vien + x * 2, y0 + vien + y * 2, 2, 2);
  ve->setDrawColor(1);
  int xc = x0 + canh + 4, wc = 128 - xc;      // cot chu ben phai
  ve->setFont(u8g2_font_helvB08_tr);
  ve->drawStr(xc, 11, "QUET QR");
  ve->setFont(u8g2_font_5x7_tr);
  ve->drawStr(xc, 21, "de VAO / RA");
  ve->drawStr(xc, 30, "khi quen the");
  ve->setFont(u8g2_font_helvB10_tr);
  int tw = ve->getStrWidth(maCongHienTai.c_str());
  ve->drawStr(xc + max(0, (wc - tw) / 2), 46, maCongHienTai.c_str());
  // thanh dem nguoc: ma con hieu luc bao lau
  int conLai = BUOC_MA_CONG - (int)(time(nullptr) % BUOC_MA_CONG);
  ve->drawFrame(xc, 51, wc - 2, 4);
  ve->drawBox(xc, 51, (wc - 2) * conLai / BUOC_MA_CONG, 4);
  ve->setFont(u8g2_font_5x7_tr);
  ve->drawStr(xc, 63, "hoac nhap ma");
}

// ---------------------------------------------------------------------
// MA QR THANH TOAN O CONG
//   Quet the / QR ra ma chua tra phi -> may chu gui chuoi VietQR (so tien + noi dung chuyen khoan).
//   Mo app ngan hang quet ma tren OLED -> chuyen xong, ngan hang bao ve may chu -> cong tu mo
//   va OLED hien "THANH CONG". Ma hien toi da 3 phut.
// ---------------------------------------------------------------------
String ttSoTien = "", ttMa = "", ttTieuDe = "";
const unsigned long THOI_GIAN_MA_TT = 180000;

void hienManHinhThanhToan(const String& qr, const String& soTien, const String& ma, const String& tieuDe) {
  dangTaoQRTT = true;
  esp_qrcode_config_t cfg = { luuOQR, 7, ESP_QRCODE_ECC_LOW };
  if (esp_qrcode_generate(&cfg, qr.c_str()) != ESP_OK) kichThuocQRTT = 0;
  dangTaoQRTT = false;
  Serial.printf("[CONG] Ma QR thanh toan %s %s: %dx%d o\n", soTien.c_str(), ma.c_str(), kichThuocQRTT, kichThuocQRTT);
  if (kichThuocQRTT == 0) {   // khong tao duoc ma -> bao bang chu
    hienThongBaoCong("PHI " + soTien, "Thanh toan tren app - " + ma, true);
    return;
  }
  ttSoTien = soTien; ttMa = ma; ttTieuDe = tieuDe.length() ? tieuDe : String("QUET DE TRA");
  hienManHinhThe(7, ma, THOI_GIAN_MA_TT);
  canGuiTrangThaiNgay = true;
}

void veManHinhThanhToan() {
  int n = kichThuocQRTT;
  // Phong to 1,5 lan (o 1-2 px xen ke) neu vua chieu cao 64 px -> de quet hon
  bool to = (n * 3) / 2 + 6 <= 64;
  auto viTri = [&](int i) { return to ? (i * 3) / 2 : i; };
  int le = 3;                                    // le trang quanh ma
  int canh = viTri(n) + le * 2;
  int x0 = 0, y0 = (64 - canh) / 2;
  ve->drawBox(x0, y0, canh, canh);              // nen trang
  ve->setDrawColor(0);
  for (int y = 0; y < n; y++)
    for (int x = 0; x < n; x++)
      if (oQRTT[y * n + x])
        ve->drawBox(x0 + le + viTri(x), y0 + le + viTri(y), viTri(x + 1) - viTri(x), viTri(y + 1) - viTri(y));
  ve->setDrawColor(1);
  int xc = canh + 3, wc = 128 - xc;
  ve->setFont(u8g2_font_helvB08_tr);
  ve->drawStr(xc, 9, ttTieuDe.c_str());
  ve->setFont(u8g2_font_helvB10_tr);
  if (ve->getStrWidth(ttSoTien.c_str()) > wc) ve->setFont(u8g2_font_helvB08_tr);
  ve->drawStr(xc, 24, ttSoTien.c_str());
  ve->setFont(u8g2_font_5x7_tr);
  ve->drawStr(xc, 34, "Noi dung CK:");
  ve->setFont(u8g2_font_6x10_tf);
  ve->drawStr(xc, 45, ttMa.c_str());
  ve->setFont(u8g2_font_5x7_tr);
  ve->drawStr(xc, 55, "Tra xong ->");
  ve->drawStr(xc, 63, "cong tu mo");
}

// Huong dan cai Wi-Fi (khi ESP32 dang phat "SmartGarage-Setup")
void veCaiDatWiFi() {
  veTieuDe();
  ve->setFont(u8g2_font_helvB08_tr);
  veGiua(35, "CAI DAT WI-FI");
  ve->setFont(u8g2_font_6x10_tf);
  veChuChay(0, 45, 128, String("Ket noi Wi-Fi: ") + WIFI_SETUP_AP + "  -  Mat khau: " + WIFI_SETUP_PASS);
  veChuChay(0, 55, 128, "Mo 192.168.4.1 tren dien thoai, chon Wi-Fi nha ban va nhap mat khau");
  ve->setFont(u8g2_font_5x7_tr);
  veGiua(64, "Giu nut BOOT 3s de xoa Wi-Fi");
}

// Ve cung 1 noi dung len ca 2 man ngay lap tuc (khoi dong, dang kiem tra the, xoa Wi-Fi)
void veLenCaHai(void (*veNoiDung)()) {
  U8G2* cacMan[2] = { &oled, &oledCong };
  for (int i = 0; i < (coManCong ? 2 : 1); i++) {
    ve = cacMan[i];
    ve->clearBuffer();
    veNoiDung();
    ve->sendBuffer();
  }
  ve = &oled;
}

// Man hinh khoi dong (dung trong setup, ve ngay lap tuc)
const char* dongKhoiDong = "";
void veNoiDungKhoiDong() {
  ve->setFont(u8g2_font_helvB10_tr);
  veGiua(24, TEN_GARA);
  ve->setFont(u8g2_font_5x7_tr);
  veGiua(34, MA_GARA);
  ve->drawHLine(24, 39, 80);
  ve->setFont(u8g2_font_6x10_tf);
  veGiua(54, dongKhoiDong);
}
void veKhoiDong(const char* dong) {
  dongKhoiDong = dong;
  veLenCaHai(veNoiDungKhoiDong);
}

// Man nho khi can tra phi: ma QR thanh toan chi o man LON -> man nho nhac nguoi dung nhin vao do
void veNhacThanhToan() {
  veTieuDe();
  ve->drawRBox(0, 27, 128, 24, 4);
  ve->setDrawColor(0);
  ve->setFont(u8g2_font_helvB10_tr);
  veGiua(44, "PHI " + ttSoTien);
  ve->setDrawColor(1);
  ve->setFont(u8g2_font_6x10_tf);
  veChuChay(0, 62, 128, "Quet ma QR tren man hinh lon de tra - noi dung CK " + ttMa);
}

bool dangCoManTam() { return (long)(hetManHinhThe - millis()) > 0; }

// Man LON (ben trong): thong tin + man tam + MA QR THANH TOAN
void veManLon() {
  if (dangCaiDatWiFi) veCaiDatWiFi();
  else if (dangCoManTam() && loaiManHinhThe == 7) veManHinhThanhToan();
  else if (dangCoManTam()) veManHinhThe();
  else if (!coManCong && coMaCong() && !dangBaoDong && (millis() / 1000) % 20 >= 8) veManHinhQR();
  else veManHinhChinh();
}

// Man NHO (truoc cong): MA QR VAO/RA 10 giay <-> thong tin gara 5 giay, lap lai.
// Quet the / bao dong / can tra phi -> hien ngay, het thi quay lai luan phien.
const unsigned long MAN_NHO_QR_MS = 10000;
const unsigned long MAN_NHO_THONG_TIN_MS = 5000;
void veManNho() {
  if (dangCaiDatWiFi) veCaiDatWiFi();
  else if (dangCoManTam() && loaiManHinhThe == 7) veNhacThanhToan();
  else if (dangCoManTam()) veManHinhThe();
  else if (dangBaoDong || !coMaCong()) veManHinhChinh();
  else if (millis() % (MAN_NHO_QR_MS + MAN_NHO_THONG_TIN_MS) < MAN_NHO_QR_MS) veManHinhQR();
  else veManHinhChinh();
}

// Goi lien tuc trong loop(): chon man hinh phu hop va ve lai ~12 khung hinh/giay
void capNhatOLED() {
  static unsigned long lanVeLon = 0, lanVeNho = 0;
  unsigned long bay_gio = millis();
  if (bay_gio - lanVeLon >= 80) {            // man lon ~12 khung/giay
    lanVeLon = bay_gio;
    ve = &oled; oled.clearBuffer(); veManLon(); oled.sendBuffer();
  } else if (coManCong && bay_gio - lanVeNho >= 150) {   // man nho ~7 khung/giay, ve xen ke de loop khong bi cham
    lanVeNho = bay_gio;
    ve = &oledCong; oledCong.clearBuffer(); veManNho(); oledCong.sendBuffer();
    ve = &oled;
  }
}

void docCamBien() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  camBienLoi = isnan(t) || isnan(h);
  if (camBienLoi) {
    // An toan cho ban demo: neu mat cam bien, tat quat.
    capNhatTrangThai(false);
    Serial.println("[LOI][CAM_BIEN] Khong doc duoc DHT11; quat tat de an toan.");
    return;
  }
  nhietDo = t; doAm = h;
  if (cheDoTuDong) {
    if (!quatDangBat && nhietDo >= NHiet_DO_BAT) capNhatTrangThai(true);
    else if (quatDangBat && nhietDo <= NHiet_DO_TAT) capNhatTrangThai(false);
  }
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
  json += "\"fanOffAt\":" + String(henTatQuatLuc) + ",";
  json += "\"lightOffAt\":" + String(henTatDenLuc) + ",";
  json += "\"cardMessage\":\"" + thongBaoThe + "\",";
  json += "\"invalidCardCount\":" + String(millis() - lanTheLaCuoi > THOI_GIAN_DEM_THE_LA ? 0 : soLanTheLa) + ",";
  json += "\"gate\":" + String(coVatDuoiCua ? "true" : "false") + ",";
  json += "\"slot\":" + String(choCoXe[0] ? "true" : "false") + ",";
  json += "\"slotSince\":" + String(choCoXe[0] ? (long)choXeVaoLuc[0] : 0L) + ",";
  json += "\"slot2\":" + String(choCoXe[1] ? "true" : "false") + ",";
  json += "\"slot2Since\":" + String(choCoXe[1] ? (long)choXeVaoLuc[1] : 0L) + ",";
  json += "\"slotsFree\":" + String(soChoTrong()) + ",";
  json += "\"slotsTotal\":" + String(SO_CHO_DO) + ",";
  json += "\"door\":\"" + trangThaiCua() + "\",";
  json += "\"doorAngle\":" + String(gocCua) + ",";
  json += "\"doorAutoCloseSec\":" + String(THOI_GIAN_TU_DONG_CUA / 1000) + ",";
  json += "\"ip\":\"" + WiFi.localIP().toString() + "\"";
  json += "}";
  return json;
}

// Xu ly lenh dieu khien. Nhan tu MQTT topic cmd/control.
// Tra ve false neu noi dung khong phai JSON hop le.
// Doc so nguyen theo khoa trong JSON phang, vd "fanOffAt":1764590400 -> tra ve true neu co khoa
bool docSoJson(const String& body, const char* khoa, long& giaTri) {
  String k = String("\"") + khoa + "\"";
  int p = body.indexOf(k);
  if (p < 0) return false;
  int c = body.indexOf(':', p + k.length());
  if (c < 0) return false;
  giaTri = body.substring(c + 1).toInt();
  return true;
}

void luuHenTat() {
  boNho.putLong("tatQuat", henTatQuatLuc);
  boNho.putLong("tatDen", henTatDenLuc);
}

bool xuLyLenhDieuKhien(const String& body) {
  if (!body.startsWith("{") || !body.endsWith("}")) return false;
  long v;
  if (docSoJson(body, "fanOffAt", v)) {
    henTatQuatLuc = v > 0 ? v : 0; luuHenTat();
    Serial.printf("[HEN_GIO] Hen tat quat luc %ld\n", henTatQuatLuc);
  }
  if (docSoJson(body, "lightOffAt", v)) {
    henTatDenLuc = v > 0 ? v : 0; luuHenTat();
    Serial.printf("[HEN_GIO] Hen tat den luc %ld\n", henTatDenLuc);
  }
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
  // May chu gui ma QR thanh toan: {"payQr":"000201...","payAmt":"10.000d","payCode":"SGABC234","payTitle":"QUET DE TRA"}
  String qrTT = docChuoiJson(body, "payQr");
  if (qrTT.length()) {
    hienManHinhThanhToan(qrTT, docChuoiJson(body, "payAmt"), docChuoiJson(body, "payCode"), docChuoiJson(body, "payTitle"));
    batDauTiengBip(false);
  }
  // May chu gui thong bao hien len OLED o cong: {"notice":"DONG 1|dong 2","noticeAlert":true}
  String tb = docChuoiJson(body, "notice");
  if (tb.length()) {
    bool canhBao = body.indexOf("\"noticeAlert\":true") >= 0;
    int v = tb.indexOf('|');
    hienThongBaoCong(v >= 0 ? tb.substring(0, v) : tb, v >= 0 ? tb.substring(v + 1) : String(""), canhBao);
    batDauTiengBip(!canhBao);
  }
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
  if (coVatDuoiCua) {   // mat an toan: khong dong khi co xe/vat o khe cua
    static unsigned long lanBaoVatCan = 0;   // toi da 1 su kien / 15 giay khi xe dung lau duoi cua
    if (lanBaoVatCan == 0 || millis() - lanBaoVatCan > 15000) {
      lanBaoVatCan = millis();
      guiSuKien("CUA", "Khong dong cua (" + nguon + "): co vat can o loi vao");
    }
    lucMoCua = millis() - THOI_GIAN_TU_DONG_CUA + DONG_CUA_SAU_KHI_XE_QUA;   // thu dong lai sau khi vat di qua
    return;
  }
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
  // Dang dong ma phat hien vat o khe cua -> dung lai va mo ra (chong kep)
  if (!cuaMo && gocCua != GOC_CUA_DONG && coVatDuoiCua) {
    cuaMo = true;
    gocCuaMucTieu = GOC_CUA_MO;
    lucMoCua = millis();
    guiSuKien("CUA", "Phat hien vat can khi dang dong cua - MO LAI (chong kep)");
    canGuiTrangThaiNgay = true;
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

// ---------------- Den tin hieu cong bai xe (LED do GPIO25 + LED xanh GPIO33) ----------------
// Uu tien tu cao xuong thap:
//   BAO DONG          -> do nhay rat nhanh (150 ms)
//   Dang cai Wi-Fi    -> do / xanh luan phien (500 ms)
//   Vua quet the la   -> do nhay (300 ms) trong 10 giay
//   Mat ket noi       -> do nhay cham (1 giay)
//   Xe dang qua cua   -> xanh nhay nhanh (200 ms)
//   Cua dang mo       -> xanh nhay (500 ms): moi di qua
//   Binh thuong       -> XANH sang = con cho · DO sang = bai day
void capNhatDenTinHieu() {
  static unsigned long lanCapNhat = 0;
  if (millis() - lanCapNhat < 50) return;
  lanCapNhat = millis();
  unsigned long t = millis();
  bool online = WiFi.status() == WL_CONNECTED && mqtt.connected();
  bool vuaQuetTheLa = soLanTheLa > 0 && soLanTheLa < SO_LAN_THE_LA_BAO_DONG && t - lanTheLaCuoi < 10000;
  bool doSang, xanhSang;
  if (dangBaoDong)            { doSang = (t / 150) % 2; xanhSang = false; }
  else if (dangCaiDatWiFi)    { doSang = (t / 500) % 2; xanhSang = !doSang; }
  else if (vuaQuetTheLa)      { doSang = (t / 300) % 2; xanhSang = false; }
  else if (!online)           { doSang = (t / 1000) % 2; xanhSang = false; }
  else if (coVatDuoiCua)      { doSang = false; xanhSang = (t / 200) % 2; }
  else if (cuaMo || gocCua != GOC_CUA_DONG) { doSang = false; xanhSang = (t / 500) % 2; }
  else                        { doSang = choDoCoXe; xanhSang = !choDoCoXe; }
  digitalWrite(LED_DO, doSang ? HIGH : LOW);
  digitalWrite(LED_XANH, xanhSang ? HIGH : LOW);
}

// ---------------- Loi vao / mat an toan cua (MH IR) ----------------
// Doc 30 ms/lan, chong nhieu 150 ms. Xe bat dau qua cua: ghi lai trang thai cho do;
// xe qua het: hen dong cua sau 3 giay, roi theo doi cho do de biet xe VAO hay RA.
void capNhatLoiVao() {
  static unsigned long lanDoc = 0, batDauKhac = 0;
  if (millis() - lanDoc < 30) return;
  lanDoc = millis();
  bool coVat = (digitalRead(LOI_VAO_PIN) == LOW) == LOI_VAO_CO_VAT_KHI_LOW;
  if (coVat == coVatDuoiCua) { batDauKhac = 0; return; }
  if (batDauKhac == 0) { batDauKhac = millis(); return; }
  if (millis() - batDauKhac < THOI_GIAN_ON_DINH_LOI_VAO) return;
  batDauKhac = 0;
  coVatDuoiCua = coVat;
  if (coVatDuoiCua) {
    choDoTruocKhiQua = choDoCoXe;
    ghiNhanSuKienDen();
    Serial.println("[LOI_VAO] Co xe/vat dang qua cua");
  } else {
    lucXeQuaCua = millis();
    Serial.println("[LOI_VAO] Xe da qua het cua");
    // Cua dang mo -> dong sau 3 giay (thay vi cho du 20 giay)
    if (cuaMo) lucMoCua = millis() - THOI_GIAN_TU_DONG_CUA + DONG_CUA_SAU_KHI_XE_QUA;
  }
  canGuiTrangThaiNgay = true;
}

// ---------------- Cho do xe (cam bien tracker) ----------------
// Doc 100 ms/lan; chi doi trang thai khi tin hieu giu nguyen 1,5 giay (xe chay ngang qua khong tinh).
void capNhatMotCho(int i) {
  static unsigned long lanDoc[SO_CHO_DO] = { 0, 0 }, batDauKhac[SO_CHO_DO] = { 0, 0 };
  if (millis() - lanDoc[i] < 100) return;
  lanDoc[i] = millis();
  bool coXe = (digitalRead(CHAN_CHO[i]) == LOW) == CHO_DO_CO_XE_KHI_LOW;
  if (coXe == choCoXe[i]) { batDauKhac[i] = 0; return; }
  if (batDauKhac[i] == 0) { batDauKhac[i] = millis(); return; }
  if (millis() - batDauKhac[i] < THOI_GIAN_ON_DINH_CHO_DO) return;
  batDauKhac[i] = 0;
  choCoXe[i] = coXe;
  choDoCoXe = baiDay();
  const char* ten = TEN_CHO[i];
  ghiNhanSuKienDen();
  bool vuaQuaCua = lucXeQuaCua != 0 && millis() - lucXeQuaCua < THOI_GIAN_XAC_DINH_HUONG;
  if (vuaQuaCua) {
    guiSuKien(coXe ? "XE_VAO" : "XE_RA", coXe ? String("Xe VAO bai, do o ") + ten
                                              : String("Xe RA khoi bai (cho ") + ten + ")");
    lucXeQuaCua = 0;
  }
  if (coXe) {
    choLucXeVao[i] = millis();
    choXeVaoLuc[i] = time(nullptr) > 1700000000 ? time(nullptr) : 0;   // 0 = chua dong bo gio Internet
    guiSuKien("BAI_XE", String("Co xe vao cho do ") + ten + " (con " + soChoTrong() + "/" + SO_CHO_DO + " cho trong)");
  } else {
    unsigned long phut = (millis() - choLucXeVao[i]) / 60000;
    guiSuKien("BAI_XE", String("Xe roi cho do ") + ten + " (do " + String(phut) + " phut)");
    // Dang bao ve ma xe roi di (bi dat di) -> bao dong
    if (baoVeBat && millis() - batBaoVeLuc >= THOI_GIAN_CHO_BAO_VE && !dangBaoDong) {
      dangBaoDong = true;
      lanBaoDong = millis();
      guiSuKien("BAO_DONG", String("Xe roi cho do ") + ten + " khi dang bat bao ve!");
    }
  }
  Serial.printf("[BAI_XE] Cho %s: %s (trong %d/%d)\n", ten, coXe ? "CO XE" : "TRONG", soChoTrong(), SO_CHO_DO);
  canGuiTrangThaiNgay = true;
}

// Doc tung cho 100 ms/lan; doi trang thai khi tin hieu giu nguyen 1,5 giay (xe chay ngang qua khong tinh).
bool daHienThongBaoCong = false;   // lan quet the nay da hien ket qua tu may chu

void hienThongBaoCong(const String& dong1, const String& dong2, bool canhBao) {
  hienManHinhThe(canhBao ? 6 : 5, dong1 + "|" + dong2, canhBao ? 9000 : 7000);
  canGuiTrangThaiNgay = true;
}

String docChuoiJson(const String& body, const char* khoa) {   // "khoa":"gia tri" -> gia tri
  String k = String("\"") + khoa + "\"";
  int p = body.indexOf(k);
  if (p < 0) return "";
  int c = body.indexOf(':', p + k.length());
  int q1 = c < 0 ? -1 : body.indexOf('"', c + 1);
  int q2 = q1 < 0 ? -1 : body.indexOf('"', q1 + 1);
  return q2 < 0 ? String("") : body.substring(q1 + 1, q2);
}

void capNhatChoDo() {
  for (int i = 0; i < SO_CHO_DO; i++) capNhatMotCho(i);
}

void xuLyTheNFC() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  daHienThongBaoCong = false;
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
      guiSuKien("RFID", ten + " (the " + uid + ") - QUET THE", uid);
      if (!cuaMo) {
        // Hoi may chu: vao hay ra, chi dinh cho do, da thanh toan chua (mat mang -> mo cua nhu cu)
        String kq = hoiBackendQuetThe(uid);
        String hanhDong = docChuoiJson(kq, "act");
        String d1 = docChuoiJson(kq, "l1"), d2 = docChuoiJson(kq, "l2");
        if (hanhDong == "deny") {
          batDauTiengBip(false);
          String qrTT = docChuoiJson(kq, "qr");
          if (qrTT.length()) hienManHinhThanhToan(qrTT, docChuoiJson(kq, "amt"), docChuoiJson(kq, "code"), "QUET DE TRA");
          else hienThongBaoCong(d1, d2, true);
          thongBaoThe = d1;
        } else {
          moCua(ten);
          thongBaoThe = "XIN CHAO " + ten;
          if (hanhDong == "open") hienThongBaoCong(d1, d2, false);
        }
        daHienThongBaoCong = hanhDong.length() > 0;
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
  // Man hinh OLED: chao chu the / canh bao the la / bao dong (4 giay)
  int viTri = timThe(uid);
  if (daHienThongBaoCong) { /* da hien ket qua tu may chu (vao/ra/thanh toan) */ }
  else if (viTri != -1) hienManHinhThe(1, viTri >= 0 ? theTen[viTri] : String("Quan tri"));
  else if (dangBaoDong) hienManHinhThe(3, uid);
  else hienManHinhThe(2, uid);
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
    if (coChuyenDong && !chuyenDongCu) {
      ghiNhanSuKienDen();
      if (!baoVeBat) Serial.println("[PIR] Phat hien chuyen dong (bao ve dang TAT -> chi bat den)");
      else if (millis() - batBaoVeLuc < THOI_GIAN_CHO_BAO_VE) Serial.println("[PIR] Phat hien chuyen dong (vua bat bao ve, dang cho 10 giay)");
      else Serial.println("[PIR] Phat hien chuyen dong khi dang bao ve -> BAO DONG");
    }
    if (!coChuyenDong && chuyenDongCu) Serial.println("[PIR] Het chuyen dong");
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

// Ly do lan khoi dong gan nhat (de chan doan sut nguon khi relay/servo hoat dong)
const char* lyDoKhoiDong() {
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON:  return "cap nguon";
    case ESP_RST_BROWNOUT: return "SUT NGUON (brownout) - kiem tra cu sac/day nguon";
    case ESP_RST_PANIC:    return "LOI PHAN MEM (panic)";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT:      return "WATCHDOG (chuong trinh bi treo)";
    case ESP_RST_SW:       return "khoi dong lai bang phan mem";
    case ESP_RST_EXT:      return "nut reset";
    default:               return "khac";
  }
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
  static bool daBaoKhoiDong = false;
  if (!daBaoKhoiDong) {   // lan ket noi dau tien sau khi khoi dong: bao ly do khoi dong
    daBaoKhoiDong = true;
    guiSuKien(esp_reset_reason() == ESP_RST_BROWNOUT ? "LOI" : "HE_THONG", String("ESP32 khoi dong - ly do: ") + lyDoKhoiDong());
  }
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

// Giu 1 ket noi HTTPS toi Vercel va dung lai (keep-alive): chi bat tay TLS lan dau,
// cac lan sau gui ngay -> loop() khong bi dung lau (RFID, MQTT, OLED muot hon).
WiFiClientSecure tlsBackend;
int postBackend(const char* duongDan, const String& json) {
  static bool daCauHinh = false;
  if (!daCauHinh) { tlsBackend.setInsecure(); daCauHinh = true; }   // ma hoa TLS, khong kiem tra chung chi (du an hoc tap)
  unsigned long batDau = millis();
  HTTPClient http;
  http.setReuse(true);         // giu ket noi cho lan gui sau
  http.setTimeout(4000);
  if (!http.begin(tlsBackend, String(BACKEND_URL) + duongDan)) return -1;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);
  int ma = http.POST(json);
  http.end();                  // voi setReuse(true): khong dong socket neu may chu cho phep keep-alive
  unsigned long tg = millis() - batDau;
  if (ma != 200) { Serial.printf("[BACKEND] POST %s -> HTTP %d (%lu ms)\n", duongDan, ma, tg); tlsBackend.stop(); }
  else if (tg > 800) Serial.printf("[BACKEND] POST %s cham: %lu ms\n", duongDan, tg);
  return ma;
}

// Quet the hop le luc cong dong -> hoi may chu (ket noi TLS giu san -> thuong < 1 giay).
// Tra ve chuoi JSON {"act":"open"|"deny","l1","l2"} hoac "" neu mat mang (ESP32 mo cua nhu cu).
String hoiBackendQuetThe(const String& uid) {
  if (!BACKEND_URL[0] || WiFi.status() != WL_CONNECTED) return "";
  // Hien "dang kiem tra" ngay de nguoi dung biet dang xu ly
  veLenCaHai([]() {
    veTieuDe();
    ve->setFont(u8g2_font_helvB08_tr); veGiua(44, "DANG KIEM TRA...");
    ve->setFont(u8g2_font_5x7_tr); veGiua(58, "Vao / ra - phi gui xe");
  });
  tlsBackend.setInsecure();
  HTTPClient http;
  http.setReuse(true);
  http.setTimeout(6000);
  if (!http.begin(tlsBackend, String(BACKEND_URL) + "/api/v1/ingest/scan")) return "";
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);
  unsigned long batDau = millis();
  int ma = http.POST("{\"uid\":\"" + uid + "\"}");
  String body = ma == 200 ? http.getString() : String("");
  http.end();
  Serial.printf("[CONG] Hoi may chu the %s -> HTTP %d (%lu ms) %s\n", uid.c_str(), ma, millis() - batDau, body.c_str());
  if (ma != 200) tlsBackend.stop();
  return body;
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
  String khoa = String(quatDangBat) + cheDoTuDong + baoVeBat + dangBaoDong + cheDoVongLED + trangThaiCua() + choCoXe[0] + choCoXe[1] + coVatDuoiCua;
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

// Lenh qua cong USB (Serial Monitor 115200, che do "Newline"):
//   wifi <ten>|<mat khau>   -> doi sang Wi-Fi khac va LUU lai cho cac lan sau
//   vi du: wifi duahettienday|matkhau123
void xuLyLenhSerial() {
  static String dong = "";
  while (Serial.available()) {
    char c = Serial.read();
    if (c != '\n' && c != '\r') { if (dong.length() < 120) dong += c; continue; }
    dong.trim();
    if (dong.startsWith("wifi ")) {
      String thamSo = dong.substring(5);
      int vach = thamSo.indexOf('|');
      if (vach > 0) {
        String ten = thamSo.substring(0, vach), matKhau = thamSo.substring(vach + 1);
        Serial.printf("[WIFI] Doi sang Wi-Fi \"%s\"...\n", ten.c_str());
        if (dangCaiDatWiFi) { wm.stopConfigPortal(); dangCaiDatWiFi = false; }
        WiFi.persistent(true);   // luu vao flash -> lan sau tu dung mang nay
        WiFi.disconnect();
        WiFi.begin(ten.c_str(), matKhau.c_str());
      } else {
        Serial.println("[WIFI] Sai cu phap. Dung: wifi <ten>|<mat khau>");
      }
    }
    dong = "";
  }
}

// Giu nut BOOT 3 giay -> xoa Wi-Fi da luu, khoi dong lai de cai Wi-Fi moi
void kiemTraNutResetWiFi() {
  static unsigned long nhanLuc = 0;
  if (digitalRead(NUT_RESET_WIFI) == LOW) {
    if (nhanLuc == 0) nhanLuc = millis();
    if (millis() - nhanLuc >= 3000) {
      Serial.println("[WIFI] Xoa Wi-Fi da luu, khoi dong lai...");
      veLenCaHai([]() { ve->setFont(u8g2_font_6x10_tf); ve->drawStr(10, 35, "XOA WI-FI DA LUU..."); });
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
  henTatQuatLuc = boNho.getLong("tatQuat", 0);
  henTatDenLuc = boNho.getLong("tatDen", 0);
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
  oled.setBusClock(400000);   // I2C 400 kHz: ve lai nhanh, chu chay muot
  oled.begin();
  oled.enableUTF8Print();
  // Man nho truoc cong: bus I2C thu 2. Tu do dia chi 0x3C (pho bien) hoac 0x3D.
  Wire1.begin(OLED2_SDA, OLED2_SCL, 400000);
  for (uint8_t diaChi : { 0x3C, 0x3D }) {
    Wire1.beginTransmission(diaChi);
    if (Wire1.endTransmission() == 0) { oledCong.setI2CAddress(diaChi << 1); coManCong = true; break; }
  }
  if (coManCong) { oledCong.begin(); oledCong.enableUTF8Print(); }
  Serial.println(coManCong ? "[OLED] Man nho truoc cong: OK (SDA GPIO16, SCL GPIO17)"
                           : "[OLED] Khong thay man nho (GPIO16/17) -> ma QR vao/ra hien o man lon");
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
  pinMode(LOI_VAO_PIN, INPUT);     // MH IR mat an toan cua (GPIO35, module co san dien tro keo len)
  pinMode(CHO_DO_PIN, INPUT);      // tracker cho do P1 (GPIO36)
  pinMode(CHO_DO_2_PIN, INPUT);    // tracker cho do P2 (GPIO39)
  ring.begin();
  ring.setBrightness(45); // giam do sang va dong dien
  ring.clear();
  ring.show();
  SPI.begin(18, 19, 23, RFID_SS_PIN); // SCK, MISO, MOSI, SS
  rfid.PCD_Init();
  Serial.println("RC522 da khoi dong. Them/duyet the tren app (Tab The).");
  veKhoiDong("Dang ket noi Wi-Fi...");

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
    hienManHinhThe(4, WiFi.SSID() + "|IP " + WiFi.localIP().toString(), 5000);
  }

  lanDocCuoi = millis() - CHU_KY_DOC;
}

// Den gio hen -> tat quat / den (chi chay khi da dong bo gio Internet)
void kiemTraHenTat() {
  static unsigned long lanKiemTra = 0;
  if (millis() - lanKiemTra < 1000) return;
  lanKiemTra = millis();
  time_t now = time(nullptr);
  if (now < 1700000000) return;
  if (henTatQuatLuc > 0 && now >= henTatQuatLuc) {
    henTatQuatLuc = 0; luuHenTat();
    cheDoTuDong = false;
    capNhatTrangThai(false);
    guiSuKien("HEN_GIO", "Da tat quat theo lich hen");
    canGuiTrangThaiNgay = true;
  }
  if (henTatDenLuc > 0 && now >= henTatDenLuc) {
    henTatDenLuc = 0; luuHenTat();
    cheDoVongLED = "OFF";
    guiSuKien("HEN_GIO", "Da tat den theo lich hen");
    canGuiTrangThaiNgay = true;
  }
}

void loop() {
  kiemTraHenTat();         // hen gio tat quat / den
  kiemTraNutResetWiFi();   // giu BOOT 3 giay -> cai lai Wi-Fi
  xuLyLenhSerial();        // lenh "wifi ten|matkhau" qua cong USB
  duyTriKetNoi();          // Wi-Fi + MQTT, tu ket noi lai
  guiBackendKhiCan();      // luu lich su len Vercel (HTTPS)
  xuLyAnNinh();
  capNhatCua();            // quay servo cua gara, tu dong cua
  capNhatLoiVao();         // MH IR loi vao / mat an toan cua
  capNhatDenTinHieu();     // den xanh/do o cong bai xe
  capNhatChoDo();          // cam bien cho do xe P1
  capNhatOLED();           // ve man hinh OLED (~12 khung hinh/giay)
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
