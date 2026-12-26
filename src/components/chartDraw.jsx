import { MantineProvider } from "@mantine/core";
import { BarChart, LineChart } from "@mantine/charts";

// The two "off" switches keep Mantine from injecting <style> tags, which the content policy blocks; its variables come
// from ui.css instead.
export default function ChartDraw({ type, ...props }) {
  const Kind = type === "bar" ? BarChart : LineChart;
  return (
    <MantineProvider forceColorScheme={document.documentElement.classList.contains("dark") ? "dark" : "light"} withCssVariables={false} withGlobalClasses={false} theme={{ fontFamily: "var(--font-body)" }}>
      <Kind h={180} gridAxis="y" {...props} />
    </MantineProvider>
  );
}
