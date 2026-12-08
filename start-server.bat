@echo off
echo ========================================
echo Chitpass Backend Server Starter
echo ========================================
echo.

REM Check if port 3002 is in use
netstat -ano | findstr :3002 >nul 2>&1
if %errorlevel% equ 0 (
    echo [!] Port 3002 is already in use
    echo [*] Finding and killing the process...
    
    for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3002') do (
        echo [*] Killing process %%a
        taskkill /F /PID %%a >nul 2>&1
    )
    
    echo [OK] Port cleared
    timeout /t 1 >nul
    echo.
)

echo [*] Starting server...
echo.
node index.js
