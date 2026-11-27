@echo off
REM Chay Mosquitto voi cau hinh cua du an. Giu cua so nay mo trong luc demo.
cd /d "%~dp0"
if not exist passwd (
  echo Chua co file passwd. Chay tao_tai_khoan.bat truoc.
  pause
  exit /b 1
)
if not exist data mkdir data
echo Dia chi IP cua may tinh (nhap vao ESP32 va app):
ipconfig | findstr /i "IPv4"
echo.
"C:\Program Files\mosquitto\mosquitto.exe" -c mosquitto.conf -v
pause
