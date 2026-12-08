-- ═══════════════════════════════════════════════════════════════
-- ENGAGEMENT FEATURES: Daily Streak, Notifications, Achievements
-- ═══════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────
-- 1. DAILY LOGIN STREAK
-- ───────────────────────────────────────────────────────────────

-- Add streak columns to users table
ALTER TABLE users 
ADD COLUMN IF NOT EXISTS last_login_date DATE,
ADD COLUMN IF NOT EXISTS login_streak INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS longest_streak INTEGER DEFAULT 0;

-- ───────────────────────────────────────────────────────────────
-- 2. NOTIFICATIONS SYSTEM
-- ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY,
    user_id VARCHAR(50) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(100) NOT NULL,
    message TEXT NOT NULL,
    notification_type VARCHAR(50) DEFAULT 'info', -- info, success, warning, achievement
    icon VARCHAR(10), -- emoji icon
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications(is_read);

-- ───────────────────────────────────────────────────────────────
-- 3. ACHIEVEMENTS SYSTEM
-- ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS achievements (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    badge_icon VARCHAR(10) NOT NULL, -- emoji
    requirement_type VARCHAR(50) NOT NULL, -- games_played, games_won, points_earned, ads_watched, etc.
    requirement_value INTEGER NOT NULL,
    points_reward INTEGER DEFAULT 0,
    gems_reward INTEGER DEFAULT 0,
    display_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS user_achievements (
    id SERIAL PRIMARY KEY,
    user_id VARCHAR(50) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    achievement_id INTEGER NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
    progress INTEGER DEFAULT 0,
    achieved_at TIMESTAMP,
    UNIQUE(user_id, achievement_id)
);

CREATE INDEX IF NOT EXISTS idx_user_achievements_user_id ON user_achievements(user_id);
CREATE INDEX IF NOT EXISTS idx_user_achievements_achieved_at ON user_achievements(achieved_at);

-- ───────────────────────────────────────────────────────────────
-- SEED ACHIEVEMENTS
-- ───────────────────────────────────────────────────────────────

INSERT INTO achievements (name, description, badge_icon, requirement_type, requirement_value, points_reward, gems_reward, display_order)
VALUES
    ('First Steps', 'Play your first game', '🎮', 'games_played', 1, 10, 5, 1),
    ('Getting Started', 'Play 10 games', '🎯', 'games_played', 10, 50, 10, 2),
    ('Veteran Player', 'Play 50 games', '🏆', 'games_played', 50, 200, 50, 3),
    ('First Victory', 'Win your first game', '🥇', 'games_won', 1, 20, 10, 4),
    ('Winning Streak', 'Win 5 games', '🔥', 'games_won', 5, 100, 25, 5),
    ('Champion', 'Win 20 games', '👑', 'games_won', 20, 500, 100, 6),
    ('Point Collector', 'Earn 500 total points', '💎', 'points_earned', 500, 50, 20, 7),
    ('Point Master', 'Earn 2000 total points', '💰', 'points_earned', 2000, 200, 75, 8),
    ('Ad Supporter', 'Watch 10 ads', '📺', 'ads_watched', 10, 30, 15, 9),
    ('Dedicated Viewer', 'Watch 50 ads', '🎬', 'ads_watched', 50, 150, 50, 10),
    ('Social Butterfly', 'Add 5 friends', '👥', 'friends_added', 5, 50, 20, 11),
    ('Streak Master', 'Reach a 7-day login streak', '🔥', 'login_streak', 7, 100, 30, 12)
ON CONFLICT DO NOTHING;

-- ───────────────────────────────────────────────────────────────
-- INITIALIZE USER ACHIEVEMENTS (for existing users)
-- ───────────────────────────────────────────────────────────────

-- Create achievement records for all existing users
INSERT INTO user_achievements (user_id, achievement_id, progress, achieved_at)
SELECT 
    u.id,
    a.id,
    CASE 
        WHEN a.requirement_type = 'games_played' THEN LEAST(u.games_played, a.requirement_value)
        WHEN a.requirement_type = 'games_won' THEN LEAST(u.games_won, a.requirement_value)
        WHEN a.requirement_type = 'points_earned' THEN LEAST(u.points, a.requirement_value)
        ELSE 0
    END as progress,
    CASE 
        WHEN a.requirement_type = 'games_played' AND u.games_played >= a.requirement_value THEN CURRENT_TIMESTAMP
        WHEN a.requirement_type = 'games_won' AND u.games_won >= a.requirement_value THEN CURRENT_TIMESTAMP
        WHEN a.requirement_type = 'points_earned' AND u.points >= a.requirement_value THEN CURRENT_TIMESTAMP
        ELSE NULL
    END as achieved_at
FROM users u
CROSS JOIN achievements a
ON CONFLICT (user_id, achievement_id) DO NOTHING;

-- ───────────────────────────────────────────────────────────────
-- VIEWS FOR EASY QUERYING
-- ───────────────────────────────────────────────────────────────

CREATE OR REPLACE VIEW user_achievement_progress AS
SELECT 
    ua.user_id,
    a.id as achievement_id,
    a.name,
    a.description,
    a.badge_icon,
    a.requirement_type,
    a.requirement_value,
    a.points_reward,
    a.gems_reward,
    a.display_order,
    ua.progress,
    ua.achieved_at,
    CASE WHEN ua.achieved_at IS NOT NULL THEN TRUE ELSE FALSE END as is_achieved
FROM user_achievements ua
JOIN achievements a ON ua.achievement_id = a.id
ORDER BY a.display_order;

COMMENT ON TABLE notifications IS 'Stores user notifications for various events';
COMMENT ON TABLE achievements IS 'Defines all available achievements in the game';
COMMENT ON TABLE user_achievements IS 'Tracks user progress and completion of achievements';
COMMENT ON COLUMN users.login_streak IS 'Current consecutive login days';
COMMENT ON COLUMN users.longest_streak IS 'Longest login streak ever achieved';
