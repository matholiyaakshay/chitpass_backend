require("dotenv").config();

const dns = require("dns");
const { Pool } = require("pg");

// Fix for Supabase IPv6/IPv4 connection issues
// Prioritize IPv4 to avoid ENOTFOUND errors with Supabase
dns.setDefaultResultOrder('ipv4first');

// Determine if we should use SSL
// Use SSL if DATABASE_URL contains 'render.com', 'supabase.co' or NODE_ENV is production
const shouldUseSSL = process.env.DATABASE_URL?.includes('render.com') || 
                     process.env.DATABASE_URL?.includes('supabase.co') ||
                     process.env.NODE_ENV === 'production';

// Use DATABASE_URL if provided (Render sets this automatically)
// Otherwise use individual connection parameters for local development
const poolConfig = process.env.DATABASE_URL 
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: shouldUseSSL ? { rejectUnauthorized: false } : false,
    }
  : {
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      ssl: false,
    };

const pool = new Pool({
  ...poolConfig,
  // Connection pool settings
  max: 20, // Maximum number of clients
  idleTimeoutMillis: 30000, // Close idle clients after 30 seconds
  connectionTimeoutMillis: 10000, // Connection timeout 10 seconds
});

// Handle pool errors
pool.on('error', (err, client) => {
  console.error('❌ Unexpected database error:', err.message);
});

// Test connection on startup
pool.query('SELECT current_database()', (err, res) => {
  if (err) {
    console.error('❌ DB connection error:', err.message);
    console.error('💡 Tip: Check your .env file and database credentials');
    console.error('🔍 DATABASE_URL:', process.env.DATABASE_URL ? '(set)' : '(not set)');
  } else {
    console.log('✅ Connected to database:', res.rows[0].current_database);
    console.log('🔒 SSL enabled:', shouldUseSSL);
  }
});

module.exports = pool;
