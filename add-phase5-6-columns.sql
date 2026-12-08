-- Add columns for Phase 5 & 6 features
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_daily_claim DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_spin_date DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS comeback_bonus_available BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code VARCHAR(20) UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by TEXT REFERENCES users(id);
