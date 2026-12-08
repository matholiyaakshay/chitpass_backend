require('dotenv').config();
const pool = require('./db');

async function createGameHistoryTable() {
    console.log('Creating game_history table...');
    
    try {
        // Create game_history table
        await pool.query(`
            CREATE TABLE IF NOT EXISTS game_history (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL,
                position INTEGER NOT NULL,
                total_players INTEGER NOT NULL,
                points_earned INTEGER NOT NULL,
                created_at TIMESTAMP DEFAULT NOW()
            );
        `);
        
        console.log('✓ game_history table created');
        
        // Create indexes
        await pool.query(`
            CREATE INDEX IF NOT EXISTS idx_game_history_user ON game_history(user_id);
        `);
        
        await pool.query(`
            CREATE INDEX IF NOT EXISTS idx_game_history_created ON game_history(created_at DESC);
        `);
        
        console.log('✓ Indexes created');
        console.log('Game history table setup completed successfully!');
    } catch (err) {
        console.error('Failed to create game_history table:', err);
    } finally {
        await pool.end();
    }
}

createGameHistoryTable();
