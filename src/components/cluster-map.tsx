import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  Pie,
  PieChart as RechartsPieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";

/** Donut with a bold centre value and a count/percentage legend beside it. */
export function DonutWithCenter({
  items,
  centerValue,
  centerLabel,
  size = 200,
  ariaLabel,
}: {
  items: { label: string; value: number }[];
  centerValue: string;
  centerLabel: string;
  size?: number;
  ariaLabel: string;
}) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const data = items.map((item) => ({ ...item }));

  return (
    <div className="flex w-full min-w-0 flex-col items-center gap-4 sm:flex-row sm:gap-6">
      <div
        className="relative shrink-0"
        style={{ width: size, height: size }}
        role="img"
        aria-label={ariaLabel}
      >
        <RechartsPieChart width={size} height={size}>
          {total > 0 ? (
            <Pie
              data={data}
              dataKey="value"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={size * 0.3}
              outerRadius={size * 0.46}
              paddingAngle={2}
              stroke="var(--card)"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {data.map((entry, index) => (
                <Cell
                  key={entry.label}
                  fill={SERIES_COLORS[index % SERIES_COLORS.length] ?? "var(--brand)"}
                />
              ))}
            </Pie>
          ) : (
            <circle cx={size / 2} cy={size / 2} r={size * 0.38} fill="var(--muted)" />
          )}
          <RechartsTooltip
            formatter={(value: number | string) => `${value}`}
            contentStyle={{ borderRadius: 8, fontSize: 11 }}
          />
        </RechartsPieChart>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-bold text-foreground">{centerValue}</span>
          <span className="text-[10px] text-muted-foreground">{centerLabel}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 space-y-2 sm:flex-1">
        {items.map((item, index) => (
          <li key={item.label} className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
            <span
              className="size-3 shrink-0 rounded-full"
              style={{ background: SERIES_COLORS[index % SERIES_COLORS.length] ?? "var(--brand)" }}
            />
            <span className="min-w-0 flex-1 break-words text-foreground">{item.label}</span>
            <span className="shrink-0 font-semibold text-muted-foreground">
              {item.value} · {total > 0 ? Math.round((item.value / total) * 100) : 0}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Horizontal employment-rate bars, sorted high to low and colour-coded. */
export function EmploymentRateByCollegeChart({
  items,
  ariaLabel,
}: {
  items: { label: string; rate: number }[];
  ariaLabel: string;
}) {
  const height = Math.max(180, items.length * 34);

  return (
    <div role="img" aria-label={ariaLabel} className="w-full min-w-0">
      {items.length === 0 ? (
        <p className="py-10 text-center text-xs text-muted-foreground">
          No college data available.
        </p>
      ) : (
        <ResponsiveContainer width="100%" height={height}>
          <BarChart
            data={items}
            layout="vertical"
            margin={{ top: 4, right: 40, bottom: 4, left: 8 }}
          >
            <XAxis
              type="number"
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              unit="%"
            />
            <YAxis
              type="category"
              dataKey="label"
              width={140}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            />
            <RechartsTooltip
              formatter={(value: number | string) => `${value}%`}
              contentStyle={{ borderRadius: 8, fontSize: 11 }}
            />
            <Bar dataKey="rate" radius={[0, 4, 4, 0]} isAnimationActive={false} barSize={18}>
              {items.map((item) => (
                <Cell
                  key={item.label}
                  fill={
                    item.rate >= 70
                      ? "var(--success)"
                      : item.rate >= 40
                        ? "var(--highlight)"
                        : "var(--brand)"
                  }
                />
              ))}
              <LabelList
                dataKey="rate"
                position="right"
                formatter={(value: number | string) => `${value}%`}
                className="fill-foreground text-[10px] font-semibold"
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

export function BarList({
  items,
  suffix = "%",
  tone = "brand",
  rowClassName = "",
}: {
  items: { label: string; value: number }[];
  suffix?: string;
  tone?: "brand" | "success" | "highlight";
  rowClassName?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const bar =
    tone === "success" ? "bg-success" : tone === "highlight" ? "bg-highlight" : "bg-brand";

  return (
    <ul className="w-full max-w-full min-w-0 space-y-3">
      {items.map((i) => (
        <li key={i.label} className={`w-full max-w-full min-w-0 ${rowClassName}`}>
          <div className="flex min-w-0 flex-col gap-1 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <span className="min-w-0 break-words text-foreground">{i.label}</span>
            <span className="shrink-0 font-semibold text-muted-foreground">
              {i.value}
              {suffix}
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full max-w-full overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full ${bar}`}
              style={{ width: `${(i.value / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

const SERIES_COLORS = ["var(--brand)", "var(--success)", "var(--highlight)", "var(--foreground)"];

export function DonutChart({
  items,
  size = 180,
}: {
  items: { label: string; value: number }[];
  size?: number;
}) {
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  const stroke = 26;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="flex w-full max-w-full min-w-0 flex-col items-center gap-4 sm:flex-row sm:gap-6">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="h-auto w-full max-w-[180px] shrink-0 -rotate-90"
        role="img"
        aria-label="Donut chart"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--muted)"
          strokeWidth={stroke}
        />
        {items.map((i, idx) => {
          const len = (i.value / total) * c;
          const seg = (
            <circle
              key={i.label}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
              strokeWidth={stroke}
              strokeDasharray={`${len} ${c - len}`}
              strokeDashoffset={-offset}
            />
          );
          offset += len;
          return seg;
        })}
      </svg>
      <ul className="w-full min-w-0 space-y-2 sm:flex-1">
        {items.map((i, idx) => (
          <li key={i.label} className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
            <span
              className="size-3 shrink-0 rounded-full"
              style={{ background: SERIES_COLORS[idx % SERIES_COLORS.length] }}
            />
            <span className="min-w-0 flex-1 break-words text-foreground">{i.label}</span>
            <span className="shrink-0 font-semibold text-muted-foreground">
              {i.value} · {Math.round((i.value / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Solid pie chart with bold percentages rendered inside each slice. */
export function PieChart({
  items,
  size = 240,
}: {
  items: { label: string; value: number }[];
  size?: number;
}) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const radius = size / 2 - 6;
  const center = size / 2;

  const slices = items
    .map((item, index) => ({ ...item, index }))
    .filter((item) => item.value > 0 && total > 0)
    .reduce<
      Array<{
        label: string;
        value: number;
        pct: number;
        path: string;
        lx: number;
        ly: number;
        color: string;
        endAngle: number;
      }>
    >((acc, item) => {
      const start = acc.length ? acc[acc.length - 1]!.endAngle : -Math.PI / 2;
      const angle = (item.value / total) * Math.PI * 2;
      const end = start + angle;
      const x1 = center + Math.cos(start) * radius;
      const y1 = center + Math.sin(start) * radius;
      const x2 = center + Math.cos(end) * radius;
      const y2 = center + Math.sin(end) * radius;
      const mid = start + angle / 2;
      acc.push({
        label: item.label,
        value: item.value,
        pct: Math.round((item.value / total) * 100),
        path: `M ${center} ${center} L ${x1} ${y1} A ${radius} ${radius} 0 ${
          angle > Math.PI ? 1 : 0
        } 1 ${x2} ${y2} Z`,
        lx: center + Math.cos(mid) * radius * 0.62,
        ly: center + Math.sin(mid) * radius * 0.62,
        color: SERIES_COLORS[item.index % SERIES_COLORS.length] ?? "var(--brand)",
        endAngle: end,
      });
      return acc;
    }, []);

  return (
    <div className="flex w-full max-w-full min-w-0 flex-col items-center gap-5 lg:flex-row lg:gap-8">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="h-auto w-full max-w-[250px] shrink-0"
        role="img"
        aria-label="Pie chart"
      >
        {slices.length === 0 ? (
          <circle cx={center} cy={center} r={radius} fill="var(--muted)" />
        ) : (
          slices.map((slice) => (
            <g key={slice.label}>
              <path d={slice.path} fill={slice.color} stroke="var(--card)" strokeWidth={2} />
              {slice.pct >= 4 && (
                <text
                  x={slice.lx}
                  y={slice.ly}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#FFFFFF"
                  fontSize={size * 0.065}
                  fontWeight={800}
                  style={{ textShadow: "0 1px 3px rgba(0,0,0,0.55)" }}
                >
                  {slice.pct}%
                </text>
              )}
            </g>
          ))
        )}
      </svg>
      <ul className="w-full min-w-0 space-y-2 lg:flex-1">
        {items.map((item, index) => (
          <li key={item.label} className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
            <span
              className="size-3 shrink-0 rounded-full"
              style={{ background: SERIES_COLORS[index % SERIES_COLORS.length] }}
            />
            <span className="min-w-0 flex-1 break-words text-foreground">{item.label}</span>
            <span className="shrink-0 font-semibold text-muted-foreground">
              {item.value} · {total > 0 ? Math.round((item.value / total) * 100) : 0}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ColumnChart({
  items,
  tone = "brand",
  barHeight = 140,
}: {
  items: { label: string; value: number }[];
  tone?: "brand" | "success" | "highlight";
  barHeight?: number;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const bar =
    tone === "success" ? "bg-success" : tone === "highlight" ? "bg-highlight" : "bg-brand";

  return (
    <div className="flex w-full min-w-0 max-w-full items-end gap-3">
      {items.map((i) => (
        <div key={i.label} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
          <span className="text-[11px] font-bold text-foreground">{i.value}</span>
          <div
            className={`w-full max-w-[56px] rounded-t-md ${bar}`}
            style={{ height: `${Math.max(8, (i.value / max) * barHeight)}px` }}
          />
          <span className="w-full break-words text-center text-[10px] leading-tight text-muted-foreground">
            {i.label}
          </span>
        </div>
      ))}
    </div>
  );
}
