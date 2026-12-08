@echo off
echo ========================================
echo   RESET TODAY'S SPIN WHEEL
echo ========================================
echo.
echo This will allow all users to spin again today!
echo.
pause

psql -U postgres -d chitgame -f reset-spin-today.sql

echo.
echo Done! All users can now spin again.
pause
