import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, History, Printer } from "lucide-react";
import * as XLSX from "xlsx";

import { renderOfficialDocx } from "@/lib/office-docx-render";
import { triggerDownload } from "@/lib/office-docx";

import { AdminShell } from "@/components/admin-shell";
import { OfficialReportHeader } from "@/components/official-report-header";
import { MultiFilterSelect } from "@/components/multi-filter-select";
import { useAdminRole } from "@/hooks/use-session";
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
  "Registration",
  "Verification",
  "Deletion",
  "Restoration",
  "Admin change",
  "Login",
  "Logout",
];

function renameAdminRoleLabels(value: string): string {
  return value
    .replace(/\bStandard Admins\b/g, "Head OARCC")
    .replace(/\bViewer Admins\b/g, "Staff OARCC")
    .replace(/\bStandard Admin\b/g, "Head OARCC")
    .replace(/\bViewer Admin\b/g, "Staff OARCC");
}

function actionLabel(item: { kind: string; text: string }): string {
  if (item.kind === "login") return renameAdminRoleLabels(item.text);
  return ACTION_LABELS[item.kind] ?? item.kind;
}

function ActivityHistoryPage() {
  const data = Route.useLoaderData();
  const adminRole = useAdminRole();
  const isHeadAdmin = adminRole === "head"; // Head Admin only
  const activity = data.ok ? data.activity : [];
  const [userFilter, setUserFilter] = useState<string[]>([]);
  const [alumniFilter, setAlumniFilter] = useState<string[]>([]);
  const [actionsFilter, setActionsFilter] = useState<string[]>([]);
  const [date, setDate] = useState("");
  const [downloadOpen, setDownloadOpen] = useState(false);
  const downloadRef = useRef<HTMLDivElement>(null);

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

  // ---- Export currently filtered logs ----
  const exportRows = filtered.map((item) => [
    `${item.date} ${item.clock}`,
    item.actorName,
    item.actorRole,
    actionLabel(item),
    renameAdminRoleLabels(item.text),
  ]);
  const filterSummary = [
    `Users: ${userFilter.length === 0 ? "All users" : userFilter.join(", ")}${
      allAlumniSelected && alumniFilter.length > 0 ? ` (alumni: ${alumniFilter.join(", ")})` : ""
    }`,
    `Actions: ${actionsFilter.length === 0 ? "All actions" : actionsFilter.join(", ")}`,
    `Date: ${date.trim() || "All dates"}`,
    `Matching records: ${filtered.length} of ${activity.length}`,
  ];

  const handlePrint = () => {
    window.print();
  };

  // Close download dropdown on outside click.

  const handleExportExcel = () => {
    const header = ["Date / time", "User", "Role", "Action", "Details"];
    const ws = XLSX.utils.aoa_to_sheet([
      ["MINDANAO STATE UNIVERSITY - MAIN CAMPUS"],
      ["Office of Alumni Relations and Career Center (OARCC)"],
      ["Activity History Report"],
      [`Date generated: ${new Date().toLocaleString("en-PH")}`],
      [],
      [...filterSummary],
      [],
      header,
      ...exportRows,
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Activity History");
    const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
    triggerDownload(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `oarcc-activity-history-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleExportWord = async () => {
    await renderOfficialDocx({
      title: "Activity History Report",
      subtitle: "Administrative audit trail - who changed what, and when.",
      filterSummary,
      sections: [
        { kind: "heading", text: "Filtered audit log" },
        { kind: "table", headers: ["Date / time", "User", "Role", "Action", "Details"], rows: exportRows },
      ],
      filename: `oarcc-activity-history-${new Date().toISOString().slice(0, 10)}.docx`,
    });
  };

  // Close download dropdown on outside click.
  useEffect(() => {
    if (!downloadOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && downloadRef.current?.contains(target)) return;
      setDownloadOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setDownloadOpen(false); };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => { window.removeEventListener("pointerdown", onPointerDown, true); window.removeEventListener("keydown", onKeyDown); };
  }, [downloadOpen]);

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
      {/* Printable / Downloadable filtered output toolbar */}
      <OfficialReportHeader title="Activity History Report" />

      <div className="rounded-lg border border-border bg-card p-4">
        <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            Filtered output
          </p>
          {isHeadAdmin && (
          <div className="relative" ref={downloadRef}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={downloadOpen}
              onClick={() => setDownloadOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3 py-2 text-xs font-semibold text-brand-foreground hover:bg-brand-dark"
            >
              <Download className="size-3.5" /> Download / Export <ChevronDown className={`size-3.5 transition-transform ${downloadOpen ? "rotate-180" : ""}`} />
            </button>
            {downloadOpen && (
              <div role="menu" className="absolute right-0 z-50 mt-2 w-56 rounded-lg border border-border bg-card p-1 shadow-lg">
                <button type="button" role="menuitem" onClick={() => { setDownloadOpen(false); void handleExportWord(); }} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-foreground hover:bg-muted">
                  <Download className="size-3.5" /> Download Word (.docx)
                </button>
                <button type="button" role="menuitem" onClick={() => { setDownloadOpen(false); handleExportExcel(); }} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-foreground hover:bg-muted">
                  <FileSpreadsheet className="size-3.5" /> Download Excel (.xlsx)
                </button>
                <button type="button" role="menuitem" onClick={() => { setDownloadOpen(false); handlePrint(); }} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-foreground hover:bg-muted">
                  <Printer className="size-3.5" /> Print
                </button>
              </div>
            )}
          </div>
          )}
        </div>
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
                  <td className="px-3 py-2 text-xs">{renameAdminRoleLabels(item.text)}</td>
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
