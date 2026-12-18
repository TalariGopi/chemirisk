@echo off
setlocal
cd /d "%~dp0web"
echo.
echo   CheMiRisk - starting a local server
echo.
python serve.py
if errorlevel 1 (
  echo.
  echo   Python was not found. Install Python from python.org, then run this again.
  pause
)
