import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AdminShell } from "@/components/admin-shell";
import { MultiFilterSelect } from "@/components/multi-filter-select";
import { MultiCollegeCourseSelect } from "@/components/multi-college-course-select";
import { GraduatesPerYearCard } from "@/components/graduates-per-year-card";
import { TracerPieChartCard } from "@/components/TracerPieChartCard";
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
  education: string[];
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
  education: [],
  religion: [],
  province: [],
  gender: [],
  affiliation: [],
  employment: [],
  country: [],
};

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
      education: ["Baccalaureate", "Graduated", "Post-graduate"],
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
        if (
          filters.education.length > 0 &&
          !filters.education.some((level) => r.educationLevels.includes(level))
        )
          return false;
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

  const perYear = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of filtered) {
      const year = (r.batch ?? "").trim();
      counts.set(year, (counts.get(year) ?? 0) + 1);
    }
    return [...counts.entries()].map(([year, count]) => ({ year, count }));
  }, [filtered]);

  const tribalSplit = useMemo(() => {
    const muslim = filtered.filter((r) => /islam/i.test(r.religion)).length;
    return [
      { name: "Muslim graduates", value: muslim },
      { name: "Non-Muslim graduates", value: filtered.length - muslim },
    ];
  }, [filtered]);

  const byGender = useMemo(() => {
    const count = (wanted: string) =>
      filtered.filter((r) => r.gender.trim().toLowerCase() === wanted).length;
    const items = [
      { name: "Female", value: count("female") },
      { name: "Male", value: count("male") },
    ];
    const other = filtered.length - count("female") - count("male");
    if (other > 0) items.push({ name: "Not provided", value: other });
    return items;
  }, [filtered]);

  const byAffiliation = useMemo(
    () => [
      {
        name: "Secular organizations",
        value: filtered.filter((r) => r.affiliation === "Secular").length,
      },
      {
        name: "Non-secular organizations",
        value: filtered.filter((r) => r.affiliation === "Non-secular").length,
      },
      {
        name: "No affiliation",
        value: filtered.filter((r) => r.affiliation === "No affiliation").length,
      },
    ],
    [filtered],
  );

  const activeCount = Object.values(filters).reduce((count, values) => count + values.length, 0);

  return (
    <AdminShell
      title="Reports & Graduate Statistics"
      subtitle="Graduate tracer study analytics and statistical breakdowns."
    >
      <div className="-mt-3 space-y-3">
        <section className="rounded-lg border border-border bg-card p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              Report filters
            </p>
            <button
              type="button"
              onClick={() => setFilters(emptyFilters)}
              className="text-xs font-medium text-[#7A121C] hover:text-[#5C0D15]"
            >
              Clear all{activeCount > 0 ? ` (${activeCount})` : ""}
            </button>
          </div>
          {!data.ok && <p className="mt-2 text-xs text-red-600">{data.message}</p>}
          <div className="mt-2 grid grid-cols-2 gap-2 xl:grid-cols-7">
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
              placeholder="All education"
              options={options.education}
              value={filters.education}
              onChange={(v) => set("education", v)}
              allLabel="All education"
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

        <div className="grid w-full max-w-full min-w-0 gap-3.5 md:grid-cols-2">
          <GraduatesPerYearCard data={perYear} numbered />
          <TracerPieChartCard
            title="2. Tribal percentage - Muslim / Non-Muslim graduates"
            subtitle="Cultural and indigenous heritage classification of graduates (Muslim and Non-Muslim)."
            items={tribalSplit}
          />
          <TracerPieChartCard
            title="3. No. of graduates by gender"
            subtitle="Breakdown of graduate records by reported sex/gender."
            items={byGender}
          />
          <TracerPieChartCard
            title="4. Group affiliations (secular / non-secular)"
            subtitle="Membership in alumni organizations, non-religious (secular) and faith-based (non-secular)."
            items={byAffiliation}
          />
        </div>
      </div>
    </AdminShell>
  );
}
