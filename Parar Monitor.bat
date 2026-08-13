@echo off
setlocal

set "PROJECT_ROOT=%~dp0"
set "STOP_SCRIPT=%PROJECT_ROOT%scripts\stop-monitor.ps1"

if not exist "%STOP_SCRIPT%" (
  echo Erro: encerrador nao encontrado em "%STOP_SCRIPT%".
  pause
  exit /b 1
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%STOP_SCRIPT%" %*
set "RESULT=%ERRORLEVEL%"

if not "%RESULT%"=="0" (
  echo.
  pause
)

exit /b %RESULT%
