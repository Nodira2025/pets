@echo off
setlocal
cd /d "%~dp0"
chcp 65001 > nul
title Pets Spa ^& Grooming - Iniciador del Sistema
color 0D

echo ===================================================================
echo             🐾 PETS SPA ^& GROOMING - SISTEMA DE TURNOS 🐾
echo ===================================================================
echo.

echo [1/4] Verificando Base de Datos SQLite...
node db/init_db.js
if %errorlevel% neq 0 (
    echo [ERROR] No se pudo inicializar la base de datos.
    pause
    exit /b %errorlevel%
)
echo.

echo [2/4] Iniciando Servidor API Backend (Puerto 3000)...
start "Pets API Server" cmd /k "cd /d "%~dp0" && title Pets API Server :3000 && node server.js"

echo [3/4] Iniciando Pasarela de WhatsApp QR (Puerto 3001)...
start "Pets WhatsApp Bot QR" cmd /k "cd /d "%~dp0" && title Pets WhatsApp Bot :3001 && node whatsapp-service/index.js"

echo [4/4] Iniciando Web App Rosa ^& Blanco (Puerto 5173)...
start "Pets Web App" cmd /k "cd /d "%~dp0web-app" && title Pets Web App :5173 && npm run dev"

echo.
echo ===================================================================
echo  ✅ ¡Todos los servicios fueron iniciados correctamente!
echo.
echo  🌐 Web App:         http://localhost:5173
echo  📱 Escanear QR WA:  http://localhost:3001/qr
echo  📡 Backend API:     http://localhost:3000
echo ===================================================================
echo.
echo Abriendo el navegador en 3 segundos...
timeout /t 3 /nobreak > nul 2>&1

start http://localhost:5173
start http://localhost:3001/qr

echo.
echo Podes cerrar esta ventana cuando quieras. Los servicios siguen activos.
timeout /t 5 > nul 2>&1
exit /b 0
