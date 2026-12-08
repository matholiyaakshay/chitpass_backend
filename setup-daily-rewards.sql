-- ═══════════════════════════════════════════════════════════════
-- ChitPass - Daily Rewards & Spin Wheel System
-- ═══════════════════════════════════════════════════════════════

-- 1. Create daily_rewards table
CREATE TABLE IF NOT EXISTS daily_rewards (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    reward_type VARCHAR(50) NOT NULL,
    reward_value INT NOT NULL,
    claimed_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMP DEFAULT NOW(),
    
    CONSTRAINT valid_reward_type CHECK (reward_type IN (
        'daily_login',
        'spin_wheel',
        'streak_bonus',
        'comeback_bonus',
        'level_up'
    ))
);

-- 2. Create spin_wheel_history table
CREATE TABLE IF NOT EXISTS spin_wheel_history (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    prize_type VARCHAR(50) NOT NULL,
    prize_value INT NOT NULL,
    spin_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMP DEFAULT NOW(),
    
    UNIQUE(user_id, spin_date)
);

-- 3. Add daily reward tracking to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_daily_claim DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_spin_date DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS comeback_bonus_available BOOLEAN DEFAULT FALSE;

-- 4. Create indexes
CREATE INDEX IF NOT EXISTS idx_daily_rewards_user_date ON daily_rewards(user_id, claimed_date);
CREATE INDEX IF NOT EXISTS idx_spin_wheel_user_date ON spin_wheel_history(user_id, spin_date);

-- 5. Add comments
COMMENT ON TABLE daily_rewards IS 'Tracks all daily rewards claimed by users';
COMMENT ON TABLE spin_wheel_history IS 'History of spin wheel prizes won';
COMMENT ON COLUMN users.last_daily_claim IS 'Last date user claimed daily login reward';
COMMENT ON COLUMN users.last_spin_date IS 'Last date user spun the wheel';
COMMENT ON COLUMN users.comeback_bonus_available IS 'Whether user has comeback bonus available';
