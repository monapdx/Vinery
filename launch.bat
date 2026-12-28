@echo off
cd /d "%~dp0"
where py >nul 2>&1
if not errorlevel 1 (
    py -3 server.py --open
) else (
    python server.py --open
)
pause
