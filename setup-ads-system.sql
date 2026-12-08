-- ═══════════════════════════════════════════════════════════════
-- ChitPass - Ad Rewards System Database Setup
-- ═══════════════════════════════════════════════════════════════

-- 1. Add gems column to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS gems INTEGER DEFAULT 0;

-- 2. Create user_ad_watches table to track ad views
CREATE TABLE IF NOT EXISTS user_ad_watches (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    ad_type VARCHAR(50) NOT NULL,
    points_earned INTEGER DEFAULT 0,
    gems_earned INTEGER DEFAULT 0,
    watched_at TIMESTAMP DEFAULT NOW(),
    
    -- Add index for faster queries
    CONSTRAINT valid_ad_type CHECK (ad_type IN (
        'daily_boost',
        'post_game_2x',
        'free_entry',
        'gem_reward',
        'bonus_points'
    ))
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_user_ad_watches_user_id ON user_ad_watches(user_id);
CREATE INDEX IF NOT EXISTS idx_user_ad_watches_watched_at ON user_ad_watches(watched_at);
CREATE INDEX IF NOT EXISTS idx_user_ad_watches_ad_type ON user_ad_watches(ad_type);

-- 3. Create a view for daily ad limits
CREATE OR REPLACE VIEW user_daily_ad_stats AS
SELECT 
    user_id,
    ad_type,
    COUNT(*) as watch_count,
    DATE(watched_at) as watch_date
FROM user_ad_watches
WHERE watched_at >= CURRENT_DATE
GROUP BY user_id, ad_type, DATE(watched_at);

-- 4. Add comments for documentation
COMMENT ON TABLE user_ad_watches IS 'Tracks all ad views by users for reward limits and analytics';
COMMENT ON COLUMN user_ad_watches.ad_type IS 'Type of ad: daily_boost, post_game_2x, free_entry, gem_reward, bonus_points';
COMMENT ON COLUMN users.gems IS 'Premium currency earned only by watching rewarded ads';

-- 5. Sample query to check daily limits
-- SELECT user_id, ad_type, watch_count 
-- FROM user_daily_ad_stats 
-- WHERE user_id = '1' AND watch_date = CURRENT_DATE;
