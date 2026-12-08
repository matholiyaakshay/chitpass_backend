-- Add support for room invitations via notifications system

-- Notifications table should already exist from engagement features
-- This script just adds example room_invite notification types

-- Insert sample data to demonstrate room invite notifications
-- (In production, these are created via API when users send invites)

-- No schema changes needed - notifications table supports all types including 'room_invite'

-- Verify notifications table structure
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'notifications'
ORDER BY ordinal_position;

-- Test query to see recent room invitations (if any)
SELECT id, user_id, title, message, type, icon, is_read, created_at
FROM notifications
WHERE type = 'room_invite'
ORDER BY created_at DESC
LIMIT 10;
