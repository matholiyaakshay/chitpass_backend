@echo off
echo ========================================
echo Running Social Features Migration
echo ========================================
echo.

set PGPASSWORD=Akshay@123
psql -h localhost -U postgres -d chit_game_db -f setup-social-features.sql

echo.
echo ========================================
echo Migration Complete!
echo ========================================
pause
