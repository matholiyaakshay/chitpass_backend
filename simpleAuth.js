// backend/simpleAuth.js
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const userModel = require('./userModel');
const pool = require('./db');

const JWT_SECRET = 'chitgame-secret-key';

// ── Password recovery codes ───────────────────────────────────────────────────
// No email is stored, so a one-time recovery code is the way back into an account.
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let recoveryColumnReady = null;
const resetAttempts = new Map();

function ensureRecoveryColumn() {
    if (!recoveryColumnReady) {
        recoveryColumnReady = pool
            .query('ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_hash TEXT')
            .catch((error) => {
                recoveryColumnReady = null;
                throw error;
            });
    }
    return recoveryColumnReady;
}

function makeRecoveryCode() {
    const bytes = crypto.randomBytes(10);
    let code = '';
    for (let i = 0; i < 10; i++) code += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
    return `${code.slice(0, 5)}-${code.slice(5)}`;
}

function cleanRecoveryCode(code) {
    return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

async function issueRecoveryCode(userId) {
    await ensureRecoveryColumn();
    const code = makeRecoveryCode();
    const hash = await bcrypt.hash(cleanRecoveryCode(code), 10);
    await pool.query('UPDATE users SET recovery_hash = $1 WHERE id = $2', [hash, String(userId)]);
    return code;
}

async function resetPassword(username, code, newPassword) {
    const name = String(username || '').trim();
    if (!name || !code || !newPassword) {
        return { success: false, error: 'Fill in username, recovery code and new password' };
    }
    if (String(newPassword).length < 6) {
        return { success: false, error: 'Password must be at least 6 characters' };
    }

    const key = name.toLowerCase();
    const now = Date.now();
    const tries = (resetAttempts.get(key) || []).filter((t) => now - t < 15 * 60 * 1000);
    if (tries.length >= 5) {
        return { success: false, error: 'Too many tries. Wait 15 minutes and try again.' };
    }
    tries.push(now);
    resetAttempts.set(key, tries);

    try {
        await ensureRecoveryColumn();
        const res = await pool.query('SELECT id, recovery_hash FROM users WHERE username = $1', [name]);
        const user = res.rows[0];
        const ok = user?.recovery_hash
            ? await bcrypt.compare(cleanRecoveryCode(code), user.recovery_hash)
            : false;
        if (!ok) {
            return { success: false, error: 'Username or recovery code is wrong' };
        }

        const hashedPassword = await bcrypt.hash(String(newPassword), 10);
        await pool.query('UPDATE users SET password = $1, updated_at = NOW() WHERE id = $2', [hashedPassword, String(user.id)]);
        const recoveryCode = await issueRecoveryCode(user.id);
        resetAttempts.delete(key);
        return { success: true, recoveryCode };
    } catch (error) {
        console.error('Reset password error:', error);
        return { success: false, error: 'Could not reset password' };
    }
}

const USERNAME_MAX = 10;

function checkUsername(raw) {
    const name = String(raw || '').trim().replace(/\s+/g, ' ');
    if (name.length < 3) return { error: 'Username needs at least 3 characters' };
    if (name.length > USERNAME_MAX) return { error: `Username can be at most ${USERNAME_MAX} characters` };
    if (!/^[A-Za-z0-9 _.]+$/.test(name)) return { error: 'Use only letters, numbers, space, _ or .' };
    if (/^bot\s*\d*$/i.test(name)) return { error: 'That name is reserved' };
    return { name };
}

async function changeUsername(userId, newUsername) {
    const checked = checkUsername(newUsername);
    if (checked.error) return { success: false, error: checked.error };
    const name = checked.name;

    try {
        const taken = await pool.query(
            'SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND id <> $2 LIMIT 1',
            [name, String(userId)]
        );
        if (taken.rows.length) return { success: false, error: 'Username already taken' };

        const updated = await pool.query(
            'UPDATE users SET username = $1, updated_at = NOW() WHERE id = $2 RETURNING id, username, points',
            [name, String(userId)]
        );
        const user = updated.rows[0];
        if (!user) return { success: false, error: 'User not found' };

        const copies = [
            'UPDATE friend_requests SET to_username = $1 WHERE to_user_id = $2',
            'UPDATE tournament_participants SET username = $1 WHERE user_id = $2',
            'UPDATE spectators SET username = $1 WHERE user_id = $2'
        ];
        for (const sql of copies) {
            await pool.query(sql, [name, String(userId)]).catch(() => {});
        }

        const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });
        return { success: true, token, user: { id: user.id, username: user.username, points: user.points } };
    } catch (error) {
        if (error.code === '23505') return { success: false, error: 'Username already taken' };
        console.error('Change username error:', error);
        return { success: false, error: 'Could not change username' };
    }
}

// Register
async function register(username, password) {
    try {
        const checked = checkUsername(username);
        if (checked.error) return { success: false, error: checked.error };
        username = checked.name;
        // Check if user exists
        const existing = await userModel.getUserByUsername(username);
        if (existing) {
            return { success: false, error: 'Username already exists' };
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = await userModel.createUser(username, hashedPassword);

        const token = jwt.sign(
            { id: newUser.id, username: newUser.username },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        let recoveryCode = null;
        try {
            recoveryCode = await issueRecoveryCode(newUser.id);
        } catch (error) {
            console.error('Recovery code error:', error.message);
        }

        return {
            success: true,
            token,
            recoveryCode,
            user: {
                id: newUser.id,
                username: newUser.username,
                points: newUser.points
            }
        };
    } catch (error) {
        console.error('Register error:', error);
        return { success: false, error: 'Registration failed' };
    }
}

// Login
async function login(username, password) {
    try {
        const user = await userModel.getUserByUsername(username);
        if (!user) {
            return { success: false, error: 'Invalid username or password' };
        }

        const validPassword = await bcrypt.compare(password, user.password);
        if (!validPassword) {
            return { success: false, error: 'Invalid username or password' };
        }

        const token = jwt.sign(
            { id: user.id, username: user.username },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        return {
            success: true,
            token,
            user: {
                id: user.id,
                username: user.username,
                points: user.points
            }
        };
    } catch (error) {
        console.error('Login error:', error);
        return { success: false, error: 'Login failed' };
    }
}

// Verify token
function verifyToken(token) {
    try {
        return jwt.verify(token, JWT_SECRET);
    } catch (error) {
        return null;
    }
}

// Get user by ID (synchronous for compatibility – make async if needed)
async function getUserById(userId) {
    const user = await userModel.getUserById(userId);
    if (user) {
        return {
            id: user.id,
            username: user.username,
            points: user.points,
            gems: Number(user.gems) || 0,
            gamesPlayed: Number(user.games_played) || 0,
            gamesWon: Number(user.wins ?? user.games_won) || 0,
            wins: Number(user.wins ?? user.games_won) || 0,
            games_played: Number(user.games_played) || 0
        };
    }
    return null;
}

// Deduct entry fee (20 points). Prize is added later, so last place is -20 + 5.
async function deductEntryFee(userId) {
    const newPoints = await userModel.deductEntryFee(userId, 20);
    if (newPoints === undefined) {
        return { success: false, error: 'Insufficient points' };
    }
    return { success: true, points: newPoints };
}

// Award points based on position and total players
async function awardPoints(userId, position, totalPlayers, override = null) {
    // Points distribution table (same as original)
    const pointsTable = {
        2: [30, 5],
        3: [28, 16, 5],
        4: [32, 22, 12, 5],
        5: [36, 24, 14, 8, 5],
        6: [40, 28, 18, 12, 6, 5],
        7: [44, 32, 22, 14, 8, 5, 5],
        8: [48, 36, 24, 16, 10, 6, 5, 5]
    };

    let pointsToAdd = 0;
    let isWin = false;
    let isTopFinish = false;

    if (override && Number.isFinite(override.points)) {
        pointsToAdd = override.points;
        isWin = !!override.isWin;
        isTopFinish = !!override.isTopFinish;
    } else if (position !== 999 && pointsTable[totalPlayers] && pointsTable[totalPlayers][position - 1] !== undefined) {
        pointsToAdd = pointsTable[totalPlayers][position - 1];
        // Last two places are not wins. 5 players: 1st, 2nd and 3rd win. A 2-player game counts 1st only.
        if (totalPlayers <= 2) isWin = position === 1;
        else isWin = position <= totalPlayers - 2;
        if (position <= 2) isTopFinish = true; // Top 2 finish
    }

    const updated = await userModel.updateUserPointsAndStats(userId, pointsToAdd, isWin);
    if (!updated) {
        return { success: false, error: 'User not found' };
    }

    // Update quest progress for game completion
    try {
        // Update "play_games" quest
        await userModel.updateQuestProgress(userId, 'play_games', 1);
        
        // Update "win_games" quest if player won
        if (isWin) {
            await userModel.updateQuestProgress(userId, 'win_games', 1);
        }
        
        // Update "top_2_finish" quest if player finished in top 2
        if (isTopFinish) {
            await userModel.updateQuestProgress(userId, 'top_2_finish', 1);
        }
    } catch (error) {
        console.error('Error updating quest progress:', error);
    }

    return {
        success: true,
        points: updated.points,
        awarded: pointsToAdd
    };
}

// Get leaderboard (top 50 players by points)
async function getLeaderboard() {
    const users = await userModel.getTopPlayers(50);
    return users;
}

async function getLeaderboardWithUserRank(userId) {
    const data = await userModel.getLeaderboardWithRank(userId);
    return data;
}

// Save game to history
async function saveGameHistory(userId, position, totalPlayers, pointsEarned) {
    return await userModel.saveGameHistory(userId, position, totalPlayers, pointsEarned);
}

// Get recent games for a user
async function getRecentGames(userId, limit = 10) {
    return await userModel.getRecentGames(userId, limit);
}

// ── Ad Rewards Functions ──────────────────────────────────────────────────────

async function recordAdWatch(userId, adType, pointsEarned, gemsEarned) {
    return await userModel.recordAdWatch(userId, adType, pointsEarned, gemsEarned);
}

async function getDailyAdWatchCount(userId, adType) {
    return await userModel.getDailyAdWatchCount(userId, adType);
}

async function getAllDailyAdWatchCounts(userId) {
    return await userModel.getAllDailyAdWatchCounts(userId);
}

async function addGems(userId, amount) {
    return await userModel.addGems(userId, amount);
}

async function deductGems(userId, amount) {
    return await userModel.deductGems(userId, amount);
}

async function getUserGems(userId) {
    return await userModel.getUserGems(userId);
}

async function updateUserPoints(userId, pointsDelta) {
    return await userModel.updateUserPointsAndStats(userId, pointsDelta, false);
}

// ── Daily Quests Functions ────────────────────────────────────────────────────

async function generateDailyQuests(userId) {
    return await userModel.generateDailyQuests(userId);
}

async function getTodayQuests(userId) {
    return await userModel.getTodayQuests(userId);
}

async function updateQuestProgress(userId, questType, increment) {
    return await userModel.updateQuestProgress(userId, questType, increment);
}

async function rerollQuest(userId, questId) {
    return await userModel.rerollQuest(userId, questId);
}

// ── Battle Pass Functions ──────────────────────────────────────────────────────

async function getBattlePass(userId) {
    return await userModel.getBattlePass(userId);
}

async function addBattlePassXP(userId, xp) {
    return await userModel.addBattlePassXP(userId, xp);
}

async function unlockPremiumBattlePass(userId) {
    return await userModel.unlockPremiumBattlePass(userId);
}

async function claimBattlePassReward(userId, level, isPremium) {
    return await userModel.claimBattlePassReward(userId, level, isPremium);
}

// ── Clan Functions ─────────────────────────────────────────────────────────────

async function createClan(userId, name, tag, description) {
    return await userModel.createClan(userId, name, tag, description);
}

async function getUserClan(userId) {
    return await userModel.getUserClan(userId);
}

async function getClanMembers(clanId) {
    return await userModel.getClanMembers(clanId);
}

async function inviteToClan(clanId, inviterId, username) {
    return await userModel.inviteToClan(clanId, inviterId, username);
}

async function getClanInvitations(userId) {
    return await userModel.getClanInvitations(userId);
}

async function respondToClanInvitation(invitationId, userId, accept) {
    return await userModel.respondToClanInvitation(invitationId, userId, accept);
}

async function leaveClan(userId) {
    return await userModel.leaveClan(userId);
}

async function getClanLeaderboard(limit) {
    return await userModel.getClanLeaderboard(limit);
}

async function updateClanPoints(userId, pointsEarned) {
    return await userModel.updateClanPoints(userId, pointsEarned);
}

// ── Referral Functions ─────────────────────────────────────────────────────────

async function generateReferralCode(userId) {
    return await userModel.generateReferralCode(userId);
}

async function useReferralCode(userId, code) {
    return await userModel.useReferralCode(userId, code);
}

async function updateReferralProgress(userId) {
    return await userModel.updateReferralProgress(userId);
}

async function getUserReferrals(userId) {
    return await userModel.getUserReferrals(userId);
}

// ── Tournament Functions ───────────────────────────────────────────────────────

async function createTournament(name, entryFee, maxPlayers) {
    return await userModel.createTournament(name, entryFee, maxPlayers);
}

async function joinTournament(tournamentId, userId, username) {
    return await userModel.joinTournament(tournamentId, userId, username);
}

async function getActiveTournaments() {
    return await userModel.getActiveTournaments();
}

async function getTournamentById(tournamentId) {
    return await userModel.getTournamentById(tournamentId);
}

async function getTournamentParticipants(tournamentId) {
    return await userModel.getTournamentParticipants(tournamentId);
}

async function getTournamentMatches(tournamentId) {
    return await userModel.getTournamentMatches(tournamentId);
}

async function updateTournamentStatus(tournamentId, status) {
    return await userModel.updateTournamentStatus(tournamentId, status);
}

async function createTournamentMatch(tournamentId, round, matchNumber, playerIds) {
    return await userModel.createTournamentMatch(tournamentId, round, matchNumber, playerIds);
}

async function updateTournamentMatch(matchId, updates) {
    return await userModel.updateTournamentMatch(matchId, updates);
}

async function awardTournamentPrizes(tournamentId, winnerId, runnerUpId, semiFinalistIds) {
    return await userModel.awardTournamentPrizes(tournamentId, winnerId, runnerUpId, semiFinalistIds);
}

async function addSpectator(roomCode, userId, username) {
    return await userModel.addSpectator(roomCode, userId, username);
}

async function removeSpectator(roomCode, userId) {
    return await userModel.removeSpectator(roomCode, userId);
}

async function getSpectators(roomCode) {
    return await userModel.getSpectators(roomCode);
}

async function recordGameEvent(roomCode, eventType, playerName, eventData, turnNumber) {
    return await userModel.recordGameEvent(roomCode, eventType, playerName, eventData, turnNumber);
}

async function getGameReplay(roomCode) {
    return await userModel.getGameReplay(roomCode);
}

// ── Daily Reward System Functions ────────────────────────────────────────────

async function getDailyRewardStatus(userId) {
    return await userModel.getDailyRewardStatus(userId);
}

async function claimDailyReward(userId) {
    return await userModel.claimDailyReward(userId);
}

// ── Phase 6: Friends System Functions ─────────────────────────────────────────

async function sendFriendRequest(fromUserId, toUsername) {
    return await userModel.sendFriendRequest(fromUserId, toUsername);
}

async function getFriendRequests(userId) {
    return await userModel.getFriendRequests(userId);
}

async function respondToFriendRequest(requestId, userId, accept) {
    return await userModel.respondToFriendRequest(requestId, userId, accept);
}

async function getFriends(userId) {
    return await userModel.getFriends(userId);
}

async function removeFriend(userId, friendId) {
    return await userModel.removeFriend(userId, friendId);
}

async function getOnlineFriends(userId) {
    return await userModel.getOnlineFriends(userId);
}

async function updateUserSession(userId) {
    return await userModel.updateUserSession(userId);
}

// ── Shop System Functions ─────────────────────────────────────────────────────

async function getAllShopItems() {
    return await userModel.getAllShopItems();
}

async function getUserItems(userId) {
    return await userModel.getUserItems(userId);
}

async function buyShopItem(userId, itemId) {
    return await userModel.buyShopItem(userId, itemId);
}

async function equipItem(userId, itemId) {
    return await userModel.equipItem(userId, itemId);
}

async function getActiveCosmetics(userId) {
    return await userModel.getActiveCosmetics(userId);
}

async function syncChitDesignCatalog() {
    return await userModel.syncChitDesignCatalog();
}

// ── Daily Login Streak Functions ──────────────────────────────────────────────

async function updateLoginStreak(userId) {
    return await userModel.updateLoginStreak(userId);
}

async function getUserStreak(userId) {
    return await userModel.getUserStreak(userId);
}

// ── Notifications Functions ───────────────────────────────────────────────────

async function createNotification(userId, title, message, type, icon) {
    return await userModel.createNotification(userId, title, message, type, icon);
}

async function getUserNotifications(userId, limit) {
    return await userModel.getUserNotifications(userId, limit);
}

async function getUnreadNotificationCount(userId) {
    return await userModel.getUnreadNotificationCount(userId);
}

async function markNotificationAsRead(notificationId, userId) {
    return await userModel.markNotificationAsRead(notificationId, userId);
}

async function deleteNotification(notificationId, userId) {
    return await userModel.deleteNotification(notificationId, userId);
}

async function markAllNotificationsAsRead(userId) {
    return await userModel.markAllNotificationsAsRead(userId);
}

// ── Achievements Functions ────────────────────────────────────────────────────

async function getUserAchievements(userId) {
    return await userModel.getUserAchievements(userId);
}

async function updateAchievementProgress(userId, requirementType, increment) {
    return await userModel.updateAchievementProgress(userId, requirementType, increment);
}

async function checkAndUnlockAchievement(userId, requirementType, currentValue) {
    return await userModel.checkAndUnlockAchievement(userId, requirementType, currentValue);
}

async function initializeUserAchievements(userId) {
    return await userModel.initializeUserAchievements(userId);
}

module.exports = {
    register,
    login,
    issueRecoveryCode,
    resetPassword,
    changeUsername,
    verifyToken,
    getUserById,
    deductEntryFee,
    awardPoints,
    getLeaderboard,
    getLeaderboardWithUserRank,
    saveGameHistory,
    getRecentGames,
    // Ad rewards
    recordAdWatch,
    getDailyAdWatchCount,
    getAllDailyAdWatchCounts,
    addGems,
    deductGems,
    getUserGems,
    updateUserPoints,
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
    updateReferralProgress,
    getUserReferrals,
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
    addSpectator,
    removeSpectator,
    getSpectators,
    recordGameEvent,
    getGameReplay,
    // Daily Reward System
    getDailyRewardStatus,
    claimDailyReward,
    // Phase 6: Friends System
    sendFriendRequest,
    getFriendRequests,
    respondToFriendRequest,
    getFriends,
    removeFriend,
    getOnlineFriends,
    updateUserSession,
    // Shop System
    getAllShopItems,
    getUserItems,
    buyShopItem,
    equipItem,
    getActiveCosmetics,
    syncChitDesignCatalog,
    // Daily Login Streak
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
    initializeUserAchievements
};