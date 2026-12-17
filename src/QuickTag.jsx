import { fill } from "./fill.js";
import { useState } from "react";
import { getReviews, saveReview } from "./storage";
import { FAULTS, toggleFault, setVerdict } from "./clips";
import Icon from "./icons";
import { Button } from "@/components/ui/button";
import { Chip, Input } from "./components/parts";


// Quick tag for one clip: good shot or fault, which faults, a short note. Every tap is saved at once.
// The full analysis (phases, body points) happens later in the Labeller on the computer.
export default function QuickTag({ id, tr, onClose }) {
  const q = tr.quick;
  const [rv, setRv] = useState(() => getReviews().find((x) => x.id === id) || null);
  const [more, setMore] = useState(false);
  if (!rv) return null;
  const keep = (next) => { setRv(next); saveReview(next); };
  const faults = more ? FAULTS : FAULTS.slice(0, 6);

  return (
    <div className="flex flex-col gap-4 rounded-lg bg-muted p-4" role="group" aria-label={q.title}>
      <div className="flex items-center justify-between gap-3">
        <b>{rv.shot?.whole ? fill(tr.clips.wholeEnd, rv.shot) : rv.shot ? fill(q.forArrow, { end: rv.shot.end, n: rv.shot.arrow, score: rv.shot.score ?? "" }) : q.unlinked}</b>
        {onClose && <Button variant="outline" className="size-11" onPress={onClose} aria-label={q.done}><Icon name="x" size={18} /></Button>}
      </div>
      <div className="flex flex-wrap gap-3">
        <Chip isSelected={rv.verdict === "good"} onChange={() => keep(setVerdict(rv, "good"))}><Icon name="check" size={16} />{q.good}</Chip>
        <Chip isSelected={rv.verdict === "fault"} onChange={() => keep(setVerdict(rv, "fault"))}>{q.fault}</Chip>
      </div>
      <div className="flex flex-wrap gap-2">
        {faults.map((f) => <Chip key={f} isSelected={rv.faults.includes(f)} onChange={() => keep(toggleFault(rv, f))}>{q.faults[FAULTS.indexOf(f)] || f}</Chip>)
          .concat(rv.faults.filter((f) => !FAULTS.includes(f)).map((f) => <Chip key={f} isSelected onChange={() => keep(toggleFault(rv, f))}>{f}</Chip>))}
        {!more && <Button variant="outline" className="h-11 rounded-full px-4" onPress={() => setMore(true)}>{q.more}</Button>}
      </div>
      <Input value={rv.notes} placeholder={q.notePh} aria-label={q.note} onChange={(e) => keep({ ...rv, notes: e.target.value, savedAt: new Date().toISOString() })} />
    </div>
  );
}
