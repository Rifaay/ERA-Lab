// Words for a readiness result, from the language block tr.readiness. Kept apart from readiness.js so the maths stays free of text.
import { band } from "./readiness.js";

const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

// head: "84 / 100 · Peak" or "Not enough data yet"; comp: the next competition; weak: the weakest pillar; pillars: all four for the coach.
export const readyText = (r, t) => {
  const pct = (k) => (r.pillars[k] ? Math.round(r.pillars[k].value * 100) : "–");
  return {
    head: r.score == null ? t.none : `${fill(t.score, { n: r.score })} · ${t.bands[band(r.score)]}`,
    comp: r.next ? (r.next.days === 0 ? fill(t.compToday, r.next) : fill(t.comp, { name: r.next.name, n: r.next.days })) : null,
    weak: r.weakest ? fill(t.weakest, { name: t.pillars[r.weakest] }) : null,
    tip: r.weakest ? t.tips[r.weakest] : null,
    pillars: ["load", "tech", "mind", "rubric"].map((k) => `${t.pillars[k]} ${pct(k)}`).join(" · "),
    coverage: fill(t.coverage, { n: Object.values(r.pillars).filter(Boolean).length }),
  };
};
