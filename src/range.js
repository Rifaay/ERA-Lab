// Range session logic: one plotted arrow per gesture, ends that fill and roll over.
// Pure functions on a plain session object, so the screen stays thin and this file is testable.
// The session uses the same shape as RACM Field's file (racm.session.v1), which the Labeller reads.

// Stored values: they stay in English whatever the screen language; labels come from the translations by position.
export const TYPES = ["Technical", "Physical", "Mental", "Competition", "Mixed"];
export const WINDS = ["Calm", "Light", "Moderate", "Strong", "Gusty"];

export const FACES = ["122", "80", "80r", "60", "40", "40s", "40t"];
// Each face: the scoring area's radius in cm, its lowest zone, and for a 3-spot where the three golds sit (drawing units,
// a spot's radius being 100; World Archery Book 2, 7.2.2: golds about 22 cm apart). A 3-spot's arrows keep x, y on their
// own spot, so grouping and statistics overlay the three, as coaches read them.
const FACE = {
  "122": { r: 61, min: 1 }, "80": { r: 40, min: 1 }, "80r": { r: 24, min: 5 }, "60": { r: 30, min: 1 }, "40": { r: 20, min: 1 },
  "40s": { r: 10, min: 6, spots: [[0, -220], [0, 0], [0, 220]] }, // vertical
  "40t": { r: 10, min: 6, spots: [[-110, 64], [0, -127], [110, 64]] }, // triangle
};
export const rings = (face) => 11 - (FACE[face]?.min ?? 1);
export const spotsOf = (face) => FACE[face]?.spots?.length ?? 1;
export const spotAt = (face, k) => FACE[face]?.spots?.[k] ?? [0, 0];
export const faceRadiusCm = (face) => FACE[face]?.r ?? parseInt(face, 10) / 2;
// Compound indoors: only the inner 10 scores 10, the rest of the gold 9 (Book 2, 7.2.2.3).
export const innerTenFor = (s, face) => s.discipline === "compound" && ["60", "40", "40s", "40t"].includes(face);
export const scoreValue = (s) => (s === "X" ? 10 : s === "M" || s == null ? 0 : +s);

// x, y: hit position in target radii, centre 0,0, y up.
// World Archery: an arrow whose shaft touches a line scores the higher zone, and the line itself belongs to the higher zone.
// The plotted point is the shaft's centre, so the score is read at the shaft's inner edge: half the shaft width in from
// the centre. shaftMm comes from the archer's equipment log; without it the centre alone decides (a line still goes up).
const EPS = 1e-9;
export const scoreOf = (face, x, y, shaftMm = 0, innerTen = false) => {
  const n = rings(face), r = Math.max(0, Math.hypot(x, y) - (shaftMm > 0 ? shaftMm / 20 / faceRadiusCm(face) : 0));
  if (r > 1 + EPS) return "M";
  if (r <= 0.5 / n + EPS) return innerTen ? "10" : "X";
  const v = Math.max(11 - n, 11 - Math.ceil(r * n - EPS));
  return String(innerTen && v === 10 ? 9 : v);
};

export const scoreKeys = (face, innerTen = false) =>
  ["X", "10", "9", "8", "7", "6", "5", "4", "3", "2", "1", "M"].filter((k) => (k === "X" ? !innerTen : k === "M" || +k >= 11 - rings(face)));

// An end may be shot at its own distance and face (else the session's), and may be a warm-up: warmup "face" (plotted,
// not scored) or "bale" (a blank bale: only `shot`, the number of arrows, counts; anything plotted before stays hidden).
export const newEnd = (n, prev) => ({ end: n, focus: null, routine: null, notes: "", arrows: [], ...(prev?.distance_m && { distance_m: prev.distance_m }), ...(prev?.face && { face: prev.face }) });
export const faceOf = (s, e) => e?.face ?? s.context.face;
export const distanceOf = (s, e) => e?.distance_m ?? s.context.distance_m;
export const scoredEnds = (s) => s.ends.filter((e) => !e.warmup);
export const shotCount = (e) => (e.warmup === "bale" ? e.shot || 0 : e.arrows.length);
export const warmupCount = (s) => s.ends.reduce((t, e) => t + (e.warmup ? shotCount(e) : 0), 0);
export const volumeOf = (entry) => (+entry.arrows || 0) + (+entry.warmup || 0); // every arrow shot, warm-ups too

// The scored ends split by distance and face, each part shaped like a session of its own: groups, patterns and target
// drawings only make sense on one face at one distance.
export const places = (s) => {
  const out = new Map();
  for (const e of scoredEnds(s)) {
    if (!e.arrows.length) continue;
    const distance_m = distanceOf(s, e), face = faceOf(s, e), k = `${distance_m}|${face}`;
    if (!out.has(k)) out.set(k, { ...s, context: { ...s.context, distance_m, face }, ends: [] });
    out.get(k).ends.push(e);
  }
  return [...out.values()];
};

// The part of the session at one end's distance and face (the newest end by default): what is being shot there.
export const placeAt = (s, e = s.ends.at(-1)) => {
  const distance_m = distanceOf(s, e), face = faceOf(s, e);
  return places(s).find((p) => p.context.distance_m === distance_m && p.context.face === face) || { ...s, context: { ...s.context, distance_m, face }, ends: [] };
};

// A change of distance or face: this end if nothing is shot on it yet, else a new end. Past ends keep what they had.
export const setPlace = (s, view, patch) => {
  if (view < s.ends.length - 1) return view;
  let e = s.ends[view];
  if (shotCount(e)) { s.ends.push(newEnd(s.ends.length + 1, e)); e = s.ends[++view]; }
  Object.assign(e, patch);
  return view;
};

export const setWarmup = (e, kind) => {
  if (!kind) { delete e.warmup; delete e.shot; return; }
  e.warmup = kind;
  if (kind === "bale") e.shot ??= e.arrows.length; else delete e.shot;
};
export const addBale = (e, n) => { e.shot = Math.min(999, Math.max(0, (e.shot || 0) + n)); };

// The next arrow of a numbered set not yet shot in this end.
const nextNock = (e, count) => { const used = new Set(e.arrows.map((a) => a.no)); for (let i = 1; i <= count; i++) if (!used.has(i)) return i; return null; };

export const newSession = ({ athlete, setup, now = Date.now() }) => {
  const d = new Date(now), p = (n) => String(n).padStart(2, "0");
  const tail = [...crypto.getRandomValues(new Uint8Array(3))].map((b) => b.toString(36).padStart(2, "0")).join(""); // two in one minute must differ
  const num = (v) => (v === "" || v == null ? null : +v);
  return {
    schema: "racm.session.v1",
    session_id: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${tail}_${athlete.name.replace(/\s+/g, "").slice(0, 80)}`, // 120 at most, or uploads are refused
    athlete: athlete.name, athlete_id: athlete.id, type: setup.type, ...(setup.bowType === "compound" && { discipline: "compound" }),
    start_ms: now, end_ms: null, tz_offset_min: -d.getTimezoneOffset(),
    context: {
      distance_m: Math.min(150, Math.max(1, Math.round(+setup.distance) || 70)), face: setup.face, arrows_per_end: Math.min(24, Math.max(setup.tuning ? 6 : 1, Math.round(+setup.perEnd) || 6)), // a test round needs three of each place: setup.place || "",
      wind: setup.wind || null, wind_from: setup.windFrom || null, temp_c: num(setup.temp), light: setup.light || "",
    },
    equipment: { bow: setup.bow || "", draw_weight_lb: num(setup.drawWeight), arrows: setup.arrows || "", draw_length_in: num(setup.drawLength), shaft_mm: num(setup.shaftMm), arrow_count: Math.min(24, Math.max(0, Math.round(+setup.arrowCount) || 0)) || null, notes: setup.eqNotes || "",
      ...(setup.braceHeight && { brace_height_cm: num(setup.braceHeight) }), ...(setup.tiller && { tiller_mm: num(setup.tiller) }), ...(setup.nocking && { nocking_mm: num(setup.nocking) }), ...(setup.button && { button: setup.button }) },
    mental_pre: {
      readiness: setup.readiness ?? null, confidence: setup.confidence ?? null, focus: setup.focus ?? null, energy: setup.energy ?? null,
      sleep_h: num(setup.sleep), goal: setup.goal || "",
    },
    ends: [newEnd(1)], post: {}, coach_notes: "",
    // A bare-shaft test (tuning.js): every arrow is labelled fletched or bare, and the setup being tested is kept with it.
    ...(setup.tuning && { tuning: { hand: setup.hand === "left" ? "left" : "right", bow: setup.style === "barebow" ? "barebow" : "recurve", plunger: setup.plunger || "", point: setup.point || "", nock: setup.nock || "" } }),
  };
};

// What a new touch on the target does: plot, join a two-finger zoom, or nothing. A real pinch lands both fingers
// together; a second touch arriving while the first has been aiming for a while is a resting thumb or palm.
export const PINCH_JOIN_MS = 350;
export const touchRole = ({ others, onFace, aimingMs }) => {
  if (!onFace || others > 1) return "ignore";
  if (!others) return "plot";
  return aimingMs > PINCH_JOIN_MS ? "ignore" : "pinch";
};

// Records one arrow, or changes the picked one. Mutates `s`.
// view: index of the end on screen. pick: index of an arrow chosen to move or re-score, else null.
// hit: {x, y, score} from a plot, or {score} from Miss or the score pad.
// Returns {view} on success, or {view, refused: "double" | "full"} with nothing changed.
export const record = (s, view, pick, hit, now = Date.now()) => {
  let e = s.ends[view], a = pick != null ? e.arrows[pick] : null;
  if (s.match && (s.match.result || view < s.match.done)) return { view, refused: "locked" }; // the opponent has been seen
  if (!a) {
    const last = Math.max(0, ...s.ends.flatMap((x) => x.arrows.map((b) => b.plot_ms || 0)));
    if (now - last < 400) return { view, refused: "double" }; // two arrows are never recorded within half a second
    if (e.arrows.length >= (e.so ? 1 : s.context.arrows_per_end)) {
      if (s.match) return { view, refused: "full" }; // a set is closed on purpose: that is when the opponent shows
      if (view < s.ends.length - 1 || s.tuning) return { view, refused: "full" }; // a test round is ended on purpose, so its change is noted
      s.ends.push(newEnd(s.ends.length + 1, e)); view = s.ends.length - 1; e = s.ends[view];
    }
    const no = !s.tuning && s.equipment?.arrow_count ? nextNock(e, s.equipment.arrow_count) : null;
    a = { arrow: e.arrows.length + 1, plot_ms: now, score: null, x: null, y: null, feel: null, notes: "", ...(no && { no }) };
    e.arrows.push(a);
  }
  if (!("x" in hit)) { a.x = null; a.y = null; delete a.spot; } // a typed score replaces an old plotted position
  Object.assign(a, hit);
  return { view };
};

// Removes the last arrow of the session. Returns the end to show, or null when there was nothing to undo.
export const undoLast = (s) => {
  const last = s.ends[s.ends.length - 1];
  if (s.match && (s.match.result || s.ends.length - 1 < s.match.done || !last.arrows.length)) return null;
  if (!last.arrows.length) { // an empty end opened by a change of distance or face: undo takes the change back
    const before = s.ends[s.ends.length - 2];
    if (!before || (distanceOf(s, last) === distanceOf(s, before) && faceOf(s, last) === faceOf(s, before))) return null;
    s.ends.pop();
    return s.ends.length - 1;
  }
  last.arrows.pop();
  if (!last.arrows.length && s.ends.length > 1) s.ends.pop();
  return s.ends.length - 1;
};

export const summary = (s) => {
  const all = scoredEnds(s).flatMap((e) => e.arrows), scored = all.filter((a) => a.score != null);
  const plotted = all.filter((a) => a.x != null), mean = (k) => (plotted.length ? plotted.reduce((t, a) => t + a[k], 0) / plotted.length : null);
  const total = scored.reduce((t, a) => t + scoreValue(a.score), 0);
  return {
    total, arrows: scored.length, outOf: scored.length * 10, avg: scored.length ? total / scored.length : null,
    tens: scored.filter((a) => a.score === "X" || a.score === "10").length, misses: scored.filter((a) => a.score === "M").length,
    cx: mean("x"), cy: mean("y"), warm: warmupCount(s),
  };
};

export const RING_FILL = ["#fff", "#fff", "#111", "#111", "#00b5e2", "#00b5e2", "#ef3340", "#ef3340", "#fbe122", "#fbe122"]; // ring 1 to 10 (Book 2: Pantone 107U, 032U, 306U)

// Everything the printed scorecard shows: per-end and running totals, how often each score came up,
// first half against second half, and the group's centre and size in cm on the real face.
export const scorecard = (s) => {
  const parts = places(s), one = parts.length < 2 ? parts[0] || s : null; // centre and spread need a single face and distance
  const sum = summary(s), R = faceRadiusCm((one || parts[0]).context.face);
  let run = 0;
  const ends = scoredEnds(s).filter((e) => e.arrows.length).map((e) => {
    const total = e.arrows.reduce((t, a) => t + scoreValue(a.score), 0);
    return { ...e, sum: total, run: (run += total) };
  });
  const all = ends.flatMap((e) => e.arrows).filter((a) => a.score != null);
  const avg = (xs) => (xs.length ? xs.reduce((t, a) => t + scoreValue(a.score), 0) / xs.length : null);
  const plotted = all.filter((a) => a.x != null), half = Math.ceil(all.length / 2), sums = ends.map((e) => e.sum);
  return {
    ...sum, ends, radiusCm: R,
    ...(!one && { cx: null, cy: null }), mixed: !one,
    dist: ["X", "10", "9", "8", "7", "6", "5", "4", "3", "2", "1", "M"].filter((k) => (parts.length ? parts : [s]).some((p) => scoreKeys(p.context.face).includes(k))).map((k) => [k, all.filter((a) => a.score === k).length]),
    best: sums.length ? Math.max(...sums) : null, worst: sums.length ? Math.min(...sums) : null,
    firstHalf: avg(all.slice(0, half)), secondHalf: all.length > 1 ? avg(all.slice(half)) : null,
    // average distance of each plotted arrow from the group's centre
    spreadCm: one && plotted.length > 1 ? (plotted.reduce((t, a) => t + Math.hypot(a.x - sum.cx, a.y - sum.cy), 0) / plotted.length) * R : null,
    feel: all.some((a) => a.feel) ? all.reduce((t, a) => t + (a.feel || 0), 0) / all.filter((a) => a.feel).length : null,
  };
};

export const shotIn = (entry) => entry.range || entry.test;

// The saved entry for the session being shot, without what only matters while shooting: a clip still waiting stays in
// the library without an arrow, and the chosen shaft is only for the next one. The open session itself is left as it was.
export const closeSession = (live, id, now) => {
  const entry = finish(structuredClone(live), id, now);
  delete shotIn(entry).pendingClip;
  delete shotIn(entry).shaft;
  return entry;
};

// What the next session starts with: the fields that rarely change. A tuning test is shot close up on a small face,
// and a match sets its own arrows per end and type: neither replaces the archer's usual values.
const KEPT = ["distance", "face", "perEnd", "type", "place", "light", "hand", "style", "plunger", "point", "nock"];
export const rememberedSetup = (setup, before, blank, match) => Object.fromEntries(KEPT.map((k) => [k,
  (setup.tuning && ["distance", "face", "perEnd"].includes(k)) || (match && ["perEnd", "type"].includes(k)) ? before?.[k] ?? blank[k] : setup[k]]));

// Closes the session and returns the entry the Sessions screen, dashboard and report already understand.
// The full session rides along in `range`, so backups, the Labeller file and athlete deletion all cover it.
export const finish = (s, id, now = Date.now()) => {
  s.end_ms ??= now;
  s.ends = s.ends.filter((e) => e.arrows.length || e.shot);
  const sum = summary(s), d = new Date(s.start_ms), p = (n) => String(n).padStart(2, "0");
  return {
    id, athleteId: s.athlete_id, date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
    type: s.type, duration: String(Math.max(1, Math.round((s.end_ms - s.start_ms) / 60000))),
    arrows: String(sum.arrows), ...(sum.warm && { warmup: String(sum.warm) }), distance: String((places(s)[0] || s).context.distance_m), round: s.match?.round || "",
    // A tuning test's arrows count as volume, but not as scores: it is shot to read the setup. So it carries no score and
    // is kept as `test`, not `range`, which every average, flag and plot reads.
    score: s.tuning || !sum.arrows ? "" : String(sum.total), outOf: s.tuning || !sum.arrows ? "" : String(sum.outOf),
    condition: [s.context.wind, s.context.wind_from].filter(Boolean).join(", "),
    quality: s.post?.rating ? String(Math.ceil(s.post.rating / 2)) : "", // the logger's quality is 1 to 5; the range rating is 1 to 10
    archerReport: s.mental_pre?.goal || "", domains: [], notes: s.coach_notes || "", ramadan: false,
    ...(s.tuning ? { test: s } : { range: s }),
  };
};

// The loupe rides just above the fingertip and follows it, so the finger never reaches it and it never jumps sides.
// Only when there is no room above (finger near the top of the screen) does it sit beside the finger instead.
// fx, fy: finger in px from the target's top-left; w: target width; top: target's distance from the top of the screen.
export const loupeAt = (fx, fy, w, top) => {
  const size = Math.min(w * 0.42, 170), lift = 28, minY = 8 - top;
  const lx = Math.max(0, Math.min(w - size, fx - size / 2)), ly = fy - size - lift;
  if (ly >= minY) return { lx, ly, size };
  return { lx: fx > w / 2 ? Math.max(0, fx - size - lift) : Math.min(w - size, fx + lift), ly: Math.max(minY, fy - size / 2), size };
};
