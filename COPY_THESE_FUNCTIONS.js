// ===================================================================
// COPY THESE TWO FUNCTIONS INTO userModel.js
// Replace BOTH getDailyRewardStatus and claimDailyReward functions
// ===================================================================

/**
 * Get daily reward status - FIXED VERSION
 * Uses PostgreSQL CURRENT_DATE for accurate timezone-safe comparison
 */
async function getDailyRewardStatus(userId) {
    try {
        const res = await pool.query(
            `SELECT 
                last_claim_date, 
                login_streak,
                (last_claim_date IS NULL OR last_claim_date::date < CURRENT_DATE) as can_claim
             FROM users 
             WHERE id = $1`,
            [String(userId)]
        );
        
        if (res.rows.length === 0) {
            return { success: false, error: 'User not found' };
        }
        
        const user = res.rows[0];
        const canClaim = user.can_claim;
        const currentStreak = user.login_streak || 0;
        
        // Calculate what the streak would be if claimed now
        let nextStreak = 1;
        
        if (user.last_claim_date) {
            // Calculate days difference using PostgreSQL
            const diffQuery = await pool.query(
                `SELECT (CURRENT_DATE - $1::date) as days_diff`,
                [user.last_claim_date]
            );
            
            const diffDays = parseInt(diffQuery.rows[0].days_diff);
            
            if (diffDays === 1) {
                // Consecutive day - increment streak
                nextStreak = Math.min(currentStreak + 1, 7);
            } else if (diffDays === 0) {
                // Same day (already claimed)
                nextStreak = currentStreak;
            } else {
                // Missed days - reset to 1
                nextStreak = 1;
            }
        }
        
        // Calculate reward: 5 + (streak - 1) * 5, capped at 35 (streak 7)
        const rewardAmount = 5 + (nextStreak - 1) * 5;
        
        console.log(`[Daily Reward] User ${userId}: canClaim=${canClaim}, currentStreak=${currentStreak}, nextStreak=${nextStreak}`);
        
        return {
            success: true,
            canClaim,
            currentStreak,
            nextStreak,
            rewardAmount,
            lastClaimDate: user.last_claim_date
        };
    } catch (error) {
        console.error('Error getting daily reward status:', error.message);
        return { success: false, error: error.message };
    }
}

/**
 * Claim daily reward - FIXED VERSION
 * Uses CURRENT_DATE in UPDATE query for consistency
 */
async function claimDailyReward(userId) {
    try {
        // Get current status
        const status = await getDailyRewardStatus(userId);
        
        if (!status.success) {
            return status;
        }
        
        if (!status.canClaim) {
            console.log(`[Daily Reward] User ${userId} already claimed today`);
            return { 
                success: false, 
                error: 'Already claimed today',
                nextAvailableAt: 'Tomorrow at midnight'
            };
        }
        
        const newStreak = status.nextStreak;
        const rewardAmount = status.rewardAmount;
        
        // Update user: add points, update streak and claim date using CURRENT_DATE
        const res = await pool.query(
            `UPDATE users 
             SET points = points + $1,
                 login_streak = $2,
                 last_claim_date = CURRENT_DATE,
                 updated_at = NOW()
             WHERE id = $3
             RETURNING points, login_streak, last_claim_date`,
            [rewardAmount, newStreak, String(userId)]
        );
        
        if (res.rows.length === 0) {
            return { success: false, error: 'Failed to update user' };
        }
        
        console.log(`[Daily Reward] User ${userId} claimed! Streak=${newStreak}, Points=+${rewardAmount}, Date=${res.rows[0].last_claim_date}`);
        
        return {
            success: true,
            pointsEarned: rewardAmount,
            newStreak: newStreak,
            totalPoints: res.rows[0].points,
            message: `+${rewardAmount} points earned! Day ${newStreak} streak 🔥`
        };
    } catch (error) {
        console.error('Error claiming daily reward:', error.message);
        return { success: false, error: error.message };
    }
}
