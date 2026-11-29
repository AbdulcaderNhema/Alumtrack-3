import { useMemo, useState } from "react";
import { PieChart as PieChartIcon, Table2 } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

type Category = { label: string; value: number };
type ViewMode = "pie" | "table";

const COLORS = ["var(--brand)", "var(--success)", "var(--highlight)", "var(--foreground)"];

function colorAt(index: number): string {
  return COLORS[index % COLORS.length] ?? "var(--brand)";
}

type SliceLabelProps = {
  cx?: number;
  cy?: number;
  midAngle?: number;
  percent?: number;
  innerRadius?: number;
  outerRadius?: number;
};

function SliceLabel(props: unknown) {
  const { cx, cy, midAngle, percent, innerRadius, outerRadius } = props as SliceLabelProps;
  if (cx === undefined || cy === undefined || midAngle === undefined) return null;
  if (percent === undefined || percent < 0.05) return null;

  const radius = ((innerRadius ?? 0) + (outerRadius ?? 0)) / 2;
  const radians = -midAngle * (Math.PI / 180);
  const x = cx + Math.cos(radians) * radius * 0.62;
  const y = cy + Math.sin(radians) * radius * 0.62;

  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      dominantBaseline="central"
      fill="#FFFFFF"
      fontSize={13}
      fontWeight={800}
      style={{ textShadow: "0 1px 3px rgba(0,0,0,0.55)" }}
    >
      {Math.round(percent * 100)}%
    </text>
  );
}

function ChartTooltip(props: unknown) {
  const payload = props as {
    active?: boolean;
    payload?: Array<{ name?: string; value?: number; payload?: Category & { percentage: number } }>;
  };
  if (!payload.active || !payload.payload || payload.payload.length === 0) return null;
  const entry = payload.payload[0];
  if (!entry) return null;
  const item = entry.payload ?? { label: entry.name ?? "", value: entry.value ?? 0, percentage: 0 };
  return (
    <div className="rounded-lg border border-border bg-card/95 px-3 py-2 shadow-lg backdrop-blur-sm">
      <p className="text-[11px] text-muted-foreground">{item.label}</p>
      <p className="text-sm font-bold text-foreground">
        {item.value} graduate{item.value === 1 ? "" : "s"} · {item.percentage}%
      </p>
    </div>
  );
}

export function TracerPieChartCard({
  title,
  subtitle,
  items,
  className = "",
}: {
  title: string;
  subtitle: string;
  items: Category[];
  className?: string;
}) {
  const [view, setView] = useState<ViewMode>("pie");

  const total = useMemo(() => items.reduce((sum, item) => sum + item.value, 0), [items]);
  const data = useMemo(
    () =>
      items.map((item) => ({
        ...item,
        percentage: total > 0 ? Math.round((item.value / total) * 100) : 0,
      })),
    [items, total],
  );
  const chartData = useMemo(() => data.filter((item) => item.value > 0), [data]);
  const singleFullSlice = chartData.length === 1;

  return (
    <div
      className={`flex w-full min-w-0 flex-col rounded-2xl border border-[#E6DFD5] bg-card/95 p-3.5 shadow-sm ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{subtitle}</p>
        </div>
        <div
          role="group"
          aria-label={`${title} view`}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-border bg-muted/40 p-0.5"
        >
          <button
            type="button"
            aria-label="Pie chart view"
            aria-pressed={view === "pie"}
            onClick={() => setView("pie")}
            className={`inline-flex size-8 items-center justify-center rounded-full transition-colors ${
              view === "pie"
                ? "bg-muted text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <PieChartIcon className="size-4" />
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

      <div className="mt-1.5 flex w-full min-w-0 items-start">
        {view === "pie" ? (
          total === 0 ? (
            <div className="flex w-full items-center justify-center gap-3">
              <div className="flex size-[188px] shrink-0 items-center justify-center rounded-full border-2 border-dashed border-border bg-muted/30">
                <span className="text-xs text-muted-foreground">No matching records</span>
              </div>
              <ul className="flex min-w-0 flex-col gap-1.5 text-[11px] leading-tight">
                {data.map((item, index) => (
                  <li key={item.label} className="flex items-center gap-3 text-[11px]">
                    <span
                      className="size-3 shrink-0 rounded-full"
                      style={{ background: colorAt(index) }}
                    />
                    <span className="min-w-0 break-words text-foreground">{item.label}</span>
                    <span className="shrink-0 font-semibold text-muted-foreground">0</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex w-full flex-col items-center gap-3 lg:flex-row lg:items-center lg:gap-3">
              <div className="h-[200px] w-[215px] shrink-0" role="img" aria-label={title}>
                <ResponsiveContainer width={215} height={200}>
                  <PieChart>
                    {singleFullSlice ? (
                      <Pie
                        data={[{ name: chartData[0]?.label ?? "", value: 1 }]}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={0}
                        outerRadius={94}
                        startAngle={90}
                        endAngle={-270}
                        stroke="#FAF7F0"
                        strokeWidth={2}
                        isAnimationActive
                        animationDuration={450}
                        label={SliceLabel}
                        labelLine={false}
                      >
                        <Cell fill={colorAt(0)} />
                      </Pie>
                    ) : (
                      <Pie
                        data={chartData}
                        dataKey="value"
                        nameKey="label"
                        cx="50%"
                        cy="50%"
                        innerRadius={0}
                        outerRadius={94}
                        startAngle={90}
                        endAngle={-270}
                        stroke="#FAF7F0"
                        strokeWidth={2}
                        isAnimationActive
                        animationDuration={450}
                        label={SliceLabel}
                        labelLine={false}
                      >
                        {chartData.map((item, index) => (
                          <Cell key={item.label} fill={colorAt(index)} />
                        ))}
                      </Pie>
                    )}
                    <Tooltip content={<ChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="flex min-w-0 flex-col gap-1.5 text-[11px] leading-tight">
                {data.map((item, index) => (
                  <li
                    key={item.label}
                    className="flex min-w-0 items-center gap-3 text-[11px] leading-tight"
                  >
                    <span
                      className="size-3 shrink-0 rounded-full"
                      style={{ background: colorAt(index) }}
                    />
                    <span className="min-w-0 break-words text-foreground">{item.label}</span>
                    <span className="shrink-0 font-semibold text-muted-foreground">
                      {item.value}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )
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
                  <tr key={item.label} className="border-b border-border last:border-b-0">
                    <td className="px-3 py-2 text-foreground">{item.label}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {item.value}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                      {item.percentage}%
                    </td>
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
