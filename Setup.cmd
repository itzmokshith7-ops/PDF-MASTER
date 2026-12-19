@echo off
setlocal
cd /d "%~dp0" || exit /b 1
python -c "import sys; sys.exit(sys.version_info < (3,11))" || goto :python_error
if not exist ".venv\Scripts\python.exe" (
    python -m venv .venv || exit /b 1
)
".venv\Scripts\python.exe" -m pip install -r backend\requirements.txt || exit /b 1
".venv\Scripts\python.exe" -m unittest discover -s backend\tests -v || exit /b 1
call npm.cmd --prefix frontend ci || exit /b 1
call npm.cmd --prefix frontend run build || exit /b 1
echo Setup complete. Run Start.cmd to open the local server.
exit /b 0
:python_error
echo Install Python 3.11 or newer and check python --version.
exit /b 1
