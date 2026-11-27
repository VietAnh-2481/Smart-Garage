@echo off
REM ==================================================================
REM Mo cong 1883 (ESP32) va 9001 (app) tren Windows Firewall.
REM CHUOT PHAI -> "Run as administrator"
REM ==================================================================
netsh advfirewall firewall add rule name="Mosquitto MQTT 1883" dir=in action=allow protocol=TCP localport=1883 profile=any
netsh advfirewall firewall add rule name="Mosquitto WebSocket 9001" dir=in action=allow protocol=TCP localport=9001 profile=any
REM Dung dich vu Mosquitto chay ngam (no chiem cong 1883 voi cau hinh mac dinh)
net stop mosquitto 2>nul
sc config mosquitto start= demand 2>nul
echo.
echo Xong. Da mo cong 1883 va 9001, da dung dich vu Mosquitto chay ngam.
pause
