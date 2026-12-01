@echo off
chcp 65001 >nul
REM =====================================================================
REM  Mo Cloudflare Tunnel: cap dia chi https cho backend (cong 3000)
REM  de app tren Vercel (https://smart-garage-app.vercel.app) ket noi duoc.
REM  - Can backend dang chay o cong 3000 truoc.
REM  - Dia chi https://....trycloudflare.com DOI MOI LAN CHAY -> nhap lai vao app.
REM  - Giu cua so nay mo trong luc demo. Rot mang -> dong cua so, chay lai file nay.
REM =====================================================================
cd /d "%~dp0"
set CF="C:\Program Files (x86)\cloudflared\cloudflared.exe"
if not exist %CF% set CF="C:\Program Files\cloudflared\cloudflared.exe"
if not exist %CF% (
  echo Chua cai cloudflared. Chay lenh: winget install --id Cloudflare.cloudflared -e
  pause
  exit /b 1
)
echo.
echo  Dang mo tunnel... Tim dong co dang  https://xxxx.trycloudflare.com
echo  Copy dia chi do, nhap vao o "Dia chi backend" tren app.
echo.
REM --protocol http2: mang nha/truong hay chan QUIC (UDP 7844), http2 di qua cong 443 on dinh hon
%CF% tunnel --no-autoupdate --protocol http2 --url http://127.0.0.1:3000
pause
