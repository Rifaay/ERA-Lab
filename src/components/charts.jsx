import { MantineProvider } from "@mantine/core";
import { BarChart, LineChart } from "@mantine/charts";

// The two "off" switches keep Mantine from injecting <style> tags, which the content policy blocks; its variables come
// from ui.css instead. The drawing is hidden from screen readers, which get the same figures as a list.
function Chart({ data, describe, children }) {
  return (
    <>
      <div dir="ltr" aria-hidden="true">
        <MantineProvider forceColorScheme="light" withCssVariables={false} withGlobalClasses={false} theme={{ fontFamily: "var(--font-body)" }}>{children}</MantineProvider>
      </div>
      <ul className="sr-only">{data.map((d, i) => <li key={i}>{describe(d)}</li>)}</ul>
    </>
  );
}

// Arrows shot by the whole team, week by week.
export function TeamChart({ title, data, describe }) {
  return (
    <Chart data={data} describe={describe}>
      <BarChart h={180} data={data} dataKey="week" series={[{ name: "n", label: title, color: "var(--blue)" }]} gridAxis="y" />
    </Chart>
  );
}

// One archer's average per arrow, session by session.
export function TrendChart({ title, data, describe }) {
  const all = data.map((d) => d.avg);
  const domain = [Math.max(0, Math.floor((Math.min(...all) - 0.2) * 2) / 2), Math.min(10, Math.ceil((Math.max(...all) + 0.2) * 2) / 2)];
  return (
    <Chart data={data} describe={describe}>
      <LineChart h={180} data={data} dataKey="day" series={[{ name: "avg", label: title, color: "var(--blue)" }]} curveType="linear" gridAxis="y" yAxisProps={{ domain }} />
    </Chart>
  );
}
