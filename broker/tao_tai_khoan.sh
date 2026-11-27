#!/bin/sh
# Tạo file mật khẩu cho Mosquitto (macOS / Linux). Chạy: sh tao_tai_khoan.sh
cd "$(dirname "$0")"
mkdir -p data
mosquitto_passwd -c -b passwd esp32 esp32pass
mosquitto_passwd -b passwd app app123
mosquitto_passwd -b passwd admin admin123
mosquitto_passwd -b passwd backend backend123
chmod 0700 passwd aclfile 2>/dev/null
echo "Da tao file passwd voi 4 tai khoan: esp32 / app / backend / admin"
