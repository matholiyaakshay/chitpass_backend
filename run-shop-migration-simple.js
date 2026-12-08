// Run shop migration using Node.js
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const pool = new Pool({
  host: 'localhost',
  port: 5432,
  database: 'chit_game_db',
  user: 'postgres',
  password: 'Akshay@123'
});

async function runMigration() {
  try {
    console.log('🚀 Starting shop system migration...');
    
    const sql = fs.readFileSync(path.join(__dirname, 'setup-shop-system.sql'), 'utf8');
    
    await pool.query(sql);
    
    console.log('✅ Migration completed successfully!');
    console.log('✅ Shop tables created');
    console.log('✅ Items seeded');
    console.log('✅ Default items granted to users');
    console.log('✅ Users given 100 starting gems');
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    process.exit(1);
  }
}

runMigration();
