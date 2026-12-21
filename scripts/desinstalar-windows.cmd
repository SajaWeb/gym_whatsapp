@echo off
rem Detiene el servicio y quita el arranque automatico. No borra la sesion ni los datos.
net session >nul 2>&1 || (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows.ps1" -Quitar
pause
