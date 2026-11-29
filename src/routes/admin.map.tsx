import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { AdminShell } from "@/components/admin-shell";
import { MultiFilterSelect } from "@/components/multi-filter-select";
import { MultiCollegeCourseSelect } from "@/components/multi-college-course-select";
import { RealAlumniMap } from "@/components/real-alumni-map";
import { BarList, PieChart } from "@/components/cluster-map";
import {
  matchesAny,
  matchesAnyCollege,
  matchesAnyCourse,
  matchesAnyReligion,
} from "@/lib/multi-filter";
import { PHILIPPINE_RELIGIONS } from "@/lib/religions";
import { getReportRecords } from "@/lib/reports.functions";

export const Route = createFileRoute("/admin/map")({
  head: () => ({
    meta: [
      { title: "Alumni Map (GIS) - AlumTrack Admin" },
      {
        name: "description",
        content: "Interactive GIS map of verified alumni workplaces and locations.",
      },
    ],
  }),
  loader: async () => getReportRecords(),
  component: AdminMapPage,
});

function unique(values: string[]) {
  return [
    ...new Set(values.map((v) => v.trim()).filter((v) => v && v !== "-" && v !== "Not provided")),
  ].sort((a, b) => a.localeCompare(b));
}

function AdminMapPage() {
  const data = Route.useLoaderData();
  const records = useMemo(() => (data.ok ? data.records : []), [data]);

  const [batches, setBatches] = useState<string[]>([]);
  const [colleges, setColleges] = useState<string[]>([]);
  const [courses, setCourses] = useState<string[]>([]);
  const [tribes, setTribes] = useState<string[]>([]);
  const [religions, setReligions] = useState<string[]>([]);
  const [affiliations, setAffiliations] = useState<string[]>([]);
  const [countries, setCountries] = useState<string[]>([]);
  const [provinces, setProvinces] = useState<string[]>([]);

  const options = useMemo(
    () => ({
      batches: unique(records.map((r) => r.batch)).sort((a, b) => b.localeCompare(a)),
      tribes: unique(records.map((r) => r.ethnicity)),
      affiliations: unique(records.map((r) => r.affiliation)),
      countries: unique(records.map((r) => r.country)),
      provinces: unique(records.map((r) => r.province)),
    }),
    [records],
  );

  const filtered = useMemo(
    () =>
      records.filter((r) => {
        if (!matchesAny(r.batch, batches)) return false;
        if (!matchesAnyCollege(r.college, colleges)) return false;
        if (!matchesAnyCourse(r.course, courses)) return false;
        if (!matchesAny(r.ethnicity, tribes)) return false;
        if (!matchesAnyReligion(r.religion, religions)) return false;
        if (!matchesAny(r.affiliation, affiliations)) return false;
        if (!matchesAny(r.province, provinces)) return false;
        if (!matchesAny(r.country, countries)) return false;
        return true;
      }),
    [records, batches, colleges, courses, tribes, religions, affiliations, countries, provinces],
  );

  const pins = useMemo(() => filtered.flatMap((r) => (r.pin ? [r.pin] : [])), [filtered]);
  const employed = pins.filter((pin) => pin.status === "Employed").length;
  const overseas = pins.filter((pin) => pin.country && pin.country !== "Philippines").length;

  const affiliationBreakdown = useMemo(
    () => [
      { label: "Secular", value: filtered.filter((r) => r.affiliation === "Secular").length },
      {
        label: "Non-secular",
        value: filtered.filter((r) => r.affiliation === "Non-secular").length,
      },
      {
        label: "No affiliation",
        value: filtered.filter((r) => r.affiliation === "No affiliation").length,
      },
    ],
    [filtered],
  );

  const provinceBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of filtered) {
      const province = r.province?.trim();
      if (!province || province === "-" || province === "Not provided") continue;
      counts.set(province, (counts.get(province) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  }, [filtered]);

  const clearAll = () => {
    setBatches([]);
    setColleges([]);
    setCourses([]);
    setTribes([]);
    setReligions([]);
    setAffiliations([]);
    setCountries([]);
    setProvinces([]);
  };

  return (
    <AdminShell
      title="Alumni map (GIS)"
      subtitle="Verified alumni locations, filtered by their present address."
    >
      {!data.ok && (
        <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700">
          {data.message}
        </p>
      )}

      <div className="rounded-lg border-t-4 border-brand bg-card p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-foreground">GIS &amp; report filters</h2>
          <button
            type="button"
            onClick={clearAll}
            className="text-[11px] font-semibold text-brand hover:underline"
          >
            Clear all
          </button>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 xl:grid-cols-8">
          <MultiFilterSelect
            compact
            placeholder="All batch years"
            options={options.batches}
            value={batches}
            onChange={setBatches}
            allLabel="All batch years"
          />
          <MultiCollegeCourseSelect
            bare
            compact
            colleges={colleges}
            courses={courses}
            onCollegesChange={setColleges}
            onCoursesChange={setCourses}
          />
          <MultiFilterSelect
            compact
            placeholder="All tribes"
            options={options.tribes}
            value={tribes}
            onChange={setTribes}
            allLabel="All tribes"
          />
          <MultiFilterSelect
            compact
            placeholder="All religions"
            options={[...PHILIPPINE_RELIGIONS]}
            value={religions}
            onChange={setReligions}
            allLabel="All religions"
          />
          <MultiFilterSelect
            compact
            placeholder="All group affiliations"
            options={options.affiliations}
            value={affiliations}
            onChange={setAffiliations}
            allLabel="All group affiliations"
          />
          <MultiFilterSelect
            compact
            placeholder="All countries"
            options={options.countries}
            value={countries}
            onChange={setCountries}
            allLabel="All countries"
          />
          <MultiFilterSelect
            compact
            placeholder="All provinces"
            options={options.provinces}
            value={provinces}
            onChange={setProvinces}
            allLabel="All provinces"
          />
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Pinpointed workplaces</h2>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-muted-foreground">
            <span className="rounded-full border border-border px-2.5 py-1">
              {pins.length} plotted
            </span>
            <span className="rounded-full border border-border px-2.5 py-1">
              {employed} employed
            </span>
            <span className="rounded-full border border-border px-2.5 py-1">
              {overseas} overseas
            </span>
          </div>
        </div>
        <div className="mt-3">
          <RealAlumniMap pins={pins} heightClassName="h-[500px] w-full md:h-[680px]" />
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-border bg-card p-4">
        <h2 className="text-sm font-semibold text-foreground">Filtered alumni results</h2>
        <p className="mt-1 text-xs text-muted-foreground">{filtered.length} matching alumni</p>
        <div className="mt-2 max-h-[360px] overflow-x-auto overflow-y-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="sticky top-0 bg-muted/80 text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-semibold">Name</th>
                <th className="px-3 py-2 font-semibold">Course</th>
                <th className="px-3 py-2 font-semibold">Batch</th>
                <th className="px-3 py-2 font-semibold">Location</th>
                <th className="px-3 py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.slice(0, 200).map((r) => (
                <tr key={r.userId}>
                  <td className="px-3 py-2">{r.name}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{r.course}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{r.batch}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {r.city}, {r.country}
                  </td>
                  <td className="px-3 py-2 text-xs">{r.employmentStatus}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-xs text-muted-foreground">
                    No alumni match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-sm font-semibold text-foreground">
            Group affiliations (secular / non-secular)
          </h2>
          <div className="mt-3">
            <PieChart items={affiliationBreakdown} size={220} />
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-sm font-semibold text-foreground">Top provinces / locations</h2>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Top 10 provinces among filtered alumni
          </p>
          <div className="mt-3">
            {provinceBreakdown.length > 0 ? (
              <BarList items={provinceBreakdown} suffix="" />
            ) : (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No province data for the current filters.
              </p>
            )}
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
