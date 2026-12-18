// Run: node test-gameEngine.js
const engine = require("./gameEngine");
const { gameConfig } = require("./gameConfig");

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error("FAIL:", msg);
  } else {
    console.log("ok:", msg);
  }
}

function playFullGame(seed, seats = 4) {
  const names = ["A", "B", "C", "D", "E"].slice(0, seats);
  const isBot = Object.fromEntries(names.map((n) => [n, true]));
  const rand = engine.mulberry32(seed);
  const game = engine.initGame(names, isBot, { seed, variant: "normal" });
  assert(game.types.length === seats + 1, `types = seats+1 (${seats})`);
  assert(names.every((n) => game.hands[n].length === 4), "start hand size 4");
  assert(
    names.every((n) => !engine.fourMatch(game.hands[n], game.types)),
    "no opening 4-set",
  );
  assert(
    names.every((n) => engine.bestMatchCount(game.hands[n], game.types) < 3),
    "no opening 3-set",
  );

  let guard = 0;
  while (game.phase !== "gameover" && guard < 500) {
    guard += 1;
    if (game.phase === "submit") {
      engine.autoSubmitRemaining(game, rand);
      assert(game.phase === "reveal", "all submit → reveal");
      assert(game.market.length === seats, "market size = seats");
    } else if (game.phase === "reveal") {
      engine.beginPicks(game);
      assert(game.phase === "pick", "reveal → pick");
      assert(game.pickOrder[0] === game.firstPicker, "first picker leads");
    } else if (game.phase === "pick") {
      const actor = game.pickOrder[game.currentIdx];
      const before = game.hands[actor].length;
      const res = engine.autoPick(game, actor, rand);
      assert(res.ok, `autoPick ok for ${actor}`);
      if (game.phase === "pick") {
        assert(game.hands[actor].length === before + 1, "hand grows by 1 after pick");
      } else if (game.phase === "submit") {
        assert(
          names.every((n) => game.hands[n].length === 4),
          "hand size 4 at round start",
        );
      }
    } else {
      break;
    }
  }
  assert(game.phase === "gameover", "game ends");
  assert(game.ranking?.length === seats, "full ranking");
  if (game.winner) {
    assert(!!engine.fourMatch(game.hands[game.winner], game.types) || game.round > gameConfig.MAX_ROUNDS, "winner has 4 or round-cap");
  }
  return game;
}

// Seat clamp
try {
  engine.initGame(["A", "B"], {});
  assert(false, "2 players should throw");
} catch (e) {
  assert(true, "2 players rejected");
}

playFullGame(42, 3);
playFullGame(7, 4);
playFullGame(99, 5);

// Hidden submit: public market hides suits
{
  const names = ["A", "B", "C", "D"];
  const game = engine.initGame(names, {}, { seed: 1 });
  engine.submitChit(game, "A", 0);
  const pub = engine.publicState(game, "B");
  assert(pub.submitted.A === true, "B sees A locked in");
  assert(pub.market.some((s) => s.from === "A" && s.suit === null), "B cannot see A's suit");
  const pubA = engine.publicState(game, "A");
  assert(pubA.market.some((s) => s.from === "A" && s.suit), "A sees own suit");
}

// Rotate first picker
{
  const names = ["A", "B", "C", "D"];
  const rand = engine.mulberry32(11);
  const game = engine.initGame(names, Object.fromEntries(names.map((n) => [n, true])), { seed: 11 });
  const first = game.firstPicker;
  engine.autoSubmitRemaining(game, rand);
  engine.beginPicks(game);
  while (game.phase === "pick") {
    engine.autoPick(game, game.pickOrder[game.currentIdx], rand);
  }
  if (game.phase === "submit") {
    assert(game.firstPicker !== first, "first picker rotated");
    assert(game.firstPicker === engine.clockwiseFrom(names, first)[1], "rotated clockwise");
  }
}

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log("\nAll gameEngine tests passed.");
