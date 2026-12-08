-- Run this script as postgres superuser to create game_history table
-- Command: psql -U postgres -d chit_game_db -f setup-game-history.sql

-- Grant schema permissions to chit_user
GRANT ALL ON SCHEMA public TO chit_user;

-- Create game_history table
CREATE TABLE IF NOT EXISTS game_history (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    position INTEGER NOT NULL,
    total_players INTEGER NOT NULL,
    points_earned INTEGER NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_game_history_user ON game_history(user_id);
CREATE INDEX IF NOT EXISTS idx_game_history_created ON game_history(created_at DESC);

-- Grant permissions to chit_user
GRANT ALL PRIVILEGES ON TABLE game_history TO chit_user;
GRANT USAGE, SELECT ON SEQUENCE game_history_id_seq TO chit_user;

-- Verify table was created
\dt game_history
