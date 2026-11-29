import { useMemo, useState } from "react";
import { LineChart as LineChartIcon, Table2 } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const YEAR_START = 2012;
const YEAR_END = 2026;
const BEFORE = "Before 2012";
const MISSING = "No year provided";

type YearCount = { year: string; count: number };
type ChartPoint = { year: string; count: number };
type ViewMode = "chart" | "table";

/** Build the year series from live report data, normalizing legacy year labels. */
export function normalizeGraduatesByYear(data: YearCount[]): {
  chart: ChartPoint[];
  noYearCount: number;
} {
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
  if ((counts.get(BEFORE) ?? 0) > 0) {
    chart.push({ year: BEFORE, count: counts.get(BEFORE) ?? 0 });
  }

  const years = [...counts.keys()]
    .filter((key) => /^\d{4}$/.test(key))
    .sort((a, b) => Number(a) - Number(b));
  for (const year of years) {
    chart.push({ year, count: counts.get(year) ?? 0 });
  }

  return { chart, noYearCount: counts.get(MISSING) ?? 0 };
}

function TooltipContent({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ChartPoint }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;
  return (
    <div className="rounded-lg border border-border bg-card/95 px-3 py-2 shadow-lg backdrop-blur-sm">
      <p className="text-[11px] text-muted-foreground">{point.year}</p>
      <p className="text-sm font-bold text-foreground">{point.count} graduates</p>
    </div>
  );
}

export function GraduatesPerYearCard({
  data,
  numbered = false,
}: {
  data: YearCount[];
  numbered?: boolean;
}) {
  const [view, setView] = useState<ViewMode>("chart");
  const { chart, noYearCount } = useMemo(() => normalizeGraduatesByYear(data), [data]);

  const maxCount = Math.max(0, ...chart.map((point) => point.count));
  const ceiling = Math.max(80, Math.ceil(maxCount / 20) * 20);
  const ticks = Array.from({ length: ceiling / 20 + 1 }, (_, index) => index * 20);

  const tableRows = useMemo(
    () => (noYearCount > 0 ? [...chart, { year: MISSING, count: noYearCount }] : chart),
    [chart, noYearCount],
  );

  return (
    <div className="w-full min-w-0 rounded-2xl border border-[#E6DFD5] bg-card/95 p-3.5 shadow-sm">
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
          className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-border bg-muted/40 p-0.5"
        >
          <button
            type="button"
            aria-label="Line chart view"
            aria-pressed={view === "chart"}
            onClick={() => setView("chart")}
            className={`inline-flex size-8 items-center justify-center rounded-full transition-colors ${
              view === "chart"
                ? "bg-muted text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <LineChartIcon className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Table view"
            aria-pressed={view === "table"}
            onClick={() => setView("table")}
            className={`inline-flex size-8 items-center justify-center rounded-full transition-colors ${
              view === "table"
                ? "bg-muted text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Table2 className="size-4" />
          </button>
        </div>
      </div>

      {view === "chart" ? (
        <div className="mt-1.5 h-[185px] w-full">
          {chart.length === 0 ? (
            <p className="flex h-full items-center justify-center text-xs text-muted-foreground">
              No graduates match the selected filters.
            </p>
          ) : (
            <ResponsiveContainer width="100%" height={185}>
              <LineChart data={chart} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
                <CartesianGrid vertical={false} stroke="var(--muted)" strokeOpacity={0.5} />
                <XAxis
                  dataKey="year"
                  interval="preserveStartEnd"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  tickMargin={8}
                  minTickGap={12}
                />
                <YAxis
                  domain={[0, ceiling]}
                  ticks={ticks}
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  width={36}
                />
                <Tooltip cursor={{ strokeDasharray: "3 3" }} content={<TooltipContent />} />
                <Line
                  type="monotone"
                  dataKey="count"
                  stroke="#7A121C"
                  strokeWidth={2.25}
                  dot={false}
                  activeDot={{ r: 5, fill: "#7A121C", stroke: "#FFFFFF", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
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
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-foreground">
                    {row.count}
                  </td>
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

      <p className="mt-1.5 text-[11px] text-muted-foreground">
        2026 may be incomplete (partial year)
      </p>
    </div>
  );
}
