// Where the sheet comes to rest: h its height when let go, v the finger's speed downward in px per ms, full the most it
// can be. A flick counts as the distance it would still have covered.
export const snapTo = (h, v, full) => {
  const end = h - v * 200, stops = [["closed", 0], ["half", full / 2], ["full", full]];
  return stops.reduce((a, b) => (Math.abs(b[1] - end) < Math.abs(a[1] - end) ? b : a))[0];
};
