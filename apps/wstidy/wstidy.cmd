@echo off
chcp 65001 >nul
cd /d "%~dp0"
where pythonw >nul 2>nul
if errorlevel 1 (
  echo Python 을 찾을 수 없습니다. Python 3.13 을 설치한 뒤 다시 실행해 주세요.
  pause
  exit /b 1
)
start "" pythonw -m wstidy
