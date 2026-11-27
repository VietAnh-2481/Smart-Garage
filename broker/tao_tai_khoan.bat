@echo off
REM ==================================================================
REM Tao file mat khau "passwd" cho Mosquitto (Windows)
REM Chay file nay bang cach nhap dup, hoac trong CMD: tao_tai_khoan.bat
REM DOI MAT KHAU o 3 dong ben duoi neu muon (nho sua ca trong code ESP32 va app)
REM ==================================================================
cd /d "%~dp0"
set MQ="C:\Program Files\mosquitto\mosquitto_passwd.exe"
if not exist %MQ% (
  echo Khong tim thay %MQ%. Hay cai Mosquitto truoc: https://mosquitto.org/download/
  pause
  exit /b 1
)
if not exist data mkdir data
%MQ% -c -b passwd esp32 esp32pass
%MQ% -b passwd app app123
%MQ% -b passwd admin admin123
%MQ% -b passwd backend backend123
echo.
echo Da tao file passwd voi 4 tai khoan: esp32 / app / backend / admin
pause
