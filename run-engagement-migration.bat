@echo off
echo ═══════════════════════════════════════════════════════════════
echo   Running Engagement Features Migration
echo   - Daily Login Streak
echo   - Notifications System
echo   - Achievements System
echo ═══════════════════════════════════════════════════════════════
echo.

set PGPASSWORD=Akshay@123
psql -h localhost -p 5432 -U postgres -d chit_game_db -f setup-engagement-features.sql

echo.
echo ═══════════════════════════════════════════════════════════════
echo   Migration Complete!
echo ═══════════════════════════════════════════════════════════════
pause
