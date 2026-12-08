@echo off
echo Running Phase 5 & 6 Database Migrations...
echo.

set PGPASSWORD=Akshay@123

echo Adding columns to users table...
psql -h localhost -U chit_user -d chit_game_db -c "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_daily_claim DATE;"
psql -h localhost -U chit_user -d chit_game_db -c "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_spin_date DATE;"
psql -h localhost -U chit_user -d chit_game_db -c "ALTER TABLE users ADD COLUMN IF NOT EXISTS comeback_bonus_available BOOLEAN DEFAULT FALSE;"
psql -h localhost -U chit_user -d chit_game_db -c "ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code VARCHAR(20) UNIQUE;"
psql -h localhost -U chit_user -d chit_game_db -c "ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by TEXT REFERENCES users(id);"

echo.
echo Running Daily Rewards migration...
psql -h localhost -U chit_user -d chit_game_db -f setup-daily-rewards.sql

echo.
echo Running Friends System migration...
psql -h localhost -U chit_user -d chit_game_db -f setup-friends-system.sql

echo.
echo Migration complete!
pause
