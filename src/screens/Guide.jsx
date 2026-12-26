import { guide } from "../guide";
import { Fold } from "../components/parts";

// The help topics, closed until tapped. who: "coach" | "archer".
export default function Guide({ lang, who }) {
  return (
    <div className="flex flex-col gap-3">
      {guide[lang][who].map((x) => (
        <Fold key={x.h} title={x.h}><ol className="flex list-decimal flex-col gap-2 ps-5">{x.p.map((line) => <li key={line}>{line}</li>)}</ol></Fold>
      ))}
    </div>
  );
}
