const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const auth = require("./simpleAuth"); // Now using PostgreSQL
const { gameConfig } = require("./gameConfig");
const marketEngine = require("./gameEngine");

const ENTRY_FEE = 20;
// Default is classic pass-to-next. Set GAME_MODE=market only to enable Market Mind.
const DEFAULT_GAME_MODE =
  process.env.GAME_MODE === "market" ? "market" : gameConfig.DEFAULT_GAME_MODE;
const PRIZE_TABLE = {
  2: [30, 5],
  3: [28, 16, 5],
  4: [32, 22, 12, 5],
  5: [36, 24, 14, 8, 5],
  6: [40, 28, 18, 12, 6, 5],
  7: [44, 32, 22, 14, 8, 5, 5],
  8: [48, 36, 24, 16, 10, 6, 5, 5],
};

const app = express();

// CORS configuration for production
const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:3000",
  "http://localhost",
  "https://localhost", // Capacitor Android app
  "capacitor://localhost",
  "https://chitpass-frontend.vercel.app", // Your actual Vercel domain
  "https://chitpass-game.vercel.app", // Alternative domain (if used)
  "https://chitpass-backend.onrender.com",
  "https://chitpass-backend-1.onrender.com",
];

app.use(express.json());
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);

// Health check endpoint for monitoring
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    rules: DEFAULT_GAME_MODE === "market" ? "market-mind" : "pass-to-next",
    gameMode: DEFAULT_GAME_MODE,
  });
});

// Socket.IO test page (useful for debugging)
app.get("/test-socket", (req, res) => {
  res.sendFile(__dirname + "/test-socket-connection.html");
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true,
  },
  // Optimized for Render free tier reliability
  transports: ["polling", "websocket"], // Polling first for Render reliability
  allowEIO3: true,
  pingTimeout: 120000, // 2 minutes (longer for Render free tier)
  pingInterval: 45000, // 45 seconds between pings
  upgradeTimeout: 60000, // 1 minute upgrade timeout
  maxHttpBufferSize: 1e6,
  connectTimeout: 90000, // 90 seconds (Render can be slow)
  perMessageDeflate: false, // Disable compression (faster on Render)
  httpCompression: false // Disable HTTP compression
});

// Auth routes
app.post("/api/register", async (req, res) => {
  const { username, password } = req.body;
  const result = await auth.register(username, password);

  // Initialize achievements for new user
  if (result.success && result.user) {
    await auth.initializeUserAchievements(result.user.id);
  }

  res.json(result);
});

app.post("/api/forgot-password", async (req, res) => {
  const { username, recoveryCode, newPassword } = req.body || {};
  res.json(await auth.resetPassword(username, recoveryCode, newPassword));
});

app.post("/api/recovery-code", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  const decoded = token && auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Please log in again" });
  try {
    const recoveryCode = await auth.issueRecoveryCode(decoded.id);
    res.json({ success: true, recoveryCode });
  } catch (error) {
    console.error("Recovery code error:", error);
    res.json({ success: false, error: "Could not create a recovery code" });
  }
});

app.post("/api/username", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  const decoded = token && auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Please log in again" });
  res.json(await auth.changeUsername(decoded.id, req.body?.username));
});

app.post("/api/login", async (req, res) => {
  const { username, password } = req.body;
  const result = await auth.login(username, password);

  // Update login streak on successful login
  if (result.success && result.user) {
    const streakInfo = await auth.updateLoginStreak(result.user.id);
    result.streak = streakInfo;
  }

  res.json(result);
});

app.get("/api/user", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const user = await auth.getUserById(decoded.id);

    // Get games played today
    const recentGames = await auth.getRecentGames(decoded.id, 100); // Get more to filter
    const today = new Date().toDateString();
    const todayGames = recentGames.filter((game) => {
      const gameDate = new Date(game.created_at).toDateString();
      return gameDate === today;
    });

    user.gamesToday = todayGames.length;
    user.winsToday = todayGames.filter((game) => Number(game.position) === 1).length;

    res.json({ success: true, user });
  } catch (error) {
    console.error("Get user error:", error);
    res.json({ success: false, error: "Failed to get user" });
  }
});

app.get("/api/leaderboard", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];

  // Set headers to prevent caching
  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, private",
    Pragma: "no-cache",
    Expires: "0",
  });

  try {
    // If token provided, get leaderboard with user's rank
    if (token) {
      const decoded = auth.verifyToken(token);
      if (decoded && decoded.id) {
        const data = await auth.getLeaderboardWithUserRank(decoded.id);
        return res.json({ success: true, ...data });
      }
    }

    // If no token or invalid token, just return top players
    const leaderboard = await auth.getLeaderboard();
    res.json({ success: true, topPlayers: leaderboard, currentUser: null });
  } catch (error) {
    console.error("Leaderboard error:", error);
    res.json({ success: false, error: "Failed to fetch leaderboard" });
  }
});

app.get("/api/recent-games", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const games = await auth.getRecentGames(decoded.id);
    res.json({ success: true, games });
  } catch (error) {
    console.error("Recent games error:", error);
    res.json({ success: false, error: "Failed to fetch recent games" });
  }
});

// ── Ad Rewards Endpoints ──────────────────────────────────────────────────────

// Ad reward limits configuration
const AD_LIMITS = {
  daily_boost: 1, // Once per day
  post_game_2x: 5, // Max 5 times per day
  free_entry: 3, // Max 3 times per day
  gem_reward: 10, // Max 10 times per day
  bonus_points: 5, // Max 5 times per day
};

// Ad reward values
const AD_REWARDS = {
  daily_boost: { points: 0, gems: 0 }, // Doubles login points (handled separately)
  post_game_2x: { points: 0, gems: 0 }, // Doubles game points (handled separately)
  free_entry: { points: 0, gems: 0 }, // Free game entry (no reward, just no fee)
  gem_reward: { points: 0, gems: 5 }, // 5 gems per ad
  bonus_points: { points: 25, gems: 0 }, // 25 bonus points per ad
};

app.post("/api/ads/reward", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { adType, gamePoints } = req.body;

  if (!adType) {
    return res.json({ success: false, error: "Ad type is required" });
  }

  if (!AD_LIMITS[adType]) {
    return res.json({ success: false, error: "Invalid ad type" });
  }

  try {
    // Check daily limit
    const watchCount = await auth.getDailyAdWatchCount(decoded.id, adType);
    const limit = AD_LIMITS[adType];

    if (watchCount >= limit) {
      return res.json({
        success: false,
        error: `Daily limit reached for ${adType}`,
        limit,
        watched: watchCount,
      });
    }

    let pointsEarned = 0;
    let gemsEarned = 0;
    let message = "";

    // Calculate rewards based on ad type
    switch (adType) {
      case "daily_boost":
        // This doubles login points - handled in frontend
        message = "Daily login points doubled!";
        break;

      case "post_game_2x":
        // Double the game points
        pointsEarned = gamePoints || 0;
        message = `Game points doubled! +${pointsEarned} bonus points`;
        break;

      case "free_entry":
        // No reward, just allows free entry
        message = "Free game entry granted!";
        break;

      case "gem_reward":
        gemsEarned = AD_REWARDS.gem_reward.gems;
        message = `+${gemsEarned} gems earned!`;
        break;

      case "bonus_points":
        pointsEarned = AD_REWARDS.bonus_points.points;
        message = `+${pointsEarned} bonus points earned!`;
        break;
    }

    // Record the ad watch and update points/gems in parallel (optimization)
    const promises = [auth.recordAdWatch(decoded.id, adType, pointsEarned, gemsEarned)];
    
    // Update quest progress if needed
    if (adType === 'gem_reward' || adType === 'bonus_points') {
      promises.push(auth.updateQuestProgress(decoded.id, "watch_ads", 1));
      promises.push(auth.updateAchievementProgress(decoded.id, "ads_watched", 1));
    }
    
    // Award points if any
    if (pointsEarned > 0) {
      promises.push(auth.updateUserPoints(decoded.id, pointsEarned));
    }

    // Award gems if any
    if (gemsEarned > 0) {
      promises.push(auth.addGems(decoded.id, gemsEarned));
    }

    // Execute all operations in parallel for better performance
    await Promise.all(promises);

    // Get updated user data
    const user = await auth.getUserById(decoded.id);

    res.json({
      success: true,
      message,
      pointsEarned,
      gemsEarned,
      newBalance: user.points,
      newGems: user.gems,
      watched: watchCount + 1,
      limit,
    });
  } catch (error) {
    console.error("Ad reward error:", error);
    res.json({ success: false, error: "Failed to process ad reward" });
  }
});

app.get("/api/ads/limits", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const watchCounts = await auth.getAllDailyAdWatchCounts(decoded.id);

    const limits = {};
    for (const adType in AD_LIMITS) {
      const watched = watchCounts[adType] || 0;
      const limit = AD_LIMITS[adType];
      limits[adType] = {
        watched,
        limit,
        remaining: Math.max(0, limit - watched),
        canWatch: watched < limit,
      };
    }

    res.json({ success: true, limits });
  } catch (error) {
    console.error("Ad limits error:", error);
    res.json({ success: false, error: "Failed to fetch ad limits" });
  }
});

app.get("/api/user/gems", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const gems = await auth.getUserGems(decoded.id);
    res.json({ success: true, gems });
  } catch (error) {
    console.error("Get gems error:", error);
    res.json({ success: false, error: "Failed to fetch gems" });
  }
});

// ── Daily Quests Endpoints ────────────────────────────────────────────────────

app.get("/api/quests/today", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    // Generate quests if none exist
    let quests = await auth.getTodayQuests(decoded.id);

    if (quests.length === 0) {
      const result = await auth.generateDailyQuests(decoded.id);
      if (result.success) {
        quests = result.quests;
      }
    }

    res.json({ success: true, quests });
  } catch (error) {
    console.error("Get quests error:", error);
    res.json({ success: false, error: "Failed to get quests" });
  }
});

app.post("/api/quests/progress", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { questType, increment } = req.body;

  try {
    const quest = await auth.updateQuestProgress(
      decoded.id,
      questType,
      increment || 1,
    );

    if (quest && quest.completed && !quest.was_completed_before) {
      return res.json({
        success: true,
        quest,
        message: `Quest completed! +${quest.reward_points} points`,
        pointsEarned: quest.reward_points,
      });
    }

    res.json({ success: true, quest });
  } catch (error) {
    console.error("Update quest progress error:", error);
    res.json({ success: false, error: "Failed to update progress" });
  }
});

app.post("/api/quests/reroll", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { questId } = req.body;

  try {
    const result = await auth.rerollQuest(decoded.id, questId);
    res.json(result);
  } catch (error) {
    console.error("Reroll quest error:", error);
    res.json({ success: false, error: "Failed to reroll quest" });
  }
});

// ── Battle Pass Endpoints ──────────────────────────────────────────────────────

app.get("/api/battle-pass", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const battlePass = await auth.getBattlePass(decoded.id);
    res.json({ success: true, battlePass });
  } catch (error) {
    console.error("Get battle pass error:", error);
    res.json({ success: false, error: "Failed to get battle pass" });
  }
});

app.post("/api/battle-pass/earn-xp", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { xp } = req.body;

  try {
    const battlePass = await auth.addBattlePassXP(decoded.id, xp);
    res.json({ success: true, battlePass });
  } catch (error) {
    console.error("Add XP error:", error);
    res.json({ success: false, error: "Failed to add XP" });
  }
});

app.post("/api/battle-pass/unlock-premium", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const result = await auth.unlockPremiumBattlePass(decoded.id);
    res.json(result);
  } catch (error) {
    console.error("Unlock premium error:", error);
    res.json({ success: false, error: "Failed to unlock premium" });
  }
});

app.post("/api/battle-pass/claim-reward", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { level, isPremium } = req.body;

  try {
    const result = await auth.claimBattlePassReward(
      decoded.id,
      level,
      isPremium,
    );
    res.json(result);
  } catch (error) {
    console.error("Claim reward error:", error);
    res.json({ success: false, error: "Failed to claim reward" });
  }
});

// ── Social Features: Clans Endpoints ───────────────────────────────────────────

app.post("/api/clans/create", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { name, tag, description } = req.body;

  try {
    const result = await auth.createClan(decoded.id, name, tag, description);
    res.json(result);
  } catch (error) {
    console.error("Create clan error:", error);
    res.json({ success: false, error: "Failed to create clan" });
  }
});

app.get('/debug-db', async (req, res) => {
    try {
        const dbRes = await pool.query('SELECT current_database()');
        const tableRes = await pool.query(`SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'users')`);
        const userCount = await pool.query(`SELECT COUNT(*) FROM users`).catch(e => ({ rows: [{ count: null }] }));
        res.json({
            database: dbRes.rows[0].current_database,
            users_table_exists: tableRes.rows[0].exists,
            user_count: userCount.rows[0].count,
            message: tableRes.rows[0].exists ? 'Table exists' : 'Table missing'
        });
    } catch (err) {
        res.json({ error: err.message, stack: err.stack });
    }
});

app.get("/api/clans/my-clan", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const clan = await auth.getUserClan(decoded.id);
    res.json({ success: true, clan });
  } catch (error) {
    console.error("Get clan error:", error);
    res.json({ success: false, error: "Failed to get clan" });
  }
});

app.get("/api/clans/:clanId/members", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const members = await auth.getClanMembers(req.params.clanId);
    res.json({ success: true, members });
  } catch (error) {
    console.error("Get clan members error:", error);
    res.json({ success: false, error: "Failed to get members" });
  }
});

app.post("/api/clans/invite", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { clanId, username } = req.body;

  try {
    const result = await auth.inviteToClan(clanId, decoded.id, username);
    res.json(result);
  } catch (error) {
    console.error("Invite to clan error:", error);
    res.json({ success: false, error: "Failed to send invitation" });
  }
});

app.get("/api/clans/invitations", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const invitations = await auth.getClanInvitations(decoded.id);
    res.json({ success: true, invitations });
  } catch (error) {
    console.error("Get invitations error:", error);
    res.json({ success: false, error: "Failed to get invitations" });
  }
});

app.post("/api/clans/invitations/:id/respond", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { accept } = req.body;

  try {
    const result = await auth.respondToClanInvitation(
      req.params.id,
      decoded.id,
      accept,
    );
    res.json(result);
  } catch (error) {
    console.error("Respond to invitation error:", error);
    res.json({ success: false, error: "Failed to respond to invitation" });
  }
});

app.post("/api/clans/leave", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const result = await auth.leaveClan(decoded.id);
    res.json(result);
  } catch (error) {
    console.error("Leave clan error:", error);
    res.json({ success: false, error: "Failed to leave clan" });
  }
});

app.get("/api/clans/leaderboard", async (req, res) => {
  try {
    const leaderboard = await auth.getClanLeaderboard(50);
    res.json({ success: true, leaderboard });
  } catch (error) {
    console.error("Clan leaderboard error:", error);
    res.json({ success: false, error: "Failed to fetch leaderboard" });
  }
});

// ── Social Features: Referral Endpoints ────────────────────────────────────────

app.post("/api/referrals/generate", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const result = await auth.generateReferralCode(decoded.id);
    res.json(result);
  } catch (error) {
    console.error("Generate referral code error:", error);
    res.json({ success: false, error: "Failed to generate code" });
  }
});

app.post("/api/referrals/use", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { code } = req.body;

  try {
    const result = await auth.useReferralCode(decoded.id, code);
    res.json(result);
  } catch (error) {
    console.error("Use referral code error:", error);
    res.json({ success: false, error: "Failed to use code" });
  }
});

app.get("/api/referrals/my-referrals", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const referrals = await auth.getUserReferrals(decoded.id);
    res.json({ success: true, referrals });
  } catch (error) {
    console.error("Get referrals error:", error);
    res.json({ success: false, error: "Failed to get referrals" });
  }
});

// ── Tournament Endpoints ───────────────────────────────────────────────────────

app.post("/api/tournaments/create", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { name, entryFee, maxPlayers } = req.body;

  try {
    const result = await auth.createTournament(
      name,
      entryFee || 50,
      maxPlayers || 8,
    );
    res.json(result);
  } catch (error) {
    console.error("Create tournament error:", error);
    res.json({ success: false, error: "Failed to create tournament" });
  }
});

app.get("/api/tournaments/active", async (req, res) => {
  try {
    const tournaments = await auth.getActiveTournaments();
    res.json({ success: true, tournaments });
  } catch (error) {
    console.error("Get active tournaments error:", error);
    res.json({ success: false, error: "Failed to get tournaments" });
  }
});

app.get("/api/tournaments/:id", async (req, res) => {
  try {
    const tournament = await auth.getTournamentById(req.params.id);
    if (!tournament) {
      return res.json({ success: false, error: "Tournament not found" });
    }
    res.json({ success: true, tournament });
  } catch (error) {
    console.error("Get tournament error:", error);
    res.json({ success: false, error: "Failed to get tournament" });
  }
});

app.post("/api/tournaments/:id/join", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const user = await auth.getUserById(decoded.id);
    const result = await auth.joinTournament(
      req.params.id,
      decoded.id,
      user.username,
    );
    res.json(result);
  } catch (error) {
    console.error("Join tournament error:", error);
    res.json({ success: false, error: "Failed to join tournament" });
  }
});

app.get("/api/tournaments/:id/participants", async (req, res) => {
  try {
    const participants = await auth.getTournamentParticipants(req.params.id);
    res.json({ success: true, participants });
  } catch (error) {
    console.error("Get participants error:", error);
    res.json({ success: false, error: "Failed to get participants" });
  }
});

app.get("/api/tournaments/:id/matches", async (req, res) => {
  try {
    const matches = await auth.getTournamentMatches(req.params.id);
    res.json({ success: true, matches });
  } catch (error) {
    console.error("Get matches error:", error);
    res.json({ success: false, error: "Failed to get matches" });
  }
});

app.post("/api/spectate/:roomCode", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const user = await auth.getUserById(decoded.id);
    const result = await auth.addSpectator(
      req.params.roomCode,
      decoded.id,
      user.username,
    );
    res.json(result);
  } catch (error) {
    console.error("Add spectator error:", error);
    res.json({ success: false, error: "Failed to add spectator" });
  }
});

app.get("/api/replay/:roomCode", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const events = await auth.getGameReplay(req.params.roomCode);
    res.json({ success: true, events });
  } catch (error) {
    console.error("Get replay error:", error);
    res.json({ success: false, error: "Failed to get replay" });
  }
});

// ── Daily Reward System Endpoints ─────────────────────────────────────────────

app.get("/api/daily-reward/status", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const status = await auth.getDailyRewardStatus(decoded.id);
    res.json(status);
  } catch (error) {
    console.error("Daily reward status error:", error);
    res.json({ success: false, error: "Failed to get reward status" });
  }
});

app.post("/api/daily-reward/claim", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const result = await auth.claimDailyReward(decoded.id);
    res.json(result);
  } catch (error) {
    console.error("Claim daily reward error:", error);
    res.json({ success: false, error: "Failed to claim reward" });
  }
});

// ── Friends System Endpoints ───────────────────────────────────────────────────

app.get("/api/users/lookup", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const raw = String(req.query.q || "").trim().toUpperCase().replace(/^CP-?/, "");
  const id = /^\d+$/.test(raw) ? String(parseInt(raw, 10)) : "";
  if (!id) return res.json({ success: false, error: "Enter a player ID like CP00012" });

  try {
    const user = await auth.getUserById(id);
    if (!user) return res.json({ success: false, error: "No player with that ID" });
    let avatar = "🙂";
    try {
      const cosmetics = await auth.getActiveCosmetics(user.id);
      avatar = cosmetics?.avatar?.emoji || avatar;
    } catch {}
    const code = `CP${String(parseInt(user.id, 10)).padStart(5, "0")}`;
    res.json({
      success: true,
      player: { id: user.id, code, username: user.username, avatar },
    });
  } catch (error) {
    console.error("Player lookup error:", error);
    res.json({ success: false, error: "Could not look up that player" });
  }
});

app.post("/api/friends/request", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { username } = req.body;

  try {
    const result = await auth.sendFriendRequest(decoded.id, username);
    res.json(result);
  } catch (error) {
    console.error("Send friend request error:", error);
    res.json({ success: false, error: "Failed to send friend request" });
  }
});

app.get("/api/friends/requests", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const requests = await auth.getFriendRequests(decoded.id);
    res.json({ success: true, requests });
  } catch (error) {
    console.error("Get friend requests error:", error);
    res.json({ success: false, error: "Failed to get friend requests" });
  }
});

app.post("/api/friends/requests/:id/respond", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { accept } = req.body;

  try {
    const result = await auth.respondToFriendRequest(
      req.params.id,
      decoded.id,
      accept,
    );

    // If accepted, update friends_added achievement for both users
    if (result.success && accept) {
      await auth.updateAchievementProgress(decoded.id, "friends_added", 1);
      // Also update for the friend who sent the request
      if (result.fromUserId) {
        await auth.updateAchievementProgress(
          result.fromUserId,
          "friends_added",
          1,
        );
      }
    }

    res.json(result);
  } catch (error) {
    console.error("Respond to friend request error:", error);
    res.json({ success: false, error: "Failed to respond to friend request" });
  }
});

app.get("/api/friends", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const friends = await auth.getFriends(decoded.id);
    res.json({ success: true, friends });
  } catch (error) {
    console.error("Get friends error:", error);
    res.json({ success: false, error: "Failed to get friends" });
  }
});

app.get("/api/friends/online", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const friends = await auth.getOnlineFriends(decoded.id);
    res.json({ success: true, friends });
  } catch (error) {
    console.error("Get online friends error:", error);
    res.json({ success: false, error: "Failed to get online friends" });
  }
});

app.delete("/api/friends/:friendId", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const result = await auth.removeFriend(decoded.id, req.params.friendId);
    res.json(result);
  } catch (error) {
    console.error("Remove friend error:", error);
    res.json({ success: false, error: "Failed to remove friend" });
  }
});

// ── Room Invitation Endpoint ────────────────────────────────────────────────────

app.post("/api/rooms/invite", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { roomCode, friendId, friendUsername } = req.body;

  if (!roomCode || !friendId) {
    return res.json({
      success: false,
      error: "Room code and friend ID required",
    });
  }

  try {
    // Check if room exists
    const room = rooms[roomCode];
    if (!room) {
      return res.json({ success: false, error: "Room not found" });
    }

    // Check if room is full
    if (room.players.length >= room.totalSeats) {
      return res.json({ success: false, error: "Room is full" });
    }

    // Check if game already started
    if (room.started) {
      return res.json({ success: false, error: "Game already started" });
    }

    // Send notification to friend (create notification in database)
    const inviterUser = await auth.getUserById(decoded.id);
    await auth.createNotification(
      friendId,
      "🎮 Room Invitation",
      `${inviterUser.username} invited you to join room ${roomCode}`,
      "room_invite",
      "🎮",
    );

    // Emit socket event to friend if they're online
    const friendSockets = Object.values(io.sockets.sockets).filter(
      (s) => String(s.data.userId) === String(friendId),
    );

    friendSockets.forEach((socket) => {
      socket.emit("room_invitation", {
        roomCode,
        inviterName: inviterUser.username,
        inviterId: decoded.id,
        totalSeats: room.totalSeats,
        currentPlayers: room.players.length,
      });
    });

    res.json({
      success: true,
      message: `Invitation sent to ${friendUsername}`,
      notified: friendSockets.length > 0,
    });
  } catch (error) {
    console.error("Room invite error:", error);
    res.json({ success: false, error: "Failed to send invitation" });
  }
});

// rooms: { [code]: { players, host, started, game } }
const rooms = {};
const matchmakingQueue = [];

async function beginQuickRoom(players) {
  if (!players.length) return;
  const code = Math.random().toString(36).slice(2, 8).toUpperCase();
  const host = players[0].username;
  const humans = players.map((p) => ({
    name: p.username,
    socketId: p.socketId,
    isBot: false,
    userId: p.userId,
    avatar: p.avatar,
    chitDesign: normalizeChitSkin(p.chitDesign),
  }));
  const bots = Array.from({ length: Math.max(0, 4 - humans.length) }, (_, i) => ({
    name: botSeatName(i),
    socketId: null,
    isBot: true,
    avatar: "🤖",
  }));

  rooms[code] = {
    code,
    totalSeats: gameConfig.QUICK_MATCH_PLAYERS,
    host,
    started: false,
    players: [...humans, ...bots],
    game: null,
    isQuickMatch: true,
    gameMode: "classic",
  };

  humans.forEach((p) => {
    const socket = io.sockets.sockets.get(p.socketId);
    if (socket) {
      socket.join(code);
      socket.data.room = code;
      socket.data.name = p.name;
    }
  });

  io.to(code).emit("match_found", {
    room: {
      code,
      players: rooms[code].players,
      totalSeats: 4,
      host,
    },
  });

  setTimeout(async () => {
    const room = rooms[code];
    if (!room || room.started) return;
    for (const player of room.players) {
      if (player.userId && !player.isBot) {
        await auth.deductEntryFee(player.userId);
      }
    }

    const playerNames = room.players.map((p) => p.name);
    const isBot = {};
    room.players.forEach((p) => {
      isBot[p.name] = !!p.isBot;
    });

    const variant = await resolveQuickVariant(room.players);
    room._quickVariant = variant;
    const mode = resolveRoomMode(room);
    room.game = initGame(playerNames, isBot, { mode, variant });
    const avatars = {};
    room.players.forEach((p) => {
      avatars[p.name] = p.avatar || (p.isBot ? "🤖" : p.name?.[0] || "🙂");
    });
    room.game.avatars = avatars;
    attachChitDesigns(room);
    room.started = true;

    if (!room.__activeCounted) {
      room.__activeCounted = true;
      activeGames += 1;
      broadcastActiveGamesCount();
    }

    io.to(code).emit("game_started");
    broadcastGame(code);
    await runAI(code);
  }, 5000);
}

function tryMatchPlayers() {
  if (matchmakingQueue.length >= 4) {
    const players = matchmakingQueue.splice(0, 4);
    beginQuickRoom(players);
  }
}

function broadcastQueueUpdate() {
  const queueData = matchmakingQueue.map((p) => ({
    username: p.username,
    userId: p.userId,
    avatar: p.avatar,
  }));

  matchmakingQueue.forEach((p) => {
    const socket = io.sockets.sockets.get(p.socketId);
    if (socket) {
      socket.emit("queue_update", { players: queueData });
    }
  });
}

// ── Game Logic (server-side) ──────────────────────────────────────────────────

const BOT_NAMES = ["Bot_Alpha", "Bot_Beta", "Bot_Gamma", "Bot_Delta", "Bot_Echo", "Bot_Fox", "Bot_Nova", "Bot_Orbit"];
function botSeatName(index) {
  return BOT_NAMES[index] || `Bot_${index + 1}`;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function checkSet(hand) {
  const counts = {};
  hand.forEach((c) => {
    counts[c] = (counts[c] || 0) + 1;
  });
  for (const name in counts) {
    if (counts[name] >= 4) return name;
  }
  return null;
}

function aiPickChitToPass(hand, avoidName) {
  const counts = {};
  hand.forEach((c) => {
    counts[c] = (counts[c] || 0) + 1;
  });
  const ranked = hand
    .map((name, index) => ({ name, index, count: counts[name] }))
    .sort((a, b) => a.count - b.count || a.index - b.index);
  const different = avoidName ? ranked.find((item) => item.name !== avoidName) : null;
  if (different && ranked[0] && ranked[0].name === avoidName) return different.index;
  return ranked[0] ? ranked[0].index : 0;
}

function resolveRoomMode(room) {
  const mode = room?.gameMode || DEFAULT_GAME_MODE;
  return mode === "market" ? "market" : "classic";
}

function resolveVariant(room, players) {
  if (room?.variant === "easy" || room?.variant === "pro" || room?.variant === "normal") {
    return room.variant;
  }
  if (room?.isQuickMatch) {
    const humans = (players || room.players || []).filter((p) => !p.isBot && p.userId);
    // Easy for brand-new accounts; otherwise Normal. Exact games_played checked at start.
    return room._quickVariant || "normal";
  }
  return "normal";
}

async function resolveQuickVariant(players) {
  let minGames = Infinity;
  for (const p of players) {
    if (!p.userId) continue;
    const user = await auth.getUserById(p.userId);
    const played = Number(user?.games_played || 0);
    if (played < minGames) minGames = played;
  }
  if (minGames < gameConfig.EASY_GAMES_THRESHOLD) return "easy";
  return "normal";
}

function initClassicGame(playerNames, isBot) {
  const deck = [];
  playerNames.forEach((name) => {
    for (let i = 0; i < 4; i++) deck.push(name);
  });

  let hands = {};
  let hasSet = true;
  while (hasSet) {
    const shuffled = shuffle(deck);
    hands = {};
    playerNames.forEach((p, i) => {
      hands[p] = shuffled.slice(i * 4, i * 4 + 4);
    });

    hasSet = false;
    for (const player in hands) {
      if (checkSet(hands[player])) {
        hasSet = true;
        break;
      }
    }
  }

  const startIdx = Math.floor(Math.random() * playerNames.length);
  return {
    playerNames,
    isBot,
    hands,
    activePlayers: [...playerNames],
    currentIdx: startIdx,
    phase: "pass",
    pendingChit: null,
    selectedChit: null,
    eliminated: [],
    justEliminated: null,
    loser: null,
    pointsEarned: {},
    log: [
      playerNames.length === 2
        ? `🎮 Game started! ${playerNames[startIdx]} goes first. Final: each player passes 2 chits.`
        : `🎮 Game started! ${playerNames[startIdx]} goes first.`,
    ],
    turnCount: 1,
    passesThisRound: 0,
    roundPassed: [],
    awayPlayers: [],
    blindMode: false,
    finalDuel: playerNames.length === 2,
    duelPasses: playerNames.length === 2
      ? Object.fromEntries(playerNames.map((name) => [name, 0]))
      : {},
    tie: false,
    tiedPlayers: [],
    // Public PASS/HOLD feed (safe for all clients)
    lastAction: null,
    currentRoundEvents: [],
    passHistory: [], // last 3 completed rounds
    pendingFrom: null,
    pendingTo: null,
  };
}

function initGame(playerNames, isBot, options = {}) {
  if (options.mode === "market") {
    return marketEngine.initGame(playerNames, isBot, options);
  }
  return initClassicGame(playerNames, isBot);
}

function normalizeChitSkin(raw) {
  const text = String(raw || "classic")
    .toLowerCase()
    .replace(/^chit-/, "")
    .replace(/^skin-/, "");
  const aliases = {
    gold: "royal",
    neon: "ocean",
    wood: "jade",
    diamond: "crystal",
    shadow: "midnight",
    rainbow: "thunder",
    ice: "crystal",
    fire: "ember",
    galaxy: "starlight",
    holo: "lotus",
  };
  const allowed = new Set([
    "classic",
    "royal",
    "midnight",
    "ember",
    "ocean",
    "jade",
    "starlight",
    "lotus",
    "thunder",
    "crystal",
  ]);
  const id = aliases[text] || text;
  return allowed.has(id) ? id : "classic";
}

async function resolvePlayerChitDesign(userId, clientDesign) {
  if (clientDesign) return normalizeChitSkin(clientDesign);
  if (!userId) return "classic";
  try {
    const cosmetics = await auth.getActiveCosmetics(userId);
    return normalizeChitSkin(cosmetics?.chit_design?.css_class);
  } catch {
    return "classic";
  }
}

function attachChitDesigns(room) {
  if (!room?.game || !room.players) return;
  const map = {};
  room.players.forEach((p) => {
    map[p.name] = normalizeChitSkin(p.chitDesign || (p.isBot ? "classic" : "classic"));
  });
  room.game.chitDesigns = map;
}

function publicState(game, viewerName) {
  if (game?.mode === "market") {
    const pub = marketEngine.publicState(game, viewerName);
    pub.chitDesigns = game.chitDesigns || {};
    pub.avatars = game.avatars || {};
    pub.pointsEarned = game.pointsEarned || {};
    return pub;
  }
  const pub = {
    ...game,
    hands: {},
    pointsEarned: game.pointsEarned || {},
    chitDesigns: game.chitDesigns || {},
    // Public feed — never includes private hand contents beyond the single pending pass
    lastAction: game.lastAction || null,
    passHistory: game.passHistory || [],
    currentRoundEvents: game.currentRoundEvents || [],
    pendingChit: game.pendingChit || null,
    pendingFrom: game.pendingFrom || null,
    pendingTo: game.pendingTo || null,
  };
  game.playerNames.forEach((p) => {
    if (p === viewerName) {
      pub.hands[p] = game.hands[p];
    } else {
      pub.hands[p] = (game.hands[p] || []).map(() => "?");
    }
  });
  return pub;
}

function beginFinalDuel(game) {
  if (game.finalDuel || game.activePlayers.length !== 2) return;
  game.finalDuel = true;
  game.blindMode = false;
  game.duelPasses = {};
  game.activePlayers.forEach((name) => {
    game.duelPasses[name] = 0;
  });
  game.log = [
    `Final: ${game.activePlayers.join(" and ")} each pass 2 chits. No SET splits the points.`,
    ...game.log.slice(0, 19),
  ];
}

function duelIsFinished(game) {
  return (
    game.finalDuel &&
    game.activePlayers.length === 2 &&
    game.activePlayers.every((name) => (game.duelPasses?.[name] || 0) >= 2)
  );
}

async function endDuelDraw(game, roomCode) {
  game.tie = true;
  game.tiedPlayers = [...game.activePlayers];
  game.loser = null;
  game.phase = "gameover";
  game.log = [
    `No SET. ${game.tiedPlayers.join(" and ")} split the points.`,
    ...game.log.slice(0, 19),
  ];
  await awardPointsToPlayers(roomCode);
}

async function awardPointsToPlayers(roomCode) {
  const room = rooms[roomCode];
  if (!room || !room.game) return;

  const game = room.game;
  const totalPlayers = game.playerNames.length;
  const winners = [...game.eliminated];
  const loser = game.loser;
  const isQuickMatch = room.isQuickMatch || false; // Track if this was a quick match

  // Points distribution table
  const pointsTable = PRIZE_TABLE;

  // Store points earned for each player
  game.pointsEarned = {};

  console.log(
    `Awarding points for ${totalPlayers} players (Quick Match: ${isQuickMatch})`,
  );

  for (let index = 0; index < winners.length; index++) {
    const playerName = winners[index];
    const position = index + 1;
    const pointsAwarded = pointsTable[totalPlayers]?.[position - 1] || 0;
    game.pointsEarned[playerName] = pointsAwarded;

    console.log(
      `Position ${position}: ${playerName} gets ${pointsAwarded} points`,
    );

    const player = room.players.find((p) => p.name === playerName);
    if (player && !player.isBot && player.userId) {
      const result = await auth.awardPoints(
        player.userId,
        position,
        totalPlayers,
      );
      if (result.success) {
        console.log(
          `Awarded ${result.awarded} points to ${playerName} (position ${position})`,
        );
        // Save to game history
        await auth.saveGameHistory(
          player.userId,
          position,
          totalPlayers,
          pointsAwarded,
        );

        // Update achievements
        await auth.updateAchievementProgress(player.userId, "games_played", 1);
        if (position === 1) {
          await auth.updateAchievementProgress(player.userId, "games_won", 1);
        }
        await auth.updateAchievementProgress(
          player.userId,
          "points_earned",
          pointsAwarded,
        );

        // Track quick_match quest if this was a quick match game
        if (isQuickMatch) {
          await auth.updateQuestProgress(player.userId, "quick_match", 1);
        }
      } else {
        console.error(`Failed to award points to ${playerName}:`, result.error);
      }
    }
  }

  if (game.tie && Array.isArray(game.tiedPlayers) && game.tiedPlayers.length === 2) {
    const table = pointsTable[totalPlayers] || [];
    const nextPlace = winners.length;
    const sharedPoints = Math.floor(((table[nextPlace] || 0) + (table[nextPlace + 1] || 0)) / 2);
    const sharedPosition = nextPlace + 1;
    const isTopFinish = sharedPosition <= 2;

    for (const playerName of game.tiedPlayers) {
      game.pointsEarned[playerName] = sharedPoints;
      const player = room.players.find((p) => p.name === playerName);
      if (player && !player.isBot && player.userId) {
        const result = await auth.awardPoints(player.userId, sharedPosition, totalPlayers, {
          points: sharedPoints,
          isWin: false,
          isTopFinish,
        });
        if (result.success) {
          await auth.saveGameHistory(player.userId, sharedPosition, totalPlayers, sharedPoints);
          await auth.updateAchievementProgress(player.userId, "games_played", 1);
          await auth.updateAchievementProgress(player.userId, "points_earned", sharedPoints);
          if (isQuickMatch) {
            await auth.updateQuestProgress(player.userId, "quick_match", 1);
          }
        } else {
          console.error(`Failed to award split points to ${playerName}:`, result.error);
        }
      }
    }
  } else if (loser) {
    const player = room.players.find((p) => p.name === loser);
    const lastPosition = winners.length + 1;
    const pointsAwarded = pointsTable[totalPlayers]?.[lastPosition - 1] || 0;
    game.pointsEarned[loser] = pointsAwarded;

    console.log(
      `Position ${lastPosition} (loser): ${loser} gets ${pointsAwarded} points`,
    );

    if (player && !player.isBot && player.userId) {
      const result = await auth.awardPoints(
        player.userId,
        lastPosition,
        totalPlayers,
      );
      if (result.success) {
        console.log(
          `Awarded ${result.awarded} points to ${loser} (last position)`,
        );
        // Save to game history
        await auth.saveGameHistory(
          player.userId,
          lastPosition,
          totalPlayers,
          pointsAwarded,
        );

        // Update achievements
        await auth.updateAchievementProgress(player.userId, "games_played", 1);
        await auth.updateAchievementProgress(
          player.userId,
          "points_earned",
          pointsAwarded,
        );

        // Track quick_match quest if this was a quick match game
        if (isQuickMatch) {
          await auth.updateQuestProgress(player.userId, "quick_match", 1);
        }
      } else {
        console.error(`Failed to award points to ${loser}:`, result.error);
      }
    }
  }

  console.log("Final pointsEarned:", game.pointsEarned);
  emitTableReady(roomCode);

  // Decrement active games counter once per finished game.
  if (!game.__activeGameDecremented) {
    game.__activeGameDecremented = true;
    activeGames = Math.max(0, activeGames - 1);
    broadcastActiveGamesCount();
  }
}

function emitTableReady(roomCode) {
  const room = rooms[roomCode];
  if (!room) return;
  const humans = room.players.filter(
    (p) => !p.isBot && p.socketId && io.sockets.sockets.get(p.socketId),
  );
  if (humans.length && !humans.some((p) => p.name === room.host)) {
    room.host = humans[0].name;
  }
  io.to(roomCode).emit("table_ready", {
    humans: humans.map((p) => ({ name: p.name, avatar: p.avatar })),
    totalSeats: room.totalSeats,
    host: room.host,
  });
}

function recordTurnEvent(game, event) {
  const entry = { ...event, at: Date.now() };
  if (!Array.isArray(game.currentRoundEvents)) game.currentRoundEvents = [];
  game.currentRoundEvents.push(entry);
  game.lastAction = entry;
}

function archiveCompletedRound(game) {
  const roundNum = game.turnCount || 1;
  const events = Array.isArray(game.currentRoundEvents) ? [...game.currentRoundEvents] : [];
  const archived = { round: roundNum, events };
  game.passHistory = [archived, ...(game.passHistory || [])].slice(0, 3);
  game.currentRoundEvents = [];
}

function noteRoundPass(game, passer) {
  if (!passer) return;
  if (!Array.isArray(game.roundPassed)) game.roundPassed = [];
  if (!game.roundPassed.includes(passer)) game.roundPassed.push(passer);
  const stillIn = game.activePlayers.every((name) => game.roundPassed.includes(name));
  if (stillIn && game.activePlayers.length > 0) {
    archiveCompletedRound(game);
    game.turnCount = (game.turnCount || 1) + 1;
    game.roundPassed = [];
  }
}

function convertPlayerToBot(room, name) {
  if (!room?.game || room.game.phase === "gameover" || !name) return;
  const game = room.game;
  const pl = room.players.find((p) => p.name === name);
  if (!pl || pl.isBot || game.awayPlayers?.includes(name)) return;
  pl.away = true;
  pl.socketId = null;
  game.isBot[name] = true;
  game.awayPlayers = [...(game.awayPlayers || []), name];
  game.log = [
    `${name} left. A bot is playing their seat until they rejoin.`,
    ...game.log.slice(0, 19),
  ];
  if (room.host === name) {
    const nextHost = room.players.find(
      (p) => p.name !== name && !p.isBot && !p.away && p.socketId,
    );
    if (nextHost) room.host = nextHost.name;
  }
  const notice = { name, code: room.code, host: room.host };
  room.players.forEach((p) => {
    if (p.socketId) io.to(p.socketId).emit("player_away", notice);
  });
  io.to(room.code).emit("player_away", notice);
  broadcastGame(room.code);
  runAI(room.code);
}

function broadcastGame(roomCode) {
  const room = rooms[roomCode];
  if (!room || !room.game) return;
  room.players.forEach((pl) => {
    if (pl.socketId) {
      io.to(pl.socketId).emit("game_state", publicState(room.game, pl.name));
    }
  });
  if (room.game.mode === "market") armMarketClock(roomCode);
}

function armMarketClock(roomCode) {
  const room = rooms[roomCode];
  if (!room?.game || room.game.mode !== "market") return;
  const game = room.game;
  if (room.marketTimer) clearTimeout(room.marketTimer);
  if (game.phase === "gameover") return;
  const token = game.turnId;
  const phase = game.phase;
  const wait = Math.max(200, (game.turnEndsAt || Date.now()) - Date.now());
  room.marketTimer = setTimeout(() => {
    const live = rooms[roomCode];
    if (!live?.game || live.game.phase !== phase || live.game.turnId !== token) return;
    if (live.game.phase === "reveal") {
      marketEngine.beginPicks(live.game);
      broadcastGame(roomCode);
      runAI(roomCode);
      return;
    }
    if (live.game.phase === "submit") {
      marketEngine.autoSubmitRemaining(live.game);
    } else if (live.game.phase === "pick") {
      const actor = live.game.pickOrder[live.game.currentIdx];
      marketEngine.autoPick(live.game, actor);
    }
    if (live.game.phase === "gameover") {
      awardPointsToPlayers(roomCode).then(() => broadcastGame(roomCode));
      return;
    }
    broadcastGame(roomCode);
    runAI(roomCode);
  }, wait);
}

async function runMarketAI(roomCode) {
  const room = rooms[roomCode];
  if (!room || !room.game) return;
  const game = room.game;
  if (game.phase === "gameover") {
    broadcastGame(roomCode);
    return;
  }
  if (game.phase === "reveal") {
    broadcastGame(roomCode);
    return;
  }

  const botToSubmit =
    game.phase === "submit"
      ? game.playerNames.find((name) => game.isBot[name] && !game.submitted[name])
      : null;
  const picker = game.phase === "pick" ? game.pickOrder[game.currentIdx] : null;
  const botToPick = picker && game.isBot[picker];
  if (!botToSubmit && !botToPick) {
    broadcastGame(roomCode);
    return;
  }

  const delay = game.botOnlyMode ? 180 : 900 + Math.floor(Math.random() * 700);
  setTimeout(async () => {
    const live = rooms[roomCode];
    if (!live?.game || live.game.phase === "gameover") return;
    const g = live.game;
    if (g.phase === "submit") {
      const name = g.playerNames.find((player) => g.isBot[player] && !g.submitted[player]);
      if (name) {
        const idx = marketEngine.leastUsefulIndex(g.hands[name] || [], g.types, Math.random);
        marketEngine.submitChit(g, name, idx);
      }
    } else if (g.phase === "pick") {
      const actor = g.pickOrder[g.currentIdx];
      if (actor && g.isBot[actor]) marketEngine.autoPick(g, actor);
    }
    if (g.phase === "gameover") {
      await awardPointsToPlayers(roomCode);
      broadcastGame(roomCode);
      return;
    }
    broadcastGame(roomCode);
    if (g.phase !== "reveal") await runMarketAI(roomCode);
  }, delay);
}

function doPass(game, chitIdx) {
  const cur = game.activePlayers[game.currentIdx];
  const nextIdx = (game.currentIdx + 1) % game.activePlayers.length;
  const next = game.activePlayers[nextIdx];

  // Safety check
  if (!game.hands[cur] || chitIdx >= game.hands[cur].length) {
    console.error(
      `doPass error: Invalid hand or chitIdx. cur=${cur}, chitIdx=${chitIdx}, hand=`,
      game.hands[cur],
    );
    return false;
  }

  const chit = game.hands[cur][chitIdx];
  if (!chit) {
    console.error(`doPass error: Chit is undefined at index ${chitIdx}`);
    return false;
  }

  game.hands[cur] = game.hands[cur].filter((_, i) => i !== chitIdx);
  if (game.finalDuel) {
    if (!game.duelPasses) game.duelPasses = {};
    game.duelPasses[cur] = (game.duelPasses[cur] || 0) + 1;
  }
  if (!game.lastPassedBy) game.lastPassedBy = {};
  game.lastPassedBy[cur] = chit;
  game.pendingChit = chit;
  game.pendingFrom = cur;
  game.pendingTo = next;
  game.selectedChit = null;
  game.phase = "receive";
  game.currentIdx = nextIdx;
  recordTurnEvent(game, { type: "pass", from: cur, to: next, chit });
  game.log = [
    `${cur} passed "${chit}" to ${next}.`,
    ...game.log.slice(0, 19),
  ];
  noteRoundPass(game, cur);
  return true;
}

/** Keep selected chit; end turn; advance to next player. No transfer. */
function doHold(game, chitIdx) {
  if (game.phase !== "pass") return false;
  if (game.finalDuel) return false; // final duel requires real passes
  const cur = game.activePlayers[game.currentIdx];
  if (!game.hands[cur] || chitIdx == null || chitIdx < 0 || chitIdx >= game.hands[cur].length) {
    return false;
  }
  // Validate selection exists but do not remove or duplicate the chit.
  if (!game.hands[cur][chitIdx]) return false;

  game.pendingChit = null;
  game.pendingFrom = null;
  game.pendingTo = null;
  game.selectedChit = null;
  recordTurnEvent(game, { type: "hold", from: cur });
  game.log = [`${cur} chose to HOLD.`, ...game.log.slice(0, 19)];
  noteRoundPass(game, cur);

  const nextIdx = (game.currentIdx + 1) % game.activePlayers.length;
  game.currentIdx = nextIdx;
  game.phase = "pass";

  // HOLD cannot create a new SET by itself; still re-check for safety.
  if (checkSet(game.hands[cur] || [])) {
    return { ok: true, needSetCheck: cur };
  }
  return { ok: true };
}

function takeSet(hand, setName) {
  const extras = [];
  let removed = 0;
  (hand || []).forEach((card) => {
    if (card === setName && removed < 4) removed += 1;
    else extras.push(card);
  });
  return extras;
}

function cardsInPlay(game) {
  const pending = game.pendingChit ? 1 : 0;
  const held = (game.activePlayers || []).reduce(
    (sum, name) => sum + (game.hands[name]?.length || 0),
    0,
  );
  return held + pending;
}

async function finishSet(game, playerName, roomCode) {
  const setName = checkSet(game.hands[playerName] || []);
  if (!setName || !game.activePlayers.includes(playerName)) return false;

  const room = rooms[roomCode];
  if (room) {
    const player = room.players.find((p) => p.name === playerName);
    if (player && !player.isBot && player.userId) {
      try {
        await auth.updateQuestProgress(player.userId, "make_sets", 1);
      } catch (error) {
        console.error("Error updating make_sets quest:", error);
      }
    }
  }

  const idx = game.activePlayers.indexOf(playerName);
  const nextName = game.activePlayers[(idx + 1) % game.activePlayers.length];
  const extras = takeSet(game.hands[playerName], setName);
  game.hands[playerName] = [];
  game.eliminated = [...game.eliminated, playerName];
  game.activePlayers = game.activePlayers.filter((p) => p !== playerName);
  game.justEliminated = null;
  game.pendingChit = null;
  game.log = [
    `🎉 ${playerName} got 4 "${setName}" and wins!`,
    ...game.log.slice(0, 19),
  ];

  const receiver = game.activePlayers.includes(nextName)
    ? nextName
    : game.activePlayers[0];
  if (receiver && extras.length) {
    game.hands[receiver] = [...(game.hands[receiver] || []), ...extras];
  }

  if (game.activePlayers.length <= 1) {
    game.loser = game.activePlayers[0] || null;
    game.phase = "gameover";
    game.log = [
      game.loser ? `😢 ${game.loser} is last — ${game.loser} LOSES!` : `${playerName} wins!`,
      ...game.log.slice(0, 19),
    ];
    await awardPointsToPlayers(roomCode);
    return true;
  }

  if (game.activePlayers.length === 2) beginFinalDuel(game);
  const nextIdx = Math.max(0, game.activePlayers.indexOf(receiver));
  game.currentIdx = nextIdx;

  if (checkSet(game.hands[receiver] || [])) {
    await finishSet(game, receiver, roomCode);
    return true;
  }

  game.phase = "pass";
  game.log = [
    `Now ${game.activePlayers[game.currentIdx]}'s turn.`,
    ...game.log.slice(0, 19),
  ];
  if (isOnlyBotsRemaining(game)) game.botOnlyMode = true;
  const expected = 4 * game.activePlayers.length;
  if (cardsInPlay(game) !== expected) {
    console.warn(`[Chits] ${roomCode} has ${cardsInPlay(game)} chits, expected ${expected}`);
  }
  return true;
}

async function doReceive(game, roomCode) {
  const cur = game.activePlayers[game.currentIdx];
  if (!game.pendingChit) return;
  const received = game.pendingChit;
  const newHand = [...(game.hands[cur] || []), received];
  game.hands[cur] = newHand;
  game.pendingChit = null;
  game.pendingFrom = null;
  game.pendingTo = null;
  const setName = checkSet(newHand);

  if (setName) {
    await finishSet(game, cur, roomCode);
  } else if (duelIsFinished(game)) {
    await endDuelDraw(game, roomCode);
  } else {
    game.phase = "pass";
    const nextName =
      game.activePlayers[(game.currentIdx + 1) % game.activePlayers.length];
    game.log = [
      `${cur} received "${received}". Must pass one to ${nextName}.`,
      ...game.log.slice(0, 19),
    ];
  }
}

async function doEliminatedPass(game, chitIdx, roomCode) {
  const elim = game.justEliminated;
  const elimIdx = game.activePlayers.indexOf(elim);
  const nextIdx = (elimIdx + 1) % game.activePlayers.length;
  const next = game.activePlayers[nextIdx];

  // Safety check
  if (!game.hands[elim] || chitIdx >= game.hands[elim].length) {
    console.error(
      `doEliminatedPass error: Invalid hand or chitIdx. elim=${elim}, chitIdx=${chitIdx}, hand=`,
      game.hands[elim],
    );
    return;
  }

  const chit = game.hands[elim][chitIdx];
  if (!chit) {
    console.error(
      `doEliminatedPass error: Chit is undefined at index ${chitIdx}`,
    );
    return;
  }

  game.hands[elim] = game.hands[elim].filter((_, i) => i !== chitIdx);
  if (!game.lastPassedBy) game.lastPassedBy = {};
  game.lastPassedBy[elim] = chit;
  recordTurnEvent(game, { type: "pass", from: elim, to: next, chit });
  const leftoverSet = checkSet(game.hands[elim]);
  const extras = leftoverSet ? takeSet(game.hands[elim], leftoverSet) : [...game.hands[elim]];
  game.hands[next] = [...game.hands[next], chit, ...extras];
  game.log = [
    `${elim} passed "${chit}" to ${next} and is eliminated! 🏆`,
    ...game.log.slice(0, 19),
  ];

  const setName = checkSet(game.hands[next]);
  game.eliminated = [...game.eliminated, elim];
  game.hands[elim] = [];
  game.activePlayers = game.activePlayers.filter((p) => p !== elim);
  game.justEliminated = null;

  if (game.activePlayers.length === 2) {
    beginFinalDuel(game);
  }

  if (game.activePlayers.length === 1) {
    game.loser = game.activePlayers[0];
    game.phase = "gameover";
    game.log = [
      `😢 ${game.loser} is last — ${game.loser} LOSES!`,
      ...game.log.slice(0, 19),
    ];
    await awardPointsToPlayers(roomCode);
    return;
  }

  const newNextIdx = game.activePlayers.indexOf(next);
  game.currentIdx = newNextIdx >= 0 ? newNextIdx : 0;

  if (setName) {
    await finishSet(game, next, roomCode);
  } else if (duelIsFinished(game)) {
    await endDuelDraw(game, roomCode);
  } else {
    game.phase = "pass";
    game.log = [
      `Now ${game.activePlayers[game.currentIdx]}'s turn.`,
      ...game.log.slice(0, 19),
    ];
  }

  // ✅ NEW: Check if only bots remain after elimination
  if (isOnlyBotsRemaining(game)) {
    console.log(
      `[Bot-Only] All remaining players are bots in room ${roomCode}. Starting fast simulation...`,
    );
    game.botOnlyMode = true;
    // Don't need to explicitly call simulateBotGame here, runAI will handle it with faster timing
  }
}

// ✅ NEW: Helper function to check if only bots remain
function isOnlyBotsRemaining(game) {
  if (!game || !game.activePlayers || game.activePlayers.length === 0) {
    return false;
  }
  return game.activePlayers.every(
    (playerName) => game.isBot[playerName] === true,
  );
}

async function runAI(roomCode) {
  const room = rooms[roomCode];
  if (room?.game?.mode === "market") {
    await runMarketAI(roomCode);
    return;
  }
  if (!room || !room.game) return;
  const game = room.game;
  if (game.phase === "gameover") {
    broadcastGame(roomCode);
    return;
  }

  const needsAI = () => {
    if (game.phase === "eliminated_pass")
      return game.isBot[game.justEliminated];
    const cur = game.activePlayers[game.currentIdx];
    return game.isBot[cur];
  };

  if (!needsAI()) {
    broadcastGame(roomCode);
    return;
  }

  const passing = game.phase === "pass" || game.phase === "eliminated_pass";
  const thinkMs = 2000 + Math.floor(Math.random() * 1001);
  const aiDelay = game.botOnlyMode ? 150 : passing ? thinkMs : 900;

  setTimeout(async () => {
    const r = rooms[roomCode];
    if (!r || !r.game) return;
    const g = r.game;

    // ✅ NEW: Safety check - if game running too long with bots only
    if (!g.botGameStartTime && g.botOnlyMode) {
      g.botGameStartTime = Date.now();
    }

    if (
      g.botOnlyMode &&
      g.botGameStartTime &&
      Date.now() - g.botGameStartTime > 120000
    ) {
      // 2 minutes timeout for bot-only games
      console.warn(
        `[Bot-Only] Game ${roomCode} timeout after 2min. Force ending...`,
      );
      g.loser = g.activePlayers[0]; // Assign remaining player as loser
      g.phase = "gameover";
      g.log = [`⏱️ Game timeout - ${g.loser} loses!`, ...g.log.slice(0, 19)];
      await awardPointsToPlayers(roomCode);
      broadcastGame(roomCode);
      return;
    }

    const actor = g.phase === "eliminated_pass"
      ? g.justEliminated
      : g.activePlayers[g.currentIdx];
    if (!g.isBot[actor]) {
      broadcastGame(roomCode);
      return;
    }

    if (g.phase === "pass") {
      const cur = g.activePlayers[g.currentIdx];
      doPass(g, aiPickChitToPass(g.hands[cur], g.lastPassedBy?.[cur]));
      if (duelIsFinished(g)) await doReceive(g, roomCode);
    } else if (g.phase === "receive") {
      await doReceive(g, roomCode);
    } else if (g.phase === "eliminated_pass") {
      await doEliminatedPass(
        g,
        aiPickChitToPass(g.hands[g.justEliminated], g.lastPassedBy?.[g.justEliminated]),
        roomCode,
      );
    }

    // ✅ FIXED: Continue AI loop if still needed
    if (g.phase !== "gameover") {
      await runAI(roomCode);
    } else {
      // Game ended, make sure to broadcast final state
      broadcastGame(roomCode);
    }
  }, aiDelay);
}

// ── Socket handlers ───────────────────────────────────────────────────────────

let onlineCount = 0;
let activeGames = 0;

function broadcastOnlineCount() {
  io.emit("online_count", onlineCount);
}

function broadcastActiveGamesCount() {
  io.emit("active_games", activeGames);
}

// Socket.IO connection error handling
io.engine.on("connection_error", (err) => {
  console.error("Socket.IO connection error:", {
    code: err.code,
    message: err.message,
    context: err.context,
  });
});

io.on("connection", (socket) => {
  console.log("✅ New Socket.IO connection:", socket.id);
  onlineCount++;
  broadcastOnlineCount();
  broadcastActiveGamesCount();

  // Register user when they connect (for online status tracking)
  socket.on("register_user", async ({ userId }) => {
    if (userId) {
      socket.data.userId = userId;
      await auth.updateUserSession(userId);
    }
  });

  socket.on("join_queue", async ({ userId, username, avatar, chitDesign }) => {
    // Update session on activity
    if (userId) {
      socket.data.userId = userId;
      await auth.updateUserSession(userId);
    }

    // Check if already in queue
    const existing = matchmakingQueue.find((p) => p.userId === userId);
    if (existing) return;

    // Check points
    const user = await auth.getUserById(userId);
    if (!user || user.points < ENTRY_FEE) {
      socket.emit("queue_error", { error: "Insufficient points" });
      return;
    }

    const skin = await resolvePlayerChitDesign(userId, chitDesign);

    // Add to queue
    matchmakingQueue.push({
      userId,
      username,
      avatar,
      chitDesign: skin,
      socketId: socket.id,
    });

    broadcastQueueUpdate();
    tryMatchPlayers();
  });

  socket.on("leave_queue", () => {
    const index = matchmakingQueue.findIndex((p) => p.socketId === socket.id);
    if (index !== -1) {
      matchmakingQueue.splice(index, 1);
      broadcastQueueUpdate();
    }
  });

  socket.on("create_room", async ({ name, totalSeats, userId, avatar, chitDesign, gameMode, variant }, cb) => {
    // Update session on activity
    if (userId) {
      socket.data.userId = userId;
      await auth.updateUserSession(userId);
    }

    if (userId) {
      const user = await auth.getUserById(userId);
      if (!user || user.points < ENTRY_FEE) {
        return cb({
          ok: false,
          error:
            "Insufficient points. You need at least 20 points to create a room.",
        });
      }
    }
    const seats = Math.max(
      gameConfig.MIN_PLAYERS,
      Math.min(gameConfig.MAX_PLAYERS, Number(totalSeats) || gameConfig.DEFAULT_PLAYERS),
    );
    // Default classic pass-to-next. Client may opt into market explicitly.
    const mode =
      gameMode === "market" ? "market" : gameMode === "classic" ? "classic" : DEFAULT_GAME_MODE;
    const roomVariant =
      variant === "easy" || variant === "pro" || variant === "normal" ? variant : "normal";
    const skin = await resolvePlayerChitDesign(userId, chitDesign);
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
    rooms[code] = {
      code,
      totalSeats: seats,
      host: name,
      started: false,
      players: [{ name, socketId: socket.id, isBot: false, userId, avatar, chitDesign: skin }],
      game: null,
      gameMode: mode,
      variant: roomVariant,
    };
    socket.join(code);
    socket.data.room = code;
    socket.data.name = name;
    cb({ ok: true, code, players: rooms[code].players });
  });

  socket.on("join_room", async ({ name, code, userId, avatar, chitDesign }, cb) => {
    // Update session on activity
    if (userId) {
      socket.data.userId = userId;
      await auth.updateUserSession(userId);
    }

    const room = rooms[code];
    if (!room) return cb({ ok: false, error: "Room not found." });
    if (room.started) return cb({ ok: false, error: "Game already started." });
    if (room.players.length >= room.totalSeats)
      return cb({ ok: false, error: "Room is full." });
    if (room.players.find((p) => p.name === name))
      return cb({ ok: false, error: "Name already taken." });

    if (userId) {
      const user = await auth.getUserById(userId);
      if (!user || user.points < ENTRY_FEE) {
        return cb({
          ok: false,
          error: "Insufficient points. You need at least 20 points to join.",
        });
      }
    }

    const skin = await resolvePlayerChitDesign(userId, chitDesign);
    room.players.push({
      name,
      socketId: socket.id,
      isBot: false,
      userId,
      avatar,
      chitDesign: skin,
    });
    socket.join(code);
    socket.data.room = code;
    socket.data.name = name;
    io.to(code).emit("room_update", {
      players: room.players,
      totalSeats: room.totalSeats,
      host: room.host,
    });
    cb({
      ok: true,
      code,
      players: room.players,
      totalSeats: room.totalSeats,
      host: room.host,
    });
  });

  socket.on("get_room", ({ code, name }, cb) => {
    const room = rooms[code];
    if (!room) return cb({ ok: false });
    cb({
      ok: true,
      players: room.players,
      totalSeats: room.totalSeats,
      host: room.host,
      started: room.started,
    });
  });

  socket.on("rejoin_room", ({ code, name, userId, avatar }, cb) => {
    const room = rooms[code];
    if (!room) return cb?.({ ok: false, error: "Room not found." });

    let pl = room.players.find((p) => p.name === name);
    if (!pl && userId) {
      pl = room.players.find((p) => p.userId === userId);
    }
    if (!pl) return cb?.({ ok: false, error: "Player not found in room." });

    pl.socketId = socket.id;
    if (avatar) pl.avatar = avatar;
    socket.join(code);
    socket.data.room = code;
    socket.data.name = name;

    if (!room.started) {
      io.to(code).emit("room_update", {
        players: room.players,
        totalSeats: room.totalSeats,
        host: room.host,
      });
    } else if (room.game) {
      io.to(socket.id).emit("game_state", publicState(room.game, name));
    }

    cb?.({
      ok: true,
      code,
      players: room.players,
      totalSeats: room.totalSeats,
      host: room.host,
      started: room.started,
    });
  });

  socket.on("start_game", async ({ code }, cb) => {
    const room = rooms[code];
    if (!room) return cb({ ok: false, error: "Room not found." });
    if (room.started && room.game && room.game.phase !== "gameover") {
      return cb({ ok: false, error: "Game already started." });
    }
    if (room.game?.phase === "gameover" && (room.rematchPlayers || []).length < 2) {
      return cb({ ok: false, error: "Need at least 2 players ready." });
    }

    const wanted = new Set(room.rematchPlayers || []);
    if (wanted.size) wanted.add(socket.data.name);
    room.players = room.players.filter((p) => {
      if (p.isBot || p.away) return false;
      if (!p.socketId || !io.sockets.sockets.get(p.socketId)) return false;
      if (wanted.size && !wanted.has(p.name)) return false;
      return true;
    });
    room.rematchPlayers = [];
    if (room.players.length === 0) {
      return cb({ ok: false, error: "No players left." });
    }
    if (!room.players.some((p) => p.name === room.host)) {
      room.host = room.players[0].name;
    }
    if (room.host !== socket.data.name)
      return cb({ ok: false, error: "Only host can start." });

    const seats = Math.max(
      gameConfig.MIN_PLAYERS,
      Math.min(gameConfig.MAX_PLAYERS, Number(room.totalSeats) || gameConfig.DEFAULT_PLAYERS),
    );
    room.totalSeats = seats;

    for (const player of room.players) {
      if (!player.isBot && player.userId) {
        const result = await auth.deductEntryFee(player.userId);
        if (!result.success) {
          return cb({
            ok: false,
            error: `${player.name} has insufficient points (need 20)`,
          });
        }
      }
    }

    const needed = room.totalSeats - room.players.length;
    for (let i = 0; i < needed; i++) {
      room.players.push({
        name: botSeatName(i),
        socketId: null,
        isBot: true,
        avatar: "🤖",
        chitDesign: "classic",
      });
    }

    for (const player of room.players) {
      if (!player.isBot && player.userId) {
        player.chitDesign = await resolvePlayerChitDesign(player.userId, player.chitDesign);
      } else if (player.isBot) {
        player.chitDesign = "classic";
      }
    }

    const playerNames = room.players.map((p) => p.name);
    const isBot = {};
    room.players.forEach((p) => {
      isBot[p.name] = p.isBot;
    });

    const mode = resolveRoomMode(room);
    const variant = resolveVariant(room, room.players);
    room.game = initGame(playerNames, isBot, { mode, variant });
    const avatars = {};
    room.players.forEach((p) => {
      avatars[p.name] = p.avatar || (p.isBot ? "🤖" : p.name?.[0] || "🙂");
    });
    room.game.avatars = avatars;
    attachChitDesigns(room);
    room.started = true;

    if (!room.__activeCounted) {
      room.__activeCounted = true;
      activeGames += 1;
      broadcastActiveGamesCount();
    }

    io.to(code).emit("game_started");
    broadcastGame(code);
    await runAI(code);
    cb({ ok: true });
  });

  const onEmote = ({ code, roomCode, emote, emoji, name, playerName }) => {
    const roomId = code || roomCode;
    const room = rooms[roomId];
    const raw = typeof emote === "string" ? emote : emoji;
    if (!room || typeof raw !== "string") return;
    const text = Array.from(raw).slice(0, 2).join("");
    if (!text) return;
    socket.join(roomId);
    const now = Date.now();
    if (now - (socket.data.emoteAt || 0) < 800) return;
    socket.data.emoteAt = now;
    const who = socket.data.name;
    let player = room.players.find((p) => p.socketId === socket.id);
    if (!player && who) {
      player = room.players.find((p) => p.name === who);
      if (player) player.socketId = socket.id;
    }
    if (!player) return;
    const payload = {
      player: player.name,
      playerName: player.name,
      emote: text,
      emoji: text,
      id: `${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: Date.now(),
    };
    const sent = new Set();
    const deliver = (id) => {
      if (!id || sent.has(id)) return;
      sent.add(id);
      const live = io.sockets.sockets.get(id);
      if (live) live.emit("player_emote", payload);
    };
    room.players.forEach((pl) => deliver(pl.socketId));
    const joined = io.sockets.adapter.rooms.get(roomId);
    if (joined) joined.forEach((id) => deliver(id));
    deliver(socket.id);
  };
  socket.on("emote", onEmote);
  socket.on("send-emoji", onEmote);
  socket.on("send-emoji-game", onEmote);
  socket.on("send-emoji-lobby", onEmote);

  socket.on("choose_rematch", ({ code }) => {
    const room = rooms[code];
    if (!room || socket.data.name == null) return;
    if (!room.rematchPlayers) room.rematchPlayers = [];
    if (!room.rematchPlayers.includes(socket.data.name)) {
      room.rematchPlayers.push(socket.data.name);
    }
    const payload = {
      players: room.rematchPlayers,
      host: room.host,
      totalSeats: room.totalSeats,
      code,
    };
    room.players.forEach((pl) => {
      if (pl.socketId) io.to(pl.socketId).emit("rematch_update", payload);
    });
    io.to(code).emit("rematch_update", payload);
  });

  socket.on("rejoin_seat", ({ code, name, userId }, cb) => {
    const room = rooms[code];
    if (!room || !room.game || room.game.phase === "gameover") {
      return cb?.({ ok: false, error: "That game is already over." });
    }
    const uid = userId == null ? "" : String(userId);
    const pl = room.players.find(
      (p) =>
        (uid && p.userId != null && String(p.userId) === uid) ||
        p.name === name ||
        p.name === socket.data.name,
    );
    if (!pl) return cb?.({ ok: false, error: "Seat not found." });
    pl.socketId = socket.id;
    pl.away = false;
    pl.isBot = false;
    room.game.isBot[pl.name] = false;
    room.game.awayPlayers = (room.game.awayPlayers || []).filter((n) => n !== pl.name);
    room.game.log = [`${pl.name} rejoined.`, ...room.game.log.slice(0, 19)];
    socket.join(code);
    socket.data.room = code;
    socket.data.name = pl.name;
    if (userId) socket.data.userId = userId;
    const back = { name: pl.name, code };
    room.players.forEach((p) => {
      if (p.socketId) io.to(p.socketId).emit("player_back", back);
    });
    broadcastGame(code);
    cb?.({ ok: true, code, name: pl.name, host: room.host, totalSeats: room.totalSeats });
  });
  socket.on("rejoin-game", (data, cb) => {
    socket.listeners("rejoin_seat").forEach((fn) => fn(data, cb));
  });

  socket.on("back_to_lobby", ({ code }) => {
    const room = rooms[code];
    if (!room || room.host !== socket.data.name) return;
    const humans = room.players.filter(
      (p) => !p.isBot && p.socketId && io.sockets.sockets.get(p.socketId),
    );
    if (!humans.length) return;
    room.players = humans;
    if (!humans.some((p) => p.name === room.host)) room.host = humans[0].name;
    room.game = null;
    room.started = false;
    io.to(code).emit("room_update", {
      code,
      players: room.players,
      totalSeats: room.totalSeats,
      host: room.host,
    });
    io.to(code).emit("returned_to_lobby");
  });

  socket.on("leave_table", () => {
    const code = socket.data.room;
    const room = code && rooms[code];
    if (!room) return;
    const name = socket.data.name;
    room.players = room.players.filter(
      (p) => p.socketId !== socket.id && p.name !== name,
    );
    if (room.rematchPlayers) {
      room.rematchPlayers = room.rematchPlayers.filter((n) => n !== name);
    }
    socket.leave(code);
    delete socket.data.room;
    const humans = room.players.filter((p) => !p.isBot && !p.away);
    if (!humans.length) {
      delete rooms[code];
      return;
    }
    if (!humans.some((p) => p.name === room.host)) room.host = humans[0].name;
    const payload = {
      players: room.rematchPlayers || [],
      host: room.host,
      totalSeats: room.totalSeats,
      code,
    };
    humans.forEach((pl) => {
      if (pl.socketId) io.to(pl.socketId).emit("rematch_update", payload);
    });
    emitTableReady(code);
  });

  socket.on("start_queue_now", () => {
    const index = matchmakingQueue.findIndex((p) => p.socketId === socket.id);
    if (index === -1) return;
    const players = matchmakingQueue.splice(0, matchmakingQueue.length);
    broadcastQueueUpdate();
    beginQuickRoom(players);
  });

  socket.on("action_submit", ({ code, chitIdx }) => {
    const room = rooms[code];
    if (!room?.game || room.game.mode !== "market") return;
    const result = marketEngine.submitChit(room.game, socket.data.name, chitIdx);
    if (!result.ok) return;
    broadcastGame(code);
    runAI(code);
  });

  socket.on("action_pick", ({ code, marketIdx }) => {
    const room = rooms[code];
    if (!room?.game || room.game.mode !== "market") return;
    const result = marketEngine.pickChit(room.game, socket.data.name, marketIdx);
    if (!result.ok) return;
    if (room.game.phase === "gameover") {
      awardPointsToPlayers(code).then(() => broadcastGame(code));
      return;
    }
    broadcastGame(code);
    runAI(code);
  });

  socket.on("action_pass", ({ code, chitIdx }) => {
    const room = rooms[code];
    if (!room || !room.game || room.game.mode === "market") return;
    const game = room.game;
    const name = socket.data.name;

    // Validate chitIdx
    if (chitIdx === null || chitIdx === undefined || chitIdx < 0) {
      console.log(`Invalid chitIdx: ${chitIdx} from ${name}`);
      return;
    }

    if (game.phase === "pass") {
      const cur = game.activePlayers[game.currentIdx];
      if (cur !== name) return;

      // Validate chitIdx is within hand bounds
      if (chitIdx >= game.hands[cur].length) {
        console.log(
          `chitIdx ${chitIdx} out of bounds for ${cur} (hand size: ${game.hands[cur].length})`,
        );
        return;
      }

      if (!doPass(game, chitIdx)) return;
      if (duelIsFinished(game)) {
        (async () => {
          await doReceive(game, code);
          broadcastGame(code);
          await runAI(code);
        })();
        return;
      }
    } else if (game.phase === "eliminated_pass") {
      if (game.justEliminated !== name) return;

      // Validate chitIdx is within hand bounds
      if (chitIdx >= game.hands[name].length) {
        console.log(
          `chitIdx ${chitIdx} out of bounds for ${name} (hand size: ${game.hands[name].length})`,
        );
        return;
      }

      (async () => {
        await doEliminatedPass(game, chitIdx, code);
        broadcastGame(code);
        await runAI(code);
      })();
      return;
    } else return;

    broadcastGame(code);
    runAI(code);
  });

  socket.on("action_hold", async ({ code, chitIdx }) => {
    const room = rooms[code];
    if (!room || !room.game || room.game.mode === "market") return;
    const game = room.game;
    const name = socket.data.name;
    if (game.phase !== "pass") return;
    const cur = game.activePlayers[game.currentIdx];
    if (cur !== name) return;
    if (chitIdx === null || chitIdx === undefined || chitIdx < 0) return;
    if (chitIdx >= (game.hands[cur] || []).length) return;

    const result = doHold(game, chitIdx);
    if (!result || !result.ok) return;

    if (result.needSetCheck) {
      await finishSet(game, result.needSetCheck, code);
    }
    broadcastGame(code);
    runAI(code);
  });

  socket.on("action_receive", async ({ code }) => {
    const room = rooms[code];
    if (!room || !room.game || room.game.mode === "market") return;
    const game = room.game;
    const name = socket.data.name;
    if (game.phase !== "receive") return;
    const cur = game.activePlayers[game.currentIdx];
    if (cur !== name) return;
    await doReceive(game, code);
    broadcastGame(code);
    runAI(code);
  });

  socket.on("leave_room", () => {
    const code = socket.data.room;
    if (!code || !rooms[code]) return;
    const room = rooms[code];
    if (room.started) return;

    const name = socket.data.name;
    room.players = room.players.filter(
      (p) => p.socketId !== socket.id && p.name !== name,
    );
    socket.leave(code);
    delete socket.data.room;

    if (room.players.length === 0) {
      delete rooms[code];
      return;
    }
    if (!room.players.some((p) => p.name === room.host)) {
      room.host = room.players[0].name;
    }
    io.to(code).emit("room_update", {
      players: room.players,
      totalSeats: room.totalSeats,
      host: room.host,
    });
  });

  socket.on("player_exit", ({ code }) => {
    const room = rooms[code];
    if (!room || !room.game || room.game.phase === "gameover") return;
    convertPlayerToBot(room, socket.data.name);
  });

  socket.on("become_bot", ({ code, name }) => {
    const room = rooms[code];
    if (!room || !room.game || room.game.phase === "gameover") return;
    convertPlayerToBot(room, name || socket.data.name);
  });

  socket.on("disconnect", async () => {
    onlineCount--;
    broadcastOnlineCount();

    // Remove from queue
    const queueIndex = matchmakingQueue.findIndex(
      (p) => p.socketId === socket.id,
    );
    if (queueIndex !== -1) {
      matchmakingQueue.splice(queueIndex, 1);
      broadcastQueueUpdate();
    }

    const code = socket.data.room;
    if (!code || !rooms[code]) return;
    const room = rooms[code];
    const pl = room.players.find((p) => p.socketId === socket.id);

    if (pl && room.started && room.game && room.game.phase !== "gameover" && !pl.isBot) {
      convertPlayerToBot(room, pl.name);
    }

    if (pl) pl.socketId = null;
    if (room.game && room.game.phase === "gameover") {
      emitTableReady(code);
    }
    if (!room.started) {
      io.to(code).emit("room_update", {
        players: room.players,
        totalSeats: room.totalSeats,
        host: room.host,
      });
    }
  });
});

// ═══════════════════════════════════════════════════════════════
// SHOP SYSTEM API ROUTES
// ═══════════════════════════════════════════════════════════════

// Get all shop items
app.get("/api/shop/items", async (req, res) => {
  try {
    const items = await auth.getAllShopItems();
    res.json({ success: true, items });
  } catch (error) {
    console.error("Error fetching shop items:", error);
    res.json({ success: false, error: "Failed to fetch shop items" });
  }
});

// Get user's owned items
app.get("/api/user/items", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const items = await auth.getUserItems(decoded.id);
    res.json({ success: true, items });
  } catch (error) {
    console.error("Error fetching user items:", error);
    res.json({ success: false, error: "Failed to fetch user items" });
  }
});

// Buy an item from the shop
app.post("/api/shop/buy", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { itemId } = req.body;

  if (!itemId) {
    return res.json({ success: false, error: "Item ID is required" });
  }

  try {
    const result = await auth.buyShopItem(decoded.id, itemId);
    res.json(result);
  } catch (error) {
    console.error("Error buying item:", error);
    res.json({ success: false, error: error.message });
  }
});

// Equip an owned item
app.post("/api/user/equip", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  const { itemId } = req.body;

  if (!itemId) {
    return res.json({ success: false, error: "Item ID is required" });
  }

  try {
    const result = await auth.equipItem(decoded.id, itemId);
    res.json(result);
  } catch (error) {
    console.error("Error equipping item:", error);
    res.json({ success: false, error: error.message });
  }
});

// Get user's active cosmetics
app.get("/api/user/active-cosmetics", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const cosmetics = await auth.getActiveCosmetics(decoded.id);
    res.json({ success: true, cosmetics });
  } catch (error) {
    console.error("Error fetching active cosmetics:", error);
    res.json({ success: false, error: "Failed to fetch active cosmetics" });
  }
});

// Get user's gem balance
app.get("/api/user/gems", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.json({ success: false, error: "No token" });

  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: "Invalid token" });

  try {
    const gems = await auth.getUserGems(decoded.id);
    res.json({ success: true, gems });
  } catch (error) {
    console.error("Error fetching gems:", error);
    res.json({ success: false, error: "Failed to fetch gems" });
  }
});

// ═══════════════════════════════════════════════════════════════
// DAILY LOGIN STREAK ROUTES
// ═══════════════════════════════════════════════════════════════

// Update login streak (call on login)
app.post("/api/streak/update", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.json({ success: false, error: "No token provided" });
    }

    const decoded = auth.verifyToken(token);
    if (!decoded) {
      return res.json({ success: false, error: "Invalid token" });
    }

    const streakInfo = await auth.updateLoginStreak(decoded.id);
    res.json({ success: true, ...streakInfo });
  } catch (error) {
    console.error("Error updating streak:", error);
    res.json({ success: false, error: "Failed to update streak" });
  }
});

// Get user's current streak
app.get("/api/streak", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.json({ success: false, error: "No token provided" });
    }

    const decoded = auth.verifyToken(token);
    if (!decoded) {
      return res.json({ success: false, error: "Invalid token" });
    }

    const streak = await auth.getUserStreak(decoded.id);
    res.json({ success: true, ...streak });
  } catch (error) {
    console.error("Error getting streak:", error);
    res.json({ success: false, error: "Failed to get streak" });
  }
});

// ═══════════════════════════════════════════════════════════════
// NOTIFICATIONS ROUTES
// ═══════════════════════════════════════════════════════════════

// Get user notifications (top 5 by default)
app.get("/api/notifications", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.json({ success: false, error: "No token provided" });
    }

    const decoded = auth.verifyToken(token);
    if (!decoded) {
      return res.json({ success: false, error: "Invalid token" });
    }

    const limit = parseInt(req.query.limit) || 5;
    const notifications = await auth.getUserNotifications(decoded.id, limit);
    res.json({ success: true, notifications });
  } catch (error) {
    console.error("Error getting notifications:", error);
    res.json({ success: false, error: "Failed to get notifications" });
  }
});

// Get unread notification count
app.get("/api/notifications/unread-count", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.json({ success: false, error: "No token provided" });
    }

    const decoded = auth.verifyToken(token);
    if (!decoded) {
      return res.json({ success: false, error: "Invalid token" });
    }

    const count = await auth.getUnreadNotificationCount(decoded.id);
    res.json({ success: true, count });
  } catch (error) {
    console.error("Error getting unread count:", error);
    res.json({ success: false, error: "Failed to get unread count" });
  }
});

// Mark notification as read
app.post("/api/notifications/:id/read", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.json({ success: false, error: "No token provided" });
    }

    const decoded = auth.verifyToken(token);
    if (!decoded) {
      return res.json({ success: false, error: "Invalid token" });
    }

    const notificationId = parseInt(req.params.id);
    const notification = await auth.markNotificationAsRead(
      notificationId,
      decoded.id,
    );
    res.json({ success: true, notification });
  } catch (error) {
    console.error("Error marking notification as read:", error);
    res.json({ success: false, error: "Failed to mark as read" });
  }
});

// Delete notification
app.delete("/api/notifications/:id", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.json({ success: false, error: "No token provided" });
    }

    const decoded = auth.verifyToken(token);
    if (!decoded) {
      return res.json({ success: false, error: "Invalid token" });
    }

    const notificationId = parseInt(req.params.id);
    await auth.deleteNotification(notificationId, decoded.id);
    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting notification:", error);
    res.json({ success: false, error: "Failed to delete notification" });
  }
});

// Mark all notifications as read
app.post("/api/notifications/read-all", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.json({ success: false, error: "No token provided" });
    }

    const decoded = auth.verifyToken(token);
    if (!decoded) {
      return res.json({ success: false, error: "Invalid token" });
    }

    await auth.markAllNotificationsAsRead(decoded.id);
    res.json({ success: true });
  } catch (error) {
    console.error("Error marking all as read:", error);
    res.json({ success: false, error: "Failed to mark all as read" });
  }
});

// ═══════════════════════════════════════════════════════════════
// ACHIEVEMENTS ROUTES
// ═══════════════════════════════════════════════════════════════

// Get user achievements with progress
app.get("/api/achievements", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.json({ success: false, error: "No token provided" });
    }

    const decoded = auth.verifyToken(token);
    if (!decoded) {
      return res.json({ success: false, error: "Invalid token" });
    }

    const achievements = await auth.getUserAchievements(decoded.id);
    res.json({ success: true, achievements });
  } catch (error) {
    console.error("Error getting achievements:", error);
    res.json({ success: false, error: "Failed to get achievements" });
  }
});

// Update achievement progress (internal use, can be called from game end)
app.post("/api/achievements/progress", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.json({ success: false, error: "No token provided" });
    }

    const decoded = auth.verifyToken(token);
    if (!decoded) {
      return res.json({ success: false, error: "Invalid token" });
    }

    const { requirementType, increment } = req.body;
    const unlocked = await auth.updateAchievementProgress(
      decoded.id,
      requirementType,
      increment || 1,
    );
    res.json({ success: true, unlocked });
  } catch (error) {
    console.error("Error updating achievement progress:", error);
    res.json({ success: false, error: "Failed to update progress" });
  }
});

const PORT = process.env.PORT || 3002;
server.listen(PORT, async () => {
  console.log(`✅ Server running on port ${PORT}`);
  console.log(`✅ Socket.IO configured with transports:`, io.engine.opts.transports);
  console.log(`✅ CORS origins:`, io.engine.opts.cors.origin);
  try {
    await auth.syncChitDesignCatalog();
  } catch (error) {
    console.error("Chit design sync error:", error.message);
  }
});