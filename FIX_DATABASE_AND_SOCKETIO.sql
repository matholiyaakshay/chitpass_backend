-- ═══════════════════════════════════════════════════════════════
-- CHITPASS GAME - DATABASE MIGRATION FIX
-- Creates missing tables for notifications and user_sessions
-- Run this on your Render PostgreSQL database
-- ═══════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────
-- 1. CREATE user_sessions TABLE (for online status tracking)
-- ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS user_sessions (
    user_id TEXT PRIMARY KEY,
    last_active TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT fk_user_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Index for fast online status queries
CREATE INDEX IF NOT EXISTS idx_user_sessions_last_active ON user_sessions(last_active);

COMMENT ON TABLE user_sessions IS 'Tracks user online status and last activity time';
COMMENT ON COLUMN user_sessions.user_id IS 'Reference to users.id';
COMMENT ON COLUMN user_sessions.last_active IS 'Last time user was active (for online status)';


-- ────────────────────────────────────────────────────────────────
-- 2. CREATE notifications TABLE (for in-app notifications)
-- ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    notification_type TEXT DEFAULT 'info',
    icon TEXT DEFAULT '🔔',
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Indexes for fast notification queries
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications(created_at DESC);

COMMENT ON TABLE notifications IS 'Stores user notifications (game invites, achievements, etc.)';
COMMENT ON COLUMN notifications.user_id IS 'Reference to users.id who receives the notification';
COMMENT ON COLUMN notifications.title IS 'Notification title (e.g., "Game Invitation")';
COMMENT ON COLUMN notifications.message IS 'Notification message body';
COMMENT ON COLUMN notifications.notification_type IS 'Type of notification: info, success, warning, error';
COMMENT ON COLUMN notifications.icon IS 'Emoji icon for the notification';
COMMENT ON COLUMN notifications.is_read IS 'Whether user has read the notification';


-- ────────────────────────────────────────────────────────────────
-- 3. VERIFY TABLES EXIST
-- ────────────────────────────────────────────────────────────────

-- Check if user_sessions table was created
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'user_sessions') THEN
        RAISE NOTICE '✅ user_sessions table created successfully';
    ELSE
        RAISE EXCEPTION '❌ user_sessions table creation failed';
    END IF;
END $$;

-- Check if notifications table was created
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'notifications') THEN
        RAISE NOTICE '✅ notifications table created successfully';
    ELSE
        RAISE EXCEPTION '❌ notifications table creation failed';
    END IF;
END $$;


-- ────────────────────────────────────────────────────────────────
-- 4. GRANT PERMISSIONS (if using separate database user)
-- ────────────────────────────────────────────────────────────────

-- Grant permissions on user_sessions
GRANT ALL PRIVILEGES ON TABLE user_sessions TO CURRENT_USER;

-- Grant permissions on notifications
GRANT ALL PRIVILEGES ON TABLE notifications TO CURRENT_USER;
GRANT USAGE, SELECT ON SEQUENCE notifications_id_seq TO CURRENT_USER;


-- ────────────────────────────────────────────────────────────────
-- 5. TEST QUERIES (verify tables work correctly)
-- ────────────────────────────────────────────────────────────────

-- Test insert into user_sessions (won't fail if user doesn't exist)
-- DELETE FROM user_sessions; -- Uncomment to clean up test data

-- Test insert into notifications (won't fail if user doesn't exist)
-- DELETE FROM notifications; -- Uncomment to clean up test data


-- ────────────────────────────────────────────────────────────────
-- 6. CLEANUP OLD DATA (optional - uncomment if needed)
-- ────────────────────────────────────────────────────────────────

-- Delete notifications older than 30 days
-- DELETE FROM notifications WHERE created_at < NOW() - INTERVAL '30 days';

-- Delete inactive sessions older than 7 days
-- DELETE FROM user_sessions WHERE last_active < NOW() - INTERVAL '7 days';


-- ═══════════════════════════════════════════════════════════════
-- MIGRATION COMPLETE
-- ═══════════════════════════════════════════════════════════════

-- Next steps:
-- 1. Run this SQL on your Render PostgreSQL database
-- 2. Redeploy your backend on Render
-- 3. Check backend logs for "Server running on port XXXX"
-- 4. No more "Error getting unread count" or "Error updating user session" errors!

