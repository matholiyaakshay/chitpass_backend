-- ═══════════════════════════════════════════════════════════════
-- OPTIMIZE LEADERBOARD PERFORMANCE
-- Run this ONCE in Supabase to speed up leaderboard queries
-- ═══════════════════════════════════════════════════════════════

-- Create index on points column for faster sorting
-- This speeds up ORDER BY points DESC queries significantly
CREATE INDEX IF NOT EXISTS idx_users_points_wins ON users (points DESC, wins DESC);

-- Optional: Analyze the table to update statistics
ANALYZE users;

-- Verify the index was created
SELECT 
    tablename, 
    indexname, 
    indexdef 
FROM pg_indexes 
WHERE tablename = 'users' 
AND indexname = 'idx_users_points_wins';
