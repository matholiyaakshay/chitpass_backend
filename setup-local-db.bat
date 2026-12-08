@echo off
echo ===================================
echo Setting up Local PostgreSQL Database
echo ===================================
echo.

echo Step 1: Creating database...
psql -U postgres -c "CREATE DATABASE chit_game_db;" 2>nul
if %errorlevel% equ 0 (
    echo [OK] Database created
) else (
    echo [INFO] Database may already exist
)

echo.
echo Step 2: Creating user...
psql -U postgres -c "CREATE USER chit_user WITH PASSWORD 'Akshay@123';" 2>nul
if %errorlevel% equ 0 (
    echo [OK] User created
) else (
    echo [INFO] User may already exist
)

echo.
echo Step 3: Granting privileges...
psql -U postgres -c "GRANT ALL PRIVILEGES ON DATABASE chit_game_db TO chit_user;"
if %errorlevel% equ 0 (
    echo [OK] Privileges granted
) else (
    echo [ERROR] Failed to grant privileges
)

echo.
echo Step 4: Verifying connection...
psql -U chit_user -d chit_game_db -c "SELECT current_database();"
if %errorlevel% equ 0 (
    echo [OK] Connection successful!
) else (
    echo [ERROR] Connection failed
    echo.
    echo Troubleshooting:
    echo 1. Make sure PostgreSQL is installed
    echo 2. Check if PostgreSQL service is running
    echo 3. Verify password in .env file
)

echo.
echo ===================================
echo Setup Complete!
echo ===================================
echo.
echo Your .env is now configured to use:
echo   DATABASE_URL=postgresql://chit_user:Akshay@123@localhost:5432/chit_game_db
echo.
echo To start the server:
echo   node index.js
echo.
pause
