import { useMemo, useState } from "react";
import { Table2 } from "lucide-react";

import { ChartTypeSelect } from "@/components/chart-type-select";
import { FlexibleChart } from "@/components/flexible-chart";
import type { FlexibleChartType } from "@/lib/flexible-chart";

const YEAR_START = 2012;
const YEAR_END = 2026;
const BEFORE = "Before 2012";
const MISSING = "No year provided";

type YearCount = { year: string; count: number };
type ChartPoint = { year: string; count: number };
type ViewMode = "chart" | "table";

/** Build the year series from live report data, normalizing legacy year labels. */
export function normalizeGraduatesByYear(data: YearCount[]): { chart: ChartPoint[]; noYearCount: number } {
  const counts = new Map<string, number>();

  for (const row of data) {
    const raw = (row.year ?? "").trim();
    const parsed = Number(raw);
    let label: string;

    if (!raw || !Number.isFinite(parsed)) {
      label = MISSING;
    } else if (parsed < YEAR_START) {
      label = BEFORE;
    } else if (parsed > YEAR_END) {
      label = String(Math.floor(parsed));
    } else {
      label = String(Math.floor(parsed));
    }
    counts.set(label, (counts.get(label) ?? 0) + Math.max(0, row.count));
  }

  const chart: ChartPoint[] = [];
  if ((counts.get(BEFORE) ?? 0) > 0) chart.push({ year: BEFORE, count: counts.get(BEFORE) ?? 0 });

  const years = [...counts.keys()].filter((key) => /^\d{4}$/.test(key)).sort((a, b) => Number(a) - Number(b));
  for (const year of years) chart.push({ year, count: counts.get(year) ?? 0 });

  return { chart, noYearCount: counts.get(MISSING) ?? 0 };
}

export function GraduatesPerYearCard({
  data,
  numbered = false,
  chartType = "line",
  onChartTypeChange,
}: {
  data: YearCount[];
  numbered?: boolean;
  chartType?: FlexibleChartType;
  onChartTypeChange?: (value: FlexibleChartType) => void;
}) {
  const [view, setView] = useState<ViewMode>("chart");
  const { chart, noYearCount } = useMemo(() => normalizeGraduatesByYear(data), [data]);

  const tableRows = useMemo(
    () => (noYearCount > 0 ? [...chart, { year: MISSING, count: noYearCount }] : chart),
    [chart, noYearCount],
  );

  return (
    <div className="w-full min-w-0 overflow-hidden rounded-2xl border border-[#E6DFD5] bg-card/95 p-3.5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">
            {numbered ? "1. No. of graduates per year" : "No. of graduates per year"}
          </h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">Graduates by Year graduated</p>
        </div>
        <div
          role="group"
          aria-label="Graduates per year view"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-muted/40 p-0.5"
        >
          <ChartTypeSelect
            value={chartType}
            onChange={(v) => { setView("chart"); onChartTypeChange?.(v); }}
            onOpen={() => setView("chart")}
            active={view === "chart"}
            title="Graduates per year"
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

      {view === "chart" ? (
        <div className="mt-1.5 h-[300px] w-full">
          {chart.length === 0 ? (
            <p className="flex h-full items-center justify-center text-xs text-muted-foreground">
              No graduates match the selected filters.
            </p>
          ) : (
            <FlexibleChart
              type={chartType}
              title="1. No. of graduates per year"
              data={chart.map((point) => ({ name: point.year, value: point.count }))}
            />
          )}
        </div>
      ) : (
        <div className="mt-1.5 h-[185px] w-full overflow-y-auto rounded-lg border border-border">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-card">
              <tr className="border-b border-border text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-2 font-semibold">Year graduated</th>
                <th className="px-3 py-2 text-right font-semibold">Graduates</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map((row) => (
                <tr key={row.year} className="border-b border-border last:border-b-0">
                  <td className="px-3 py-2 text-foreground">{row.year}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-foreground">{row.count}</td>
                </tr>
              ))}
              {tableRows.length === 0 && (
                <tr>
                  <td colSpan={2} className="px-3 py-6 text-center text-muted-foreground">
                    No graduates match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-0 text-[11px] leading-none text-muted-foreground">2026 may be incomplete (partial year)</p>
    </div>
  );
}
