@echo off
echo Starting DocuMind AI server...
echo.

:: Try Python first
python --version >nul 2>&1
if %errorlevel% == 0 (
    echo Python found! Starting server on http://127.0.0.1:3000
    start "" "http://127.0.0.1:3000"
    python -m http.server 3000
    goto end
)

:: Try py launcher
py --version >nul 2>&1
if %errorlevel% == 0 (
    echo Python found! Starting server on http://127.0.0.1:3000
    start "" "http://127.0.0.1:3000"
    py -m http.server 3000
    goto end
)

:: Try Node / npx
node --version >nul 2>&1
if %errorlevel% == 0 (
    echo Node.js found! Starting server on http://127.0.0.1:3000
    start "" "http://127.0.0.1:3000"
    npx -y serve . --listen 3000
    goto end
)

:: Fallback: open file directly
echo No server runtime found. Opening index.html directly in browser...
start "" "index.html"

:end
