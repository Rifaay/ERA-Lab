import test from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = { alert: () => {} };
const A = await import("./attendance.js");
const { getAttendance } = await import("./storage.js");

const at = (time, day = "2027-03-10") => A.onDay(day, time);
const signIn = () => {
  mem.set("racm_auth", JSON.stringify({ email: "r@x", token: "t", refresh: "r", expires: Date.now() + 3.6e6, uid: "r1", role: "archer" }));
  mem.set("racm_link", JSON.stringify({ coach_id: "c", athlete_id: "a1", name: "Sam" }));
};
const reply = (status, body = "") => async () => ({ ok: status < 300, status, text: async () => body });

test("arrivals within an hour are one; a later one, or another archer, counts", () => {
  mem.clear();
  assert.equal(A.addArrival({ id: "1", athleteId: "a1", at: at("09:00") }), true);
  assert.equal(A.addArrival({ athleteId: "a1", at: at("09:05"), by: "archer" }), false);
  assert.equal(A.addArrival({ id: "1", athleteId: "a1", at: at("09:10") }), true, "the same record is rewritten");
  assert.equal(A.addArrival({ athleteId: "a2", at: at("09:05") }), true);
  assert.equal(A.addArrival({ athleteId: "a1", at: at("17:00") }), true);
  assert.equal(A.arrivalsOn(getAttendance(), "2027-03-10").length, 3);
  assert.equal(A.daysIn(getAttendance(), "a1", "2027-03"), 1);
  assert.equal(A.timeOf(at("07:05")), "07:05");
});

test("a check-in keeps the tapped time, waits with no signal, and goes once", async () => {
  mem.clear(); signIn();
  const now = Date.now() - 60_000;
  assert.equal(A.checkIn(now), true);
  assert.equal(A.checkIn(now + 1000), false, "a double tap");
  globalThis.fetch = async () => { throw new TypeError("offline"); };
  await assert.rejects(A.sendCheckIns());
  assert.equal(A.unsent(), 1);
  let sent;
  globalThis.fetch = async (url, o) => { sent = JSON.parse(o.body); return reply(201)(); };
  await A.sendCheckIns();
  assert.equal(sent.at, new Date(now).toISOString());
  assert.equal(A.unsent(), 0);
  assert.equal(A.refused(), false);
});

test("a check-in the server will never take is dropped and said so; a limit keeps it", async () => {
  mem.clear(); signIn();
  A.checkIn(Date.now() - 8 * 86400_000);
  await A.sendCheckIns();
  assert.deepEqual([A.unsent(), A.refused()], [0, true]);
  A.checkIn();
  globalThis.fetch = reply(400, '{"message":"too many tries","code":"P0001"}');
  await assert.rejects(A.sendCheckIns());
  assert.equal(A.unsent(), 1);
  globalThis.fetch = reply(403, '{"message":"new row violates row-level security policy","code":"42501"}');
  await A.sendCheckIns();
  assert.deepEqual([A.unsent(), A.refused()], [0, true]);
});

test("approving writes the arrival once, even when the first answer was lost", async () => {
  mem.clear(); signIn();
  const row = { archer_id: "r1", id: "c1", athlete_id: "a1", at: new Date(at("09:00")).toISOString() };
  globalThis.fetch = reply(400, '{"message":"nothing waiting","code":"P0001"}');
  await A.decideArrival(row, true);
  await A.decideArrival(row, true);
  assert.deepEqual(getAttendance(), [{ id: "c1", athleteId: "a1", at: at("09:00"), by: "archer" }]);
  await A.decideArrival({ ...row, id: "c2", athlete_id: "a2" }, false);
  assert.equal(getAttendance().length, 1, "a rejected one is not recorded");
});
