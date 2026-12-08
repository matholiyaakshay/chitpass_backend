@echo off
echo ========================================
echo ChitPass - Quests & Battle Pass Migration
echo ========================================
echo.
echo This will add daily quests and battle pass system.
echo.
echo Running as postgres superuser...
echo.

psql -U postgres -d chit_game_db -f setup-quests-battlepass.sql

echo.
echo ========================================
echo Migration Complete!
echo ========================================
echo.
echo Tables created:
echo - daily_quests
echo - battle_pass
echo - battle_pass_rewards
echo.
echo Next steps:
echo 1. Restart your backend server
echo 2. Test quest generation
echo 3. Test battle pass XP
echo.
pause
