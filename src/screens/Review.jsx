import { useState } from "react";
import Labeller from "../review/Labeller";
import { getUi, setUi } from "../ui";

// Video tab → a clip → its analysis. The clip chosen in Clips is remembered, so a reload reopens it.
// "Compare with…" hands the pair to the Compare screen; a clip with no marked release opens here to be marked.
export default function Review({ selectedId, tr, lang, onBack, onGo }) {
  const [id, setId] = useState(() => getUi().labClip || "");
  const open = (clip) => { setUi({ labClip: clip }); setId(clip); };
  const compare = (a, b) => { setUi({ cmpA: a, cmpB: b }); onGo("compare"); };
  return <Labeller key={id} clipId={id} tr={tr} lang={lang} selectedId={selectedId} onBack={onBack} onCompare={compare} onOpenClip={open} onForm={() => onGo("form")} />;
}
