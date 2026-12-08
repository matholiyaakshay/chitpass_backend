-- ═══════════════════════════════════════════════════════════════
-- ChitPass - Friends System
-- ═══════════════════════════════════════════════════════════════

-- 1. Create friend_requests table
CREATE TABLE IF NOT EXISTS friend_requests (
    id SERIAL PRIMARY KEY,
    from_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    to_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    to_username VARCHAR(50) NOT NULL,
    status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT NOW(),
    responded_at TIMESTAMP,
    
    CONSTRAINT valid_status CHECK (status IN ('pending', 'accepted', 'rejected')),
    CONSTRAINT no_self_request CHECK (from_user_id != to_user_id)
);

-- 2. Create friendships table
CREATE TABLE IF NOT EXISTS friendships (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    friend_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP DEFAULT NOW(),
    
    CONSTRAINT no_self_friendship CHECK (user_id != friend_id),
    UNIQUE(user_id, friend_id)
);

-- 3. Create user_sessions table for online status
CREATE TABLE IF NOT EXISTS user_sessions (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    last_active TIMESTAMP DEFAULT NOW(),
    socket_id TEXT
);

-- 4. Create indexes
CREATE INDEX IF NOT EXISTS idx_friend_requests_to_user ON friend_requests(to_user_id, status);
CREATE INDEX IF NOT EXISTS idx_friend_requests_from_user ON friend_requests(from_user_id);
CREATE INDEX IF NOT EXISTS idx_friendships_user ON friendships(user_id);
CREATE INDEX IF NOT EXISTS idx_friendships_friend ON friendships(friend_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_active ON user_sessions(last_active);

-- 5. Add comments
COMMENT ON TABLE friend_requests IS 'Friend requests between users';
COMMENT ON TABLE friendships IS 'Established friendships between users';
COMMENT ON TABLE user_sessions IS 'Tracks user online status and socket connections';
COMMENT ON COLUMN friend_requests.status IS 'Status: pending, accepted, rejected';
COMMENT ON COLUMN user_sessions.last_active IS 'Last activity timestamp for online status';
