// Run this script to set up the ad rewards system database tables
const pool = require('./db');

async function runMigration() {
  console.log('🚀 Starting ad rewards system migration...\n');
  
  try {
    // Step 1: Add gems column to users table
    console.log('⏳ Step 1: Adding gems column to users table...');
    try {
      await pool.query(`
        ALTER TABLE users ADD COLUMN IF NOT EXISTS gems INTEGER DEFAULT 0;
      `);
      console.log('✅ Gems column added successfully\n');
    } catch (error) {
      if (error.message.includes('already exists')) {
        console.log('⚠️  Gems column already exists\n');
      } else {
        throw error;
      }
    }
    
    // Step 2: Create user_ad_watches table
    console.log('⏳ Step 2: Creating user_ad_watches table...');
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS user_ad_watches (
          id SERIAL PRIMARY KEY,
          user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
          ad_type VARCHAR(50) NOT NULL,
          points_earned INTEGER DEFAULT 0,
          gems_earned INTEGER DEFAULT 0,
          watched_at TIMESTAMP DEFAULT NOW(),
          
          CONSTRAINT valid_ad_type CHECK (ad_type IN (
            'daily_boost',
            'post_game_2x',
            'free_entry',
            'gem_reward',
            'bonus_points'
          ))
        );
      `);
      console.log('✅ user_ad_watches table created successfully\n');
    } catch (error) {
      if (error.message.includes('already exists')) {
        console.log('⚠️  user_ad_watches table already exists\n');
      } else {
        throw error;
      }
    }
    
    // Step 3: Create indexes
    console.log('⏳ Step 3: Creating indexes...');
    try {
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_user_ad_watches_user_id ON user_ad_watches(user_id);
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_user_ad_watches_watched_at ON user_ad_watches(watched_at);
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_user_ad_watches_ad_type ON user_ad_watches(ad_type);
      `);
      console.log('✅ Indexes created successfully\n');
    } catch (error) {
      if (error.message.includes('already exists')) {
        console.log('⚠️  Indexes already exist\n');
      } else {
        console.log('⚠️  Index creation warning:', error.message, '\n');
      }
    }
    
    // Step 4: Create view
    console.log('⏳ Step 4: Creating user_daily_ad_stats view...');
    try {
      await pool.query(`
        CREATE OR REPLACE VIEW user_daily_ad_stats AS
        SELECT 
          user_id,
          ad_type,
          COUNT(*) as watch_count,
          DATE(watched_at) as watch_date
        FROM user_ad_watches
        WHERE watched_at >= CURRENT_DATE
        GROUP BY user_id, ad_type, DATE(watched_at);
      `);
      console.log('✅ View created successfully\n');
    } catch (error) {
      console.log('⚠️  View creation warning:', error.message, '\n');
    }
    
    // Verify tables exist
    console.log('🔍 Verifying migration...\n');
    
    const checkGems = await pool.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'users' AND column_name = 'gems'
    `);
    
    if (checkGems.rows.length > 0) {
      console.log('✅ gems column exists in users table');
    } else {
      console.log('❌ gems column NOT found in users table');
    }
    
    const checkTable = await pool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_name = 'user_ad_watches'
    `);
    
    if (checkTable.rows.length > 0) {
      console.log('✅ user_ad_watches table exists');
    } else {
      console.log('❌ user_ad_watches table NOT found');
    }
    
    // Check if any users exist and show their gems
    const users = await pool.query(`SELECT username, gems FROM users LIMIT 3`);
    if (users.rows.length > 0) {
      console.log('\n📊 Sample user gems:');
      users.rows.forEach(u => {
        console.log(`   ${u.username}: ${u.gems} gems`);
      });
    }
    
    console.log('\n🎉 Migration completed successfully!');
    console.log('\n📋 Next steps:');
    console.log('   1. Restart your backend server (Ctrl+C then npm run start)');
    console.log('   2. Refresh your frontend browser');
    console.log('   3. Click "WATCH AD +5 Gems" to test');
    console.log('   4. Check if gems increase after 2 seconds\n');
    
  } catch (error) {
    console.error('\n❌ Migration failed:', error.message);
    console.error('\nPlease check:');
    console.error('   1. Database connection is working');
    console.error('   2. You have permission to create tables');
    console.error('   3. The .env file has correct DATABASE_URL');
    console.error('\nError details:', error);
  } finally {
    await pool.end();
    process.exit(0);
  }
}

// Run the migration
runMigration();
