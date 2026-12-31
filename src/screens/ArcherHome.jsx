import { fill } from "../fill.js";
import { getSessions, getRange } from "../storage";
import { summary, scoreValue, scoredEnds } from "../range";
import { dispersion } from "../overview";
import { isoDay, addDays, planWeek, planWeekStart, arrowsByDay } from "../stats";
import { dayFilled } from "../plan";
import useSharedPlans from "../useSharedPlans";
import CheckInButton from "../CheckInButton";
import { myLink } from "../archer";
import { configured } from "../sync";
import TargetFace from "../TargetFace";
import FaceRings from "../FaceRings";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Figure, Tile, MiniColumns } from "../components/parts";

// The archer's app → Today: the last session's arrows on the face, today's plan, this week's arrows and the next
// competition. Each tile opens the screen it comes from.
export default function ArcherHome({ tr, lang, selectedId, onGo, onCall }) {
  const d = tr.dash, p = tr.archerPlan, loc = lang === "ar" ? "ar-EG" : "en-GB";
  const { rows } = useSharedPlans();
  const today = isoDay(new Date()), year = +today.slice(0, 4);
  const plan = rows.find((r) => r.year === year), data = plan?.data || {}, days = data.days || {};
  const sessions = getSessions().filter((s) => s.athleteId === selectedId);
  const last = sessions.filter((s) => s.range).sort((a, b) => b.range.start_ms - a.range.start_ms)[0]?.range;
  const pattern = last && dispersion(last), sum = last && summary(last);

  const weekday = (iso) => { const [y, m, n] = iso.split("-").map(Number); return new Date(y, m - 1, n).toLocaleDateString(loc, { weekday: "narrow" }); };
  const bars = (list, count) => list.map((iso) => ({ key: iso, iso, n: count(iso), label: weekday(iso), now: iso === today }));
  const words = (x) => `${weekday(x.iso)} ${x.n}`;

  const day = days[today];
  const planned = !rows.length ? d.noPlan : dayFilled(day) ? [day.focus, +day.arrows ? fill(p.arrows, { n: day.arrows }) : ""].filter(Boolean).join(" · ") || day.note : d.none;
  const w = planWeek(today), shot = arrowsByDay(sessions);
  const week = Array.from({ length: 7 }, (_, i) => addDays(planWeekStart(year, w), i)).filter((iso) => planWeek(iso) === w && iso.startsWith(String(year)));
  const done = week.reduce((t, iso) => t + (shot[iso] || 0), 0), target = +data.targets?.[w]?.arrows || 0;
  const comp = rows.flatMap((r) => r.data?.comps || []).filter((c) => c.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const left = comp && Math.round((Date.parse(comp.date) - Date.parse(today)) / 864e5);

  return (
    <div className="screen">
      <div className="mx-auto flex w-full !max-w-3xl flex-col gap-4">
        <h2 className="mb-0">{new Date().toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long" })}</h2>
        {configured && <Button variant="outline" className="h-12 w-full text-base font-bold" onPress={onCall}>{tr.call.join}</Button>}
        {myLink() && <CheckInButton tr={tr} />}
        <div className="grid grid-cols-2 gap-3">
          <Tile wide label={d.last} onPress={() => onGo("results")}
            sub={!last ? d.noSession : !pattern.arrows.length ? d.scoresOnly : `${new Date(last.start_ms).toLocaleDateString(loc, { day: "numeric", month: "short" })} · ${last.context.distance_m} m`}>
            <span className="viz flex items-center gap-4">
              <TargetFace face={last?.context.face || "122"} arrows={pattern?.arrows || []} groups={pattern?.groups || []} fit className="size-32 shrink-0" label={d.last} />
              {last && (
                <span className="flex min-w-0 flex-1 flex-col gap-2">
                  <Figure className="text-5xl leading-none">{sum.total}</Figure>
                  <span className="text-xs text-muted-foreground">{d.perEnd}</span>
                  <MiniColumns data={scoredEnds(last).filter((e) => e.arrows.length).slice(-12).map((e) => ({ key: e.end, end: e.end, n: e.arrows.reduce((t, a) => t + scoreValue(a.score), 0) }))}
                    describe={(x) => `${x.end}: ${x.n}`} />
                </span>
              )}
            </span>
          </Tile>
          <Tile label={d.plan} onPress={() => onGo("plan")} sub={plan ? d.next7 : null}>
            <Figure className="text-xl">{planned}</Figure>
            {plan && <MiniColumns data={bars(Array.from({ length: 7 }, (_, i) => addDays(today, i)), (iso) => +days[iso]?.arrows || 0)} describe={words} />}
          </Tile>
          <Tile label={d.week} value={done} onPress={() => onGo("results")} sub={target ? fill(d.ofPlan, { done, n: target }) : fill(d.arrows, { n: done })}>
            <MiniColumns data={bars(week, (iso) => shot[iso] || 0)} describe={words} />
            {target > 0 && <Progress aria-label={fill(d.ofPlan, { done, n: target })} value={Math.min(100, (100 * done) / target)} />}
          </Tile>
          <Tile wide className="relative overflow-hidden" label={d.comp} value={comp ? (left || null) : null} onPress={() => onGo("plan")}
            sub={comp ? fill(left === 0 ? d.compToday : left === 1 ? d.day : d.days, { name: `${comp.priority} · ${comp.name}` }) : d.noComp}>
            <svg className="viz-rings" viewBox="-100 -100 200 200" aria-hidden="true"><FaceRings face="122" /></svg>
          </Tile>
        </div>
        <Button className="h-12 w-full text-base font-bold" onPress={() => onGo("range")}>{getRange().live ? d.cont : d.start}</Button>
      </div>
    </div>
  );
}
