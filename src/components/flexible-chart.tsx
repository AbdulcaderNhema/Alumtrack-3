import { renderFlexibleChartSvg, type FlexibleChartDatum, type FlexibleChartType } from "@/lib/flexible-chart";

/** Inline responsive SVG chart rendering any FlexibleChartType inside a bounded box. */
export function FlexibleChart({ type, title, data }: { type: FlexibleChartType; title: string; data: FlexibleChartDatum[] }) {
  const svg = renderFlexibleChartSvg(type, title, data, 460, 220);
  return (
    <div className="h-full w-full">
      <div className="h-full w-full [&>svg]:h-full [&>svg]:w-full [&>svg]:overflow-visible" dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  );
}
