@echo off
echo ================================================================
echo   RUNNING DAILY REWARD DATABASE MIGRATION
echo ================================================================
echo.
echo This will add the required columns to your users table:
echo   - last_claim_date (DATE)
echo   - login_streak (INTEGER)
echo.
echo ================================================================
echo.

REM Get database credentials from user
set /p DB_USER="Enter your PostgreSQL username (default: postgres): "
if "%DB_USER%"=="" set DB_USER=postgres

set /p DB_NAME="Enter your database name: "

echo.
echo Running migration...
echo.

psql -U %DB_USER% -d %DB_NAME% -f setup-daily-reward-system.sql

echo.
echo ================================================================
echo   MIGRATION COMPLETE!
echo ================================================================
echo.
pause
