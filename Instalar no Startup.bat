@echo off
setlocal

set "PROJECT_ROOT=%~dp0"
set "INSTALL_SCRIPT=%PROJECT_ROOT%scripts\install-startup.ps1"

if not exist "%INSTALL_SCRIPT%" (
  echo Erro: instalador nao encontrado em "%INSTALL_SCRIPT%".
  pause
  exit /b 1
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%INSTALL_SCRIPT%"
set "RESULT=%ERRORLEVEL%"

if not "%RESULT%"=="0" pause
exit /b %RESULT%
