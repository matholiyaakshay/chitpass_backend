@echo off
echo Running Shop System Migration...
psql -U postgres -d chit_game_db -f setup-shop-system.sql
echo Migration complete!
pause
