-- ═══════════════════════════════════════════════════════════════
-- FIX: Add missing columns to friend_requests table
-- ═══════════════════════════════════════════════════════════════

-- Add responded_at column if it doesn't exist
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'friend_requests' 
        AND column_name = 'responded_at'
    ) THEN
        ALTER TABLE friend_requests 
        ADD COLUMN responded_at TIMESTAMP;
        
        RAISE NOTICE 'Column responded_at added successfully';
    ELSE
        RAISE NOTICE 'Column responded_at already exists';
    END IF;
END $$;

-- Add to_username column if it doesn't exist (for legacy compatibility)
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'friend_requests' 
        AND column_name = 'to_username'
    ) THEN
        ALTER TABLE friend_requests 
        ADD COLUMN to_username VARCHAR(50);
        
        RAISE NOTICE 'Column to_username added successfully';
    ELSE
        RAISE NOTICE 'Column to_username already exists';
    END IF;
END $$;

-- Update to_username from to_user_id (populate existing rows)
UPDATE friend_requests fr
SET to_username = u.username
FROM users u
WHERE fr.to_user_id = u.id
AND fr.to_username IS NULL;

-- Verify the columns were added
SELECT column_name, data_type, is_nullable
FROM information_schema.columns 
WHERE table_name = 'friend_requests' 
AND column_name IN ('responded_at', 'to_username')
ORDER BY column_name;
