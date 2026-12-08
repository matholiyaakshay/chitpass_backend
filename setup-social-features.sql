-- ═══════════════════════════════════════════════════════════════
-- Social Features: Clans & Friend Referral System
-- ═══════════════════════════════════════════════════════════════

-- ── Clans Table ────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS clans (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) UNIQUE NOT NULL,
    owner_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP DEFAULT NOW(),
    member_count INT DEFAULT 1,
    total_points_weekly INT DEFAULT 0,
    description TEXT,
    tag VARCHAR(10),
    level INT DEFAULT 1,
    
    CONSTRAINT valid_name CHECK (LENGTH(name) >= 3 AND LENGTH(name) <= 50),
    CONSTRAINT valid_tag CHECK (tag IS NULL OR LENGTH(tag) <= 10)
);

-- ── Clan Members Table ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS clan_members (
    id SERIAL PRIMARY KEY,
    clan_id INT REFERENCES clans(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(20) DEFAULT 'member',
    joined_at TIMESTAMP DEFAULT NOW(),
    points_contributed_weekly INT DEFAULT 0,
    
    CONSTRAINT valid_role CHECK (role IN ('leader', 'officer', 'member')),
    CONSTRAINT unique_user_clan UNIQUE (user_id)
);

-- ── Referrals Table ────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS referrals (
    id SERIAL PRIMARY KEY,
    referrer_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    referred_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    referral_code VARCHAR(20) UNIQUE NOT NULL,
    reward_claimed BOOLEAN DEFAULT FALSE,
    games_played_by_referred INT DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW(),
    claimed_at TIMESTAMP,
    
    CONSTRAINT unique_referral UNIQUE (referrer_id, referred_id),
    CONSTRAINT no_self_referral CHECK (referrer_id != referred_id)
);

-- ── Clan Invitations Table ─────────────────────────────────────

CREATE TABLE IF NOT EXISTS clan_invitations (
    id SERIAL PRIMARY KEY,
    clan_id INT REFERENCES clans(id) ON DELETE CASCADE,
    inviter_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    invited_username VARCHAR(50) NOT NULL,
    invited_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT NOW(),
    responded_at TIMESTAMP,
    
    CONSTRAINT valid_status CHECK (status IN ('pending', 'accepted', 'rejected', 'expired'))
);

-- ── Add referral_code to users table ──────────────────────────

ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code VARCHAR(20) UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by TEXT REFERENCES users(id);
ALTER TABLE users ADD COLUMN IF NOT EXISTS total_referrals INT DEFAULT 0;

-- ── Indexes for Performance ────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_clans_owner ON clans(owner_id);
CREATE INDEX IF NOT EXISTS idx_clans_points ON clans(total_points_weekly DESC);
CREATE INDEX IF NOT EXISTS idx_clan_members_clan ON clan_members(clan_id);
CREATE INDEX IF NOT EXISTS idx_clan_members_user ON clan_members(user_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referred ON referrals(referred_id);
CREATE INDEX IF NOT EXISTS idx_referrals_code ON referrals(referral_code);
CREATE INDEX IF NOT EXISTS idx_clan_invitations_user ON clan_invitations(invited_user_id);

-- ── Views for Easy Queries ─────────────────────────────────────

-- Clan leaderboard view
CREATE OR REPLACE VIEW clan_leaderboard AS
SELECT 
    c.id,
    c.name,
    c.tag,
    c.member_count,
    c.total_points_weekly,
    c.level,
    u.username as owner_name,
    RANK() OVER (ORDER BY c.total_points_weekly DESC) as rank
FROM clans c
JOIN users u ON c.owner_id = u.id
ORDER BY c.total_points_weekly DESC;

-- User clan info view
CREATE OR REPLACE VIEW user_clan_info AS
SELECT 
    u.id as user_id,
    u.username,
    c.id as clan_id,
    c.name as clan_name,
    c.tag as clan_tag,
    cm.role,
    cm.points_contributed_weekly,
    cm.joined_at
FROM users u
LEFT JOIN clan_members cm ON u.id = cm.user_id
LEFT JOIN clans c ON cm.clan_id = c.id;

-- Referral stats view
CREATE OR REPLACE VIEW referral_stats AS
SELECT 
    u.id as user_id,
    u.username,
    u.referral_code,
    u.total_referrals,
    COUNT(r.id) as successful_referrals,
    SUM(CASE WHEN r.reward_claimed THEN 1 ELSE 0 END) as claimed_rewards
FROM users u
LEFT JOIN referrals r ON u.id = r.referrer_id
GROUP BY u.id, u.username, u.referral_code, u.total_referrals;

-- ── Functions ──────────────────────────────────────────────────

-- Function to update clan points
CREATE OR REPLACE FUNCTION update_clan_points()
RETURNS TRIGGER AS $$
BEGIN
    -- Update clan total points when member earns points
    UPDATE clans
    SET total_points_weekly = total_points_weekly + NEW.points_contributed_weekly - OLD.points_contributed_weekly
    WHERE id = NEW.clan_id;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-update clan points
DROP TRIGGER IF EXISTS trigger_update_clan_points ON clan_members;
CREATE TRIGGER trigger_update_clan_points
AFTER UPDATE OF points_contributed_weekly ON clan_members
FOR EACH ROW
EXECUTE FUNCTION update_clan_points();

-- Function to update member count
CREATE OR REPLACE FUNCTION update_clan_member_count()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE clans SET member_count = member_count + 1 WHERE id = NEW.clan_id;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE clans SET member_count = member_count - 1 WHERE id = OLD.clan_id;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-update member count
DROP TRIGGER IF EXISTS trigger_update_member_count ON clan_members;
CREATE TRIGGER trigger_update_member_count
AFTER INSERT OR DELETE ON clan_members
FOR EACH ROW
EXECUTE FUNCTION update_clan_member_count();

-- ── Comments ───────────────────────────────────────────────────

COMMENT ON TABLE clans IS 'Clans/guilds that users can create and join';
COMMENT ON TABLE clan_members IS 'Members of each clan with their roles';
COMMENT ON TABLE referrals IS 'Friend referral tracking and rewards';
COMMENT ON TABLE clan_invitations IS 'Pending clan invitations';
COMMENT ON COLUMN clans.total_points_weekly IS 'Sum of all member points earned this week';
COMMENT ON COLUMN referrals.games_played_by_referred IS 'Track progress toward 3 games requirement';
COMMENT ON COLUMN users.referral_code IS 'Unique code for referring friends';
