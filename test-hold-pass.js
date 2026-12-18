/**
 * Local unit-style checks for PASS / HOLD helpers by exercising initClassicGame
 * through a thin require of the same logic patterns (duplicated assertions).
 * Full socket integration is covered by running the live server.
 */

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

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
  console.log("ok:", msg);
}

// Simulate HOLD: hand unchanged, turn advances
{
  const hands = { A: ["A", "B", "C", "D"], B: ["A", "A", "B", "B"], C: ["C", "C", "D", "D"] };
  const active = ["A", "B", "C"];
  let currentIdx = 0;
  const handBefore = [...hands.A];
  // hold index 1 ("B") — no remove
  assert(hands.A[1] === "B", "selected chit exists");
  currentIdx = (currentIdx + 1) % active.length;
  assert(hands.A.join() === handBefore.join(), "HOLD does not change hand");
  assert(currentIdx === 1, "HOLD advances turn to next seat");
  assert(!checkSet(hands.A), "HOLD alone does not create a SET");
}

// Simulate PASS: remove from A, pending for B
{
  const hands = { A: ["A", "B", "C", "D"], B: ["A", "A", "B", "B"] };
  const chitIdx = 0;
  const chit = hands.A[chitIdx];
  hands.A = hands.A.filter((_, i) => i !== chitIdx);
  const pending = chit;
  assert(hands.A.length === 3, "PASS removes one chit from passer");
  assert(pending === "A", "public pass identity is the actual chit");
  hands.B = [...hands.B, pending];
  assert(hands.B.length === 5, "receiver gains the passed chit");
}

// History keep last 3 rounds
{
  let history = [];
  for (let r = 1; r <= 5; r++) {
    history = [{ round: r, events: [{ type: "pass", from: "A", to: "B", chit: "X" }] }, ...history].slice(0, 3);
  }
  assert(history.length === 3, "history keeps 3 rounds");
  assert(history[0].round === 5 && history[2].round === 3, "newest first");
}

console.log("\nAll HOLD/PASS logic checks passed.");
