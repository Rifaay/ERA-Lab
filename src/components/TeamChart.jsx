import { MantineProvider } from "@mantine/core";
import { BarChart } from "@mantine/charts";

// Arrows shot by the whole team, week by week. The two "off" switches keep Mantine from injecting <style> tags, which
// the content policy blocks; its variables come from ui.css instead.
export default function TeamChart({ title, data, describe }) {
  return (
    <>
      <div dir="ltr" aria-hidden="true">
        <MantineProvider forceColorScheme="light" withCssVariables={false} withGlobalClasses={false} theme={{ fontFamily: "var(--font-body)" }}>
          <BarChart h={180} data={data} dataKey="week" series={[{ name: "n", label: title, color: "var(--blue)" }]} gridAxis="y" />
        </MantineProvider>
      </div>
      <ul className="sr-only">{data.map((d) => <li key={d.week}>{describe(d)}</li>)}</ul>
    </>
  );
}
