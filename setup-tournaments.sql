-- ═══════════════════════════════════════════════════════════════
-- Tournament Mode & Spectator Mode
-- ═══════════════════════════════════════════════════════════════

-- ── Tournaments Table ──────────────────────────────────────────

CREATE TABLE IF NOT EXISTS tournaments (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    entry_fee INT DEFAULT 50,
    max_players INT DEFAULT 8,
    status VARCHAR(20) DEFAULT 'open',
    prize_pool INT DEFAULT 0,
    winner_id TEXT REFERENCES users(id),
    runner_up_id TEXT REFERENCES users(id),
    created_at TIMESTAMP DEFAULT NOW(),
    started_at TIMESTAMP,
    finished_at TIMESTAMP,
    bracket_data JSONB,
    
    CONSTRAINT valid_status CHECK (status IN ('open', 'in_progress', 'finished', 'cancelled')),
    CONSTRAINT valid_max_players CHECK (max_players IN (4, 8, 16))
);

-- ── Tournament Participants Table ──────────────────────────────

CREATE TABLE IF NOT EXISTS tournament_participants (
    id SERIAL PRIMARY KEY,
    tournament_id INT REFERENCES tournaments(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    username VARCHAR(50) NOT NULL,
    seed INT,
    current_round INT DEFAULT 1,
    eliminated BOOLEAN DEFAULT FALSE,
    prize_won INT DEFAULT 0,
    joined_at TIMESTAMP DEFAULT NOW(),
    
    CONSTRAINT unique_tournament_user UNIQUE (tournament_id, user_id)
);

-- ── Tournament Matches Table ────────────────────────────────────

CREATE TABLE IF NOT EXISTS tournament_matches (
    id SERIAL PRIMARY KEY,
    tournament_id INT REFERENCES tournaments(id) ON DELETE CASCADE,
    round INT NOT NULL,
    match_number INT NOT NULL,
    player1_id TEXT REFERENCES users(id),
    player2_id TEXT REFERENCES users(id),
    player3_id TEXT,
    player4_id TEXT,
    winner_id TEXT REFERENCES users(id),
    status VARCHAR(20) DEFAULT 'pending',
    room_code VARCHAR(10),
    started_at TIMESTAMP,
    finished_at TIMESTAMP,
    
    CONSTRAINT valid_match_status CHECK (status IN ('pending', 'in_progress', 'finished'))
);

-- ── Spectators Table ────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS spectators (
    id SERIAL PRIMARY KEY,
    room_code VARCHAR(10) NOT NULL,
    user_id TEXT REFERENCES users(id),
    username VARCHAR(50) NOT NULL,
    joined_at TIMESTAMP DEFAULT NOW(),
    
    CONSTRAINT unique_spectator_room UNIQUE (room_code, user_id)
);

-- ── Game Events Table (for replay) ─────────────────────────────

CREATE TABLE IF NOT EXISTS game_events (
    id SERIAL PRIMARY KEY,
    room_code VARCHAR(10) NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    player_name VARCHAR(50),
    event_data JSONB,
    turn_number INT,
    created_at TIMESTAMP DEFAULT NOW()
);

-- ── Indexes ─────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_tournaments_status ON tournaments(status);
CREATE INDEX IF NOT EXISTS idx_tournament_participants_tournament ON tournament_participants(tournament_id);
CREATE INDEX IF NOT EXISTS idx_tournament_participants_user ON tournament_participants(user_id);
CREATE INDEX IF NOT EXISTS idx_tournament_matches_tournament ON tournament_matches(tournament_id);
CREATE INDEX IF NOT EXISTS idx_tournament_matches_status ON tournament_matches(status);
CREATE INDEX IF NOT EXISTS idx_spectators_room ON spectators(room_code);
CREATE INDEX IF NOT EXISTS idx_game_events_room ON game_events(room_code);

-- ── Views ───────────────────────────────────────────────────────

-- Active tournaments view
CREATE OR REPLACE VIEW active_tournaments AS
SELECT 
    t.id,
    t.name,
    t.entry_fee,
    t.max_players,
    t.status,
    t.prize_pool,
    t.created_at,
    COUNT(tp.id) as current_players
FROM tournaments t
LEFT JOIN tournament_participants tp ON t.id = tp.tournament_id
WHERE t.status IN ('open', 'in_progress')
GROUP BY t.id, t.name, t.entry_fee, t.max_players, t.status, t.prize_pool, t.created_at
ORDER BY t.created_at DESC;

-- Tournament leaderboard view
CREATE OR REPLACE VIEW tournament_leaderboard AS
SELECT 
    u.id,
    u.username,
    COUNT(CASE WHEN t.winner_id = u.id THEN 1 END) as tournament_wins,
    COUNT(CASE WHEN t.runner_up_id = u.id THEN 1 END) as runner_ups,
    SUM(tp.prize_won) as total_prize_money,
    COUNT(DISTINCT tp.tournament_id) as tournaments_played
FROM users u
LEFT JOIN tournament_participants tp ON u.id = tp.user_id
LEFT JOIN tournaments t ON tp.tournament_id = t.id AND t.status = 'finished'
GROUP BY u.id, u.username
HAVING COUNT(DISTINCT tp.tournament_id) > 0
ORDER BY tournament_wins DESC, total_prize_money DESC;

-- ── Comments ────────────────────────────────────────────────────

COMMENT ON TABLE tournaments IS 'Tournament competitions with brackets';
COMMENT ON TABLE tournament_participants IS 'Players participating in tournaments';
COMMENT ON TABLE tournament_matches IS 'Individual matches within tournaments';
COMMENT ON TABLE spectators IS 'Users spectating live games';
COMMENT ON TABLE game_events IS 'Event log for game replay functionality';
COMMENT ON COLUMN tournaments.bracket_data IS 'JSON structure of tournament bracket';
COMMENT ON COLUMN game_events.event_data IS 'JSON data for the event (cards, actions, etc)';
