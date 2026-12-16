// Market game for 3 to 8 players.
// One symbol per player, 4 chits of each symbol, 4 chits dealt to each player.
// Submit one chit, reveal the market, pick clockwise. First set of 4 identical chits wins.

const SUITS = ["Heart", "Spade", "Club", "Diamond", "Star", "Crown", "Moon", "Sun"];

function symbolsFor(playerCount) {
  const count = Math.max(3, Math.min(8, Number(playerCount) || 4));
  return SUITS.slice(0, count);
}
const TURN_MS = 20000;
const REVEAL_MS = 2000;
const HOLD_MS = 1500;
const SETTLE_MS = 3000;

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function countsOf(hand, symbols = SUITS) {
  const counts = {};
  symbols.forEach((suit) => {
    counts[suit] = 0;
  });
  (hand || []).forEach((suit) => {
    if (counts[suit] != null) counts[suit] += 1;
  });
  return counts;
}

function bestCount(hand, symbols = SUITS) {
  const counts = countsOf(hand, symbols);
  return Math.max(0, ...symbols.map((suit) => counts[suit]));
}

function fourSuit(hand, symbols = SUITS) {
  const counts = countsOf(hand, symbols);
  return symbols.find((suit) => counts[suit] >= 4) || null;
}

function heldHand(game, name) {
  const hand = [...(game.hands[name] || [])];
  if ((game.phase === "submit" || game.phase === "reveal") && game.submissions?.[name]) {
    hand.push(game.submissions[name]);
  }
  return hand;
}

function warningsFor(game) {
  return game.playerNames
    .map((name) => {
      const counts = countsOf(heldHand(game, name), game.suits);
      const suit = (game.suits || SUITS).find((item) => counts[item] === 3);
      return suit ? { name, suit, count: 3 } : null;
    })
    .filter(Boolean);
}

function clockwiseFrom(game, firstName) {
  const start = Math.max(0, game.playerNames.indexOf(firstName));
  const order = [];
  for (let i = 0; i < game.playerNames.length; i++) {
    order.push(game.playerNames[(start + i) % game.playerNames.length]);
  }
  return order;
}

function bumpTurn(game) {
  game.turnId = (game.turnId || 0) + 1;
  game.turnEndsAt = Date.now() + TURN_MS;
}

function initGame(playerNames, isBot) {
  const suits = symbolsFor(playerNames.length);
  const deck = [];
  suits.forEach((suit) => {
    for (let i = 0; i < 4; i++) deck.push(suit);
  });

  let hands = {};
  let ready = false;
  while (!ready) {
    const shuffled = shuffle(deck);
    hands = {};
    playerNames.forEach((name, i) => {
      hands[name] = shuffled.slice(i * 4, i * 4 + 4);
    });
    ready = playerNames.every((name) => !fourSuit(hands[name], suits));
  }

  const game = {
    mode: "market",
    suits,
    playerNames,
    isBot,
    hands,
    activePlayers: [...playerNames],
    currentIdx: 0,
    phase: "submit",
    round: 1,
    turnCount: 1,
    firstPicker: playerNames[0],
    pickOrder: [],
    submissions: {},
    submitted: {},
    market: [],
    marketHistory: [],
    lastPick: null,
    pendingWinner: null,
    warnings: [],
    turnId: 0,
    turnEndsAt: Date.now() + TURN_MS,
    eliminated: [],
    justEliminated: null,
    loser: null,
    winner: null,
    pointsEarned: {},
    log: [`Market game started. ${playerNames[0]} picks first this round.`],
    awayPlayers: [],
    blindMode: false,
    finalDuel: false,
    tie: false,
    tiedPlayers: [],
    pendingChit: null,
  };
  game.warnings = warningsFor(game);
  return game;
}

function submitChit(game, name, chitIdx) {
  if (!game || game.phase !== "submit") return { ok: false, error: "Not the submit step." };
  if (!game.playerNames.includes(name)) return { ok: false, error: "You are not at this table." };
  if (game.submitted[name]) return { ok: false, error: "You already submitted." };
  const hand = game.hands[name] || [];
  const idx = Number(chitIdx);
  if (!Number.isInteger(idx) || idx < 0 || idx >= hand.length) {
    return { ok: false, error: "That chit is not in your hand." };
  }
  const suit = hand[idx];
  if (!(game.suits || SUITS).includes(suit)) return { ok: false, error: "That chit cannot be played." };

  game.hands[name] = hand.filter((_, i) => i !== idx);
  game.submissions[name] = suit;
  game.submitted[name] = true;
  game.market.push({ id: `r${game.round}-${name}`, suit, from: name, takenBy: null });
  game.log = [`${name} submitted a chit to the market.`, ...game.log.slice(0, 19)];

  const allIn = game.playerNames.every((player) => game.submitted[player]);
  if (game.market.length !== Object.keys(game.submitted).length) {
    return { ok: false, error: "Market is out of sync." };
  }
  if (allIn) {
    if (game.market.length !== game.playerNames.length) {
      return { ok: false, error: "Market needs one chit from every player." };
    }
    game.market = game.playerNames.map((player) => game.market.find((slot) => slot.from === player)).filter(Boolean);
    game.phase = "reveal";
    game.warnings = warningsFor(game);
    game.turnId = (game.turnId || 0) + 1;
    game.turnEndsAt = Date.now() + REVEAL_MS;
    game.log = ["Market revealed.", ...game.log.slice(0, 19)];
  } else {
    game.warnings = warningsFor(game);
  }
  return { ok: true, revealed: allIn };
}

function beginPicks(game) {
  if (!game || game.phase !== "reveal") return false;
  game.pickOrder = clockwiseFrom(game, game.firstPicker);
  game.currentIdx = 0;
  game.phase = "pick";
  bumpTurn(game);
  game.log = [`${game.pickOrder[0]} picks first.`, ...game.log.slice(0, 19)];
  return true;
}

function rankPlayers(game, winner) {
  const others = game.playerNames
    .filter((name) => name !== winner)
    .sort((a, b) => bestCount(game.hands[b], game.suits) - bestCount(game.hands[a], game.suits) || game.playerNames.indexOf(a) - game.playerNames.indexOf(b));
  game.winner = winner;
  game.eliminated = [winner, ...others.slice(0, -1)];
  game.loser = others[others.length - 1] || null;
  game.phase = "gameover";
  game.justEliminated = winner;
}

function recordHistory(game) {
  const entry = {
    round: game.round,
    cards: game.market.map((slot) => ({ suit: slot.suit, from: slot.from, takenBy: slot.takenBy })),
  };
  game.marketHistory = [entry, ...(game.marketHistory || [])].slice(0, 3);
}

function startNextRound(game) {
  game.firstPicker = clockwiseFrom(game, game.firstPicker)[1];
  game.round += 1;
  game.turnCount = game.round;
  game.phase = "submit";
  game.submissions = {};
  game.submitted = {};
  game.market = [];
  game.pickOrder = [];
  game.currentIdx = 0;
  game.lastPick = null;
  game.pendingWinner = null;
  game.warnings = warningsFor(game);
  bumpTurn(game);
  game.log = [
    `Round ${game.round}. ${game.firstPicker} picks first.`,
    ...game.log.slice(0, 19),
  ];
}

function beginHold(game) {
  game.phase = "hold";
  game.turnId = (game.turnId || 0) + 1;
  game.turnEndsAt = Date.now() + HOLD_MS;
}

function beginSettle(game, winner) {
  recordHistory(game);
  game.phase = "settle";
  game.pendingWinner = winner || null;
  game.turnId = (game.turnId || 0) + 1;
  game.turnEndsAt = Date.now() + SETTLE_MS;
}

function finishHold(game) {
  if (!game || game.phase !== "hold") return false;
  game.currentIdx += 1;
  game.phase = "pick";
  bumpTurn(game);
  game.log = [`${game.pickOrder[game.currentIdx]} picks next.`, ...game.log.slice(0, 19)];
  return true;
}

function finishSettle(game) {
  if (!game || game.phase !== "settle") return false;
  if (game.pendingWinner) {
    rankPlayers(game, game.pendingWinner);
    game.pendingWinner = null;
    return true;
  }
  startNextRound(game);
  return true;
}

function pickChit(game, name, marketIdx) {
  if (!game || game.phase !== "pick") return { ok: false, error: "Not the pick step." };
  const turn = game.pickOrder[game.currentIdx];
  if (turn !== name) return { ok: false, error: "It is not your pick." };
  const idx = Number(marketIdx);
  if (!Number.isInteger(idx) || idx < 0 || idx >= game.market.length) {
    return { ok: false, error: "That market chit is not available." };
  }
  const slot = game.market[idx];
  if (!slot || slot.takenBy) return { ok: false, error: "That chit is already taken." };

  slot.takenBy = name;
  game.hands[name] = [...(game.hands[name] || []), slot.suit];
  game.lastPick = { name, suit: slot.suit, from: slot.from, index: idx };
  game.warnings = warningsFor(game);
  game.log = [`${name} took a ${slot.suit} from the market.`, ...game.log.slice(0, 19)];

  const won = fourSuit(game.hands[name], game.suits);
  if (won) {
    beginSettle(game, name);
    game.log = [`${name} collected 4 ${won} chits and wins.`, ...game.log.slice(0, 19)];
    return { ok: true, won: true };
  }

  const done = game.market.every((item) => item.takenBy);
  if (done) {
    beginSettle(game, null);
    game.log = [`Round ${game.round} collected. Next round starts soon.`, ...game.log.slice(0, 19)];
    return { ok: true, won: false, nextRound: true };
  }

  beginHold(game);
  return { ok: true, won: false };
}

function botSubmitIndex(hand) {
  const counts = countsOf(hand, SUITS);
  let best = 0;
  for (let i = 1; i < hand.length; i++) {
    const a = counts[hand[i]];
    const b = counts[hand[best]];
    if (a < b || (a === b && i < best)) best = i;
  }
  return best;
}

function botPickIndex(game, name) {
  const open = game.market
    .map((slot, index) => ({ slot, index }))
    .filter((item) => !item.slot.takenBy);
  if (!open.length) return -1;

  const mine = countsOf(game.hands[name], game.suits || SUITS);
  const threat = (game.warnings || []).find((item) => item.name !== name);

  const win = open.find((item) => mine[item.slot.suit] >= 3);
  if (win) return win.index;

  if (threat) {
    const deny = open.find((item) => item.slot.suit === threat.suit);
    if (deny) return deny.index;
  }

  let choice = open[0];
  let score = -1;
  open.forEach((item) => {
    const next = mine[item.slot.suit] + 1;
    if (next > score) {
      score = next;
      choice = item;
    }
  });
  return choice.index;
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
    suit: reveal || slot.from === viewerName ? slot.suit : null,
  }));
}

module.exports = {
  SUITS,
  TURN_MS,
  REVEAL_MS,
  HOLD_MS,
  SETTLE_MS,
  initGame,
  submitChit,
  beginPicks,
  finishHold,
  finishSettle,
  pickChit,
  botSubmitIndex,
  botPickIndex,
  publicMarket,
  warningsFor,
  fourSuit,
};
