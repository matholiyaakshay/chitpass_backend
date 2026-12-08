-- ═══════════════════════════════════════════════════════════════════════════════
-- QUICK FIX: Add Daily Reward Columns to Users Table
-- ═══════════════════════════════════════════════════════════════════════════════
-- Run this in your PostgreSQL database to fix the error:
-- "column last_claim_date does not exist"
-- ═══════════════════════════════════════════════════════════════════════════════

-- Add the two required columns
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_claim_date DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS login_streak INTEGER DEFAULT 0;

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_users_claim_date ON users(last_claim_date);

-- Verify the columns were added
SELECT 
    column_name, 
    data_type, 
    column_default,
    is_nullable
FROM information_schema.columns 
WHERE table_name = 'users' 
AND column_name IN ('last_claim_date', 'login_streak');

-- You should see:
-- column_name      | data_type | column_default | is_nullable
-- -----------------+-----------+----------------+-------------
-- last_claim_date  | date      |                | YES
-- login_streak     | integer   | 0              | YES

-- Success message
DO $$
BEGIN
    RAISE NOTICE '✅ Daily Reward columns added successfully!';
    RAISE NOTICE '   You can now use the Daily Reward feature.';
    RAISE NOTICE '   Restart your backend server if it''s running.';
END $$;
