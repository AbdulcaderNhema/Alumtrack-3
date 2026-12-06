import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { LineChart as LineChartIcon, LogIn, LogOut, Table2 } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { AdminShell } from "@/components/admin-shell";
import { LocationCombobox } from "@/components/location-combobox";
import { getSystemUsageData } from "@/lib/usage.functions";

export const Route = createFileRoute("/admin/system-usage")({
  head: () => ({
    meta: [
      { title: "System Usage - AlumTrack Admin" },
      {
        name: "description",
        content: "Authentication telemetry and complete login/logout access logs.",
      },
    ],
  }),
  loader: async () => getSystemUsageData(),
  component: SystemUsagePage,
});

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function LoginTooltip(props: unknown) {
  const tooltip = props as {
    active?: boolean;
    payload?: Array<{ payload?: { date?: string; count?: number } }>;
  };
  if (!tooltip.active || !tooltip.payload || tooltip.payload.length === 0) return null;
  const point = tooltip.payload[0]?.payload;
  if (!point) return null;
  const count = point.count ?? 0;
  return (
    <div className="rounded-lg border border-border bg-card/95 px-3 py-2 shadow-lg backdrop-blur-sm">
      <p className="text-[11px] text-muted-foreground">{point.date}</p>
      <p className="text-sm font-bold text-foreground">
        {count} {count === 1 ? "login" : "logins"}
      </p>
    </div>
  );
}

function SystemUsagePage() {
  const data = Route.useLoaderData();
  const usage = data.ok ? data.usage : null;
  const logs = usage?.accessLogs ?? [];
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [day, setDay] = useState("");
  const [role, setRole] = useState("");
  const [chartView, setChartView] = useState<"chart" | "table">("chart");

  const yearOptions = useMemo(() => {
    const years = logs.map((log) => log.date.slice(0, 4)).filter(Boolean);
    return [...new Set(years)].sort((a, b) => b.localeCompare(a)).map((label) => ({ label }));
  }, [logs]);
  const monthIndex = month
    ? MONTHS.findIndex((name) => name.toLowerCase().startsWith(month.trim().toLowerCase()))
    : -1;

  const filtered = useMemo(
    () =>
      logs.filter((log) => {
        const [y, m, d] = log.date.split("-");
        if (year && y !== year.trim()) return false;
        if (monthIndex >= 0 && m !== String(monthIndex + 1).padStart(2, "0")) return false;
        if (day && d !== day.trim().padStart(2, "0")) return false;
        if (role && log.role !== role) return false;
        return true;
      }),
    [logs, year, month, day, monthIndex, role],
  );

  // ---- KPIs computed from the currently filtered access logs (Asia/Manila) ----
  const isFiltered = Boolean(
    year.trim() || month.trim() || day.trim() || role.trim() || monthIndex >= 0,
  );
  // Card 1: distinct users (matching active filters / role) whose latest recorded action is Login.
  const activeLoginUsers = useMemo(() => {
    const latestByUser = new Map<string, string>();
    for (const log of filtered) {
      const key = log.userId ?? log.user;
      if (!latestByUser.has(key)) latestByUser.set(key, log.action);
    }
    let count = 0;
    for (const action of latestByUser.values()) if (action === "Login") count += 1;
    return count;
  }, [filtered]);
  const filteredLoginEvents = useMemo(() => filtered.filter((log) => log.action === "Login"), [filtered]);
  const uniqueFilteredUsers = useMemo(() => {
    const keys = new Set<string>();
    for (const log of filteredLoginEvents) keys.add(log.userId ?? log.user);
    return keys.size;
  }, [filteredLoginEvents]);
  const totalAccessLogs = usage?.totalAccessLogs ?? logs.length;

  // Logins per day from the access log timestamps (Asia/Manila dates).
  const loginsByDay = useMemo(() => {
    const counts = new Map<string, number>();
    for (const log of logs) {
      if (log.action !== "Login") continue;
      counts.set(log.date, (counts.get(log.date) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-14);
  }, [logs]);
  const loginChartData = loginsByDay.map(([date, count]) => ({
    date,
    label: date.slice(5),
    count,
  }));
  const maxDay = Math.max(20, ...loginChartData.map((point) => point.count));
  const loginCeiling = Math.ceil(maxDay / 20) * 20;
  const loginTicks = Array.from({ length: loginCeiling / 20 + 1 }, (_, index) => index * 20);

  return (
    <AdminShell
      title="System Usage"
      subtitle="Authentication sessions and historical access logs - not employment location data."
    >
      {!data.ok && (
        <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700">
          {data.message}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Active login sessions" value={activeLoginUsers} />
        <Metric
          label={isFiltered ? "Unique users (filtered)" : "Logins today"}
          value={isFiltered ? uniqueFilteredUsers : (usage?.loginsToday ?? 0)}
        />
        <Metric
          label={isFiltered ? "Login events (filtered)" : "Logins (last 7 days)"}
          value={isFiltered ? filteredLoginEvents.length : (usage?.loginsLast7Days ?? 0)}
        />
        <Metric
          label={isFiltered ? "Matching access logs" : "Total access logs"}
          value={isFiltered ? filtered.length : totalAccessLogs}
        />
      </div>

      <div className="mt-4 rounded-lg border border-border bg-card p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Logins per day</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Daily authentication activity</p>
          </div>
          <div
            role="group"
            aria-label="Logins per day view"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-border bg-muted/40 p-0.5"
          >
            <button
              type="button"
              aria-label="Line chart view"
              aria-pressed={chartView === "chart"}
              onClick={() => setChartView("chart")}
              className={`inline-flex size-8 items-center justify-center rounded-full transition-colors ${
                chartView === "chart"
                  ? "bg-muted text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LineChartIcon className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Table view"
              aria-pressed={chartView === "table"}
              onClick={() => setChartView("table")}
              className={`inline-flex size-8 items-center justify-center rounded-full transition-colors ${
                chartView === "table"
                  ? "bg-muted text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Table2 className="size-4" />
            </button>
          </div>
        </div>

        {loginChartData.length === 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">No login records yet.</p>
        ) : chartView === "chart" ? (
          <div className="mt-1.5 h-[185px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={loginChartData} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
                <CartesianGrid vertical={false} stroke="var(--muted)" strokeOpacity={0.5} />
                <XAxis
                  dataKey="label"
                  interval="preserveStartEnd"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  tickMargin={8}
                  minTickGap={12}
                />
                <YAxis
                  domain={[0, loginCeiling]}
                  ticks={loginTicks}
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  width={36}
                />
                <Tooltip cursor={{ strokeDasharray: "3 3" }} content={<LoginTooltip />} />
                <Line
                  type="monotone"
                  dataKey="count"
                  stroke="#7A121C"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 5, fill: "#7A121C", stroke: "#FFFFFF", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="mt-1.5 max-h-[220px] overflow-y-auto rounded-lg border border-border">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#FAF7F0]">
                <tr className="border-b border-border text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2 font-semibold">Date</th>
                  <th className="px-3 py-2 text-right font-semibold">Logins</th>
                </tr>
              </thead>
              <tbody>
                {loginChartData.map((point) => (
                  <tr key={point.date} className="border-b border-border last:border-b-0">
                    <td className="px-3 py-2 text-foreground">{point.date}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-foreground">
                      {point.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-4 rounded-lg border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Access logs ({filtered.length} of {usage?.totalAccessLogs ?? logs.length})
          </h2>
          {!usage?.canViewAccessLogs && (
            <span className="text-[11px] text-muted-foreground">Available to Head Admins</span>
          )}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-5">
          <LocationCombobox
            label="Year"
            value={year}
            onChange={(v) => setYear(v.trim())}
            options={yearOptions}
            placeholder="All years"
            sortOptions={false}
          />
          <LocationCombobox
            label="Month"
            value={month}
            onChange={(v) => setMonth(v.trim())}
            options={MONTHS.map((name) => ({ label: name }))}
            placeholder="All months"
            sortOptions={false}
          />
          <LocationCombobox
            label="Role"
            value={role}
            onChange={(v) => setRole(v.trim())}
            options={[{ label: "Admin" }, { label: "Alumni" }]}
            placeholder="All roles"
            sortOptions={false}
          />
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Day
            </label>
            <input
              type="number"
              min={1}
              max={31}
              value={day}
              onChange={(e) => setDay(e.target.value)}
              placeholder="All days"
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-brand"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => {
                setYear("");
                setMonth("");
                setDay("");
                setRole("");
              }}
              className="w-full rounded-md border border-border px-3 py-2 text-xs font-semibold hover:border-brand"
            >
              Clear filters
            </button>
          </div>
        </div>
        <div className="mt-3 max-h-[520px] overflow-y-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="sticky top-0 z-10 bg-[#FAF7F0] text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-semibold">Date / time</th>
                <th className="px-3 py-2 font-semibold">User</th>
                <th className="px-3 py-2 font-semibold">Role</th>
                <th className="px-3 py-2 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((log) => (
                <tr key={log.id}>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {log.date} {log.clock}
                  </td>
                  <td className="px-3 py-2 font-medium">{log.user}</td>
                  <td className="px-3 py-2 text-xs">{log.role}</td>
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold">
                      {log.action === "Login" ? (
                        <LogIn className="size-3 text-success" />
                      ) : (
                        <LogOut className="size-3 text-highlight" />
                      )}
                      {log.action}
                    </span>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-xs text-muted-foreground">
                    No access logs match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5">
      <span className="min-w-0">
        <span className="block text-xl font-bold leading-tight text-foreground">
          {value.toLocaleString()}
        </span>
        <span className="mt-0.5 block text-[11px] leading-tight text-muted-foreground">
          {label}
        </span>
      </span>
    </div>
  );
}
