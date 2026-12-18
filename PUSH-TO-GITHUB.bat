@echo off
rem Sends this folder to github.com/TalariGopi/chemirisk. Double-click to run.
cd /d "%~dp0"
rem Files removed in version 0.5.0
del chemirisk\carryover.py data\feed_occurrence.csv data\feed_occurrence_withheld.csv 2>nul
set LOG=push-log.txt
echo Started %date% %time% > %LOG%
if not exist .git git init -b main >> %LOG% 2>&1
git remote remove origin >nul 2>&1
git remote add origin https://github.com/TalariGopi/chemirisk.git >> %LOG% 2>&1
git add -A >> %LOG% 2>&1
git -c user.name="Gopi Talari" -c user.email="gopi.talari@ucd.ie" commit -m "CheMiRisk update" >> %LOG% 2>&1
git push -u origin main >> %LOG% 2>&1
if errorlevel 1 (echo RESULT: FAILED >> %LOG%) else (echo RESULT: PUSHED >> %LOG%)
type %LOG%
echo.
echo Finished. You can close this window.
pause
