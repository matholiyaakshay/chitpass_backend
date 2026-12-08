-- Reset Today's Spin for Testing
-- Run this script to allow users to spin again today

-- Option 1: Reset spin for ALL users
UPDATE users 
SET last_spin_date = NULL 
WHERE last_spin_date = CURRENT_DATE;

-- Option 2: Reset spin for specific user by username (uncomment and replace 'username')
-- UPDATE users 
-- SET last_spin_date = NULL 
-- WHERE username = 'yourusername' AND last_spin_date = CURRENT_DATE;

-- Option 3: Reset spin for specific user by ID (uncomment and replace '123')
-- UPDATE users 
-- SET last_spin_date = NULL 
-- WHERE id = '123' AND last_spin_date = CURRENT_DATE;

-- Verify the reset
SELECT id, username, last_spin_date 
FROM users 
ORDER BY id 
LIMIT 20;
