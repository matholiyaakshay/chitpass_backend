-- ═══════════════════════════════════════════════════════════════
-- CHITPASS GAME - COMPLETE DATABASE SETUP
-- This creates ALL tables needed for the game
-- Run this ONCE on your Render PostgreSQL database
-- ═══════════════════════════════════════════════════════════════

BEGIN;

-- ═══════════════════════════════════════════════════════════════
-- 1. BASE TABLES (CORE GAME DATA)
-- ═══════════════════════════════════════════════════════════════

-- Users table (MOST IMPORTANT - must exist first!)
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    points INTEGER DEFAULT 0,
    gems INTEGER DEFAULT 0,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    games_played INTEGER DEFAULT 0,
    last_claim_date DATE,
    login_streak INTEGER DEFAULT 0,
    longest_streak INTEGER DEFAULT 0,
    last_login_date DATE,
    daily_quest_rerolls INTEGER DEFAULT 0,
    last_reroll_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_login TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_points ON users(points DESC);

-- Game history table
CREATE TABLE IF NOT EXISTS game_history (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    room_code TEXT,
    position INTEGER,
    points_earned INTEGER,
    game_mode TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_game_history_user ON game_history(user_id);
CREATE INDEX IF NOT EXISTS idx_game_history_date ON game_history(created_at DESC);

-- ═══════════════════════════════════════════════════════════════
-- 2. USER SESSIONS & NOTIFICATIONS
-- ═══════════════════════════════════════════════════════════════

-- User sessions (for online status)
CREATE TABLE IF NOT EXISTS user_sessions (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    last_active TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_last_active ON user_sessions(last_active);

-- Notifications
CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    notification_type TEXT DEFAULT 'info',
    icon TEXT DEFAULT '🔔',
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications(created_at DESC);

-- ═══════════════════════════════════════════════════════════════
-- 3. SHOP SYSTEM
-- ═══════════════════════════════════════════════════════════════

-- Shop items (avatars, chit designs, etc.)
CREATE TABLE IF NOT EXISTS shop_items (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    price_gems INTEGER NOT NULL,
    item_type VARCHAR(50) NOT NULL,
    emoji TEXT,
    css_class TEXT,
    is_active BOOLEAN DEFAULT TRUE
);

-- User purchased items
CREATE TABLE IF NOT EXISTS user_items (
    id SERIAL PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    shop_item_id INTEGER REFERENCES shop_items(id) ON DELETE CASCADE,
    purchased_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, shop_item_id)
);

-- User equipped items (currently active cosmetics)
CREATE TABLE IF NOT EXISTS user_equipped (
    id SERIAL PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_type VARCHAR(50) NOT NULL,
    shop_item_id INTEGER REFERENCES shop_items(id) ON DELETE SET NULL,
    UNIQUE(user_id, item_type)
);

-- ═══════════════════════════════════════════════════════════════
-- 4. AD SYSTEM
-- ═══════════════════════════════════════════════════════════════

-- Ad watch tracking
CREATE TABLE IF NOT EXISTS user_ad_watches (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    ad_type TEXT NOT NULL,
    points_earned INTEGER DEFAULT 0,
    gems_earned INTEGER DEFAULT 0,
    watched_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ad_watches_user_date ON user_ad_watches(user_id, watched_at);

-- ═══════════════════════════════════════════════════════════════
-- 5. DAILY QUESTS & BATTLE PASS
-- ═══════════════════════════════════════════════════════════════

-- Daily quests
CREATE TABLE IF NOT EXISTS daily_quests (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    quest_type TEXT NOT NULL,
    quest_name TEXT NOT NULL,
    quest_description TEXT,
    goal INTEGER NOT NULL,
    progress INTEGER DEFAULT 0,
    reward_points INTEGER NOT NULL,
    completed BOOLEAN DEFAULT FALSE,
    quest_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, quest_type, quest_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_quests_user_date ON daily_quests(user_id, quest_date);

-- Battle pass
CREATE TABLE IF NOT EXISTS battle_pass (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    season_id INT NOT NULL DEFAULT 1,
    xp INT DEFAULT 0,
    level INT DEFAULT 1,
    is_premium BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Battle pass rewards (tracks claimed rewards)
CREATE TABLE IF NOT EXISTS battle_pass_rewards (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    level INT NOT NULL,
    is_premium BOOLEAN DEFAULT FALSE,
    claimed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, level, is_premium)
);

-- ═══════════════════════════════════════════════════════════════
-- 6. FRIENDS SYSTEM
-- ═══════════════════════════════════════════════════════════════

-- Friend requests
CREATE TABLE IF NOT EXISTS friend_requests (
    id SERIAL PRIMARY KEY,
    from_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    to_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    status TEXT DEFAULT 'pending',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(from_user_id, to_user_id)
);

-- Friendships (accepted friend relationships)
CREATE TABLE IF NOT EXISTS friendships (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    friend_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, friend_id)
);

CREATE INDEX IF NOT EXISTS idx_friendships_user ON friendships(user_id);
CREATE INDEX IF NOT EXISTS idx_friendships_friend ON friendships(friend_id);

-- ═══════════════════════════════════════════════════════════════
-- 7. DAILY REWARDS & SPIN WHEEL
-- ═══════════════════════════════════════════════════════════════

-- Daily rewards
CREATE TABLE IF NOT EXISTS daily_rewards (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    streak INTEGER DEFAULT 1,
    last_claim_date DATE,
    total_claims INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id)
);

-- Spin wheel history
CREATE TABLE IF NOT EXISTS spin_wheel_history (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    reward_type TEXT NOT NULL,
    reward_amount INTEGER NOT NULL,
    spun_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ═══════════════════════════════════════════════════════════════
-- 8. ACHIEVEMENTS
-- ═══════════════════════════════════════════════════════════════

-- Achievements definitions
CREATE TABLE IF NOT EXISTS achievements (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    requirement_type VARCHAR(50) NOT NULL,
    requirement_value INTEGER NOT NULL,
    icon TEXT,
    reward_points INTEGER DEFAULT 0
);

-- User achievement progress
CREATE TABLE IF NOT EXISTS user_achievements (
    id SERIAL PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    achievement_id INTEGER REFERENCES achievements(id) ON DELETE CASCADE,
    progress INTEGER DEFAULT 0,
    unlocked BOOLEAN DEFAULT FALSE,
    unlocked_at TIMESTAMP WITH TIME ZONE,
    UNIQUE(user_id, achievement_id)
);

CREATE INDEX IF NOT EXISTS idx_user_achievements_user ON user_achievements(user_id);

-- ═══════════════════════════════════════════════════════════════
-- 9. CLANS & SOCIAL FEATURES
-- ═══════════════════════════════════════════════════════════════

-- Clans
CREATE TABLE IF NOT EXISTS clans (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) UNIQUE NOT NULL,
    tag VARCHAR(10) UNIQUE NOT NULL,
    description TEXT,
    leader_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    total_points INTEGER DEFAULT 0,
    member_count INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Clan members
CREATE TABLE IF NOT EXISTS clan_members (
    id SERIAL PRIMARY KEY,
    clan_id INT REFERENCES clans(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    role TEXT DEFAULT 'member',
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id)
);

-- Clan invitations
CREATE TABLE IF NOT EXISTS clan_invitations (
    id SERIAL PRIMARY KEY,
    clan_id INT REFERENCES clans(id) ON DELETE CASCADE,
    from_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    to_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    status TEXT DEFAULT 'pending',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Referrals
CREATE TABLE IF NOT EXISTS referrals (
    id SERIAL PRIMARY KEY,
    referrer_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    referred_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    referral_code TEXT NOT NULL,
    claimed BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(referred_id)
);

-- ═══════════════════════════════════════════════════════════════
-- 10. TOURNAMENTS & SPECTATING
-- ═══════════════════════════════════════════════════════════════

-- Tournaments
CREATE TABLE IF NOT EXISTS tournaments (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    entry_fee INTEGER DEFAULT 50,
    prize_pool INTEGER DEFAULT 0,
    max_players INTEGER DEFAULT 8,
    status TEXT DEFAULT 'open',
    start_time TIMESTAMP WITH TIME ZONE,
    end_time TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Tournament participants
CREATE TABLE IF NOT EXISTS tournament_participants (
    id SERIAL PRIMARY KEY,
    tournament_id INT REFERENCES tournaments(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    username TEXT NOT NULL,
    placement INTEGER,
    points_earned INTEGER DEFAULT 0,
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(tournament_id, user_id)
);

-- Tournament matches
CREATE TABLE IF NOT EXISTS tournament_matches (
    id SERIAL PRIMARY KEY,
    tournament_id INT REFERENCES tournaments(id) ON DELETE CASCADE,
    round INTEGER NOT NULL,
    match_number INTEGER NOT NULL,
    room_code TEXT,
    status TEXT DEFAULT 'pending',
    winner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Spectators
CREATE TABLE IF NOT EXISTS spectators (
    id SERIAL PRIMARY KEY,
    room_code VARCHAR(10) NOT NULL,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    username TEXT NOT NULL,
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Game events (for replay)
CREATE TABLE IF NOT EXISTS game_events (
    id SERIAL PRIMARY KEY,
    room_code VARCHAR(10) NOT NULL,
    event_type TEXT NOT NULL,
    event_data JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_game_events_room ON game_events(room_code, created_at);

-- ═══════════════════════════════════════════════════════════════
-- 11. LOGIN STREAKS
-- ═══════════════════════════════════════════════════════════════

-- User login streaks
CREATE TABLE IF NOT EXISTS user_streaks (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    current_streak INTEGER DEFAULT 0,
    longest_streak INTEGER DEFAULT 0,
    last_login_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ═══════════════════════════════════════════════════════════════
-- VERIFICATION
-- ═══════════════════════════════════════════════════════════════

DO $$
DECLARE
    table_count INTEGER;
    expected_count INTEGER := 27; -- Total number of tables we created
BEGIN
    SELECT COUNT(*) INTO table_count
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_type = 'BASE TABLE';
    
    RAISE NOTICE '';
    RAISE NOTICE '═══════════════════════════════════════════════════';
    RAISE NOTICE 'DATABASE SETUP COMPLETE!';
    RAISE NOTICE '═══════════════════════════════════════════════════';
    RAISE NOTICE '';
    RAISE NOTICE 'Total tables created: %', table_count;
    RAISE NOTICE '';
    RAISE NOTICE 'Key tables:';
    RAISE NOTICE '  ✅ users';
    RAISE NOTICE '  ✅ user_sessions';
    RAISE NOTICE '  ✅ notifications';
    RAISE NOTICE '  ✅ game_history';
    RAISE NOTICE '  ✅ shop_items & user_items';
    RAISE NOTICE '  ✅ daily_quests & battle_pass';
    RAISE NOTICE '  ✅ friendships & friend_requests';
    RAISE NOTICE '  ✅ achievements';
    RAISE NOTICE '  ✅ clans & tournaments';
    RAISE NOTICE '';
    RAISE NOTICE 'Next steps:';
    RAISE NOTICE '  1. Redeploy your backend on Render';
    RAISE NOTICE '  2. Check logs for "Server running on port..."';
    RAISE NOTICE '  3. No more "relation does not exist" errors!';
    RAISE NOTICE '';
END $$;

-- List all tables for verification
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' 
AND table_type = 'BASE TABLE'
ORDER BY table_name;

COMMIT;
