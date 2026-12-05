// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bareShaft, latest, historyOf, responses, fixesFor, dirFor } from "./tuning.js";
import { cleanSession } from "./archer.js";

globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
import { newSession, record, finish } from "./range.js";

const adult = { id: "a1", name: "Sam", dob: "1990-01-01" };
// A 40 cm face at 18 m: radius 20 cm, so 0.05 is 1 cm. dx, dy: where the bare group sits against the fletched one, cm.
const shot = (dx, dy, { hand = "right", bare = 3, loose = 0, distance = "18" } = {}) => {
  const s = newSession({ athlete: adult, setup: { distance, face: "40", perEnd: "12", type: "Technical", tuning: true, hand }, now: 1000 });
  let t = 2000;
  const add = (kind, x, y) => record(s, 0, null, { x: x / 20, y: y / 20, score: "9", kind }, (t += 1000));
  for (const i of [-1, 0, 1]) add("fletched", i * (0.5 + loose), 0);
  for (let i = 0; i < bare; i++) add("bare", dx + (i - 1) * (0.5 + loose), dy);
  return s;
};

test("three of each are needed", () => {
  assert.deepEqual(bareShaft(shot(0, 0, { bare: 2 })), { ready: false, counts: { fletched: 3, bare: 2 } });
});

test("groups together are tuned; a bare shaft a little low and stiff is normal", () => {
  assert.equal(bareShaft(shot(0, 0)).tuned, true);
  assert.equal(bareShaft(shot(-5, -5)).tuned, true);
});

test("left and right of the fletched group: stiff or weak, mirrored for a left-handed archer", () => {
  assert.equal(bareShaft(shot(-8, 0)).spine, "stiff");
  assert.equal(bareShaft(shot(8, 0)).spine, "weak");
  assert.equal(bareShaft(shot(-8, 0, { hand: "left" })).spine, "weak");
  assert.equal(bareShaft(shot(8, 0, { hand: "left" })).spine, "stiff");
});

test("above the fletched group: nocking point low; well below: high", () => {
  assert.equal(bareShaft(shot(0, 5)).nock, "low");
  assert.equal(bareShaft(shot(0, -8)).nock, "high");
});

test("more than 15 cm to a side at 18 m calls for an equipment change; the limit grows with distance", () => {
  assert.equal(bareShaft(shot(14, 0)).size, "large");
  assert.equal(bareShaft(shot(16, 0)).size, "equipment");
  assert.notEqual(bareShaft(shot(16, 0, { distance: "30" })).size, "equipment");
});

test("loose groups and unusual distances are said", () => {
  assert.equal(bareShaft(shot(0, 0, { loose: 14 })).scattered, true);
  assert.equal(bareShaft(shot(0, 0)).scattered, false);
  assert.equal(bareShaft(shot(0, 0, { distance: "70" })).farDistance, true);
});

test("a saved test counts its arrows but no score, and keeps out of averages and plots", () => {
  const e = finish(shot(0, 0), "x");
  assert.deepEqual([e.arrows, e.score, e.outOf, "range" in e, e.test.tuning.hand], ["6", "", "", false, "right"]);
});

// One end per round; each entry: [dx, dy of the bare group in cm, changes made after that round]
const rounds = (list, { hand = "right", bow = "recurve" } = {}) => {
  const s = newSession({ athlete: adult, setup: { distance: "18", face: "40", perEnd: "6", type: "Technical", tuning: true, hand, style: bow }, now: 1000 });
  let t = 2000;
  list.forEach(([dx, dy, changes], r) => {
    if (r) s.ends.push({ end: r + 1, focus: null, routine: null, notes: "", arrows: [] });
    for (const i of [-1, 0, 1]) record(s, r, null, { x: (i * 0.5) / 20, y: 0, score: "9", kind: "fletched" }, (t += 1000));
    for (const i of [-1, 0, 1]) record(s, r, null, { x: (dx + i * 0.5) / 20, y: dy / 20, score: "9", kind: "bare" }, (t += 1000));
    if (changes) s.ends[r].changes = changes;
  });
  return s;
};
const soft = (amount) => ({ fix: "plunger", dir: "softer", amount, note: "" });

test("a full end of a test stays full: the next round is started on purpose", () => {
  const s = rounds([[0, 0]]);
  assert.equal(record(s, 0, null, { x: 0, y: 0, score: "X", kind: "bare" }, 99000).refused, "full");
  assert.equal(s.ends.length, 1);
});

test("the verdict is the latest round's, not a pool of every arrow", () => {
  const s = rounds([[-12, 0, [soft(0.25)]], [0, 0]]);
  assert.deepEqual([latest(s).tuned, latest(s).counts], [true, { fletched: 3, bare: 3 }]);
});

test("an older pooled test, with no round holding three of each, still gets a verdict", () => {
  const s = newSession({ athlete: adult, setup: { distance: "18", face: "40", perEnd: "6", type: "Technical", tuning: true }, now: 1 });
  s.ends = [{ end: 1, arrows: [0, 1, 2].map((i) => ({ x: i / 100, y: 0, score: "9", kind: "fletched" })) }, { end: 2, arrows: [0, 1, 2].map((i) => ({ x: i / 100, y: 0, score: "9", kind: "bare" })) }];
  assert.equal(latest(s).ready, true);
});

test("recurve: over 8 cm to a side needs large adjustments first, over 15 cm other equipment; barebow only at 15", () => {
  const size = (dx, bow) => latest(rounds([[dx, 0]], { bow })).size;
  assert.deepEqual([size(-7), size(-9), size(-16)], ["small", "large", "equipment"]);
  assert.deepEqual([size(-9, "barebow"), size(-16, "barebow")], ["small", "equipment"]);
  assert.deepEqual(fixesFor("small", "recurve"), ["plunger", "weight", "point"]);
  assert.deepEqual(fixesFor("large", "recurve"), ["weight", "point", "strands", "plunger"]);
  assert.equal(fixesFor("equipment", "recurve")[0], "clearance");
});

test("each change is judged by what the next round shows: closer, further, or no clear change", () => {
  const h = historyOf(rounds([[-12, 0, [soft(0.25)]], [-6, 0, [soft(0.25)]], [-6.1, 0, [soft(0.25)]], [-11, 0]]));
  assert.deepEqual(h.map((x) => x.result), [null, "closer", "same", "further"]);
});

test("what a fix does for this archer is told after two clear results, per unit, and only from single changes", () => {
  const one = rounds([[-12, 0, [soft(0.5)]], [-8, 0]]), two = rounds([[-12, 0, [soft(0.25)]], [-10, 0]]);
  assert.deepEqual(responses([one]), []);
  const [r] = responses([one, two]);
  assert.deepEqual([r.fix, r.dir, r.count, r.axis], ["plunger", "softer", 2, "side"]);
  assert.ok(Math.abs(r.perUnit - -8) < 0.01, String(r.perUnit)); // 4 cm per half turn and 2 cm per quarter: 8 cm a turn towards weak
  const both = rounds([[-12, 0, [soft(0.5), { fix: "point", dir: "heavier", amount: 10 }]], [-8, 0]]);
  assert.deepEqual(responses([both, both]), []);
  const left = [rounds([[12, 0, [soft(0.5)]], [8, 0]], { hand: "left" }), two];
  assert.ok(Math.abs(responses(left)[0].perUnit - -8) < 0.01);
});

test("changes survive the trip to the coach; anything else sent with them is dropped", () => {
  const s = rounds([[-12, 0, [soft(0.25), { fix: "<script>", dir: "x", amount: 1 }, { fix: "nock", dir: "sideways", amount: 1 }, { fix: "nock", dir: "up", amount: "9", note: "n".repeat(900), extra: 1 }]]], { bow: "barebow" });
  const c = cleanSession(s, adult);
  assert.deepEqual(c.ends[0].changes.map((x) => [x.fix, x.dir, x.amount, x.note.length]), [["plunger", "softer", 0.25, 0], ["nock", "up", null, 200]]);
  assert.equal(c.tuning.bow, "barebow");
  assert.equal(finish(c, "x").test.ends[0].changes.length, 2);
});

test("a single change is judged on its own axis: a nocking point that closes the height is not blamed for sideways drift", () => {
  const h = historyOf(rounds([[-4, 8, [{ fix: "nock", dir: "up", amount: 2, note: "" }]], [-11, 1]]));
  assert.equal(h[1].result, "closer");
});

test("each stiffness fix points the right way", () => {
  const way = (spine) => ["plunger", "weight", "point", "strands", "shaft", "clearance"].map((k) => dirFor(spine, k));
  assert.deepEqual(way("stiff"), ["softer", "more", "heavier", "fewer", "weaker", "fixed"]);
  assert.deepEqual(way("weak"), ["stiffer", "less", "lighter", "more", "stiffer", "fixed"]);
});
