@echo off
setlocal
cd /d "%~dp0"
chcp 65001 > nul
title Pets Spa - Detener Servicios
color 0C

echo ===================================================================
echo             🛑 DETENIENDO SERVICIOS DE PETS SPA...
echo ===================================================================
echo.

echo Cerrando procesos en los puertos 3000, 3001 y 5173...

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3000 :3001 :5173" ^| findstr "LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
)

echo.
echo ✅ Servicios detenidos correctamente.
timeout /t 3 > nul 2>&1
exit /b 0
