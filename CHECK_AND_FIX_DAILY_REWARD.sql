-- ============================================================================
-- DAILY REWARD DEBUG AND FIX SCRIPT
-- Run this in your PostgreSQL database to check and fix the issue
-- ============================================================================

-- STEP 1: Check your current data (replace 'your_username' with your actual username)
SELECT 
    id,
    username,
    points,
    login_streak,
    last_claim_date,
    CURRENT_DATE as today_in_db,
    CASE 
        WHEN last_claim_date::date = CURRENT_DATE THEN 'ALREADY CLAIMED TODAY'
        ELSE 'CAN CLAIM TODAY'
    END as status
FROM users 
WHERE username = 'your_username';

-- STEP 2: If you see "ALREADY CLAIMED TODAY" but want to test, 
-- you can reset your claim date (FOR TESTING ONLY):
-- Uncomment the line below and replace 'your_username':

-- UPDATE users SET last_claim_date = CURRENT_DATE - INTERVAL '1 day' WHERE username = 'your_username';

-- STEP 3: Check again after reset:
SELECT 
    id,
    username,
    points,
    login_streak,
    last_claim_date,
    CURRENT_DATE as today_in_db,
    CASE 
        WHEN last_claim_date::date = CURRENT_DATE THEN 'ALREADY CLAIMED TODAY'
        ELSE 'CAN CLAIM TODAY'
    END as status
FROM users 
WHERE username = 'your_username';

-- STEP 4: View all users with their claim status (to see if issue is global):
SELECT 
    username,
    login_streak,
    last_claim_date,
    CASE 
        WHEN last_claim_date::date = CURRENT_DATE THEN '❌ Already claimed'
        WHEN last_claim_date::date = CURRENT_DATE - 1 THEN '✅ Can claim (yesterday)'
        WHEN last_claim_date IS NULL THEN '✅ Can claim (never claimed)'
        ELSE '✅ Can claim (missed days)'
    END as claim_status
FROM users
ORDER BY last_claim_date DESC;
