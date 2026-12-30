@echo off
setlocal
title CUICAT WhatsApp AI Bot
cd /d "%~dp0"

echo ========================================================
echo   CUICAT WHATSAPP AI BOT
echo ========================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo ERROR: Node.js haijapatikana.
    pause
    exit /b 1
)

echo [OK] Node.js detected:
node -v

if not exist ".env" (
    if exist ".env.example" (
        copy ".env.example" ".env" >nul
    ) else (
        echo GEMINI_API_KEY=>.env
        echo PORT=3000>>.env
        echo APP_URL=http://localhost:3000>>.env
    )
)

if not exist "node_modules" (
    echo Installing dependencies...
    call npm install
    if errorlevel 1 (
        echo Installation failed.
        pause
        exit /b 1
    )
)

if not exist "data" mkdir data
if not exist "auth_info_baileys" mkdir auth_info_baileys

echo.
echo Starting CUICAT WhatsApp AI Bot...
echo Dashboard: http://localhost:3000
echo Keep this window open.
echo.

start "" cmd /c "timeout /t 4 /nobreak >nul & start http://localhost:3000"

call npm run dev

echo.
echo CUICAT server stopped.
pause
