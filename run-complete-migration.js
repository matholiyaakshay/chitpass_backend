// ═══════════════════════════════════════════════════════════════
// CHITPASS GAME - Automatic Database Migration Script
// Run this ONCE to create all tables
// ═══════════════════════════════════════════════════════════════

const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

async function runMigration() {
  console.log('🚀 Starting database migration...\n');

  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    console.log('📋 Creating tables...\n');

    // 1. Users table (MOST IMPORTANT)
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        points INTEGER DEFAULT 0,
        gems INTEGER DEFAULT 0,
        wins INTEGER DEFAULT 0,
        losses INTEGER DEFAULT 0,
        games_played INTEGER DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        last_login TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
      CREATE INDEX IF NOT EXISTS idx_users_points ON users(points DESC);
    `);
    console.log('✅ users');

    // 2. Game history
    await client.query(`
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
    `);
    console.log('✅ game_history');

    // 3. User sessions
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_sessions (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        last_active TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_user_sessions_last_active ON user_sessions(last_active);
    `);
    console.log('✅ user_sessions');

    // 4. Notifications
    await client.query(`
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
    `);
    console.log('✅ notifications');

    // 5. Shop items
    await client.query(`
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
    `);
    console.log('✅ shop_items');

    // 6. User items
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_items (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        shop_item_id INTEGER REFERENCES shop_items(id) ON DELETE CASCADE,
        purchased_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        UNIQUE(user_id, shop_item_id)
      );
    `);
    console.log('✅ user_items');

    // 7. User equipped
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_equipped (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        item_type VARCHAR(50) NOT NULL,
        shop_item_id INTEGER REFERENCES shop_items(id) ON DELETE SET NULL,
        UNIQUE(user_id, item_type)
      );
    `);
    console.log('✅ user_equipped');

    // 8. User ad watches
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_ad_watches (
        id SERIAL PRIMARY KEY,
        user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        ad_type TEXT NOT NULL,
        points_earned INTEGER DEFAULT 0,
        gems_earned INTEGER DEFAULT 0,
        watched_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_ad_watches_user_date ON user_ad_watches(user_id, watched_at);
    `);
    console.log('✅ user_ad_watches');

    // 9. Daily quests
    await client.query(`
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
    `);
    console.log('✅ daily_quests');

    // 10. Battle pass
    await client.query(`
      CREATE TABLE IF NOT EXISTS battle_pass (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        season_id INT NOT NULL DEFAULT 1,
        xp INT DEFAULT 0,
        level INT DEFAULT 1,
        is_premium BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);
    console.log('✅ battle_pass');

    // 11. Battle pass rewards
    await client.query(`
      CREATE TABLE IF NOT EXISTS battle_pass_rewards (
        id SERIAL PRIMARY KEY,
        user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        level INT NOT NULL,
        is_premium BOOLEAN DEFAULT FALSE,
        claimed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        UNIQUE(user_id, level, is_premium)
      );
    `);
    console.log('✅ battle_pass_rewards');

    // 12. Friend requests
    await client.query(`
      CREATE TABLE IF NOT EXISTS friend_requests (
        id SERIAL PRIMARY KEY,
        from_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        to_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        status TEXT DEFAULT 'pending',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        UNIQUE(from_user_id, to_user_id)
      );
    `);
    console.log('✅ friend_requests');

    // 13. Friendships
    await client.query(`
      CREATE TABLE IF NOT EXISTS friendships (
        id SERIAL PRIMARY KEY,
        user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        friend_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        UNIQUE(user_id, friend_id)
      );
      CREATE INDEX IF NOT EXISTS idx_friendships_user ON friendships(user_id);
      CREATE INDEX IF NOT EXISTS idx_friendships_friend ON friendships(friend_id);
    `);
    console.log('✅ friendships');

    // 14. Daily rewards
    await client.query(`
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
    `);
    console.log('✅ daily_rewards');

    // 15. Spin wheel history
    await client.query(`
      CREATE TABLE IF NOT EXISTS spin_wheel_history (
        id SERIAL PRIMARY KEY,
        user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        reward_type TEXT NOT NULL,
        reward_amount INTEGER NOT NULL,
        spun_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);
    console.log('✅ spin_wheel_history');

    // 16. Achievements
    await client.query(`
      CREATE TABLE IF NOT EXISTS achievements (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        description TEXT,
        requirement_type VARCHAR(50) NOT NULL,
        requirement_value INTEGER NOT NULL,
        icon TEXT,
        reward_points INTEGER DEFAULT 0
      );
    `);
    console.log('✅ achievements');

    // 17. User achievements
    await client.query(`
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
    `);
    console.log('✅ user_achievements');

    // 18. Clans
    await client.query(`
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
    `);
    console.log('✅ clans');

    // 19. Clan members
    await client.query(`
      CREATE TABLE IF NOT EXISTS clan_members (
        id SERIAL PRIMARY KEY,
        clan_id INT REFERENCES clans(id) ON DELETE CASCADE,
        user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        role TEXT DEFAULT 'member',
        joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        UNIQUE(user_id)
      );
    `);
    console.log('✅ clan_members');

    // 20. Clan invitations
    await client.query(`
      CREATE TABLE IF NOT EXISTS clan_invitations (
        id SERIAL PRIMARY KEY,
        clan_id INT REFERENCES clans(id) ON DELETE CASCADE,
        from_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        to_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        status TEXT DEFAULT 'pending',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);
    console.log('✅ clan_invitations');

    // 21. Referrals
    await client.query(`
      CREATE TABLE IF NOT EXISTS referrals (
        id SERIAL PRIMARY KEY,
        referrer_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        referred_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        referral_code TEXT NOT NULL,
        claimed BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        UNIQUE(referred_id)
      );
    `);
    console.log('✅ referrals');

    // 22. Tournaments
    await client.query(`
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
    `);
    console.log('✅ tournaments');

    // 23. Tournament participants
    await client.query(`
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
    `);
    console.log('✅ tournament_participants');

    // 24. Tournament matches
    await client.query(`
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
    `);
    console.log('✅ tournament_matches');

    // 25. Spectators
    await client.query(`
      CREATE TABLE IF NOT EXISTS spectators (
        id SERIAL PRIMARY KEY,
        room_code VARCHAR(10) NOT NULL,
        user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        username TEXT NOT NULL,
        joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);
    console.log('✅ spectators');

    // 26. Game events
    await client.query(`
      CREATE TABLE IF NOT EXISTS game_events (
        id SERIAL PRIMARY KEY,
        room_code VARCHAR(10) NOT NULL,
        event_type TEXT NOT NULL,
        event_data JSONB,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_game_events_room ON game_events(room_code, created_at);
    `);
    console.log('✅ game_events');

    // 27. User streaks
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_streaks (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        current_streak INTEGER DEFAULT 0,
        longest_streak INTEGER DEFAULT 0,
        last_login_date DATE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);
    console.log('✅ user_streaks');

    await client.query('COMMIT');

    console.log('\n═══════════════════════════════════════════════════');
    console.log('✅ DATABASE MIGRATION COMPLETE!');
    console.log('═══════════════════════════════════════════════════');
    console.log('\n📊 All 27 tables created successfully!\n');
    
    // Verify tables
    const result = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);
    
    console.log('📋 Created tables:');
    result.rows.forEach(row => console.log(`   ✅ ${row.table_name}`));
    console.log('');
    
    console.log('🎯 Next steps:');
    console.log('   1. Restart your backend server');
    console.log('   2. No more "relation does not exist" errors!');
    console.log('   3. Deploy your frontend');
    console.log('   4. Start playing! 🎮\n');

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Migration failed:', error);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration().catch(err => {
  console.error('❌ Fatal error:', err);
  process.exit(1);
});
