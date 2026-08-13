@echo off
setlocal

set "PROJECT_ROOT=%~dp0"
set "REMOVE_SCRIPT=%PROJECT_ROOT%scripts\remove-startup.ps1"

if not exist "%REMOVE_SCRIPT%" (
  echo Erro: removedor nao encontrado em "%REMOVE_SCRIPT%".
  pause
  exit /b 1
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%REMOVE_SCRIPT%"
set "RESULT=%ERRORLEVEL%"

if not "%RESULT%"=="0" pause
exit /b %RESULT%
