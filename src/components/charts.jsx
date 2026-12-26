import { lazy, Suspense } from "react";

// The chart library is the app's heaviest part, so it loads with the first chart. If it can't be fetched, the list
// below still says the figures.
const Draw = lazy(() => import("./chartDraw.jsx").catch(() => ({ default: () => null })));

// The drawing is hidden from screen readers, which get the same figures as a list.
function Chart({ data, describe, ...draw }) {
  return (
    <>
      <div dir="ltr" aria-hidden="true" className="min-h-[180px]">
        <Suspense><Draw data={data} {...draw} /></Suspense>
      </div>
      <ul className="sr-only">{data.map((d, i) => <li key={i}>{describe(d)}</li>)}</ul>
    </>
  );
}

// Arrows shot by the whole team, week by week.
export function TeamChart({ title, data, describe }) {
  return <Chart data={data} describe={describe} type="bar" dataKey="week" series={[{ name: "n", label: title, color: "var(--blue-ink)" }]} />;
}

// One archer's average per arrow, session by session.
export function TrendChart({ title, data, describe }) {
  const all = data.map((d) => d.avg);
  const domain = [Math.max(0, Math.floor((Math.min(...all) - 0.2) * 2) / 2), Math.min(10, Math.ceil((Math.max(...all) + 0.2) * 2) / 2)];
  return <Chart data={data} describe={describe} type="line" dataKey="day" series={[{ name: "avg", label: title, color: "var(--blue-ink)" }]} curveType="linear" yAxisProps={{ domain }} />;
}
