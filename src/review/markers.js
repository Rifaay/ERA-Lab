// Correcting tracked points. A plain function, tested in Node (markers.test.js).

// The coach moved a tracked point on frame f. The frames tracked since the previous mark of the coach's lean towards
// the correction (none at that mark, all of it at f), and the frames after f up to the next mark lean back out of it,
// so one fix repairs the drift around it. m: { frame: [x, y, kind] }; kind "m" is the coach's, others are tracked.
export function blendCorrection(m, f, x, y) {
  const old = m[f], frames = Object.keys(m).map(Number).sort((a, b) => a - b);
  m[f] = [x, y, "m"];
  if (!old || old[2] === "m") return m;
  const ex = x - old[0], ey = y - old[1];
  const prev = frames.filter((g) => g < f && m[g][2] === "m").pop();
  const next = frames.find((g) => g > f && m[g][2] === "m");
  const run = (g) => m[g] && m[g][2] !== "m";
  const near = (from, to, step) => { const out = []; for (let g = from; g !== to && run(g); g += step) out.push(g); return out; }; // tracked frames touching f
  const before = near(f - 1, prev ?? -1, -1), after = near(f + 1, next ?? Infinity, 1);
  const shift = (g, w) => { m[g] = [+(m[g][0] + ex * w).toFixed(5), +(m[g][1] + ey * w).toFixed(5), m[g][2]]; };
  // Only towards a side that has a mark of the coach's: with none (AI tracking finds each frame on its own), the
  // other frames were found independently and stay as they are.
  if (prev != null) before.forEach((g) => shift(g, (g - prev) / (f - prev)));
  if (next != null) after.forEach((g) => shift(g, (next - g) / (next - f)));
  return m;
}
