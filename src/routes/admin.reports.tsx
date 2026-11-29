import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { BarChart3, Printer, SlidersHorizontal, X } from "lucide-react";

import { AdminShell } from "@/components/admin-shell";
import { MultiFilterSelect } from "@/components/multi-filter-select";
import { MultiCollegeCourseSelect } from "@/components/multi-college-course-select";
import { DonutWithCenter, EmploymentRateByCollegeChart } from "@/components/cluster-map";
import { GraduatesPerYearCard } from "@/components/graduates-per-year-card";
import {
  findCountryByName,
  loadGeoCountries,
  loadGeoCountry,
  type GeoCountry,
  type GeoCountryData,
} from "@/lib/geo-data";
import {
  matchesAny,
  matchesAnyCollege,
  matchesAnyCourse,
  matchesAnyReligion,
} from "@/lib/multi-filter";
import { PHILIPPINE_RELIGIONS } from "@/lib/religions";
import { getReportRecords } from "@/lib/reports.functions";
import type { ReportRecord } from "@/lib/reports.types";

export const Route = createFileRoute("/admin/reports")({
  head: () => ({
    meta: [
      { title: "Reports & Graduate Statistics - AlumTrack Admin" },
      {
        name: "description",
        content: "Graduate tracer study analytics and statistical breakdowns.",
      },
      { property: "og:title", content: "Reports & Graduate Statistics - AlumTrack Admin" },
      { property: "og:description", content: "Executive tracer study analytics." },
    ],
  }),
  loader: async () => getReportRecords(),
  component: AdminReports,
});

type FilterKey =
  | "batch"
  | "college"
  | "course"
  | "tribe"
  | "religion"
  | "province"
  | "country"
  | "employment"
  | "workLocation";

type Filters = Record<FilterKey, string[]>;

const emptyFilters: Filters = {
  batch: [],
  college: [],
  course: [],
  tribe: [],
  religion: [],
  province: [],
  country: [],
  employment: [],
  workLocation: [],
};

const FILTER_LABELS: Record<FilterKey, string> = {
  batch: "Batch year",
  college: "College",
  course: "Course",
  tribe: "Tribe",
  religion: "Religion",
  province: "Province",
  country: "Country",
  employment: "Employment status",
  workLocation: "Work location",
};

const MORE_FILTER_KEYS: FilterKey[] = ["tribe", "religion", "country", "province"];
const SEGMENTED: Array<{ key: "employment" | "workLocation"; label: string; options: string[] }> = [
  { key: "employment", label: "Employment status", options: ["All", "Employed", "Unemployed"] },
  { key: "workLocation", label: "Work location", options: ["All", "Local", "Abroad"] },
];

function uniqueSorted(values: string[]) {
  return [
    ...new Set(values.map((v) => v.trim()).filter((v) => v && v !== "-" && v !== "Not provided")),
  ].sort((a, b) => a.localeCompare(b));
}

function SegmentedFilter({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div
        role="group"
        aria-label={label}
        className="inline-flex h-9 items-center gap-0.5 rounded-full border border-[#E5DDD3] bg-white/75 p-0.5"
      >
        {options.map((option) => {
          const active = value === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                active
                  ? "bg-muted text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {option}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AdminReports() {
  const data = Route.useLoaderData();
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [showMore, setShowMore] = useState(false);

  const all = useMemo<ReportRecord[]>(() => (data.ok ? data.records : []), [data]);
  const set = (key: FilterKey, value: string[]) => setFilters((f) => ({ ...f, [key]: value }));
  const setSingle = (key: FilterKey, value: string) => set(key, value === "All" ? [] : [value]);
  const valueOf = (key: FilterKey) => filters[key][0] ?? "All";

  const [countries, setCountries] = useState<GeoCountry[]>([]);
  const [countryData, setCountryData] = useState<GeoCountryData | null>(null);

  useEffect(() => {
    let active = true;
    loadGeoCountries()
      .then((list) => {
        if (active) setCountries(list);
      })
      .catch(() => {
        if (active) setCountries([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const countryCode = useMemo(
    () =>
      filters.country.length === 1
        ? (findCountryByName(countries, filters.country[0] ?? "")?.code ?? "")
        : "",
    [countries, filters.country],
  );

  useEffect(() => {
    if (!countryCode) {
      setCountryData(null);
      return;
    }
    let active = true;
    loadGeoCountry(countryCode)
      .then((result) => {
        if (active) setCountryData(result);
      })
      .catch(() => {
        if (active) setCountryData(null);
      });
    return () => {
      active = false;
    };
  }, [countryCode]);

  const options = useMemo(
    () => ({
      batches: [...new Set(all.map((r) => r.batch).filter((b) => /^\d{4}$/.test(b)))].sort(
        (a, b) => Number(b) - Number(a),
      ),
      colleges: uniqueSorted(all.map((r) => r.college)),
      courses: uniqueSorted(all.map((r) => r.course)),
      tribes: uniqueSorted(all.map((r) => r.ethnicity)),
      religions: [...PHILIPPINE_RELIGIONS],
    }),
    [all],
  );

  const countryOptions = useMemo(
    () => uniqueSorted([...countries.map((country) => country.name), ...all.map((r) => r.country)]),
    [countries, all],
  );

  const provinceOptions = useMemo(() => {
    const fromGeo = (countryData?.states ?? []).map((state) => state.name);
    const fromRecords = all
      .filter((r) => matchesAny(r.country, filters.country))
      .map((r) => r.province);
    return uniqueSorted([...fromGeo, ...fromRecords]);
  }, [countryData, all, filters.country]);

  const filtered = useMemo(
    () =>
      all.filter((r) => {
        if (!matchesAny(r.batch, filters.batch)) return false;
        if (!matchesAnyCollege(r.college, filters.college)) return false;
        if (!matchesAnyCourse(r.course, filters.course)) return false;
        if (!matchesAny(r.ethnicity, filters.tribe)) return false;
        if (!matchesAnyReligion(r.religion, filters.religion)) return false;
        if (!matchesAny(r.province, filters.province)) return false;
        if (!matchesAny(r.country, filters.country)) return false;
        if (filters.employment.length > 0) {
          const label = r.employmentStatus === "employed" ? "Employed" : "Unemployed";
          if (!filters.employment.includes(label)) return false;
        }
        if (filters.workLocation.length > 0) {
          const label = r.abroad ? "Abroad" : "Local";
          if (!filters.workLocation.includes(label)) return false;
        }
        return true;
      }),
    [all, filters],
  );

  const perYear = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of filtered) {
      const year = (r.batch ?? "").trim();
      counts.set(year, (counts.get(year) ?? 0) + 1);
    }
    return [...counts.entries()].map(([year, count]) => ({ year, count }));
  }, [filtered]);

  const summary = useMemo(() => {
    const total = filtered.length;
    const employed = filtered.filter((r) => r.employmentStatus === "employed").length;
    const unemployed = filtered.filter((r) => r.employmentStatus === "unemployed").length;
    const abroad = filtered.filter((r) => r.abroad).length;
    return {
      total,
      employed,
      unemployed,
      abroad,
      rate: total > 0 ? Math.round((employed / total) * 100) : 0,
    };
  }, [filtered]);

  const employmentSplit = useMemo(
    () => [
      { label: "Employed", value: summary.employed },
      { label: "Unemployed", value: summary.unemployed },
    ],
    [summary],
  );

  const employmentByCollege = useMemo(() => {
    const grouped = new Map<string, { total: number; employed: number }>();
    for (const r of filtered) {
      const college = r.college?.trim() || "College not provided";
      const entry = grouped.get(college) ?? { total: 0, employed: 0 };
      entry.total += 1;
      if (r.employmentStatus === "employed") entry.employed += 1;
      grouped.set(college, entry);
    }
    return [...grouped.entries()]
      .filter(([, entry]) => entry.total >= 3)
      .map(([label, entry]) => ({ label, rate: Math.round((entry.employed / entry.total) * 100) }))
      .sort((a, b) => b.rate - a.rate)
      .slice(0, 12);
  }, [filtered]);

  const demographics = useMemo(() => {
    const count = (wanted: string) =>
      filtered.filter((r) => r.gender.trim().toLowerCase() === wanted).length;
    const female = count("female");
    const male = count("male");
    const genderNotProvided = filtered.length - female - male;
    const gender = [
      { label: "Female", value: female },
      { label: "Male", value: male },
    ];
    if (genderNotProvided > 0) gender.push({ label: "Not provided", value: genderNotProvided });

    const muslim = filtered.filter((r) => /islam/i.test(r.religion)).length;
    const tribe = [
      { label: "Muslim", value: muslim },
      {
        label: "Non-Muslim",
        value: filtered.filter((r) => r.religion.trim() !== "" && !/islam/i.test(r.religion))
          .length,
      },
    ];
    const tribeNotProvided = filtered.filter((r) => !r.religion.trim()).length;
    if (tribeNotProvided > 0) tribe.push({ label: "Not provided", value: tribeNotProvided });

    return { gender, tribe };
  }, [filtered]);

  const insight = useMemo(() => {
    if (summary.total === 0) return "No graduates match the selected filters.";
    const leader = employmentByCollege[0];
    return leader
      ? `${summary.rate}% of graduates are employed; ${leader.label} has the highest employment rate (${leader.rate}%).`
      : `${summary.rate}% of graduates are employed across ${summary.total} filtered records.`;
  }, [summary, employmentByCollege]);

  const activeCount = Object.values(filters).reduce((count, values) => count + values.length, 0);
  const moreCount = MORE_FILTER_KEYS.reduce((count, key) => count + filters[key].length, 0);

  const removeChip = (key: FilterKey, value: string) =>
    set(
      key,
      filters[key].filter((item) => item !== value),
    );

  return (
    <AdminShell
      title="Reports & Graduate Statistics"
      subtitle="Graduate tracer study analytics and statistical breakdowns."
      action={
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground hover:border-brand print:hidden"
        >
          <Printer className="size-3.5" /> Export PDF
        </button>
      }
    >
      <section className="sticky top-16 z-20 rounded-2xl border border-border bg-card/95 p-3 shadow-sm backdrop-blur print:static print:border-0 print:shadow-none print:backdrop-blur-none">
        <div className="flex flex-wrap items-end gap-3">
          <MultiFilterSelect
            compact
            placeholder="Batch year"
            options={options.batches}
            value={filters.batch}
            onChange={(v) => set("batch", v)}
            allLabel="Batch year"
          />
          <MultiCollegeCourseSelect
            bare
            compact
            colleges={filters.college}
            courses={filters.course}
            onCollegesChange={(v) => set("college", v)}
            onCoursesChange={(v) => set("course", v)}
          />
          {SEGMENTED.map((segment) => (
            <SegmentedFilter
              key={segment.key}
              label={segment.label}
              options={segment.options}
              value={valueOf(segment.key)}
              onChange={(v) => setSingle(segment.key, v)}
            />
          ))}
          <button
            type="button"
            aria-pressed={showMore}
            onClick={() => setShowMore((current) => !current)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-semibold text-foreground hover:border-brand print:hidden"
          >
            <SlidersHorizontal className="size-3.5" /> More filters
            {moreCount > 0 && (
              <span className="rounded-full bg-brand px-1.5 text-[10px] text-brand-foreground">
                {moreCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setFilters(emptyFilters)}
            className="ml-auto h-9 text-xs font-semibold text-red-700 hover:text-red-900 print:hidden"
          >
            Clear all{activeCount > 0 ? ` (${activeCount})` : ""}
          </button>
        </div>

        {showMore && (
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3 md:grid-cols-4 print:hidden">
            <MultiFilterSelect
              compact
              placeholder="Tribe"
              options={options.tribes}
              value={filters.tribe}
              onChange={(v) => set("tribe", v)}
              allLabel="Tribe"
            />
            <MultiFilterSelect
              compact
              placeholder="Religion"
              options={options.religions}
              value={filters.religion}
              onChange={(v) => set("religion", v)}
              allLabel="Religion"
            />
            <MultiFilterSelect
              compact
              placeholder="Country"
              options={countryOptions}
              value={filters.country}
              onChange={(v) => setFilters((current) => ({ ...current, country: v, province: [] }))}
              allLabel="Country"
            />
            <MultiFilterSelect
              compact
              placeholder="Province"
              options={provinceOptions}
              value={filters.province}
              onChange={(v) => set("province", v)}
              allLabel="Province"
            />
          </div>
        )}

        {activeCount > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5 print:hidden">
            {(Object.keys(filters) as FilterKey[]).flatMap((key) =>
              filters[key].map((value) => (
                <button
                  key={`${key}-${value}`}
                  type="button"
                  onClick={() => removeChip(key, value)}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] text-foreground hover:border-brand"
                >
                  <span className="text-muted-foreground">{FILTER_LABELS[key]}:</span> {value}
                  <X className="size-3" />
                </button>
              )),
            )}
          </div>
        )}
        {!data.ok && <p className="mt-2 text-xs text-red-600">{data.message}</p>}
      </section>

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Metric label="Total graduates" value={summary.total.toLocaleString()} />
        <Metric label="Employment rate" value={`${summary.rate}%`} />
        <Metric label="Employed" value={summary.employed.toLocaleString()} />
        <Metric label="Unemployed" value={summary.unemployed.toLocaleString()} />
        <Metric label="Employed abroad" value={summary.abroad.toLocaleString()} />
      </div>

      <div className="mt-3 rounded-xl border-l-4 border-[#D6B46C] bg-brand/5 px-4 py-3">
        <p className="text-xs font-medium text-foreground">{insight}</p>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-4 rounded-xl border border-border bg-card p-10 text-center">
          <BarChart3 className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 text-sm font-semibold text-foreground">
            No graduates match these filters
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Try clearing a filter or choosing different values.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid w-full min-w-0 gap-4 md:grid-cols-2">
          <div className="col-span-full">
            <GraduatesPerYearCard data={perYear} numbered />
          </div>
          <Panel title="2. Employment status" icon>
            <DonutWithCenter
              items={employmentSplit}
              centerValue={`${summary.rate}%`}
              centerLabel="Employment rate"
              ariaLabel="Employment status breakdown"
            />
          </Panel>
          <Panel title="3. Employment rate per college" icon>
            <EmploymentRateByCollegeChart
              items={employmentByCollege}
              ariaLabel="Employment rate per college"
            />
            <div className="mt-3 flex flex-wrap gap-3 text-[10px] text-muted-foreground">
              <LegendDot color="var(--success)" label=">=70% High" />
              <LegendDot color="var(--highlight)" label="40-69% Moderate" />
              <LegendDot color="var(--brand)" label="<40% Needs Focus" />
            </div>
          </Panel>
          <Panel title="4. Demographics" icon className="col-span-full">
            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-semibold text-foreground">Gender</p>
                <DonutWithCenter
                  items={demographics.gender}
                  centerValue={String(filtered.length)}
                  centerLabel="Graduates"
                  ariaLabel="Gender distribution"
                />
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold text-foreground">Tribe</p>
                <DonutWithCenter
                  items={demographics.tribe}
                  centerValue={String(filtered.length)}
                  centerLabel="Graduates"
                  ariaLabel="Tribal distribution"
                />
              </div>
            </div>
          </Panel>
        </div>
      )}
    </AdminShell>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <p className="text-lg font-bold text-foreground sm:text-xl">{value}</p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="size-2 rounded-full" style={{ background: color }} /> {label}
    </span>
  );
}

function Panel({
  title,
  children,
  icon,
  className = "",
}: {
  title: string;
  children: React.ReactNode;
  icon?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`w-full min-w-0 max-w-full rounded-xl border border-border bg-card p-4 sm:p-5 ${className}`}
    >
      <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        {icon && <BarChart3 className="size-4 text-brand" />}
        {title}
      </h2>
      <div className="mt-4 w-full min-w-0 max-w-full">{children}</div>
    </div>
  );
}
