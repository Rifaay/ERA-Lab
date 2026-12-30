import test from "node:test";
import assert from "node:assert/strict";
import { notice } from "./learn.js";

// A shot whose release is at `rel` s: draw 1.4 s before, anchor `hold` s before, follow 0.3 s after.
const rv = (id, hold, extra = {}) => {
  const rel = 3;
  return { id, athleteId: "a1", date: "2026-11-1" + id, faults: [], notes: "", phases: { draw: rel - hold - 1.4, anchor: rel - hold, hold: rel - hold + 0.3, release: rel, follow: rel + 0.3 }, ...extra };
};

test("faults and notes from similar past shots are offered; nothing on too little history", () => {
  const short = (id) => rv(id, 0.8, { faults: ["Short hold / snap"], notes: id === 1 ? "Rushed the hold again" : "" });
  const normal = (id) => rv(id, 2.2, { notes: id === 7 ? "Good expansion" : "" });
  const past = [short(1), short(2), short(3), normal(4), normal(5), normal(6), normal(7)];
  const n = notice(past, "a1", rv(9, 0.9).phases, "9");
  assert.deepEqual(n.faults.map((x) => x.fault), ["Short hold / snap"]);
  assert.equal(n.similar[0].notes, "Rushed the hold again");
  assert.deepEqual(notice(past, "a1", rv(9, 2.2).phases, "9").faults, [], "a normal hold: no hint");
  assert.deepEqual(notice(past.slice(0, 2), "a1", rv(9, 0.9).phases, "9").faults, []);
  const p = rv(9, 0.8).phases; p.draw -= 0.2; // marked a little differently from the past shots
  assert.deepEqual(notice(past, "a1", p, "9").faults.map((x) => x.fault), ["Short hold / snap"], "a small difference elsewhere doesn't hide it");
});

test("shots that are all guesses are no comparison for a fault hint", () => {
  const all = ["draw", "anchor", "hold", "release", "follow"];
  const reviews = [1, 2, 3].map((i) => rv(i, 2, { faults: ["Creeping"] })).concat([4, 5, 6, 7, 8].map((i) => rv(i, 2, { guessed: all })));
  assert.deepEqual(notice(reviews, "a1", rv(9, 2).phases, "9").faults, []);
});
