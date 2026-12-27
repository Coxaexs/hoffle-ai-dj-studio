@echo off
setlocal enabledelayedexpansion

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
set "PYTHON=%ROOT%\.venv\Scripts\python.exe"
if "%HOFFLE_PORT%"=="" (set "PORT=8742") else (set "PORT=%HOFFLE_PORT%")
set "MODE=desktop"

:parse_args
if "%~1"=="" goto done_args
if /I "%~1"=="--web" set "MODE=web"
if /I "%~1"=="--headless" set "MODE=headless"
if /I "%~1"=="-h" goto show_help
if /I "%~1"=="--help" goto show_help
set "ARG=%~1"
if /I "!ARG:~0,7!"=="--port=" set "PORT=!ARG:~7!"
shift
goto parse_args

:show_help
echo Hoffle AI DJ Studio — Windows Launcher
echo Usage: hoffle-dj.bat [--web ^| --headless] [--port=8742]
echo   (default)   Launch native Windows desktop app (Electron)
echo   --web       Launch local server and open in default browser
echo   --headless  Run backend server only (no window)
exit /b 0

:done_args
if not exist "%PYTHON%" (
    echo Python virtual environment not found. Running install.ps1 first...
    powershell -ExecutionPolicy Bypass -File "%ROOT%\install.ps1"
    if errorlevel 1 exit /b 1
)

set "PYTHONUTF8=1"
set "HOFFLE_PORT=%PORT%"

if /I "%MODE%"=="desktop" (
    if exist "%ROOT%\desktop\node_modules\electron" (
        npm --prefix "%ROOT%\desktop" start
        exit /b %ERRORLEVEL%
    ) else (
        echo Electron desktop shell not installed; starting in browser mode (--web).
        set "MODE=web"
    )
)

if /I "%MODE%"=="web" (
    start "" cmd /c "timeout /t 2 /nobreak >nul && start \"\" \"http://127.0.0.1:%PORT%\""
)

"%PYTHON%" -m backend.server --host 127.0.0.1 --port %PORT%
