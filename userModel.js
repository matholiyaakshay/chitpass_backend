// backend/userModel.js
const pool = require('./db');

async function getUserById(userId) {
    const res = await pool.query('SELECT * FROM users WHERE id = $1', [String(userId)]);
    return res.rows[0];
}

async function getUserByUsername(username) {
    const res = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
    return res.rows[0];
}

async function createUser(username, hashedPassword, displayName = null) {
    const maxIdRes = await pool.query('SELECT COALESCE(MAX(CAST(id AS INTEGER)), 0) + 1 AS next_id FROM users');
    const nextId = maxIdRes.rows[0].next_id;
    const res = await pool.query(
        `INSERT INTO users (id, username, password, points, wins, losses, games_played)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [String(nextId), username, hashedPassword, 100, 0, 0, 0]
    );
    return res.rows[0];
}

async function updateUserPointsAndStats(userId, pointsDelta, isWin = false) {
    let query = `
        UPDATE users
        SET points = points + $1,
            games_played = games_played + 1,
            updated_at = NOW()
    `;
    if (isWin) {
        query += `, wins = wins + 1`;
    } else {
        query += `, losses = losses + 1`;
    }
    query += ` WHERE id = $2 RETURNING points, games_played, wins, losses`;
    const res = await pool.query(query, [pointsDelta, String(userId)]);
    return res.rows[0];
}

async function deductEntryFee(userId, fee = 20) {
    const res = await pool.query(
        `UPDATE users
         SET points = points - $1, updated_at = NOW()
         WHERE id = $2 AND points >= $1
         RETURNING points`,
        [fee, String(userId)]
    );
    return res.rows[0]?.points;
}

async function getAllUsers() {
    const res = await pool.query('SELECT id, username, points, games_played, wins, losses FROM users ORDER BY points DESC');
    return res.rows;
}

async function getTopPlayers(limit = 50) {
    // Optimized: Use index on points for faster sorting
    const res = await pool.query(
        `SELECT id, username, points, games_played, wins, losses
         FROM users 
         ORDER BY points DESC, wins DESC 
         LIMIT $1`,
        [limit]
    );
    return res.rows;
}

async function getLeaderboardWithRank(userId) {
    // Optimized: Single query to get top 50 players AND current user's rank
    const res = await pool.query(
        `WITH ranked_users AS (
            SELECT id, username, points, games_played, wins, losses,
                   ROW_NUMBER() OVER (ORDER BY points DESC, wins DESC) as rank
            FROM users
        )
        SELECT 
            (SELECT json_agg(u.*) FROM (
                SELECT id, username, points, games_played, wins, losses
                FROM ranked_users 
                WHERE rank <= 50
                ORDER BY rank
            ) u) as top_players,
            (SELECT row_to_json(u.*) FROM ranked_users u WHERE id = $1) as current_user`,
        [userId]
    );
    
    return {
        topPlayers: res.rows[0].top_players || [],
        currentUser: res.rows[0].current_user || null
    };
}

async function saveGameHistory(userId, position, totalPlayers, pointsEarned) {
    try {
        const res = await pool.query(
            `INSERT INTO game_history (user_id, position, total_players, points_earned)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [String(userId), position, totalPlayers, pointsEarned]
        );
        return res.rows[0];
    } catch (error) {
        // Silently fail if table doesn't exist (don't spam logs)
        if (error.code !== '42P01') {
            console.error('Error saving game history:', error.message);
        }
        return null;
    }
}

async function getRecentGames(userId, limit = 10) {
    try {
        const res = await pool.query(
            `SELECT position, total_players, points_earned, created_at
             FROM game_history
             WHERE user_id = $1
             ORDER BY created_at DESC
             LIMIT $2`,
            [String(userId), limit]
        );
        return res.rows;
    } catch (error) {
        // Silently return empty array if table doesn't exist (don't spam logs)
        if (error.code !== '42P01') {
            console.error('Error fetching recent games:', error.message);
        }
        return [];
    }
}

// ── Ad Rewards Functions ──────────────────────────────────────────────────────

async function recordAdWatch(userId, adType, pointsEarned = 0, gemsEarned = 0) {
    try {
        const res = await pool.query(
            `INSERT INTO user_ad_watches (user_id, ad_type, points_earned, gems_earned)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [String(userId), adType, pointsEarned, gemsEarned]
        );
        return res.rows[0];
    } catch (error) {
        console.error('Error recording ad watch:', error.message);
        return null;
    }
}

async function getDailyAdWatchCount(userId, adType) {
    try {
        const res = await pool.query(
            `SELECT COUNT(*) as count
             FROM user_ad_watches
             WHERE user_id = $1 
             AND ad_type = $2 
             AND watched_at >= CURRENT_DATE`,
            [String(userId), adType]
        );
        return parseInt(res.rows[0]?.count || 0);
    } catch (error) {
        console.error('Error getting ad watch count:', error.message);
        return 0;
    }
}

async function getAllDailyAdWatchCounts(userId) {
    try {
        const res = await pool.query(
            `SELECT ad_type, COUNT(*) as count
             FROM user_ad_watches
             WHERE user_id = $1 
             AND watched_at >= CURRENT_DATE
             GROUP BY ad_type`,
            [String(userId)]
        );
        
        const counts = {};
        res.rows.forEach(row => {
            counts[row.ad_type] = parseInt(row.count);
        });
        
        return counts;
    } catch (error) {
        console.error('Error getting all ad watch counts:', error.message);
        return {};
    }
}

async function addGems(userId, amount) {
    try {
        const res = await pool.query(
            `UPDATE users
             SET gems = gems + $1, updated_at = NOW()
             WHERE id = $2
             RETURNING gems`,
            [amount, String(userId)]
        );
        return res.rows[0]?.gems;
    } catch (error) {
        console.error('Error adding gems:', error.message);
        return null;
    }
}

async function deductGems(userId, amount) {
    try {
        const res = await pool.query(
            `UPDATE users
             SET gems = gems - $1, updated_at = NOW()
             WHERE id = $2 AND gems >= $1
             RETURNING gems`,
            [amount, String(userId)]
        );
        return res.rows[0]?.gems;
    } catch (error) {
        console.error('Error deducting gems:', error.message);
        return null;
    }
}

async function getUserGems(userId) {
    try {
        const res = await pool.query(
            'SELECT gems FROM users WHERE id = $1',
            [String(userId)]
        );
        return res.rows[0]?.gems || 0;
    } catch (error) {
        console.error('Error getting user gems:', error.message);
        return 0;
    }
}

// ── Daily Quests Functions ────────────────────────────────────────────────────

async function generateDailyQuests(userId) {
    try {
        // Check if user already has quests for today
        const existing = await pool.query(
            `SELECT COUNT(*) as count FROM daily_quests 
             WHERE user_id = $1 AND quest_date = CURRENT_DATE`,
            [String(userId)]
        );
        
        if (parseInt(existing.rows[0].count) > 0) {
            return { success: false, message: 'Quests already generated for today' };
        }
        
        // Quest templates
        const questTemplates = [
            { type: 'play_games', target: 3, reward: 30, name: 'Play 3 Games', description: 'Play 3 games today' },
            { type: 'win_games', target: 1, reward: 50, name: 'Win 1 Game', description: 'Win at least 1 game today' },
            { type: 'make_sets', target: 2, reward: 40, name: 'Make 2 SETs', description: 'Form 2 SETs during games' },
            { type: 'watch_ads', target: 3, reward: 25, name: 'Watch 3 Ads', description: 'Watch 3 ads to earn rewards' },
            { type: 'top_2_finish', target: 1, reward: 35, name: 'Finish Top 2', description: 'Finish in top 2 positions' },
            { type: 'blind_mode_win', target: 1, reward: 60, name: 'Win in Blind Mode', description: 'Win a game in blind mode' },
            { type: 'quick_match', target: 2, reward: 30, name: 'Play 2 Quick Matches', description: 'Complete 2 quick matches' },
        ];
        
        // Randomly select 3 quests
        const shuffled = questTemplates.sort(() => 0.5 - Math.random());
        const selectedQuests = shuffled.slice(0, 3);
        
        // Insert quests
        const quests = [];
        for (const quest of selectedQuests) {
            const res = await pool.query(
                `INSERT INTO daily_quests (user_id, quest_type, quest_name, quest_description, goal, reward_points)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 RETURNING *`,
                [String(userId), quest.type, quest.name, quest.description, quest.target, quest.reward]
            );
            quests.push(res.rows[0]);
        }
        
        return { success: true, quests };
    } catch (error) {
        console.error('Error generating daily quests:', error.message);
        return { success: false, error: error.message };
    }
}

async function getTodayQuests(userId) {
    try {
        const res = await pool.query(
            `SELECT * FROM daily_quests 
             WHERE user_id = $1 AND quest_date = CURRENT_DATE
             ORDER BY id`,
            [String(userId)]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting today quests:', error.message);
        return [];
    }
}

async function updateQuestProgress(userId, questType, increment = 1) {
    try {
        const res = await pool.query(
            `UPDATE daily_quests
             SET progress = LEAST(progress + $1, goal),
                 completed = (progress + $1 >= goal)
             WHERE user_id = $2 
             AND quest_type = $3 
             AND quest_date = CURRENT_DATE
             AND completed = FALSE
             RETURNING *`,
            [increment, String(userId), questType]
        );
        
        // If quest completed, award points
        if (res.rows.length > 0 && res.rows[0].completed) {
            await pool.query(
                `UPDATE users SET points = points + $1 WHERE id = $2`,
                [res.rows[0].reward_points, String(userId)]
            );
        }
        
        return res.rows[0];
    } catch (error) {
        console.error('Error updating quest progress:', error.message);
        return null;
    }
}

async function rerollQuest(userId, questId) {
    try {
        // Check if user can reroll today
        const user = await pool.query(
            `SELECT daily_quest_rerolls, last_reroll_date FROM users WHERE id = $1`,
            [String(userId)]
        );
        
        const today = new Date().toISOString().split('T')[0];
        const lastReroll = user.rows[0]?.last_reroll_date?.toISOString().split('T')[0];
        const rerolls = user.rows[0]?.daily_quest_rerolls || 0;
        
        if (lastReroll === today && rerolls >= 1) {
            return { success: false, error: 'Already rerolled today' };
        }
        
        // Get current quest
        const currentQuest = await pool.query(
            `SELECT quest_type FROM daily_quests WHERE id = $1 AND user_id = $2`,
            [questId, String(userId)]
        );
        
        if (currentQuest.rows.length === 0) {
            return { success: false, error: 'Quest not found' };
        }
        
        // Generate new quest (different from current)
        const questTemplates = [
            { type: 'play_games', target: 3, reward: 30 },
            { type: 'win_games', target: 1, reward: 50 },
            { type: 'make_sets', target: 2, reward: 40 },
            { type: 'watch_ads', target: 3, reward: 25 },
            { type: 'top_2_finish', target: 1, reward: 35 },
            { type: 'blind_mode_win', target: 1, reward: 60 },
            { type: 'quick_match', target: 2, reward: 30 },
        ];
        
        const available = questTemplates.filter(q => q.type !== currentQuest.rows[0].quest_type);
        const newQuest = available[Math.floor(Math.random() * available.length)];
        
        // Update quest
        const res = await pool.query(
            `UPDATE daily_quests
             SET quest_type = $1, target = $2, reward_points = $3, progress = 0, completed = FALSE
             WHERE id = \$3
             RETURNING *`,
            [newQuest.type, newQuest.target, newQuest.reward, questId]
        );
        
        // Update reroll count
        await pool.query(
            `UPDATE users 
             SET daily_quest_rerolls = CASE 
                 WHEN last_reroll_date = CURRENT_DATE THEN daily_quest_rerolls + 1
                 ELSE 1
             END,
             last_reroll_date = CURRENT_DATE
             WHERE id = $1`,
            [String(userId)]
        );
        
        return { success: true, quest: res.rows[0] };
    } catch (error) {
        console.error('Error rerolling quest:', error.message);
        return { success: false, error: error.message };
    }
}

// ── Battle Pass Functions ──────────────────────────────────────────────────────

async function getBattlePass(userId) {
    try {
        let res = await pool.query(
            `SELECT * FROM battle_pass WHERE user_id = $1`,
            [String(userId)]
        );
        
        // Create if doesn't exist
        if (res.rows.length === 0) {
            res = await pool.query(
                `INSERT INTO battle_pass (user_id, season_id, xp, level)
                 VALUES ($1, 1, 0, 1)
                 RETURNING *`,
                [String(userId)]
            );
        }
        
        return res.rows[0];
    } catch (error) {
        console.error('Error getting battle pass:', error.message);
        return null;
    }
}

async function addBattlePassXP(userId, xp) {
    try {
        // Get or create battle pass
        await getBattlePass(userId);
        
        // Add XP and calculate level
        const res = await pool.query(
            `UPDATE battle_pass
             SET xp = xp + $1,
                 level = FLOOR((xp + $1) / 100) + 1,
                 updated_at = NOW()
             WHERE user_id = $2
             RETURNING *`,
            [xp, String(userId)]
        );
        
        return res.rows[0];
    } catch (error) {
        console.error('Error adding battle pass XP:', error.message);
        return null;
    }
}

async function unlockPremiumBattlePass(userId) {
    try {
        // Check if user has watched 20 ads for premium unlock
        const adCount = await pool.query(
            `SELECT COUNT(*) as count FROM user_ad_watches 
             WHERE user_id = $1 AND ad_type = 'premium_unlock'`,
            [String(userId)]
        );
        
        if (parseInt(adCount.rows[0].count) < 20) {
            return { success: false, error: 'Need to watch 20 ads to unlock premium' };
        }
        
        const res = await pool.query(
            `UPDATE battle_pass
             SET premium_unlocked = TRUE,
                 premium_unlock_date = NOW(),
                 updated_at = NOW()
             WHERE user_id = $1
             RETURNING *`,
            [String(userId)]
        );
        
        return { success: true, battlePass: res.rows[0] };
    } catch (error) {
        console.error('Error unlocking premium battle pass:', error.message);
        return { success: false, error: error.message };
    }
}

async function claimBattlePassReward(userId, level, isPremium) {
    try {
        // Check if already claimed
        const existing = await pool.query(
            `SELECT * FROM battle_pass_rewards 
             WHERE user_id = $1 AND level = $2 AND is_premium = $3`,
            [String(userId), level, isPremium]
        );
        
        if (existing.rows.length > 0) {
            return { success: false, error: 'Reward already claimed' };
        }
        
        // Get battle pass to check level and premium status
        const bp = await getBattlePass(userId);
        if (!bp || bp.level < level) {
            return { success: false, error: 'Level not reached' };
        }
        
        if (isPremium && !bp.premium_unlocked) {
            return { success: false, error: 'Premium not unlocked' };
        }
        
        // Define rewards (simplified)
        const rewards = {
            free: {
                1: { type: 'points', value: '20' },
                2: { type: 'points', value: '30' },
                3: { type: 'avatar', value: '🎯' },
                5: { type: 'points', value: '50' },
                10: { type: 'gems', value: '10' },
            },
            premium: {
                1: { type: 'points', value: '50' },
                2: { type: 'gems', value: '5' },
                3: { type: 'avatar', value: '👑' },
                5: { type: 'gems', value: '15' },
                10: { type: 'points', value: '200' },
            }
        };
        
        const rewardData = isPremium ? rewards.premium[level] : rewards.free[level];
        if (!rewardData) {
            return { success: false, error: 'No reward at this level' };
        }
        
        // Record claim
        await pool.query(
            `INSERT INTO battle_pass_rewards (user_id, season_id, level, reward_type, reward_value, is_premium)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [String(userId), bp.season_id, level, rewardData.type, rewardData.value, isPremium]
        );
        
        // Award reward
        if (rewardData.type === 'points') {
            await pool.query(
                `UPDATE users SET points = points + $1 WHERE id = $2`,
                [parseInt(rewardData.value), String(userId)]
            );
        } else if (rewardData.type === 'gems') {
            await addGems(userId, parseInt(rewardData.value));
        }
        
        return { success: true, reward: rewardData };
    } catch (error) {
        console.error('Error claiming battle pass reward:', error.message);
        return { success: false, error: error.message };
    }
}

// ── Daily Reward System Functions ─────────────────────────────────────────────

/**
 * Get daily reward status
 * Returns whether reward is claimable, current streak, and reward amount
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
 * Claim daily reward
 * Updates points, streak, and last_claim_date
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
module.exports = {
    getUserById,
    getUserByUsername,
    createUser,
    updateUserPointsAndStats,
    deductEntryFee,
    getAllUsers,
    getTopPlayers,
    getLeaderboardWithRank,
    saveGameHistory,
    getRecentGames,
    // Ad rewards functions
    recordAdWatch,
    getDailyAdWatchCount,
    getAllDailyAdWatchCounts,
    addGems,
    deductGems,
    getUserGems,
    // Daily quests functions
    generateDailyQuests,
    getTodayQuests,
    updateQuestProgress,
    rerollQuest,
    // Battle pass functions
    getBattlePass,
    addBattlePassXP,
    unlockPremiumBattlePass,
    claimBattlePassReward,
    // Daily reward functions
    getDailyRewardStatus,
    claimDailyReward
};

// ── Social Features: Clans Functions ───────────────────────────────────────────

async function createClan(userId, clanName, tag = null, description = null) {
    try {
        // Check if user has enough points
        const user = await getUserById(userId);
        if (!user || user.points < 100) {
            return { success: false, error: 'Need 100 points to create a clan' };
        }
        
        // Check if user is already in a clan
        const existing = await pool.query(
            `SELECT * FROM clan_members WHERE user_id = $1`,
            [String(userId)]
        );
        
        if (existing.rows.length > 0) {
            return { success: false, error: 'Already in a clan' };
        }
        
        // Deduct points
        await pool.query(
            `UPDATE users SET points = points - 100 WHERE id = $1`,
            [String(userId)]
        );
        
        // Create clan
        const clan = await pool.query(
            `INSERT INTO clans (name, owner_id, tag, description)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [clanName, String(userId), tag, description]
        );
        
        // Add creator as leader
        await pool.query(
            `INSERT INTO clan_members (clan_id, user_id, role)
             VALUES ($1, $2, 'leader')`,
            [clan.rows[0].id, String(userId)]
        );
        
        return { success: true, clan: clan.rows[0] };
    } catch (error) {
        console.error('Error creating clan:', error.message);
        return { success: false, error: error.message };
    }
}

async function getUserClan(userId) {
    try {
        const res = await pool.query(
            `SELECT c.*, cm.role, cm.points_contributed_weekly, cm.joined_at
             FROM clans c
             JOIN clan_members cm ON c.id = cm.clan_id
             WHERE cm.user_id = $1`,
            [String(userId)]
        );
        return res.rows[0] || null;
    } catch (error) {
        console.error('Error getting user clan:', error.message);
        return null;
    }
}

async function getClanMembers(clanId) {
    try {
        const res = await pool.query(
            `SELECT u.id, u.username, cm.role, cm.points_contributed_weekly, cm.joined_at
             FROM clan_members cm
             JOIN users u ON cm.user_id = u.id
             WHERE cm.clan_id = $1
             ORDER BY cm.role DESC, cm.points_contributed_weekly DESC`,
            [clanId]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting clan members:', error.message);
        return [];
    }
}

async function inviteToClan(clanId, inviterId, invitedUsername) {
    try {
        // Get invited user
        const invitedUser = await getUserByUsername(invitedUsername);
        if (!invitedUser) {
            return { success: false, error: 'User not found' };
        }
        
        // Check if already in a clan
        const existing = await pool.query(
            `SELECT * FROM clan_members WHERE user_id = $1`,
            [invitedUser.id]
        );
        
        if (existing.rows.length > 0) {
            return { success: false, error: 'User already in a clan' };
        }
        
        // Check if already invited
        const existingInvite = await pool.query(
            `SELECT * FROM clan_invitations 
             WHERE clan_id = $1 AND invited_user_id = $2 AND status = 'pending'`,
            [clanId, invitedUser.id]
        );
        
        if (existingInvite.rows.length > 0) {
            return { success: false, error: 'Already invited' };
        }
        
        // Create invitation
        const res = await pool.query(
            `INSERT INTO clan_invitations (clan_id, inviter_id, invited_username, invited_user_id)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [clanId, String(inviterId), invitedUsername, invitedUser.id]
        );
        
        return { success: true, invitation: res.rows[0] };
    } catch (error) {
        console.error('Error inviting to clan:', error.message);
        return { success: false, error: error.message };
    }
}

async function getClanInvitations(userId) {
    try {
        const res = await pool.query(
            `SELECT ci.*, c.name as clan_name, c.tag as clan_tag, u.username as inviter_name
             FROM clan_invitations ci
             JOIN clans c ON ci.clan_id = c.id
             JOIN users u ON ci.inviter_id = u.id
             WHERE ci.invited_user_id = $1 AND ci.status = 'pending'
             ORDER BY ci.created_at DESC`,
            [String(userId)]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting clan invitations:', error.message);
        return [];
    }
}

async function respondToClanInvitation(invitationId, userId, accept) {
    try {
        // Get invitation
        const invite = await pool.query(
            `SELECT * FROM clan_invitations WHERE id = $1 AND invited_user_id = $2`,
            [invitationId, String(userId)]
        );
        
        if (invite.rows.length === 0) {
            return { success: false, error: 'Invitation not found' };
        }
        
        if (accept) {
            // Check if user is already in a clan
            const existing = await pool.query(
                `SELECT * FROM clan_members WHERE user_id = $1`,
                [String(userId)]
            );
            
            if (existing.rows.length > 0) {
                return { success: false, error: 'Already in a clan' };
            }
            
            // Add to clan
            await pool.query(
                `INSERT INTO clan_members (clan_id, user_id, role)
                 VALUES ($1, $2, 'member')`,
                [invite.rows[0].clan_id, String(userId)]
            );
            
            // Update invitation status
            await pool.query(
                `UPDATE clan_invitations 
                 SET status = 'accepted', responded_at = NOW()
                 WHERE id = $1`,
                [invitationId]
            );
            
            return { success: true, message: 'Joined clan successfully' };
        } else {
            // Reject invitation
            await pool.query(
                `UPDATE clan_invitations 
                 SET status = 'rejected', responded_at = NOW()
                 WHERE id = $1`,
                [invitationId]
            );
            
            return { success: true, message: 'Invitation rejected' };
        }
    } catch (error) {
        console.error('Error responding to clan invitation:', error.message);
        return { success: false, error: error.message };
    }
}

async function leaveClan(userId) {
    try {
        // Get user's clan membership
        const membership = await pool.query(
            `SELECT * FROM clan_members WHERE user_id = $1`,
            [String(userId)]
        );
        
        if (membership.rows.length === 0) {
            return { success: false, error: 'Not in a clan' };
        }
        
        const clanId = membership.rows[0].clan_id;
        const role = membership.rows[0].role;
        
        // If leader, check if there are other members
        if (role === 'leader') {
            const memberCount = await pool.query(
                `SELECT COUNT(*) as count FROM clan_members WHERE clan_id = $1`,
                [clanId]
            );
            
            if (parseInt(memberCount.rows[0].count) > 1) {
                return { success: false, error: 'Transfer leadership before leaving' };
            }
            
            // Delete clan if leader is last member
            await pool.query(`DELETE FROM clans WHERE id = $1`, [clanId]);
        }
        
        // Remove from clan
        await pool.query(
            `DELETE FROM clan_members WHERE user_id = $1`,
            [String(userId)]
        );
        
        return { success: true, message: 'Left clan successfully' };
    } catch (error) {
        console.error('Error leaving clan:', error.message);
        return { success: false, error: error.message };
    }
}

async function getClanLeaderboard(limit = 50) {
    try {
        const res = await pool.query(
            `SELECT * FROM clan_leaderboard LIMIT $1`,
            [limit]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting clan leaderboard:', error.message);
        return [];
    }
}

async function updateClanPoints(userId, pointsEarned) {
    try {
        // Update member's weekly contribution
        await pool.query(
            `UPDATE clan_members
             SET points_contributed_weekly = points_contributed_weekly + $1
             WHERE user_id = $2`,
            [pointsEarned, String(userId)]
        );
        
        return { success: true };
    } catch (error) {
        console.error('Error updating clan points:', error.message);
        return { success: false };
    }
}

// ── Social Features: Referral Functions ────────────────────────────────────────

async function generateReferralCode(userId) {
    try {
        // Check if user already has a code
        const user = await getUserById(userId);
        if (user.referral_code) {
            return { success: true, code: user.referral_code };
        }
        
        // Generate unique code
        const code = `CHIT${userId}${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
        
        await pool.query(
            `UPDATE users SET referral_code = $1 WHERE id = $2`,
            [code, String(userId)]
        );
        
        return { success: true, code };
    } catch (error) {
        console.error('Error generating referral code:', error.message);
        return { success: false, error: error.message };
    }
}

async function useReferralCode(userId, referralCode) {
    try {
        // Get referrer
        const referrer = await pool.query(
            `SELECT id FROM users WHERE referral_code = $1`,
            [referralCode]
        );
        
        if (referrer.rows.length === 0) {
            return { success: false, error: 'Invalid referral code' };
        }
        
        const referrerId = referrer.rows[0].id;
        
        // Can't refer yourself
        if (referrerId === String(userId)) {
            return { success: false, error: 'Cannot use your own referral code' };
        }
        
        // Check if already referred
        const existing = await pool.query(
            `SELECT * FROM referrals WHERE referred_id = $1`,
            [String(userId)]
        );
        
        if (existing.rows.length > 0) {
            return { success: false, error: 'Already used a referral code' };
        }
        
        // Create referral
        await pool.query(
            `INSERT INTO referrals (referrer_id, referred_id, referral_code)
             VALUES ($1, $2, $3)`,
            [referrerId, String(userId), referralCode]
        );
        
        // Update user's referred_by
        await pool.query(
            `UPDATE users SET referred_by = $1 WHERE id = $2`,
            [referrerId, String(userId)]
        );
        
        // Give bonus points to new user
        await pool.query(
            `UPDATE users SET points = points + 50 WHERE id = $1`,
            [String(userId)]
        );
        
        return { success: true, message: 'Referral code applied! +50 bonus points' };
    } catch (error) {
        console.error('Error using referral code:', error.message);
        return { success: false, error: error.message };
    }
}

async function updateReferralProgress(userId) {
    try {
        // Check if user was referred
        const referral = await pool.query(
            `SELECT * FROM referrals WHERE referred_id = $1`,
            [String(userId)]
        );
        
        if (referral.rows.length === 0) {
            return { success: false };
        }
        
        // Increment games played
        await pool.query(
            `UPDATE referrals 
             SET games_played_by_referred = games_played_by_referred + 1
             WHERE referred_id = $1`,
            [String(userId)]
        );
        
        // Check if reached 3 games
        const updated = await pool.query(
            `SELECT * FROM referrals WHERE referred_id = $1`,
            [String(userId)]
        );
        
        if (updated.rows[0].games_played_by_referred >= 3 && !updated.rows[0].reward_claimed) {
            // Award referrer
            await pool.query(
                `UPDATE users 
                 SET points = points + 100, total_referrals = total_referrals + 1
                 WHERE id = $1`,
                [updated.rows[0].referrer_id]
            );
            
            // Mark as claimed
            await pool.query(
                `UPDATE referrals 
                 SET reward_claimed = TRUE, claimed_at = NOW()
                 WHERE id = $1`,
                [updated.rows[0].id]
            );
            
            return { success: true, rewardClaimed: true };
        }
        
        return { success: true, rewardClaimed: false };
    } catch (error) {
        console.error('Error updating referral progress:', error.message);
        return { success: false };
    }
}

async function getUserReferrals(userId) {
    try {
        const res = await pool.query(
            `SELECT r.*, u.username as referred_username
             FROM referrals r
             JOIN users u ON r.referred_id = u.id
             WHERE r.referrer_id = $1
             ORDER BY r.created_at DESC`,
            [String(userId)]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting user referrals:', error.message);
        return [];
    }
}

// ── Tournament Functions ───────────────────────────────────────────────────────

async function createTournament(name, entryFee = 50, maxPlayers = 8) {
    try {
        const res = await pool.query(
            `INSERT INTO tournaments (name, entry_fee, max_players, prize_pool)
             VALUES ($1, $2, $3, 0)
             RETURNING *`,
            [name, entryFee, maxPlayers]
        );
        return { success: true, tournament: res.rows[0] };
    } catch (error) {
        console.error('Error creating tournament:', error.message);
        return { success: false, error: error.message };
    }
}

async function joinTournament(tournamentId, userId, username) {
    try {
        // Get tournament
        const tournament = await pool.query(
            `SELECT * FROM tournaments WHERE id = $1`,
            [tournamentId]
        );
        
        if (tournament.rows.length === 0) {
            return { success: false, error: 'Tournament not found' };
        }
        
        const t = tournament.rows[0];
        
        if (t.status !== 'open') {
            return { success: false, error: 'Tournament not open for registration' };
        }
        
        // Check if already joined
        const existing = await pool.query(
            `SELECT * FROM tournament_participants WHERE tournament_id = $1 AND user_id = $2`,
            [tournamentId, String(userId)]
        );
        
        if (existing.rows.length > 0) {
            return { success: false, error: 'Already joined this tournament' };
        }
        
        // Check if tournament is full
        const participantCount = await pool.query(
            `SELECT COUNT(*) as count FROM tournament_participants WHERE tournament_id = $1`,
            [tournamentId]
        );
        
        if (parseInt(participantCount.rows[0].count) >= t.max_players) {
            return { success: false, error: 'Tournament is full' };
        }
        
        // Check if user has enough points
        const user = await getUserById(userId);
        if (!user || user.points < t.entry_fee) {
            return { success: false, error: `Need ${t.entry_fee} points to join` };
        }
        
        // Deduct entry fee
        await pool.query(
            `UPDATE users SET points = points - $1 WHERE id = $2`,
            [t.entry_fee, String(userId)]
        );
        
        // Add to prize pool
        await pool.query(
            `UPDATE tournaments SET prize_pool = prize_pool + $1 WHERE id = $2`,
            [t.entry_fee, tournamentId]
        );
        
        // Add participant
        const participant = await pool.query(
            `INSERT INTO tournament_participants (tournament_id, user_id, username)
             VALUES ($1, $2, $3)
             RETURNING *`,
            [tournamentId, String(userId), username]
        );
        
        return { success: true, participant: participant.rows[0] };
    } catch (error) {
        console.error('Error joining tournament:', error.message);
        return { success: false, error: error.message };
    }
}

async function getActiveTournaments() {
    try {
        const res = await pool.query(`SELECT * FROM active_tournaments`);
        return res.rows;
    } catch (error) {
        console.error('Error getting active tournaments:', error.message);
        return [];
    }
}

async function getTournamentById(tournamentId) {
    try {
        const res = await pool.query(
            `SELECT * FROM tournaments WHERE id = $1`,
            [tournamentId]
        );
        return res.rows[0] || null;
    } catch (error) {
        console.error('Error getting tournament:', error.message);
        return null;
    }
}

async function getTournamentParticipants(tournamentId) {
    try {
        const res = await pool.query(
            `SELECT * FROM tournament_participants 
             WHERE tournament_id = $1 
             ORDER BY seed, joined_at`,
            [tournamentId]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting tournament participants:', error.message);
        return [];
    }
}

async function getTournamentMatches(tournamentId) {
    try {
        const res = await pool.query(
            `SELECT * FROM tournament_matches 
             WHERE tournament_id = $1 
             ORDER BY round, match_number`,
            [tournamentId]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting tournament matches:', error.message);
        return [];
    }
}

async function updateTournamentStatus(tournamentId, status) {
    try {
        const res = await pool.query(
            `UPDATE tournaments 
             SET status = $1, 
                 started_at = CASE WHEN $1 = 'in_progress' THEN NOW() ELSE started_at END,
                 finished_at = CASE WHEN $1 = 'finished' THEN NOW() ELSE finished_at END
             WHERE id = $2
             RETURNING *`,
            [status, tournamentId]
        );
        return res.rows[0];
    } catch (error) {
        console.error('Error updating tournament status:', error.message);
        return null;
    }
}

async function createTournamentMatch(tournamentId, round, matchNumber, playerIds) {
    try {
        const res = await pool.query(
            `INSERT INTO tournament_matches 
             (tournament_id, round, match_number, player1_id, player2_id, player3_id, player4_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING *`,
            [tournamentId, round, matchNumber, playerIds[0], playerIds[1], playerIds[2] || null, playerIds[3] || null]
        );
        return res.rows[0];
    } catch (error) {
        console.error('Error creating tournament match:', error.message);
        return null;
    }
}

async function updateTournamentMatch(matchId, updates) {
    try {
        const fields = [];
        const values = [];
        let paramCount = 1;
        
        if (updates.status) {
            fields.push(`status = $${paramCount++}`);
            values.push(updates.status);
        }
        if (updates.winner_id) {
            fields.push(`winner_id = $${paramCount++}`);
            values.push(updates.winner_id);
        }
        if (updates.room_code) {
            fields.push(`room_code = $${paramCount++}`);
            values.push(updates.room_code);
        }
        if (updates.status === 'in_progress') {
            fields.push(`started_at = NOW()`);
        }
        if (updates.status === 'finished') {
            fields.push(`finished_at = NOW()`);
        }
        
        values.push(matchId);
        
        const query = `UPDATE tournament_matches SET ${fields.join(', ')} WHERE id = $${paramCount} RETURNING *`;
        const res = await pool.query(query, values);
        return res.rows[0];
    } catch (error) {
        console.error('Error updating tournament match:', error.message);
        return null;
    }
}

async function awardTournamentPrizes(tournamentId, winnerId, runnerUpId, semiFinalistIds = []) {
    try {
        const tournament = await getTournamentById(tournamentId);
        if (!tournament) return { success: false, error: 'Tournament not found' };
        
        const prizePool = tournament.prize_pool;
        
        // Prize distribution: 60% winner, 25% runner-up, 7.5% each semi-finalist
        const winnerPrize = Math.floor(prizePool * 0.60);
        const runnerUpPrize = Math.floor(prizePool * 0.25);
        const semiFinalistPrize = Math.floor(prizePool * 0.075);
        
        // Award winner
        await pool.query(
            `UPDATE users SET points = points + $1 WHERE id = $2`,
            [winnerPrize, String(winnerId)]
        );
        await pool.query(
            `UPDATE tournament_participants SET prize_won = $1 WHERE tournament_id = $2 AND user_id = $3`,
            [winnerPrize, tournamentId, String(winnerId)]
        );
        
        // Award runner-up
        if (runnerUpId) {
            await pool.query(
                `UPDATE users SET points = points + $1 WHERE id = $2`,
                [runnerUpPrize, String(runnerUpId)]
            );
            await pool.query(
                `UPDATE tournament_participants SET prize_won = $1 WHERE tournament_id = $2 AND user_id = $3`,
                [runnerUpPrize, tournamentId, String(runnerUpId)]
            );
        }
        
        // Award semi-finalists
        for (const semiFinalistId of semiFinalistIds) {
            await pool.query(
                `UPDATE users SET points = points + $1 WHERE id = $2`,
                [semiFinalistPrize, String(semiFinalistId)]
            );
            await pool.query(
                `UPDATE tournament_participants SET prize_won = $1 WHERE tournament_id = $2 AND user_id = $3`,
                [semiFinalistPrize, tournamentId, String(semiFinalistId)]
            );
        }
        
        // Update tournament
        await pool.query(
            `UPDATE tournaments SET winner_id = $1, runner_up_id = $2, status = 'finished', finished_at = NOW() WHERE id = $3`,
            [String(winnerId), runnerUpId ? String(runnerUpId) : null, tournamentId]
        );
        
        return { success: true, winnerPrize, runnerUpPrize, semiFinalistPrize };
    } catch (error) {
        console.error('Error awarding tournament prizes:', error.message);
        return { success: false, error: error.message };
    }
}

async function addSpectator(roomCode, userId, username) {
    try {
        // Check spectator limit
        const count = await pool.query(
            `SELECT COUNT(*) as count FROM spectators WHERE room_code = $1`,
            [roomCode]
        );
        
        if (parseInt(count.rows[0].count) >= 10) {
            return { success: false, error: 'Spectator limit reached (max 10)' };
        }
        
        // Add spectator
        const res = await pool.query(
            `INSERT INTO spectators (room_code, user_id, username)
             VALUES ($1, $2, $3)
             ON CONFLICT (room_code, user_id) DO NOTHING
             RETURNING *`,
            [roomCode, String(userId), username]
        );
        
        return { success: true, spectator: res.rows[0] };
    } catch (error) {
        console.error('Error adding spectator:', error.message);
        return { success: false, error: error.message };
    }
}

async function removeSpectator(roomCode, userId) {
    try {
        await pool.query(
            `DELETE FROM spectators WHERE room_code = $1 AND user_id = $2`,
            [roomCode, String(userId)]
        );
        return { success: true };
    } catch (error) {
        console.error('Error removing spectator:', error.message);
        return { success: false };
    }
}

async function getSpectators(roomCode) {
    try {
        const res = await pool.query(
            `SELECT * FROM spectators WHERE room_code = $1 ORDER BY joined_at`,
            [roomCode]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting spectators:', error.message);
        return [];
    }
}

async function recordGameEvent(roomCode, eventType, playerName, eventData, turnNumber) {
    try {
        await pool.query(
            `INSERT INTO game_events (room_code, event_type, player_name, event_data, turn_number)
             VALUES ($1, $2, $3, $4, $5)`,
            [roomCode, eventType, playerName, JSON.stringify(eventData), turnNumber]
        );
        return { success: true };
    } catch (error) {
        console.error('Error recording game event:', error.message);
        return { success: false };
    }
}

async function getGameReplay(roomCode) {
    try {
        const res = await pool.query(
            `SELECT * FROM game_events WHERE room_code = $1 ORDER BY turn_number, created_at`,
            [roomCode]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting game replay:', error.message);
        return [];
    }
}

module.exports = {
    getUserById,
    getUserByUsername,
    createUser,
    updateUserPointsAndStats,
    deductEntryFee,
    getAllUsers,
    getTopPlayers,
    saveGameHistory,
    getRecentGames,
    // Ad rewards functions
    recordAdWatch,
    getDailyAdWatchCount,
    getAllDailyAdWatchCounts,
    addGems,
    deductGems,
    getUserGems,
    // Daily quests functions
    generateDailyQuests,
    getTodayQuests,
    updateQuestProgress,
    rerollQuest,
    // Battle pass functions
    getBattlePass,
    addBattlePassXP,
    unlockPremiumBattlePass,
    claimBattlePassReward,
    // Clan functions
    createClan,
    getUserClan,
    getClanMembers,
    inviteToClan,
    getClanInvitations,
    respondToClanInvitation,
    leaveClan,
    getClanLeaderboard,
    updateClanPoints,
    // Referral functions
    generateReferralCode,
    useReferralCode,
    updateReferralProgress,
    getUserReferrals,
    // Tournament functions
    createTournament,
    joinTournament,
    getActiveTournaments,
    getTournamentById,
    getTournamentParticipants,
    getTournamentMatches,
    updateTournamentStatus,
    createTournamentMatch,
    updateTournamentMatch,
    awardTournamentPrizes,
    addSpectator,
    removeSpectator,
    getSpectators,
    recordGameEvent,
    getGameReplay
};


// ── Daily Reward System Functions ─────────────────────────────────────────────

/**
 * Get daily reward status
 * Returns whether reward is claimable, current streak, and reward amount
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
 * Claim daily reward
 * Updates points, streak, and last_claim_date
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
// ── Friends System Functions ───────────────────────────────────────────────────

async function sendFriendRequest(fromUserId, toUsername) {
    try {
        // Get target user
        const toUser = await getUserByUsername(toUsername);
        if (!toUser) {
            return { success: false, error: 'User not found' };
        }
        
        if (toUser.id === String(fromUserId)) {
            return { success: false, error: 'Cannot add yourself' };
        }
        
        // Check if already friends
        const existing = await pool.query(
            `SELECT * FROM friendships 
             WHERE (user_id = $1 AND friend_id = $2) 
             OR (user_id = $2 AND friend_id = $1)`,
            [String(fromUserId), toUser.id]
        );
        
        if (existing.rows.length > 0) {
            return { success: false, error: 'Already friends' };
        }
        
        // Check if request already sent
        const existingRequest = await pool.query(
            `SELECT * FROM friend_requests 
             WHERE from_user_id = $1 AND to_user_id = $2 AND status = 'pending'`,
            [String(fromUserId), toUser.id]
        );
        
        if (existingRequest.rows.length > 0) {
            return { success: false, error: 'Request already sent' };
        }
        
        // Create request
        const res = await pool.query(
            `INSERT INTO friend_requests (from_user_id, to_user_id, to_username)
             VALUES ($1, $2, $3)
             RETURNING *`,
            [String(fromUserId), toUser.id, toUser.username]
        );
        
        return { success: true, request: res.rows[0] };
    } catch (error) {
        console.error('Error sending friend request:', error.message);
        return { success: false, error: error.message };
    }
}

async function getFriendRequests(userId) {
    try {
        const res = await pool.query(
            `SELECT fr.*, u.username as from_username,
                    si.emoji as avatar
             FROM friend_requests fr
             JOIN users u ON fr.from_user_id = u.id
             LEFT JOIN user_equipped ue ON ue.user_id = u.id AND ue.item_type = 'avatar'
             LEFT JOIN shop_items si ON si.id = ue.shop_item_id
             WHERE fr.to_user_id = $1 AND fr.status = 'pending'
             ORDER BY fr.created_at DESC`,
            [String(userId)]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting friend requests:', error.message);
        return [];
    }
}

async function respondToFriendRequest(requestId, userId, accept) {
    try {
        // Get request
        const request = await pool.query(
            `SELECT * FROM friend_requests WHERE id = $1 AND to_user_id = $2`,
            [requestId, String(userId)]
        );
        
        if (request.rows.length === 0) {
            return { success: false, error: 'Request not found' };
        }
        
        if (accept) {
            // Create friendship - insert both directions
            // Use ON CONFLICT DO NOTHING to prevent duplicate key errors
            await pool.query(
                `INSERT INTO friendships (user_id, friend_id)
                 VALUES ($1, $2), ($2, $1)
                 ON CONFLICT (user_id, friend_id) DO NOTHING`,
                [String(userId), request.rows[0].from_user_id]
            );
            
            // Update request status (without responded_at if column doesn't exist)
            await pool.query(
                `UPDATE friend_requests 
                 SET status = 'accepted'
                 WHERE id = $1`,
                [requestId]
            );
            
            return { 
                success: true, 
                message: 'Friend added',
                fromUserId: request.rows[0].from_user_id
            };
        } else {
            // Reject request
            await pool.query(
                `UPDATE friend_requests 
                 SET status = 'rejected'
                 WHERE id = $1`,
                [requestId]
            );
            
            return { success: true, message: 'Request rejected' };
        }
    } catch (error) {
        console.error('Error responding to friend request:', error.message);
        return { success: false, error: error.message };
    }
}

async function getFriends(userId) {
    try {
        const res = await pool.query(
            `SELECT DISTINCT ON (u.id) u.id, u.username, u.points, u.games_played, u.wins as games_won,
                    si.emoji as avatar,
                    CASE WHEN us.user_id IS NOT NULL AND us.last_active > NOW() - INTERVAL '5 minutes' 
                    THEN true ELSE false END as is_online
             FROM friendships f
             JOIN users u ON (f.friend_id = u.id OR f.user_id = u.id)
             LEFT JOIN user_sessions us ON u.id = us.user_id
             LEFT JOIN user_equipped ue ON ue.user_id = u.id AND ue.item_type = 'avatar'
             LEFT JOIN shop_items si ON si.id = ue.shop_item_id
             WHERE (f.user_id = $1 OR f.friend_id = $1) AND u.id != $1
             ORDER BY u.id, is_online DESC, u.username`,
            [String(userId)]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting friends:', error.message);
        return [];
    }
}

async function removeFriend(userId, friendId) {
    try {
        await pool.query(
            `DELETE FROM friendships 
             WHERE (user_id = $1 AND friend_id = $2) 
             OR (user_id = $2 AND friend_id = $1)`,
            [String(userId), String(friendId)]
        );
        
        return { success: true, message: 'Friend removed' };
    } catch (error) {
        console.error('Error removing friend:', error.message);
        return { success: false, error: error.message };
    }
}

async function getOnlineFriends(userId) {
    try {
        const res = await pool.query(
            `SELECT DISTINCT ON (u.id) u.id, u.username,
                    si.emoji as avatar
             FROM friendships f
             JOIN users u ON (f.friend_id = u.id OR f.user_id = u.id)
             JOIN user_sessions us ON u.id = us.user_id
             LEFT JOIN user_equipped ue ON ue.user_id = u.id AND ue.item_type = 'avatar'
             LEFT JOIN shop_items si ON si.id = ue.shop_item_id
             WHERE (f.user_id = $1 OR f.friend_id = $1) 
             AND u.id != $1
             AND us.last_active > NOW() - INTERVAL '5 minutes'
             ORDER BY u.id, u.username`,
            [String(userId)]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting online friends:', error.message);
        return [];
    }
}

// Update user session (for online status tracking)
async function updateUserSession(userId) {
    try {
        await pool.query(
            `INSERT INTO user_sessions (user_id, last_active)
             VALUES ($1, NOW())
             ON CONFLICT (user_id)
             DO UPDATE SET last_active = NOW()`,
            [String(userId)]
        );
    } catch (error) {
        console.error('Error updating user session:', error.message);
    }
}

// ═══════════════════════════════════════════════════════════════
// DAILY LOGIN STREAK FUNCTIONS
// ═══════════════════════════════════════════════════════════════

/**
 * Check and update login streak
 */
async function updateLoginStreak(userId) {
    try {
        const userRes = await pool.query(
            'SELECT last_login_date, login_streak, longest_streak FROM users WHERE id = $1',
            [String(userId)]
        );

        if (userRes.rows.length === 0) {
            return { streak: 0, bonus: 0, isNewStreak: false };
        }

        const user = userRes.rows[0];
        const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
        const lastLogin = user.last_login_date ? user.last_login_date.toISOString().split('T')[0] : null;

        // If already logged in today, return current streak
        if (lastLogin === today) {
            return { 
                streak: user.login_streak || 0, 
                bonus: 0, 
                isNewStreak: false 
            };
        }

        let newStreak = 1;
        let isNewStreak = true;

        if (lastLogin) {
            const lastDate = new Date(lastLogin);
            const todayDate = new Date(today);
            const diffTime = todayDate - lastDate;
            const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

            if (diffDays === 1) {
                // Consecutive day - increment streak
                newStreak = (user.login_streak || 0) + 1;
            } else if (diffDays > 1) {
                // Gap in login - reset to 1
                newStreak = 1;
            }
        }

        // Calculate bonus: streak * 5 points
        const bonus = newStreak * 5;

        // Update longest streak if needed
        const longestStreak = Math.max(newStreak, user.longest_streak || 0);

        // Update user record
        await pool.query(
            `UPDATE users 
             SET last_login_date = $1, 
                 login_streak = $2, 
                 longest_streak = $3,
                 points = points + $4
             WHERE id = $5`,
            [today, newStreak, longestStreak, bonus, String(userId)]
        );

        // Create notification for streak
        if (newStreak > 1) {
            await createNotification(
                userId,
                `Day ${newStreak} Streak! 🔥`,
                `You earned +${bonus} points for your ${newStreak}-day login streak!`,
                'success',
                '🔥'
            );
        }

        // Check for streak achievement (7 days)
        if (newStreak === 7) {
            await checkAndUnlockAchievement(userId, 'login_streak', 7);
        }

        return { streak: newStreak, bonus, isNewStreak };

    } catch (error) {
        console.error('Error updating login streak:', error.message);
        return { streak: 0, bonus: 0, isNewStreak: false };
    }
}

/**
 * Get user's current streak info
 */
async function getUserStreak(userId) {
    try {
        const res = await pool.query(
            'SELECT login_streak, longest_streak, last_login_date FROM users WHERE id = $1',
            [String(userId)]
        );
        return res.rows[0] || { login_streak: 0, longest_streak: 0, last_login_date: null };
    } catch (error) {
        console.error('Error getting user streak:', error.message);
        return { login_streak: 0, longest_streak: 0, last_login_date: null };
    }
}

// ═══════════════════════════════════════════════════════════════
// NOTIFICATIONS SYSTEM FUNCTIONS
// ═══════════════════════════════════════════════════════════════

/**
 * Create a notification
 */
async function createNotification(userId, title, message, type = 'info', icon = '🔔') {
    try {
        const res = await pool.query(
            `INSERT INTO notifications (user_id, title, message, notification_type, icon)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING *`,
            [String(userId), title, message, type, icon]
        );
        return res.rows[0];
    } catch (error) {
        console.error('Error creating notification:', error.message);
        return null;
    }
}

/**
 * Get user's recent notifications (top 5)
 */
async function getUserNotifications(userId, limit = 5) {
    try {
        const res = await pool.query(
            `SELECT id, title, message, notification_type, icon, is_read, created_at
             FROM notifications
             WHERE user_id = $1
             ORDER BY created_at DESC
             LIMIT $2`,
            [String(userId), limit]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting notifications:', error.message);
        return [];
    }
}

/**
 * Get unread notification count
 */
async function getUnreadNotificationCount(userId) {
    try {
        const res = await pool.query(
            'SELECT COUNT(*) as count FROM notifications WHERE user_id = $1 AND is_read = FALSE',
            [String(userId)]
        );
        return parseInt(res.rows[0].count) || 0;
    } catch (error) {
        console.error('Error getting unread count:', error.message);
        return 0;
    }
}

/**
 * Mark notification as read
 */
async function markNotificationAsRead(notificationId, userId) {
    try {
        const res = await pool.query(
            'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2 RETURNING *',
            [notificationId, String(userId)]
        );
        return res.rows[0];
    } catch (error) {
        console.error('Error marking notification as read:', error.message);
        return null;
    }
}

/**
 * Delete a notification
 */
async function deleteNotification(notificationId, userId) {
    try {
        await pool.query(
            'DELETE FROM notifications WHERE id = $1 AND user_id = $2',
            [notificationId, String(userId)]
        );
        return true;
    } catch (error) {
        console.error('Error deleting notification:', error.message);
        return false;
    }
}

/**
 * Mark all notifications as read
 */
async function markAllNotificationsAsRead(userId) {
    try {
        await pool.query(
            'UPDATE notifications SET is_read = TRUE WHERE user_id = $1',
            [String(userId)]
        );
        return true;
    } catch (error) {
        console.error('Error marking all as read:', error.message);
        return false;
    }
}

// ═══════════════════════════════════════════════════════════════
// ACHIEVEMENTS SYSTEM FUNCTIONS
// ═══════════════════════════════════════════════════════════════

/**
 * Get all achievements with user progress
 */
async function getUserAchievements(userId) {
    try {
        const res = await pool.query(
            `SELECT * FROM user_achievement_progress WHERE user_id = $1 ORDER BY display_order`,
            [String(userId)]
        );
        return res.rows;
    } catch (error) {
        console.error('Error getting user achievements:', error.message);
        return [];
    }
}

/**
 * Update achievement progress
 */
async function updateAchievementProgress(userId, requirementType, increment = 1) {
    try {
        // Get all achievements of this type
        const achievementsRes = await pool.query(
            'SELECT id, requirement_value, points_reward, gems_reward, name FROM achievements WHERE requirement_type = $1',
            [requirementType]
        );

        const unlocked = [];

        for (const achievement of achievementsRes.rows) {
            // Get or create user achievement record
            let userAchRes = await pool.query(
                `INSERT INTO user_achievements (user_id, achievement_id, progress)
                 VALUES ($1, $2, 0)
                 ON CONFLICT (user_id, achievement_id) 
                 DO UPDATE SET progress = user_achievements.progress
                 RETURNING *`,
                [String(userId), achievement.id]
            );

            let userAch = userAchRes.rows[0];

            // If already achieved, skip
            if (userAch.achieved_at) continue;

            // Update progress
            const newProgress = userAch.progress + increment;
            
            await pool.query(
                'UPDATE user_achievements SET progress = $1 WHERE user_id = $2 AND achievement_id = $3',
                [newProgress, String(userId), achievement.id]
            );

            // Check if achievement is now complete
            if (newProgress >= achievement.requirement_value) {
                await pool.query(
                    'UPDATE user_achievements SET achieved_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND achievement_id = $2',
                    [String(userId), achievement.id]
                );

                // Award rewards
                await pool.query(
                    'UPDATE users SET points = points + $1, gems = gems + $2 WHERE id = $3',
                    [achievement.points_reward, achievement.gems_reward, String(userId)]
                );

                // Create notification
                await createNotification(
                    userId,
                    'Achievement Unlocked! 🏆',
                    `You unlocked "${achievement.name}"! +${achievement.points_reward} points, +${achievement.gems_reward} gems`,
                    'achievement',
                    '🏆'
                );

                unlocked.push(achievement);
            }
        }

        return unlocked;

    } catch (error) {
        console.error('Error updating achievement progress:', error.message);
        return [];
    }
}

/**
 * Check and unlock specific achievement
 */
async function checkAndUnlockAchievement(userId, requirementType, currentValue) {
    try {
        const achievementsRes = await pool.query(
            'SELECT id, requirement_value, points_reward, gems_reward, name FROM achievements WHERE requirement_type = $1 AND requirement_value <= $2',
            [requirementType, currentValue]
        );

        const unlocked = [];

        for (const achievement of achievementsRes.rows) {
            // Check if already achieved
            const userAchRes = await pool.query(
                'SELECT achieved_at FROM user_achievements WHERE user_id = $1 AND achievement_id = $2',
                [String(userId), achievement.id]
            );

            if (userAchRes.rows.length > 0 && userAchRes.rows[0].achieved_at) {
                continue; // Already unlocked
            }

            // Unlock achievement
            await pool.query(
                `INSERT INTO user_achievements (user_id, achievement_id, progress, achieved_at)
                 VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
                 ON CONFLICT (user_id, achievement_id) 
                 DO UPDATE SET progress = $3, achieved_at = CURRENT_TIMESTAMP`,
                [String(userId), achievement.id, achievement.requirement_value]
            );

            // Award rewards
            await pool.query(
                'UPDATE users SET points = points + $1, gems = gems + $2 WHERE id = $3',
                [achievement.points_reward, achievement.gems_reward, String(userId)]
            );

            // Create notification
            await createNotification(
                userId,
                'Achievement Unlocked! 🏆',
                `You unlocked "${achievement.name}"! +${achievement.points_reward} points, +${achievement.gems_reward} gems`,
                'achievement',
                '🏆'
            );

            unlocked.push(achievement);
        }

        return unlocked;

    } catch (error) {
        console.error('Error checking achievement:', error.message);
        return [];
    }
}

/**
 * Initialize achievements for new user
 */
async function initializeUserAchievements(userId) {
    try {
        await pool.query(
            `INSERT INTO user_achievements (user_id, achievement_id, progress)
             SELECT $1, id, 0 FROM achievements
             ON CONFLICT (user_id, achievement_id) DO NOTHING`,
            [String(userId)]
        );
        return true;
    } catch (error) {
        console.error('Error initializing achievements:', error.message);
        return false;
    }
}

// ═══════════════════════════════════════════════════════════════
// SHOP SYSTEM FUNCTIONS
// ═══════════════════════════════════════════════════════════════

const CHIT_DESIGN_CATALOG = [
    { name: 'Table Classic', description: 'Original player pattern only · free', price: 0, css_class: 'classic', rarity: 'common' },
    { name: 'Emerald Felt', description: 'Green felt plate · gold wave corners', price: 80, css_class: 'jade', rarity: 'rare' },
    { name: 'Sapphire Tide', description: 'Deep blue plate · gold flowing lines', price: 90, css_class: 'ocean', rarity: 'rare' },
    { name: 'Royal Stripe', description: 'Purple satin stripes · violet glow edge', price: 100, css_class: 'midnight', rarity: 'rare' },
    { name: 'Polished Wood', description: 'Warm wood grain · copper frame', price: 110, css_class: 'lotus', rarity: 'epic' },
    { name: 'Midnight Gold', description: 'Charcoal plate · sharp gold corner bands', price: 120, css_class: 'royal', rarity: 'epic' },
    { name: 'Ruby Court', description: 'Deep red felt · gold ribbons + suits', price: 130, css_class: 'ember', rarity: 'epic' },
    { name: 'Parchment Deck', description: 'Cream paper · soft suit watermark', price: 140, css_class: 'crystal', rarity: 'epic' },
    { name: 'Prism Teal', description: 'Faceted teal · gold diagonal bands', price: 160, css_class: 'starlight', rarity: 'legendary' },
    { name: 'Cosmic Neon', description: 'Star field · neon purple & blue streaks', price: 180, css_class: 'thunder', rarity: 'legendary' },
];

/**
 * Replace old chit designs with the new catalog (safe to run on every boot).
 */
async function syncChitDesignCatalog() {
    try {
        await pool.query(`UPDATE shop_items SET is_active = false WHERE item_type = 'chit_design'`);
        for (const item of CHIT_DESIGN_CATALOG) {
            const found = await pool.query(
                `SELECT id FROM shop_items WHERE item_type = 'chit_design' AND css_class = $1 LIMIT 1`,
                [item.css_class]
            );
            if (found.rows[0]) {
                await pool.query(
                    `UPDATE shop_items
                     SET name = $1, description = $2, price_gems = $3, is_active = true, emoji = NULL
                     WHERE id = $4`,
                    [item.name, item.description, item.price, found.rows[0].id]
                );
            } else {
                await pool.query(
                    `INSERT INTO shop_items (name, description, price_gems, item_type, css_class, is_active)
                     VALUES ($1, $2, $3, 'chit_design', $4, true)`,
                    [item.name, item.description, item.price, item.css_class]
                );
            }
        }
        // Free Classic for every player who does not own it yet
        const classic = await pool.query(
            `SELECT id FROM shop_items WHERE item_type = 'chit_design' AND css_class = 'classic' AND is_active = true LIMIT 1`
        );
        if (classic.rows[0]) {
            await pool.query(
                `INSERT INTO user_items (user_id, shop_item_id)
                 SELECT u.id::text, $1
                 FROM users u
                 WHERE NOT EXISTS (
                   SELECT 1 FROM user_items ui
                   WHERE ui.user_id = u.id::text AND ui.shop_item_id = $1
                 )`,
                [classic.rows[0].id]
            );
        }
        console.log('✅ Chit design catalog synced');
        return true;
    } catch (error) {
        console.error('Chit design catalog sync failed:', error.message);
        return false;
    }
}

/**
 * Get all shop items
 */
async function getAllShopItems() {
    const res = await pool.query(`
        SELECT id, name, description, item_type, price_gems as price, emoji, css_class, is_active
        FROM shop_items
        WHERE is_active = true
        ORDER BY item_type, price_gems
    `);
    return res.rows;
}

/**
 * Get user's owned items with equipped status
 */
async function getUserItems(userId) {
    const res = await pool.query(`
        SELECT 
            si.id,
            si.name,
            si.description,
            si.item_type,
            si.price_gems as price,
            si.emoji,
            si.css_class,
            ui.purchased_at,
            CASE WHEN ue.shop_item_id IS NOT NULL THEN true ELSE false END as is_equipped
        FROM user_items ui
        JOIN shop_items si ON ui.shop_item_id = si.id
        LEFT JOIN user_equipped ue ON ue.user_id = ui.user_id 
            AND ue.shop_item_id = si.id
            AND ue.item_type = si.item_type
        WHERE ui.user_id = $1
        ORDER BY si.item_type, si.price_gems
    `, [String(userId)]);
    return res.rows;
}

/**
 * Buy an item from the shop
 */
async function buyShopItem(userId, itemId) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // Get item details
        const itemRes = await client.query(
            'SELECT id, name, item_type, price_gems as price FROM shop_items WHERE id = $1',
            [itemId]
        );
        
        if (itemRes.rows.length === 0) {
            throw new Error('Item not found');
        }
        
        const item = itemRes.rows[0];

        // Check if user already owns this item
        const ownedRes = await client.query(
            'SELECT id FROM user_items WHERE user_id = $1 AND shop_item_id = $2',
            [String(userId), itemId]
        );
        
        if (ownedRes.rows.length > 0) {
            throw new Error('You already own this item');
        }

        // Check user's gems
        const userRes = await client.query(
            'SELECT gems FROM users WHERE id = $1',
            [String(userId)]
        );
        
        if (userRes.rows.length === 0) {
            throw new Error('User not found');
        }
        
        const userGems = userRes.rows[0].gems;
        
        if (userGems < item.price) {
            throw new Error(`Not enough gems. You have ${userGems}, need ${item.price}`);
        }

        // Deduct gems
        await client.query(
            'UPDATE users SET gems = gems - $1 WHERE id = $2',
            [item.price, String(userId)]
        );

        // Grant item to user
        await client.query(
            'INSERT INTO user_items (user_id, shop_item_id) VALUES ($1, $2)',
            [String(userId), itemId]
        );

        await client.query('COMMIT');

        return {
            success: true,
            item: item,
            gemsRemaining: userGems - item.price
        };

    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

/**
 * Equip an owned item
 */
async function equipItem(userId, itemId) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // Check if user owns the item
        const ownedRes = await client.query(`
            SELECT si.id, si.item_type, si.name, si.emoji, si.css_class
            FROM user_items ui
            JOIN shop_items si ON ui.shop_item_id = si.id
            WHERE ui.user_id = $1 AND ui.shop_item_id = $2
        `, [String(userId), itemId]);

        if (ownedRes.rows.length === 0) {
            throw new Error('You do not own this item');
        }

        const item = ownedRes.rows[0];

        // Unequip any currently equipped item of the same type
        await client.query(
            'DELETE FROM user_equipped WHERE user_id = $1 AND item_type = $2',
            [String(userId), item.item_type]
        );

        // Equip the new item
        await client.query(
            'INSERT INTO user_equipped (user_id, item_type, shop_item_id) VALUES ($1, $2, $3)',
            [String(userId), item.item_type, itemId]
        );

        await client.query('COMMIT');

        return {
            success: true,
            item: item
        };

    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

/**
 * Get user's currently equipped cosmetics
 */
async function getActiveCosmetics(userId) {
    const res = await pool.query(`
        SELECT 
            si.id,
            si.name,
            si.item_type,
            si.emoji,
            si.css_class
        FROM user_equipped ue
        JOIN shop_items si ON si.id = ue.shop_item_id
        WHERE ue.user_id = $1
    `, [String(userId)]);

    const cosmetics = {
        avatar: null,
        chit_design: null
    };

    res.rows.forEach(item => {
        if (item.item_type === 'avatar') {
            cosmetics.avatar = item;
        } else if (item.item_type === 'chit_design') {
            cosmetics.chit_design = item;
        }
    });

    return cosmetics;
}

// Export all functions
module.exports = {
    getUserById,
    getUserByUsername,
    createUser,
    updateUserPointsAndStats,
    deductEntryFee,
    getAllUsers,
    getTopPlayers,
    getLeaderboardWithRank,
    saveGameHistory,
    getRecentGames,
    // Ad rewards
    recordAdWatch,
    getDailyAdWatchCount,
    getAllDailyAdWatchCounts,
    addGems,
    deductGems,
    getUserGems,
    // Daily quests
    generateDailyQuests,
    getTodayQuests,
    updateQuestProgress,
    rerollQuest,
    // Battle pass
    getBattlePass,
    addBattlePassXP,
    unlockPremiumBattlePass,
    claimBattlePassReward,
    // Clans
    createClan,
    getUserClan,
    getClanMembers,
    inviteToClan,
    getClanInvitations,
    respondToClanInvitation,
    leaveClan,
    getClanLeaderboard,
    updateClanPoints,
    // Referrals
    generateReferralCode,
    useReferralCode,
    getUserReferrals,
    updateReferralProgress,
    // Tournaments
    createTournament,
    joinTournament,
    getActiveTournaments,
    getTournamentById,
    getTournamentParticipants,
    getTournamentMatches,
    updateTournamentStatus,
    createTournamentMatch,
    updateTournamentMatch,
    awardTournamentPrizes,
    // Spectator & Replay
    addSpectator,
    removeSpectator,
    getSpectators,
    recordGameEvent,
    getGameReplay,
    // Daily Reward System
    getDailyRewardStatus,
    claimDailyReward,
    // Friends system
    sendFriendRequest,
    getFriendRequests,
    respondToFriendRequest,
    getFriends,
    removeFriend,
    getOnlineFriends,
    updateUserSession,
    // Daily login streak
    updateLoginStreak,
    getUserStreak,
    // Notifications
    createNotification,
    getUserNotifications,
    getUnreadNotificationCount,
    markNotificationAsRead,
    deleteNotification,
    markAllNotificationsAsRead,
    // Achievements
    getUserAchievements,
    updateAchievementProgress,
    checkAndUnlockAchievement,
    initializeUserAchievements,
    // Shop system
    getAllShopItems,
    getUserItems,
    buyShopItem,
    equipItem,
    getActiveCosmetics,
    syncChitDesignCatalog
};


