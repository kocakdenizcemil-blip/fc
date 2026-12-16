@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js bulunamadi. Once https://nodejs.org/ adresinden Node.js kurun.
  echo Gereken surum: Node.js 20.19 veya daha yeni bir uyumlu surum.
  pause
  exit /b 1
)
where npm >nul 2>&1
if errorlevel 1 (
  echo npm bulunamadi. Node.js kurulumunu kontrol edin.
  pause
  exit /b 1
)

if not exist "node_modules\vite\bin\vite.js" (
  echo Ilk kurulum: paketler indiriliyor. Internet baglantisi gerekir.
  call npm ci
  if errorlevel 1 (
    echo Kurulum basarisiz oldu. Interneti ve Node.js surumunu kontrol edin.
    pause
    exit /b 1
  )
)

echo ========================================================
echo  TELEFONDAN GIRMEK ICIN:
echo  Asagida yazan "Network: http://192.168.x.x:5173"
echo  adresini telefonunun tarayicisina yaz.
echo  (Bilgisayar ve telefon ayni Wi-Fi aginda olmali)
echo ========================================================
call npm run dev -- --host --open
if errorlevel 1 (
  echo Oyun baslatilamadi. Node.js surumunu kontrol edin.
  pause
  exit /b 1
)