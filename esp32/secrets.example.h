// =====================================================================
// secrets.example.h — MAU file thong tin bi mat cua ESP32.
// Copy file nay thanh "secrets.h" (cung thu muc) roi dien gia tri that.
// secrets.h KHONG duoc dua len GitHub (da co trong .gitignore).
// =====================================================================
#pragma once

// HiveMQ Cloud -> Overview -> Cluster URL ; Access Management -> tai khoan esp32
#define SECRET_MQTT_HOST "xxxxxxxx.s1.eu.hivemq.cloud"
#define SECRET_MQTT_PASS "mat-khau-tai-khoan-esp32"

// Giong bien DEVICE_KEY tren Vercel (Project -> Settings -> Environment Variables)
#define SECRET_DEVICE_KEY "esp32-xxxxxxxxxxxxxxxx"
