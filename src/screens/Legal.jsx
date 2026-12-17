import { legal, UPDATED } from "../legal";
import { Box } from "../components/parts";

export default function Legal({ lang }) {
  const l = legal[lang];
  return (
    <div className="screen legal">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <h2 className="mb-0">{l.title}</h2>
        <p className="text-muted-foreground">{l.updated.replace("{date}", UPDATED)}</p>
        {l.sections.map((s) => (
          <Box key={s.h} title={s.h}>
            {s.p.map((t) => <p key={t}>{t}</p>)}
          </Box>
        ))}
      </div>
    </div>
  );
}
