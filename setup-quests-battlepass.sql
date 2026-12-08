-- ═══════════════════════════════════════════════════════════════
-- ChitPass - Daily Quests & Battle Pass System
-- ═══════════════════════════════════════════════════════════════

-- 1. Create daily_quests table
CREATE TABLE IF NOT EXISTS daily_quests (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    quest_type VARCHAR(50) NOT NULL,
    target INT NOT NULL,
    progress INT DEFAULT 0,
    completed BOOLEAN DEFAULT FALSE,
    reward_points INT NOT NULL,
    quest_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMP DEFAULT NOW(),
    
    CONSTRAINT valid_quest_type CHECK (quest_type IN (
        'play_games',
        'win_games',
        'make_sets',
        'watch_ads',
        'top_2_finish',
        'blind_mode_win',
        'pass_chits',
        'quick_match'
    ))
);

-- 2. Create battle_pass table
CREATE TABLE IF NOT EXISTS battle_pass (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    season_id INT NOT NULL DEFAULT 1,
    xp INT DEFAULT 0,
    level INT DEFAULT 1,
    premium_unlocked BOOLEAN DEFAULT FALSE,
    premium_unlock_date TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- 3. Create battle_pass_rewards table (tracks claimed rewards)
CREATE TABLE IF NOT EXISTS battle_pass_rewards (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    season_id INT NOT NULL,
    level INT NOT NULL,
    reward_type VARCHAR(50) NOT NULL,
    reward_value TEXT NOT NULL,
    is_premium BOOLEAN DEFAULT FALSE,
    claimed_at TIMESTAMP DEFAULT NOW(),
    
    UNIQUE(user_id, season_id, level, is_premium)
);

-- 4. Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_daily_quests_user_date ON daily_quests(user_id, quest_date);
CREATE INDEX IF NOT EXISTS idx_daily_quests_completed ON daily_quests(completed);
CREATE INDEX IF NOT EXISTS idx_battle_pass_season ON battle_pass(season_id);
CREATE INDEX IF NOT EXISTS idx_battle_pass_rewards_user ON battle_pass_rewards(user_id, season_id);

-- 5. Create view for today's quests
CREATE OR REPLACE VIEW user_daily_quests_today AS
SELECT 
    user_id,
    quest_type,
    target,
    progress,
    completed,
    reward_points,
    id
FROM daily_quests
WHERE quest_date = CURRENT_DATE;

-- 6. Add quest reroll tracking to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS daily_quest_rerolls INT DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_reroll_date DATE;

-- 7. Add comments for documentation
COMMENT ON TABLE daily_quests IS 'Daily quests for users with progress tracking';
COMMENT ON TABLE battle_pass IS 'Battle pass progression for each user per season';
COMMENT ON TABLE battle_pass_rewards IS 'Tracks which battle pass rewards have been claimed';
COMMENT ON COLUMN daily_quests.quest_type IS 'Type: play_games, win_games, make_sets, watch_ads, etc.';
COMMENT ON COLUMN battle_pass.xp IS 'Experience points earned in current season';
COMMENT ON COLUMN battle_pass.level IS 'Current battle pass level (calculated from XP)';
COMMENT ON COLUMN battle_pass.premium_unlocked IS 'Whether user has unlocked premium track';
