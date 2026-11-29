import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { MultiFilterSelect } from "@/components/multi-filter-select";
import { MultiCollegeCourseSelect } from "@/components/multi-college-course-select";
import { BarList, DonutChart, ColumnChart } from "@/components/cluster-map";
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
        content:
          "Tracer study analytics with GIS filters: employment rate by college, time to first employment, regional placement, and exportable employment distribution reports.",
      },
      { property: "og:title", content: "Reports & Graduate Statistics - AlumTrack Admin" },
      {
        property: "og:description",
        content: "GIS filtering, tracer analytics charts, and exportable graduate reports.",
      },
    ],
  }),
  loader: async () => getReportRecords(),
  component: AdminReports,
});

type Filters = {
  batch: string[];
  college: string[];
  course: string[];
  tribe: string[];
  religion: string[];
  province: string[];
  gender: string[];
  affiliation: string[];
  employment: string[];
  country: string[];
};

const emptyFilters: Filters = {
  batch: [],
  college: [],
  course: [],
  tribe: [],
  religion: [],
  province: [],
  gender: [],
  affiliation: [],
  employment: [],
  country: [],
};

const YEAR_FROM = 2012;
const YEAR_TO = 2026;

function uniqueSorted(values: string[]) {
  return [
    ...new Set(values.map((v) => v.trim()).filter((v) => v && v !== "-" && v !== "Not provided")),
  ].sort((a, b) => a.localeCompare(b));
}

function AdminReports() {
  const data = Route.useLoaderData();
  const [filters, setFilters] = useState<Filters>(emptyFilters);

  const all = useMemo<ReportRecord[]>(() => (data.ok ? data.records : []), [data]);
  const set = (key: keyof Filters, value: string[]) => setFilters((f) => ({ ...f, [key]: value }));

  // Same country/state dataset used by the Alumni Registration address fields.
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
      .then((data) => {
        if (active) setCountryData(data);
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
      genders: uniqueSorted(all.map((r) => r.gender)),
      affiliations: ["Secular", "Non-secular", "No affiliation"].filter((label) =>
        all.some((r) => r.affiliation === label),
      ),
      employments: ["Employed", "Unemployed"].filter((label) =>
        all.some(
          (r) =>
            (label === "Employed" && r.employmentStatus === "employed") ||
            (label === "Unemployed" && r.employmentStatus === "unemployed"),
        ),
      ),
    }),
    [all],
  );

  // Full country list from the registration dataset; provinces cascade from it.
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
        if (!matchesAny(r.gender, filters.gender)) return false;
        if (!matchesAny(r.affiliation, filters.affiliation)) return false;
        if (filters.employment.length > 0) {
          const label = r.employmentStatus === "employed" ? "Employed" : "Unemployed";
          if (!filters.employment.includes(label)) return false;
        }
        if (!matchesAny(r.country, filters.country)) return false;
        return true;
      }),
    [all, filters],
  );

  const kpis = useMemo(() => {
    const total = filtered.length;
    const employedList = filtered.filter((r) => r.employmentStatus === "employed");
    const employed = employedList.length;
    const unemployed = filtered.filter((r) => r.employmentStatus === "unemployed").length;
    const local = employedList.filter((r) => !r.abroad).length;
    const abroad = employedList.filter((r) => r.abroad).length;
    const format = (n: number) => new Intl.NumberFormat("en-PH").format(n);
    return [
      { label: "Total graduates", value: format(total) },
      { label: "Employed", value: format(employed) },
      { label: "Unemployed", value: format(unemployed) },
      { label: "Employed locally", value: format(local) },
      { label: "Employed abroad", value: format(abroad) },
    ];
  }, [filtered]);

  const perYear = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of filtered) {
      if (/^\d{4}$/.test(r.batch)) counts.set(r.batch, (counts.get(r.batch) ?? 0) + 1);
    }
    const items = [];
    for (let year = YEAR_FROM; year <= YEAR_TO; year += 1) {
      const label = String(year);
      items.push({ label, value: counts.get(label) ?? 0 });
    }
    // Include any out-of-range years present in data.
    const extra = [...counts.keys()]
      .filter((y) => Number(y) < YEAR_FROM || Number(y) > YEAR_TO)
      .sort((a, b) => Number(a) - Number(b));
    for (const label of extra) items.push({ label, value: counts.get(label) ?? 0 });
    return items;
  }, [filtered]);

  const tribalSplit = useMemo(() => {
    const muslim = filtered.filter((r) => /islam/i.test(r.religion)).length;
    return [
      { label: "Muslim graduates", value: muslim },
      { label: "Non-Muslim graduates", value: filtered.length - muslim },
    ];
  }, [filtered]);

  const byGender = useMemo(() => {
    const count = (wanted: string) =>
      filtered.filter((r) => r.gender.trim().toLowerCase() === wanted).length;
    const items = [
      { label: "Female", value: count("female") },
      { label: "Male", value: count("male") },
    ];
    const other = filtered.length - count("female") - count("male");
    if (other > 0) items.push({ label: "Not provided", value: other });
    return items;
  }, [filtered]);

  const byAffiliation = useMemo(
    () => [
      {
        label: "Secular organizations",
        value: filtered.filter((r) => r.affiliation === "Secular").length,
      },
      {
        label: "Non-secular organizations",
        value: filtered.filter((r) => r.affiliation === "Non-secular").length,
      },
      {
        label: "No affiliation",
        value: filtered.filter((r) => r.affiliation === "No affiliation").length,
      },
    ],
    [filtered],
  );

  const activeCount = Object.values(filters).reduce((count, values) => count + values.length, 0);

  return (
    <AdminShell
      title="Reports & Graduate Statistics"
      subtitle="Tracer study analytics and GIS distribution of graduates."
    >
      <section className="rounded-lg border border-border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
            GIS &amp; report filters
          </p>
          {activeCount > 0 && (
            <button
              type="button"
              onClick={() => setFilters(emptyFilters)}
              className="text-[11px] font-medium text-brand hover:underline"
            >
              Clear all ({activeCount})
            </button>
          )}
        </div>
        {!data.ok && <p className="mt-2 text-xs text-red-600">{data.message}</p>}
        <div className="mt-2 grid grid-cols-2 gap-2 xl:grid-cols-10">
          <MultiFilterSelect
            compact
            placeholder="All batch years"
            options={options.batches}
            value={filters.batch}
            onChange={(v) => set("batch", v)}
            allLabel="All batch years"
          />
          <MultiCollegeCourseSelect
            bare
            compact
            colleges={filters.college}
            courses={filters.course}
            onCollegesChange={(v) => set("college", v)}
            onCoursesChange={(v) => set("course", v)}
          />
          <MultiFilterSelect
            compact
            placeholder="All tribes"
            options={options.tribes}
            value={filters.tribe}
            onChange={(v) => set("tribe", v)}
            allLabel="All tribes"
          />
          <MultiFilterSelect
            compact
            placeholder="All religions"
            options={[...PHILIPPINE_RELIGIONS]}
            value={filters.religion}
            onChange={(v) => set("religion", v)}
            allLabel="All religions"
          />
          <MultiFilterSelect
            compact
            placeholder="All genders"
            options={options.genders}
            value={filters.gender}
            onChange={(v) => set("gender", v)}
            allLabel="All genders"
          />
          <MultiFilterSelect
            compact
            placeholder="All group affiliations"
            options={options.affiliations}
            value={filters.affiliation}
            onChange={(v) => set("affiliation", v)}
            allLabel="All group affiliations"
          />
          <MultiFilterSelect
            compact
            placeholder="All employment statuses"
            options={options.employments}
            value={filters.employment}
            onChange={(v) => set("employment", v)}
            allLabel="All employment statuses"
          />
          <MultiFilterSelect
            compact
            placeholder="All countries"
            options={countryOptions}
            value={filters.country}
            onChange={(v) => setFilters((current) => ({ ...current, country: v, province: [] }))}
            allLabel="All countries"
          />
          <MultiFilterSelect
            compact
            placeholder="All provinces"
            options={provinceOptions}
            value={filters.province}
            onChange={(v) => set("province", v)}
            allLabel="All provinces"
          />
        </div>
      </section>

      <div className="mt-4 grid w-full max-w-full min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-lg border border-border bg-card p-4">
            <p className="text-2xl font-bold text-foreground">{kpi.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{kpi.label}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid w-full max-w-full min-w-0 gap-4 md:grid-cols-2">
        <Panel title="1. No. of graduates per year (masteral & undergrad)" icon>
          <ResponsiveColumnChart items={perYear} />
        </Panel>
        <Panel title="2. Tribal percentage - Muslim / Non-Muslim graduates" icon>
          <DonutChart items={tribalSplit} />
        </Panel>
        <Panel title="3. No. of graduates by gender" icon>
          <ColumnChart items={byGender} tone="success" />
        </Panel>
        <Panel title="4. Group affiliations (secular / non-secular)" icon>
          <DonutChart items={byAffiliation} />
        </Panel>
      </div>
    </AdminShell>
  );
}

/** Keep the full single-row year chart scrollable on phones only. */
function ResponsiveColumnChart({
  items,
  tone,
}: {
  items: { label: string; value: number }[];
  tone?: "brand" | "success" | "highlight";
}) {
  return (
    <div className="w-full min-w-0 max-w-full">
      <div className="block w-full overflow-x-auto md:hidden">
        <div className="min-w-[560px]">
          <ColumnChart items={items} {...(tone ? { tone } : {})} />
        </div>
      </div>
      <div className="hidden w-full min-w-0 md:block">
        <div className="overflow-x-auto md:max-h-[350px] md:overflow-y-auto md:scrollbar-thin md:scrollbar-thumb-gray-400">
          <div className="min-w-[720px]">
            <ColumnChart items={items} {...(tone ? { tone } : {})} />
          </div>
        </div>
      </div>
    </div>
  );
}

function Panel({
  title,
  children,
  icon,
}: {
  title: string;
  children: React.ReactNode;
  icon?: boolean;
}) {
  return (
    <div className="w-full min-w-0 max-w-full rounded-lg border border-border bg-card p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        {icon && <BarChart3 className="size-4 text-brand" />}
        {title}
      </h2>
      <div className="mt-4 w-full min-w-0 max-w-full">{children}</div>
    </div>
  );
}
