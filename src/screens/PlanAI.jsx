import { useMemo, useState } from "react";
import Sheet, { closeSheet } from "../Sheet";
import { Button } from "@/components/ui/button";
import { Badge, Field, Select, Textarea, Input } from "../components/parts";
import { fill } from "../fill.js";
import { COLORS, warnings, short, weekStart } from "../plan";
import { available, requestDraft, applyDraft, groupWeeks } from "../planAi";

const TONE = { strong: "teal", moderate: "teal", guidance: "blue", weak: "gray", none: "amber" };

// The label every decision wears: how strong its best source is, and whether archers or other sports were studied.
function Evidence({ ev, t }) {
  return <span className="flex flex-wrap gap-1.5">
    <Badge tone={TONE[ev.level]}>{t.evidence[ev.level]}</Badge>
    {ev.level !== "none" && <Badge>{ev.archery ? t.archers : t.otherSports}</Badge>}
  </span>;
}

function Decision({ d, t }) {
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border p-3">
      <span>{d.text}</span>
      <Evidence ev={d.evidence} t={t} />
      {d.refs.length > 0 && <details>
        <summary className="min-h-11 cursor-pointer text-sm font-semibold leading-[2.75rem]">{fill(t.sources, { n: d.refs.length })}</summary>
        <ul className="flex flex-col gap-2 pb-2 text-sm text-muted-foreground">{d.refs.map((r) => <li key={r.id}><b className="text-foreground">{r.cite}</b><br />{r.design}</li>)}</ul>
      </details>}
    </li>
  );
}

// The coach writes what they want; the AI drafts; the coach reads the sources and decides. Nothing is saved until "Use this plan".
export default function PlanAI({ plan, year, lang, pl, onApply, onClosed }) {
  const t = pl.ai;
  const [form, setForm] = useState({ text: "", hours: "", level: "" });
  const [st, setSt] = useState({ phase: "form" }); // form | wait | error | draft
  const draft = st.draft;
  const preview = useMemo(() => (draft ? applyDraft(plan, draft) : null), [draft, plan]);
  const checks = useMemo(() => (preview ? warnings(preview, year).filter((x) => draft.weeks.some((w) => Math.abs(w.week - x.week) <= 1)) : []), [preview, draft, year]);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const ask = async () => {
    if (!form.text.trim()) return setSt({ phase: "error", code: "empty" });
    setSt({ phase: "wait" });
    try {
      const comps = (plan.comps || []).filter((c) => c.date?.startsWith(String(year))).map((c) => ({ priority: c.priority, date: c.date }));
      setSt({ phase: "draft", draft: await requestDraft({ text: form.text, year, comps, hoursPerWeek: form.hours === "" ? null : +form.hours, level: form.level || null, lang }) });
    } catch (e) { setSt({ phase: "error", code: e.code || "other" }); }
  };
  const use = () => { onApply(preview); closeSheet(); };

  return (
    <Sheet label={t.title} closeLabel={t.close} lang={lang} onClosed={onClosed}>
      <div className="flex flex-col gap-4 p-5">
        <h2 className="mb-0">{t.title}</h2>

        {st.phase !== "draft" && <>
          <p className="text-sm text-muted-foreground">{t.intro}</p>
          <p className="text-sm text-muted-foreground">{t.privacy}</p>
          {!available() && <p role="alert" className="font-semibold text-destructive">{t.needSignIn}</p>}
          <Field label={t.text}><Textarea rows={7} value={form.text} onChange={set("text")} placeholder={t.textPh} maxLength={4000} dir="auto" disabled={st.phase === "wait"} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.hours}><Input type="number" inputMode="decimal" min="0" max="40" value={form.hours} onChange={set("hours")} disabled={st.phase === "wait"} /></Field>
            <Field label={t.level}><Select value={form.level} onChange={set("level")} disabled={st.phase === "wait"}><option value="" />{Object.entries(t.levels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          </div>
          {st.phase === "error" && <p role="alert" className="font-semibold text-destructive">{t.errors[st.code] || t.errors.other}</p>}
          {st.phase === "wait" && <p role="status" className="text-sm text-muted-foreground">{t.asking}</p>}
          <Button className="h-12" onPress={ask} isDisabled={st.phase === "wait" || !available()}>{t.ask}</Button>
        </>}

        {draft && <>
          <p>{draft.summary}</p>
          <p className="text-sm text-muted-foreground">{t.disclaimer}</p>

          {draft.questions.length > 0 && <section className="flex flex-col gap-2 rounded-xl bg-amber-50 p-3">
            <h3 className="mb-0 text-base">{t.needsYou}</h3>
            <ul className="list-disc ps-5">{draft.questions.map((q) => <li key={q}>{q}</li>)}</ul>
          </section>}

          {draft.decisions.length > 0 && <section className="flex flex-col gap-2">
            <h3 className="mb-0 text-base">{t.decisions}</h3>
            <ul className="flex flex-col gap-2">{draft.decisions.map((d) => <Decision key={d.text} d={d} t={t} />)}</ul>
          </section>}

          <section className="flex flex-col gap-2">
            <h3 className="mb-0 text-base">{t.checks}</h3>
            {checks.length ? <ul className="flex flex-col gap-1 font-semibold text-destructive">{checks.map((x) => <li key={x.key}>{fill(pl.warn[x.kind], x)}</li>)}</ul> : <p className="text-sm text-muted-foreground">{t.checksNone}</p>}
          </section>

          <details>
            <summary className="min-h-11 cursor-pointer text-base font-bold leading-[2.75rem]">{t.weeksTitle} ({draft.weeks.length})</summary>
            <ul className="flex flex-col gap-1.5 pb-2">{groupWeeks(draft.weeks).map((g) => (
              <li key={g.from} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <i className="size-3 rounded-sm" style={{ background: COLORS[g.phase] }} />
                <b>{g.from === g.to ? fill(t.week, { n: g.from }) : fill(t.weeks, { from: g.from, to: g.to })}</b>
                <span>{pl.phases[g.phase]}</span>
                <small className="text-muted-foreground">{short(lang, weekStart(year, g.from))} · {g.min === g.max ? fill(t.arrows, { n: g.min }) : fill(t.arrowsRange, { min: g.min, max: g.max })}</small>
              </li>))}</ul>
          </details>

          {draft.alternatives.length > 0 && <details>
            <summary className="min-h-11 cursor-pointer text-base font-bold leading-[2.75rem]">{t.alternatives} ({draft.alternatives.length})</summary>
            <ul className="flex flex-col gap-2 pb-2">{draft.alternatives.map((a) => (
              <li key={a.name} className="flex flex-col gap-2 rounded-xl border border-border p-3"><b>{a.name}</b><span>{a.tradeoff}</span><Evidence ev={a.evidence} t={t} />
                {a.refs.length > 0 && <small className="text-muted-foreground">{a.refs.map((r) => r.cite).join(" · ")}</small>}</li>))}</ul>
          </details>}

          <Button className="h-12 text-base" onPress={use}>{t.use}</Button>
          <p className="text-sm text-muted-foreground">{t.useNote}</p>
          <Button variant="outline" className="h-11" onPress={() => setSt({ phase: "form" })}>{t.again}</Button>
        </>}
      </div>
    </Sheet>
  );
}
