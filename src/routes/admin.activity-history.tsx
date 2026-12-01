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
  deletion: "Deletion",
  restoration: "Restoration",
  admin: "Admin change",
};

const ACTION_OPTIONS = [
  ACTION_LABELS.registration,
  ACTION_LABELS.verification,
  ACTION_LABELS.deletion,
  ACTION_LABELS.restoration,
  ACTION_LABELS.admin,
  "Login",
  "Logout",
];

function actionLabel(item: { kind: string; text: string }): string {
  if (item.kind === "login") return item.text;
  return ACTION_LABELS[item.kind] ?? item.kind;
}

function ActivityHistoryPage() {
  const data = Route.useLoaderData();
  const activity = data.ok ? data.activity : [];
  const [userFilter, setUserFilter] = useState<string[]>([]);
  const [alumniFilter, setAlumniFilter] = useState<string[]>([]);
  const [actionsFilter, setActionsFilter] = useState<string[]>([]);
  const [date, setDate] = useState("");

  const adminUsers = useMemo(
    () =>
      [
        ...new Set(
          activity.filter((item) => item.actorRole === "Admin").map((item) => item.actorName),
        ),
      ].sort(),
    [activity],
  );
  const alumniUsers = useMemo(
    () =>
      [
        ...new Set(
          activity.filter((item) => item.actorRole === "Alumni").map((item) => item.actorName),
        ),
      ].sort(),
    [activity],
  );
  const allAlumniSelected = userFilter.includes("All alumni");
  const userOptions = ["All alumni", ...adminUsers];
  const selectedAdmins = userFilter.filter((name) => name !== "All alumni");

  const hasFilter =
    userFilter.length > 0 ||
    (allAlumniSelected && alumniFilter.length > 0) ||
    actionsFilter.length > 0 ||
    date.trim() !== "";

  const filtered = useMemo(
    () =>
      activity.filter((item) => {
        if (userFilter.length > 0) {
          const adminMatch = selectedAdmins.includes(item.actorName);
          const alumniMatch =
            allAlumniSelected &&
            item.actorRole === "Alumni" &&
            (alumniFilter.length === 0 || alumniFilter.includes(item.actorName));
          if (!adminMatch && !alumniMatch) return false;
        }
        if (actionsFilter.length > 0 && !actionsFilter.includes(actionLabel(item))) return false;
        if (date && !item.date.includes(date.trim())) return false;
        return true;
      }),
    [activity, userFilter, alumniFilter, actionsFilter, date, allAlumniSelected],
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
            placeholder="All users"
            options={userOptions}
            value={userFilter}
            onChange={(next) => {
              setUserFilter(next);
              if (!next.includes("All alumni")) setAlumniFilter([]);
            }}
            allLabel="All users"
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

        {allAlumniSelected && (
          <div className="mt-3 rounded-lg border border-border bg-muted/30 p-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Alumni users
            </p>
            <MultiFilterSelect
              placeholder="Search alumnus name..."
              options={alumniUsers}
              value={alumniFilter}
              onChange={setAlumniFilter}
              allLabel="All alumni"
              controlClassName="h-10 px-4 text-xs"
            />
          </div>
        )}

        {hasFilter && (
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setUserFilter([]);
                setAlumniFilter([]);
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
                <th className="px-3 py-2 font-semibold">User</th>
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
                    <span className="inline-flex items-center gap-2">
                      {item.actorName}
                      {item.actorRole !== "Unknown" && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                            item.actorRole === "Admin"
                              ? "bg-brand/10 text-brand"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {item.actorRole}
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <span className="rounded-full bg-brand/10 px-2 py-0.5 font-semibold text-brand">
                      {actionLabel(item)}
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
