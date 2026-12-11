import { useMemo, useState } from "react";
import { Table2 } from "lucide-react";

import { ChartTypeSelect } from "@/components/chart-type-select";
import { FlexibleChart } from "@/components/flexible-chart";
import type { FlexibleChartType } from "@/lib/flexible-chart";

type Category = { name: string; value: number; color?: string };
type ChartCategory = Category & { color: string; percentage: number };
type ViewMode = "chart" | "table";

const COLORS = ["#6B1D2F", "#2F5D46", "#B08D57"] as const;

export function TracerPieChartCard({
  title,
  subtitle,
  items,
  className = "",
  chartType = "pie",
  onChartTypeChange,
}: {
  title: string;
  subtitle: string;
  items: Category[];
  className?: string;
  chartType?: FlexibleChartType;
  onChartTypeChange?: (value: FlexibleChartType) => void;
}) {
  const [view, setView] = useState<ViewMode>("chart");

  const total = useMemo(() => items.reduce((sum, item) => sum + item.value, 0), [items]);
  const data = useMemo<ChartCategory[]>(
    () =>
      items.map((item, index) => ({
        ...item,
        color: item.color ?? COLORS[index % COLORS.length] ?? COLORS[0],
        percentage: total > 0 ? Math.round((item.value / total) * 100) : 0,
      })),
    [items, total],
  );

  return (
    <div
      className={`flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-[#E6DFD5] bg-card/95 p-3.5 shadow-sm ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{subtitle}</p>
        </div>
        <div
          role="group"
          aria-label={`${title} view`}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-muted/40 p-0.5"
        >
          <ChartTypeSelect
            value={chartType}
            onChange={(v) => { setView("chart"); onChartTypeChange?.(v); }}
            onOpen={() => setView("chart")}
            active={view === "chart"}
            title={title}
          />
          <button
            type="button"
            aria-label="Table view"
            aria-pressed={view === "table"}
            onClick={() => setView((v) => (v === "table" ? "chart" : "table"))}
            className={`inline-flex size-8 items-center justify-center rounded-full border transition-colors ${
              view === "table" ? "border-[#6B1D2F] bg-[#6B1D2F] text-[#FAF6EE] shadow-xs" : "border-[#B08D57] text-muted-foreground hover:text-foreground"
            }`}
          >
            <Table2 className="size-4" />
          </button>
        </div>
      </div>

      <div className="mt-1.5 w-full min-w-0 overflow-hidden print:overflow-visible">
        {view === "chart" ? (
          <div className="h-[300px] w-full" role="img" aria-label={title}>
            <FlexibleChart type={chartType} title={title} data={items.map((i) => ({ name: i.name, value: i.value }))} />
          </div>
        ) : (
          <div className="max-h-[260px] w-full overflow-y-auto rounded-lg border border-border">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-card">
                <tr className="border-b border-border text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2 font-semibold">Category</th>
                  <th className="px-3 py-2 text-right font-semibold">Count</th>
                  <th className="px-3 py-2 text-right font-semibold">Percentage</th>
                </tr>
              </thead>
              <tbody>
                {data.map((item) => (
                  <tr key={item.name} className="border-b border-border last:border-b-0">
                    <td className="px-3 py-2 text-foreground">{item.name}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{item.value}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{item.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
