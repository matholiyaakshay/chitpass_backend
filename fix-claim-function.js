// Script to fix the claimDailyReward function
const fs = require('fs');

const content = fs.readFileSync('userModel.js', 'utf8');

// The OLD function (with bug)
const oldFunction = `        const today = new Date().toISOString().split('T')[0];
        const newStreak = status.nextStreak;
        const rewardAmount = status.rewardAmount;
        
        // Update user: add points, update streak and claim date
        const res = await pool.query(
            \`UPDATE users 
             SET points = points + $1,
                 login_streak = $2,
                 last_claim_date = $3,
                 updated_at = NOW()
             WHERE id = $4
             RETURNING points, login_streak\`,
            [rewardAmount, newStreak, today, String(userId)]
        );`;

// The NEW function (fixed)
const newFunction = `        const newStreak = status.nextStreak;
        const rewardAmount = status.rewardAmount;
        
        // Update user: add points, update streak and claim date using CURRENT_DATE
        const res = await pool.query(
            \`UPDATE users 
             SET points = points + $1,
                 login_streak = $2,
                 last_claim_date = CURRENT_DATE,
                 updated_at = NOW()
             WHERE id = $3
             RETURNING points, login_streak, last_claim_date\`,
            [rewardAmount, newStreak, String(userId)]
        );`;

// Replace ALL occurrences
const fixed = content.split(oldFunction).join(newFunction);

// Check how many replacements were made
const count = (content.match(new RegExp(oldFunction.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
console.log(`Found ${count} occurrences to fix`);

fs.writeFileSync('userModel.js', fixed);
console.log('✅ Fixed userModel.js!');
