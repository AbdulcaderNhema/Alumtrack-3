import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Users,
  UserCheck,
  Briefcase,
  Megaphone,
  TrendingUp,
  UserMinus,
  History,
  Database,
  LineChart as LineChartIcon,
  Table2,
} from "lucide-react";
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
import { Modal } from "@/components/modal";
import { getAdminDashboardData } from "@/lib/admin.functions";
import type { AdminDashboardStats } from "@/lib/admin.types";

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      { title: "Dashboard - AlumTrack MSU Main Campus" },
      {
        name: "description",
        content:
          "OARCC administrator dashboard: manage the alumni directory, post announcements and jobs, generate reports, and monitor system usage.",
      },
      { property: "og:title", content: "Dashboard - AlumTrack" },
      {
        property: "og:description",
        content: "Manage alumni records, posts, reports, and admin accounts.",
      },
    ],
  }),
  loader: async () => getAdminDashboardData(),
  component: AdminDashboard,
});

type StatKey = keyof Pick<
  AdminDashboardStats,
  "registeredAlumni" | "pendingVerification" | "employedAlumni" | "activePosts"
>;

const STAT_META: Array<{
  key: StatKey;
  label: string;
  icon: typeof Users;
  to: string;
}> = [
  { key: "registeredAlumni", label: "Registered alumni", icon: Users, to: "/admin/alumni" },
  {
    key: "pendingVerification",
    label: "Pending verification",
    icon: UserCheck,
    to: "/admin/alumni",
  },
  { key: "employedAlumni", label: "Employed alumni", icon: Briefcase, to: "/admin/map" },
  { key: "activePosts", label: "Active posts", icon: Megaphone, to: "/admin/posts" },
];

const MONTH_NAMES = [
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

/** Years offered in the history filter (newest first). */
const BASE_YEAR_OPTIONS = Array.from({ length: 2026 - 2015 + 1 }, (_, i) => ({
  label: String(2026 - i),
}));

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-PH").format(value);
}

/** Employment rate: (employed / total) * 100 to one decimal; 0% when no alumni. */
function employmentRateLabel(totalAlumni: number, employedAlumni: number): string {
  return totalAlumni > 0 ? `${((employedAlumni / totalAlumni) * 100).toFixed(1)}%` : "0%";
}

function RegistrationTooltip(props: unknown) {
  const tooltip = props as {
    active?: boolean;
    payload?: Array<{ payload?: { name?: string; value?: number } }>;
  };
  if (!tooltip.active || !tooltip.payload || tooltip.payload.length === 0) return null;
  const point = tooltip.payload[0]?.payload;
  if (!point) return null;
  const value = point.value ?? 0;
  return (
    <div className="rounded-lg border border-border bg-card/95 px-3 py-2 shadow-lg backdrop-blur-sm">
      <p className="text-[11px] text-muted-foreground">{point.name}</p>
      <p className="text-sm font-bold text-foreground">
        {value} {value === 1 ? "registration" : "registrations"}
      </p>
    </div>
  );
}

/** Older stored activity strings used em-dashes; display them with clean short dashes. */
function cleanActivityText(value: string): string {
  return value.replace(/\u2014/g, "-");
}

function AdminDashboard() {
  const data = Route.useLoaderData();
  const [showHistory, setShowHistory] = useState(false);
  const [filterDay, setFilterDay] = useState("");
  const [filterMonth, setFilterMonth] = useState("");
  const [filterYear, setFilterYear] = useState("");
  const [registrationView, setRegistrationView] = useState<"chart" | "table">("chart");
  const [registrationFilterDay, setRegistrationFilterDay] = useState("");
  const [registrationFilterMonth, setRegistrationFilterMonth] = useState("");
  const [registrationFilterYear, setRegistrationFilterYear] = useState("");

  if (!data.ok) {
    return (
      <AdminShell
        title="Dashboard"
        subtitle="Office of Alumni Relations and Career Center - control center."
      >
        <div className="rounded-lg border-t-4 border-brand bg-card p-6">
          <h2 className="text-sm font-bold text-foreground">Administrator sign-in required</h2>
          <p className="mt-2 text-sm text-muted-foreground">{data.message}</p>
          <Link
            to="/login"
            className="mt-5 inline-flex rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground hover:bg-brand-dark"
          >
            Go to Login
          </Link>
        </div>
      </AdminShell>
    );
  }

  const { stats, activity } = data;
  const previewActivity = activity;
  const yearOptions = useMemo(() => {
    const dataYears = activity.map((item) => item.date.slice(0, 4)).filter(Boolean);
    const merged = [...new Set([...dataYears, ...BASE_YEAR_OPTIONS.map((o) => o.label)])].sort(
      (a, b) => b.localeCompare(a),
    );
    return merged.map((year) => ({ label: year }));
  }, [activity]);
  // Chronological Jan-Dec (preserve order - no alphabetical sort).
  const monthOptions = useMemo(() => MONTH_NAMES.map((name) => ({ label: name })), []);
  // filterMonth stores the typed/picked month NAME so typed text stays visible
  // (e.g. "Nov") instead of disappearing on partial matches.
  const monthNumber = filterMonth
    ? MONTH_NAMES.findIndex(
        (name) =>
          name.toLowerCase() === filterMonth.trim().toLowerCase() ||
          name.toLowerCase().startsWith(filterMonth.trim().toLowerCase()),
      )
    : -1;
  const filteredHistory = useMemo(
    () =>
      activity.filter((item) => {
        const [year, month, day] = item.date.split("-");
        if (filterYear && year !== filterYear.trim()) return false;
        if (monthNumber >= 0 && month !== String(monthNumber + 1).padStart(2, "0")) return false;
        if (filterDay && day !== filterDay.trim().padStart(2, "0")) return false;
        return true;
      }),
    [activity, filterDay, filterYear, monthNumber],
  );

  const registrations = data.recentRegistrations;
  const registrationMonthNumber = registrationFilterMonth
    ? MONTH_NAMES.findIndex(
        (name) =>
          name.toLowerCase() === registrationFilterMonth.trim().toLowerCase() ||
          name.toLowerCase().startsWith(registrationFilterMonth.trim().toLowerCase()),
      )
    : -1;
  const registrationYearOptions = [
    ...new Set([
      ...registrations.map((item) => item.registeredAt.slice(0, 4)).filter(Boolean),
      ...BASE_YEAR_OPTIONS.map((option) => option.label),
    ]),
  ].sort((a, b) => b.localeCompare(a));
  const filteredRegistrations = registrations.filter((item) => {
    const [year, month, day] = item.registeredAt.split("-");
    if (registrationFilterYear && year !== registrationFilterYear.trim()) return false;
    if (registrationMonthNumber >= 0 && Number(month) !== registrationMonthNumber + 1) return false;
    if (registrationFilterDay && Number(day) !== Number(registrationFilterDay)) return false;
    return true;
  });
  const chartSource = registrationFilterYear
    ? registrations.filter((item) => item.registeredAt.startsWith(registrationFilterYear.trim()))
    : registrations;
  const registrationChartData = MONTH_NAMES.map((name, index) => {
    const month = String(index + 1).padStart(2, "0");
    return {
      label: name.slice(0, 3),
      name,
      value: chartSource.filter((item) => item.registeredAt.slice(5, 7) === month).length,
    };
  });
  const maxRegistrationCount = Math.max(20, ...registrationChartData.map((point) => point.value));
  const registrationCeiling = Math.ceil(maxRegistrationCount / 20) * 20;
  const registrationTicks = Array.from(
    { length: registrationCeiling / 20 + 1 },
    (_, index) => index * 20,
  );
  const registrationTableRows =
    registrationMonthNumber >= 0
      ? Array.from({ length: 31 }, (_, index) => {
          const day = index + 1;
          const month = String(registrationMonthNumber + 1).padStart(2, "0");
          const label = `${MONTH_NAMES[registrationMonthNumber]} ${day}`;
          const value = registrationFilterDay
            ? Number(registrationFilterDay) === day
              ? filteredRegistrations.length
              : 0
            : filteredRegistrations.filter(
                (item) =>
                  item.registeredAt.slice(5, 7) === month &&
                  Number(item.registeredAt.slice(8, 10)) === day,
              ).length;
          return { label, value };
        }).filter((row) => row.value > 0)
      : MONTH_NAMES.map((name, index) => {
          const month = String(index + 1).padStart(2, "0");
          return {
            label: name,
            value: filteredRegistrations.filter((item) => item.registeredAt.slice(5, 7) === month)
              .length,
          };
        });
  const hasRegistrationFilter = Boolean(
    registrationFilterDay || registrationFilterMonth || registrationFilterYear,
  );

  return (
    <AdminShell
      title="Dashboard"
      subtitle="Office of Alumni Relations and Career Center - control center."
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-[11px] font-semibold text-muted-foreground">
          <Database className="size-3.5 text-brand" /> Live data from MySQL
        </p>
        <p className="text-[11px] text-muted-foreground">
          {formatNumber(stats.verifiedAlumni)} verified · {formatNumber(stats.adminAccounts)} active
          admin account{stats.adminAccounts === 1 ? "" : "s"}
        </p>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          to="/admin/alumni"
          className="group flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5 transition-colors hover:border-brand"
        >
          <Users className="size-4 shrink-0 text-brand" />
          <span className="min-w-0">
            <span className="block text-xl font-bold leading-tight text-foreground">
              {formatNumber(stats.registeredAlumni)}
            </span>
            <span className="mt-0.5 block text-[11px] leading-tight text-muted-foreground group-hover:text-brand">
              Registered alumni
            </span>
          </span>
        </Link>
        <Link
          to="/admin/alumni"
          className="group flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5 transition-colors hover:border-brand"
        >
          <TrendingUp className="size-4 shrink-0 text-brand" />
          <span className="min-w-0">
            <span className="block text-xl font-bold leading-tight text-foreground">
              {employmentRateLabel(stats.registeredAlumni, stats.employedAlumni)}
            </span>
            <span className="mt-0.5 block text-[11px] leading-tight text-muted-foreground group-hover:text-brand">
              Employment rate
            </span>
          </span>
        </Link>
        <Link
          to="/admin/map"
          className="group flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5 transition-colors hover:border-brand"
        >
          <Briefcase className="size-4 shrink-0 text-brand" />
          <span className="min-w-0">
            <span className="block text-xl font-bold leading-tight text-foreground">
              {formatNumber(stats.employedAlumni)}
            </span>
            <span className="mt-0.5 block text-[11px] leading-tight text-muted-foreground group-hover:text-brand">
              Employed alumni
            </span>
          </span>
        </Link>
        <Link
          to="/admin/alumni"
          className="group flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5 transition-colors hover:border-brand"
        >
          <UserMinus className="size-4 shrink-0 text-brand" />
          <span className="min-w-0">
            <span className="block text-xl font-bold leading-tight text-foreground">
              {formatNumber(Math.max(0, stats.registeredAlumni - stats.employedAlumni))}
            </span>
            <span className="mt-0.5 block text-[11px] leading-tight text-muted-foreground group-hover:text-brand">
              Unemployed / seeking
            </span>
          </span>
        </Link>
      </div>

      <div className="mt-4 rounded-lg border-l-4 border-highlight bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Needs attention</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {stats.pendingVerification} alumni awaiting verification · {stats.activePosts} active
              posts
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/admin/alumni"
              className="rounded-md bg-brand px-3 py-2 text-xs font-semibold text-brand-foreground hover:bg-brand-dark"
            >
              Review pending alumni
            </Link>
            <Link
              to="/admin/messages"
              className="rounded-md border border-border px-3 py-2 text-xs font-semibold hover:border-brand"
            >
              Open messages
            </Link>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          to="/admin/alumni"
          className="rounded-md border border-brand px-3 py-2 text-xs font-semibold text-brand hover:bg-brand/10"
        >
          + Add alumni
        </Link>
        <Link
          to="/admin/posts"
          className="rounded-md border border-brand px-3 py-2 text-xs font-semibold text-brand hover:bg-brand/10"
        >
          + New post
        </Link>
        <Link
          to="/admin/alumni"
          className="rounded-md border border-brand px-3 py-2 text-xs font-semibold text-brand hover:bg-brand/10"
        >
          Export alumni
        </Link>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-foreground">New registrations per month</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Registrations by Month</p>
            </div>
            <div
              role="group"
              aria-label="Registration view"
              className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-border bg-muted/40 p-0.5"
            >
              <button
                type="button"
                aria-label="Line chart view"
                aria-pressed={registrationView === "chart"}
                onClick={() => setRegistrationView("chart")}
                className={`inline-flex size-8 items-center justify-center rounded-full transition-colors ${
                  registrationView === "chart"
                    ? "bg-muted text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <LineChartIcon className="size-4" />
              </button>
              <button
                type="button"
                aria-label="Table view"
                aria-pressed={registrationView === "table"}
                onClick={() => setRegistrationView("table")}
                className={`inline-flex size-8 items-center justify-center rounded-full transition-colors ${
                  registrationView === "table"
                    ? "bg-muted text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Table2 className="size-4" />
              </button>
            </div>
          </div>

          {registrationView === "chart" ? (
            <div className="mt-1.5 h-[185px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={registrationChartData}
                  margin={{ top: 8, right: 12, bottom: 4, left: -12 }}
                >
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
                    domain={[0, registrationCeiling]}
                    ticks={registrationTicks}
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                    width={36}
                  />
                  <Tooltip cursor={{ strokeDasharray: "3 3" }} content={<RegistrationTooltip />} />
                  <Line
                    type="monotone"
                    dataKey="value"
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
            <div className="mt-1.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <LocationCombobox
                  label="Year"
                  value={registrationFilterYear}
                  onChange={(value) => setRegistrationFilterYear(value.trim())}
                  options={registrationYearOptions.map((year) => ({ label: year }))}
                  placeholder="All years"
                  sortOptions={false}
                />
                <LocationCombobox
                  label="Month"
                  value={registrationFilterMonth}
                  onChange={(value) => setRegistrationFilterMonth(value.trim())}
                  options={MONTH_NAMES.map((month) => ({ label: month }))}
                  placeholder="All months"
                  sortOptions={false}
                />
                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Day
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={registrationFilterDay}
                    onChange={(event) => setRegistrationFilterDay(event.target.value)}
                    placeholder="All days"
                    aria-label="Filter registrations by day (1-31)"
                    className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-brand"
                  />
                </div>
                {hasRegistrationFilter && (
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => {
                        setRegistrationFilterDay("");
                        setRegistrationFilterMonth("");
                        setRegistrationFilterYear("");
                      }}
                      className="h-9 w-full rounded-md border border-border px-2.5 text-xs font-semibold text-foreground hover:border-brand"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              <p className="mt-2 inline-flex rounded-full border border-brand bg-brand/10 px-2.5 py-1 text-[11px] font-semibold text-brand">
                Total Registrations: {formatNumber(filteredRegistrations.length)}
              </p>

              <div className="mt-2 max-h-[220px] overflow-y-auto rounded-lg border border-border">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-card">
                    <tr className="border-b border-border text-[11px] uppercase tracking-wide text-muted-foreground">
                      <th className="px-3 py-2 font-semibold">Month / Date</th>
                      <th className="px-3 py-2 text-right font-semibold">Total Registrations</th>
                    </tr>
                  </thead>
                  <tbody>
                    {registrationTableRows.map((row) => (
                      <tr key={row.label} className="border-b border-border last:border-b-0">
                        <td className="px-3 py-2 text-foreground">{row.label}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums text-foreground">
                          {formatNumber(row.value)}
                        </td>
                      </tr>
                    ))}
                    {registrationTableRows.length === 0 && (
                      <tr>
                        <td colSpan={2} className="px-3 py-6 text-center text-muted-foreground">
                          No registrations found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">Latest registrations</h2>
            <Link to="/admin/alumni" className="text-xs font-semibold text-brand hover:underline">
              View directory
            </Link>
          </div>
          <ul className="mt-2 divide-y divide-border">
            {(data.ok ? data.recentRegistrations : []).slice(0, 5).map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{item.course}</p>
                </div>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                  {item.verificationStatus}
                </span>
              </li>
            ))}
            {(data.ok ? data.recentRegistrations : []).length === 0 && (
              <li className="py-6 text-center text-xs text-muted-foreground">
                No registrations yet.
              </li>
            )}
          </ul>
        </div>
      </div>

      <div className="mt-4 rounded-lg border-t-4 border-brand bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Recent admin activity</h2>
          <Link
            to="/admin/activity-history"
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
          >
            <History className="size-3.5" /> View all activity
          </Link>
        </div>
        {previewActivity.length === 0 ? (
          <p className="mt-3 rounded-lg bg-muted px-3 py-4 text-xs text-muted-foreground">
            No activity yet. New registrations and verification actions will appear here.
          </p>
        ) : (
          <ul className="mt-3 max-h-[350px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-gray-400 divide-y divide-border">
            {previewActivity.map((item) => (
              <li key={item.id} className="min-h-[48px] py-2.5">
                <p className="text-sm leading-snug text-foreground">
                  {cleanActivityText(item.text)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {cleanActivityText(item.actorName)} · {item.time}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {showHistory && (
        <Modal title="Activity history" onClose={() => setShowHistory(false)} wide>
          <div className="grid gap-3 sm:grid-cols-4">
            <LocationCombobox
              label="Year"
              value={filterYear}
              onChange={(name) => setFilterYear(name.trim())}
              options={yearOptions}
              placeholder="Search or type year"
              sortOptions={false}
            />
            <LocationCombobox
              label="Month"
              value={filterMonth}
              onChange={(name) => setFilterMonth(name.trim())}
              options={monthOptions}
              placeholder="Search or type month"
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
                value={filterDay}
                onChange={(e) => setFilterDay(e.target.value)}
                placeholder="Day (1-31)"
                aria-label="Filter by day (1-31)"
                className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-brand"
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => {
                  setFilterDay("");
                  setFilterMonth("");
                  setFilterYear("");
                }}
                className="w-full rounded-md border border-border px-3 py-2 text-xs font-semibold text-foreground hover:border-brand"
              >
                Clear date filter
              </button>
            </div>
          </div>

          <p className="mt-4 text-xs text-muted-foreground">
            Showing {filteredHistory.length} of {activity.length} activities · Times in Philippine
            Time (Asia/Manila)
          </p>

          <div className="mt-2 max-h-96 w-full overflow-x-auto overflow-y-auto rounded-2xl border border-border">
            {filteredHistory.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                No activities on the selected date. Try clearing the filter.
              </p>
            ) : (
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="sticky top-0 border-b border-border bg-muted/80 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Date</th>
                    <th className="px-4 py-2 font-semibold">Time</th>
                    <th className="px-4 py-2 font-semibold">Admin Name</th>
                    <th className="px-4 py-2 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredHistory.map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{item.date}</td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{item.clock}</td>
                      <td className="px-4 py-2.5 text-xs font-semibold text-foreground">
                        {cleanActivityText(item.actorName)}
                      </td>
                      <td className="px-4 py-2.5 text-xs leading-snug text-foreground">
                        {cleanActivityText(item.text)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Modal>
      )}
    </AdminShell>
  );
}
