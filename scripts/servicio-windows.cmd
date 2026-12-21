@echo off
rem Lo ejecuta la tarea programada: mantiene vivo el servicio. Uso: servicio-windows.cmd "ruta\node.exe"
cd /d "%~dp0.."
set "LOG=%CD%\data\servicio.log"
:loop
if exist "%LOG%" for %%F in ("%LOG%") do if %%~zF GTR 5000000 del "%LOG%"
"%~1" --env-file=.env.local "%CD%\worker\index.ts" >> "%LOG%" 2>&1
ping -n 31 127.0.0.1 >nul
goto loop
