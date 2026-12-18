// Pure Market Mind engine (Milestone 1).
// No sockets, DB, or timers that fire themselves — the host arms clocks from turnEndsAt.
// Phases: submit → reveal → pick → (next round submit) | gameover

const { gameConfig } = require("./gameConfig");

function mulberry32(seed) {
  let t = seed >>> 0;
  return function rand() {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rand) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function countsOf(hand, types) {
  const counts = {};
  (types || []).forEach((t) => {
    counts[t] = 0;
  });
  (hand || []).forEach((t) => {
    if (counts[t] != null) counts[t] += 1;
    else counts[t] = 1;
  });
  return counts;
}

function bestMatchCount(hand, types) {
  const counts = countsOf(hand, types);
  return Math.max(0, ...Object.values(counts));
}

function fourMatch(hand, types) {
  const counts = countsOf(hand, types);
  return (types || []).find((t) => counts[t] >= 4) || null;
}

function hasThreeMatch(hand, types) {
  const counts = countsOf(hand, types);
  return (types || []).some((t) => counts[t] >= 3);
}

function clockwiseFrom(names, firstName) {
  const start = Math.max(0, names.indexOf(firstName));
  const order = [];
  for (let i = 0; i < names.length; i++) {
    order.push(names[(start + i) % names.length]);
  }
  return order;
}

function bumpTurn(game, ms) {
  game.turnId = (game.turnId || 0) + 1;
  game.turnEndsAt = Date.now() + ms;
}

function timerMs(game, key) {
  const modeTimers = gameConfig.MODES[game.variant]?.timers || {};
  return modeTimers[key] || gameConfig.TIMERS_MS[key];
}

function noteThree(game, name) {
  if (game.firstThree?.[name]) return;
  if (hasThreeMatch(game.hands[name], game.types)) {
    game.firstThree = game.firstThree || {};
    game.firstThree[name] = game.round;
  }
}

function dealFair(playerNames, types, rand) {
  const deck = [];
  types.forEach((t) => {
    for (let i = 0; i < gameConfig.COPIES_PER_TYPE; i++) deck.push(t);
  });

  let hands = {};
  let drawPile = [];
  let attempts = 0;
  while (attempts < 500) {
    attempts += 1;
    const shuffled = shuffle(deck, rand);
    hands = {};
    playerNames.forEach((name, i) => {
      hands[name] = shuffled.slice(i * gameConfig.HAND_SIZE, i * gameConfig.HAND_SIZE + gameConfig.HAND_SIZE);
    });
    const used = playerNames.length * gameConfig.HAND_SIZE;
    drawPile = shuffled.slice(used);
    const bad = playerNames.some(
      (name) => fourMatch(hands[name], types) || hasThreeMatch(hands[name], types),
    );
    if (!bad) return { hands, drawPile };
  }
  // Fallback: allow 3-of-a-kind only if fairness loop fails (should be rare).
  const shuffled = shuffle(deck, rand);
  hands = {};
  playerNames.forEach((name, i) => {
    hands[name] = shuffled.slice(i * gameConfig.HAND_SIZE, i * gameConfig.HAND_SIZE + gameConfig.HAND_SIZE);
  });
  return { hands, drawPile: shuffled.slice(playerNames.length * gameConfig.HAND_SIZE) };
}

function initGame(playerNames, isBot, options = {}) {
  const count = playerNames.length;
  if (count < gameConfig.MIN_PLAYERS || count > gameConfig.MAX_PLAYERS) {
    throw new Error(`Market Mind needs ${gameConfig.MIN_PLAYERS}–${gameConfig.MAX_PLAYERS} players.`);
  }
  const seed = options.seed != null ? Number(options.seed) >>> 0 : (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  const rand = mulberry32(seed);
  const types = gameConfig.typesFor(count);
  const { hands, drawPile } = dealFair(playerNames, types, rand);
  const firstPicker = playerNames[0];

  const game = {
    mode: "market",
    variant: options.variant === "easy" || options.variant === "pro" ? options.variant : "normal",
    seed,
    types,
    playerNames: [...playerNames],
    isBot: { ...isBot },
    hands,
    drawPile,
    activePlayers: [...playerNames],
    currentIdx: 0,
    phase: "submit",
    round: 1,
    turnCount: 1,
    firstPicker,
    pickOrder: [],
    submissions: {},
    submitted: {},
    market: [],
    marketHistory: [],
    warnings: [],
    firstThree: {},
    tokensLeft: Object.fromEntries(playerNames.map((n) => [n, gameConfig.ACTION_TOKENS])),
    tokensUsed: Object.fromEntries(playerNames.map((n) => [n, 0])),
    turnId: 0,
    turnEndsAt: 0,
    eliminated: [],
    justEliminated: null,
    loser: null,
    winner: null,
    pointsEarned: {},
    log: [`Market Mind. Round 1 — ${firstPicker} drafts first.`],
    awayPlayers: [],
    ranking: [],
  };
  bumpTurn(game, timerMs(game, "SECRET_SELECT"));
  game.warnings = warningsFor(game);
  playerNames.forEach((n) => noteThree(game, n));
  return game;
}

function warningsFor(game) {
  if (game.variant === "normal" || game.variant === "pro") {
    // close hint OFF in Normal/Pro
    return [];
  }
  return game.playerNames
    .map((name) => {
      const counts = countsOf(game.hands[name], game.types);
      const suit = game.types.find((t) => counts[t] === 3);
      return suit ? { name, suit, count: 3 } : null;
    })
    .filter(Boolean);
}

function leastUsefulIndex(hand, types, rand) {
  const counts = countsOf(hand, types);
  let best = 0;
  for (let i = 1; i < hand.length; i++) {
    const a = counts[hand[i]] || 0;
    const b = counts[hand[best]] || 0;
    if (a < b || (a === b && rand() < 0.5)) best = i;
  }
  return best;
}

function bestDraftIndex(game, name, rand) {
  const open = game.market
    .map((slot, index) => ({ slot, index }))
    .filter((item) => !item.slot.takenBy && !item.slot.locked);
  if (!open.length) return -1;
  const mine = countsOf(game.hands[name], game.types);
  let choice = open[0];
  let score = -1;
  open.forEach((item) => {
    const next = (mine[item.slot.suit] || 0) + 1;
    if (next > score || (next === score && rand() < 0.5)) {
      score = next;
      choice = item;
    }
  });
  return choice.index;
}

function submitChit(game, name, chitIdx) {
  if (!game || game.phase !== "submit") return { ok: false, error: "Not the submit step." };
  if (!game.playerNames.includes(name)) return { ok: false, error: "Not at this table." };
  if (game.submitted[name]) return { ok: false, error: "Already submitted." };
  const hand = game.hands[name] || [];
  const idx = Number(chitIdx);
  if (!Number.isInteger(idx) || idx < 0 || idx >= hand.length) {
    return { ok: false, error: "That chit is not in your hand." };
  }
  const suit = hand[idx];
  if (!game.types.includes(suit)) return { ok: false, error: "Invalid chit." };

  game.hands[name] = hand.filter((_, i) => i !== idx);
  game.submissions[name] = suit;
  game.submitted[name] = true;
  game.market.push({
    id: `r${game.round}-${name}`,
    suit,
    from: name,
    takenBy: null,
    locked: false,
    mystery: false,
  });
  game.log = [`${name} locked a chit into the market.`, ...game.log.slice(0, 19)];

  const allIn = game.playerNames.every((p) => game.submitted[p]);
  if (allIn) {
    game.market = game.playerNames
      .map((p) => game.market.find((s) => s.from === p))
      .filter(Boolean);
    game.phase = "reveal";
    game.warnings = warningsFor(game);
    bumpTurn(game, timerMs(game, "MARKET_REVEAL"));
    game.log = ["Market revealed.", ...game.log.slice(0, 19)];
  } else {
    game.warnings = warningsFor(game);
  }
  return { ok: true, revealed: allIn };
}

function autoSubmitRemaining(game, rand = Math.random) {
  const r = typeof rand === "function" ? rand : () => Math.random();
  game.playerNames.forEach((name) => {
    if (!game.submitted[name]) {
      const idx = leastUsefulIndex(game.hands[name] || [], game.types, r);
      submitChit(game, name, idx);
      game.log = [`${name} was slow — auto-submitted.`, ...game.log.slice(0, 19)];
    }
  });
}

function beginPicks(game) {
  if (!game || game.phase !== "reveal") return false;
  game.pickOrder = clockwiseFrom(game.playerNames, game.firstPicker);
  game.currentIdx = 0;
  game.phase = "pick";
  bumpTurn(game, timerMs(game, "DRAFT_TURN"));
  game.log = [`${game.pickOrder[0]} drafts first.`, ...game.log.slice(0, 19)];
  return true;
}

function recordHistory(game) {
  const entry = {
    round: game.round,
    cards: game.market.map((s) => ({
      suit: s.suit,
      from: s.from,
      takenBy: s.takenBy,
      mystery: !!s.mystery,
    })),
  };
  game.marketHistory = [entry, ...(game.marketHistory || [])].slice(0, 5);
}

function rankPlayers(game, winner) {
  const others = game.playerNames
    .filter((n) => n !== winner)
    .sort((a, b) => {
      const ba = bestMatchCount(game.hands[b], game.types);
      const aa = bestMatchCount(game.hands[a], game.types);
      if (ba !== aa) return ba - aa;
      const ta = game.tokensUsed?.[a] || 0;
      const tb = game.tokensUsed?.[b] || 0;
      if (ta !== tb) return ta - tb;
      const fa = game.firstThree?.[a] ?? 999;
      const fb = game.firstThree?.[b] ?? 999;
      if (fa !== fb) return fa - fb;
      return game.playerNames.indexOf(a) - game.playerNames.indexOf(b);
    });
  game.winner = winner;
  game.ranking = [winner, ...others];
  game.eliminated = [winner, ...others.slice(0, -1)];
  game.loser = others[others.length - 1] || null;
  game.phase = "gameover";
  game.justEliminated = winner;
}

function rankAllBySets(game) {
  const ordered = [...game.playerNames].sort((a, b) => {
    const ba = bestMatchCount(game.hands[b], game.types);
    const aa = bestMatchCount(game.hands[a], game.types);
    if (ba !== aa) return ba - aa;
    const ta = game.tokensUsed?.[a] || 0;
    const tb = game.tokensUsed?.[b] || 0;
    if (ta !== tb) return ta - tb;
    const fa = game.firstThree?.[a] ?? 999;
    const fb = game.firstThree?.[b] ?? 999;
    if (fa !== fb) return fa - fb;
    return game.playerNames.indexOf(a) - game.playerNames.indexOf(b);
  });
  const top = bestMatchCount(game.hands[ordered[0]], game.types);
  const tied = ordered.filter((n) => bestMatchCount(game.hands[n], game.types) === top
    && (game.tokensUsed?.[n] || 0) === (game.tokensUsed?.[ordered[0]] || 0)
    && (game.firstThree?.[n] ?? 999) === (game.firstThree?.[ordered[0]] ?? 999));
  if (tied.length > 1 && top < 4) {
    game.tie = true;
    game.tiedPlayers = tied;
    game.winner = null;
    game.ranking = ordered;
    game.eliminated = ordered.slice(0, -1);
    game.loser = ordered[ordered.length - 1];
    game.phase = "gameover";
    game.log = [`Round cap — shared result among ${tied.join(", ")}.`, ...game.log.slice(0, 19)];
    return;
  }
  rankPlayers(game, ordered[0]);
  game.log = [`Round cap — ${ordered[0]} wins on largest set.`, ...game.log.slice(0, 19)];
}

function returnLeftovers(game, rand) {
  const left = game.market.filter((s) => !s.takenBy).map((s) => s.suit);
  if (!left.length) return;
  game.drawPile = shuffle([...(game.drawPile || []), ...left], rand || Math.random);
}

function startNextRound(game, rand = Math.random) {
  const r = typeof rand === "function" ? rand : () => Math.random();
  returnLeftovers(game, r);
  game.firstPicker = clockwiseFrom(game.playerNames, game.firstPicker)[1];
  game.round += 1;
  game.turnCount = game.round;

  if (game.round > gameConfig.MAX_ROUNDS) {
    rankAllBySets(game);
    return;
  }

  game.phase = "submit";
  game.submissions = {};
  game.submitted = {};
  game.market = [];
  game.pickOrder = [];
  game.currentIdx = 0;
  game.warnings = warningsFor(game);
  bumpTurn(game, timerMs(game, "SECRET_SELECT"));
  game.log = [
    `Round ${game.round}. ${game.firstPicker} drafts first.`,
    ...game.log.slice(0, 19),
  ];
}

function winCheck(game) {
  const winners = game.playerNames.filter((n) => fourMatch(game.hands[n], game.types));
  if (!winners.length) return false;
  // Earlier in this round's draft order wins if multiple.
  const order = game.pickOrder?.length ? game.pickOrder : game.playerNames;
  winners.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const winner = winners[0];
  const suit = fourMatch(game.hands[winner], game.types);
  rankPlayers(game, winner);
  game.log = [`${winner} collected 4 ${suit} and wins.`, ...game.log.slice(0, 19)];
  return true;
}

function pickChit(game, name, marketIdx) {
  if (!game || game.phase !== "pick") return { ok: false, error: "Not the draft step." };
  const turn = game.pickOrder[game.currentIdx];
  if (turn !== name) return { ok: false, error: "Not your draft." };
  const idx = Number(marketIdx);
  if (!Number.isInteger(idx) || idx < 0 || idx >= game.market.length) {
    return { ok: false, error: "That market chit is not available." };
  }
  const slot = game.market[idx];
  if (!slot || slot.takenBy || slot.locked) return { ok: false, error: "That chit is already taken." };

  slot.takenBy = name;
  game.hands[name] = [...(game.hands[name] || []), slot.suit];
  noteThree(game, name);
  game.warnings = warningsFor(game);
  game.log = [`${name} drafted ${slot.suit}.`, ...game.log.slice(0, 19)];

  const done = game.market.every((s) => s.takenBy || s.locked);
  // Still more players to draft from open slots?
  const openLeft = game.market.some((s) => !s.takenBy && !s.locked);
  const morePickers = game.currentIdx + 1 < game.pickOrder.length;

  if (!openLeft || !morePickers || done) {
    recordHistory(game);
    if (winCheck(game)) return { ok: true, won: true };
    startNextRound(game);
    return { ok: true, won: false, nextRound: true };
  }

  game.currentIdx += 1;
  bumpTurn(game, timerMs(game, "DRAFT_TURN"));
  return { ok: true, won: false };
}

function autoPick(game, name, rand = Math.random) {
  const r = typeof rand === "function" ? rand : () => Math.random();
  const idx = bestDraftIndex(game, name, r);
  if (idx < 0) return { ok: false, error: "Nothing to draft." };
  return pickChit(game, name, idx);
}

function publicMarket(game, viewerName) {
  const reveal = game.phase !== "submit";
  const slots = [...(game.market || [])].sort(
    (a, b) => game.playerNames.indexOf(a.from) - game.playerNames.indexOf(b.from),
  );
  return slots.map((slot) => ({
    id: slot.id,
    from: slot.from,
    takenBy: slot.takenBy || null,
    locked: !!slot.locked,
    mystery: !!slot.mystery,
    suit:
      reveal || slot.from === viewerName
        ? slot.suit
        : null,
  }));
}

function publicState(game, viewerName) {
  const pub = {
    mode: game.mode,
    variant: game.variant,
    phase: game.phase,
    round: game.round,
    turnCount: game.turnCount,
    playerNames: game.playerNames,
    activePlayers: game.activePlayers,
    isBot: game.isBot,
    currentIdx: game.currentIdx,
    firstPicker: game.firstPicker,
    pickOrder: game.pickOrder,
    submitted: { ...(game.submitted || {}) },
    market: publicMarket(game, viewerName),
    marketHistory: game.marketHistory || [],
    warnings: game.warnings || [],
    tokensLeft: game.tokensLeft,
    turnEndsAt: game.turnEndsAt,
    turnId: game.turnId,
    types: game.types,
    winner: game.winner,
    loser: game.loser,
    eliminated: game.eliminated,
    ranking: game.ranking,
    pointsEarned: game.pointsEarned || {},
    log: game.log,
    awayPlayers: game.awayPlayers || [],
    avatars: game.avatars,
    chitDesigns: game.chitDesigns,
    tie: !!game.tie,
    tiedPlayers: game.tiedPlayers || [],
    hands: {},
    held: null,
    currentPlayer: game.phase === "pick" ? game.pickOrder?.[game.currentIdx] || null : null,
  };
  game.playerNames.forEach((p) => {
    if (p === viewerName) {
      pub.hands[p] = [...(game.hands[p] || [])];
      if ((game.phase === "submit" || game.phase === "reveal") && game.submissions?.[p]) {
        pub.held = game.submissions[p];
      }
    } else {
      pub.hands[p] = (game.hands[p] || []).map(() => "?");
    }
  });
  return pub;
}

module.exports = {
  initGame,
  submitChit,
  autoSubmitRemaining,
  beginPicks,
  pickChit,
  autoPick,
  publicMarket,
  publicState,
  warningsFor,
  fourMatch,
  bestMatchCount,
  leastUsefulIndex,
  bestDraftIndex,
  clockwiseFrom,
  mulberry32,
  gameConfig,
};
