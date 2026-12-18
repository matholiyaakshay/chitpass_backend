// Tunable numbers for Market Mind. Balance without hunting through game logic.

const CHIT_TYPES = ["Heart", "Spade", "Club", "Diamond", "Star", "Crown"];

const gameConfig = {
  // classic = pass-to-next (default). market = Market Mind (opt-in via GAME_MODE=market).
  DEFAULT_GAME_MODE: process.env.GAME_MODE === "market" ? "market" : "classic",

  MIN_PLAYERS: 3,
  MAX_PLAYERS: 8,
  DEFAULT_PLAYERS: 4,
  QUICK_MATCH_PLAYERS: 4,

  // Accounts with fewer than this many games play Easy in Quick Match.
  EASY_GAMES_THRESHOLD: 3,

  HAND_SIZE: 4,
  COPIES_PER_TYPE: 4,
  // types = playerCount + 1
  typeCountFor(playerCount) {
    return Math.max(this.MIN_PLAYERS, Math.min(this.MAX_PLAYERS, playerCount)) + 1;
  },
  typesFor(playerCount) {
    return CHIT_TYPES.slice(0, this.typeCountFor(playerCount));
  },

  MAX_ROUNDS: 20,
  ACTION_TOKENS: 3, // unused in Milestone 1

  TIMERS_MS: {
    SECRET_SELECT: 20000,
    MARKET_REVEAL: 2500,
    DRAFT_TURN: 15000,
    PRE_DRAFT_ACTION: 10000, // later
    VETO_WINDOW: 3000, // later
  },

  // Easy / Normal / Pro — Milestone 1 only uses timers; tokens/events later.
  MODES: {
    easy: {
      tokens: false,
      events: false,
      mystery: false,
      closeHint: true,
      timers: { SECRET_SELECT: 25000, DRAFT_TURN: 20000 },
    },
    normal: {
      tokens: true,
      events: true,
      mystery: true,
      closeHint: false,
      timers: {},
    },
    pro: {
      tokens: true,
      events: true,
      mystery: true,
      closeHint: false,
      timers: { SECRET_SELECT: 15000, DRAFT_TURN: 10000 },
    },
  },
};

module.exports = { gameConfig, CHIT_TYPES };
