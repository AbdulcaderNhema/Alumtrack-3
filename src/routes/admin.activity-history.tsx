import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { History } from "lucide-react";

import { AdminShell } from "@/components/admin-shell";
import { MultiFilterSelect } from "@/components/multi-filter-select";
import { getAdminDashboardData } from "@/lib/admin.functions";

export const Route = createFileRoute("/admin/activity-history")({
  head: () => ({
    meta: [
      { title: "Activity History - AlumTrack Admin" },
      { name: "description", content: "Administrative audit log of all record changes." },
    ],
  }),
  loader: async () => getAdminDashboardData(),
  component: ActivityHistoryPage,
});

const ACTION_LABELS: Record<string, string> = {
  registration: "Registration",
  verification: "Verification",
  deletion: "Deletion / restoration",
  admin: "Admin change",
  login: "Login / logout",
};

const ACTION_OPTIONS = [
  ACTION_LABELS.registration,
  ACTION_LABELS.verification,
  ACTION_LABELS.deletion,
  ACTION_LABELS.admin,
  "Login",
  "Logout",
];

function matchesAction(text: string, kind: string, label: string): boolean {
  if (label === "Login" || label === "Logout") return kind === "login" && text === label;
  return ACTION_LABELS[kind] === label;
}

function ActivityHistoryPage() {
  const data = Route.useLoaderData();
  const activity = data.ok ? data.activity : [];
  const [actorsFilter, setActorsFilter] = useState<string[]>([]);
  const [actionsFilter, setActionsFilter] = useState<string[]>([]);
  const [date, setDate] = useState("");

  const actors = useMemo(
    () => [...new Set(activity.map((item) => item.actorName))].sort(),
    [activity],
  );

  const hasFilter = actorsFilter.length > 0 || actionsFilter.length > 0 || date.trim() !== "";

  const filtered = useMemo(
    () =>
      activity.filter((item) => {
        if (actorsFilter.length > 0 && !actorsFilter.includes(item.actorName)) return false;
        if (
          actionsFilter.length > 0 &&
          !actionsFilter.some((label) => matchesAction(item.text, item.kind, label))
        )
          return false;
        if (date && !item.date.includes(date.trim())) return false;
        return true;
      }),
    [activity, actorsFilter, actionsFilter, date],
  );

  return (
    <AdminShell
      title="Activity History"
      subtitle="Administrative audit trail - who changed what, and when."
    >
      {!data.ok && (
        <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700">
          {data.message}
        </p>
      )}
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-3">
          <MultiFilterSelect
            placeholder="All admins"
            options={actors}
            value={actorsFilter}
            onChange={setActorsFilter}
            allLabel="All admins"
            controlClassName="h-10 px-4 text-xs"
          />
          <MultiFilterSelect
            placeholder="All actions"
            options={ACTION_OPTIONS}
            value={actionsFilter}
            onChange={setActionsFilter}
            allLabel="All actions"
            controlClassName="h-10 px-4 text-xs"
          />
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            aria-label="Filter by date"
            className="h-10 w-full rounded-full border border-[#E5DDD3] bg-white/75 px-4 text-xs text-foreground shadow-sm outline-none transition-all hover:border-[#7A1315]/50 focus:border-[#7A1315]"
          />
        </div>

        {hasFilter && (
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setActorsFilter([]);
                setActionsFilter([]);
                setDate("");
              }}
              className="text-xs font-medium text-[#7A121C] hover:text-[#5C0D15]"
            >
              Clear all
            </button>
          </div>
        )}

        <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
          <History className="size-3.5 text-brand" /> Showing {filtered.length} of {activity.length}{" "}
          administrative actions
        </p>

        <div className="mt-2 max-h-[600px] overflow-x-auto overflow-y-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="sticky top-0 bg-muted/80 text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-semibold">Date / time</th>
                <th className="px-3 py-2 font-semibold">Admin</th>
                <th className="px-3 py-2 font-semibold">Action</th>
                <th className="px-3 py-2 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((item) => (
                <tr key={item.id}>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
                    {item.date} {item.clock}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs font-medium">
                    {item.actorName}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <span className="rounded-full bg-brand/10 px-2 py-0.5 font-semibold text-brand">
                      {ACTION_LABELS[item.kind] ?? item.kind}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs">{item.text}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-xs text-muted-foreground">
                    No administrative activity matches these filters.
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
