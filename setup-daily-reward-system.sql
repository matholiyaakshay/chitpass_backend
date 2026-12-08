-- ═══════════════════════════════════════════════════════════════════════════════
-- ChitPass - Daily Reward System (Replaces Spin Wheel)
-- ═══════════════════════════════════════════════════════════════════════════════

-- Add daily reward tracking columns to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_claim_date DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS login_streak INTEGER DEFAULT 0;

-- Create index for efficient queries
CREATE INDEX IF NOT EXISTS idx_users_claim_date ON users(last_claim_date);

-- Add comments
COMMENT ON COLUMN users.last_claim_date IS 'Last date user claimed daily reward';
COMMENT ON COLUMN users.login_streak IS 'Current consecutive days claim streak (max 7)';

-- Optional: Remove old spin wheel columns (if they exist)
ALTER TABLE users DROP COLUMN IF EXISTS last_spin_date;
DROP TABLE IF EXISTS spin_wheel_history;

-- Verify changes
SELECT column_name, data_type, column_default 
FROM information_schema.columns 
WHERE table_name = 'users' 
AND column_name IN ('last_claim_date', 'login_streak');

-- Success message
DO $$
BEGIN
    RAISE NOTICE '✅ Daily Reward System setup complete!';
    RAISE NOTICE '   - Added last_claim_date column';
    RAISE NOTICE '   - Added login_streak column';
    RAISE NOTICE '   - Created indexes';
    RAISE NOTICE '   - Removed old spin wheel tables/columns';
END $$;
