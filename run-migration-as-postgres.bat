@echo off
echo ========================================
echo ChitPass - Ad System Database Migration
echo ========================================
echo.
echo This will add the ad rewards system to your database.
echo.
echo Running as postgres superuser...
echo.

psql -U postgres -d chit_game_db -f setup-ads-system.sql

echo.
echo ========================================
echo Migration Complete!
echo ========================================
echo.
echo Next steps:
echo 1. Restart your backend server
echo 2. Refresh your frontend
echo 3. Test the ad system
echo.
pause
