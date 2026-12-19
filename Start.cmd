@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist ".venv\Scripts\python.exe" goto :setup
if not exist "frontend\dist\index.html" goto :setup
echo Open http://127.0.0.1:5173 after startup. Press Ctrl+C to stop.
".venv\Scripts\python.exe" -m uvicorn backend.local:app --host 127.0.0.1 --port 5173 --no-access-log
exit /b %errorlevel%
:setup
echo Run Setup.cmd first.
exit /b 1
