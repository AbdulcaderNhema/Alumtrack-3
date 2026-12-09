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
import { renderOfficialDocx } from "@/lib/office-docx-render";
import { barChartSvg, pieChartSvg, svgToPng, type ChartDatum } from "@/lib/office-docx";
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

function StatTable({ title, headers, rows }: { title: string; headers: string[]; rows: string[][]; }) {
  return (
    <section className="print-keep-together break-inside-avoid rounded-lg border border-border bg-card p-4">
      <h3 className="mb-2 text-sm font-bold text-[#5A0012]">{title}</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[320px] text-left text-xs">
          <thead>
            <tr className="border-b border-border text-[10px] uppercase tracking-wide text-muted-foreground">
              {headers.map((h) => (<th key={h} className="px-2 py-1.5 font-semibold">{h}</th>))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.length === 0 ? (
              <tr><td colSpan={headers.length} className="px-2 py-4 text-center text-muted-foreground">No matching records.</td></tr>
            ) : rows.map((row, i) => (
              <tr key={i}>{row.map((cell, j) => (<td key={j} className="px-2 py-1.5">{cell}</td>))}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function AdminReports() {
  const data = Route.useLoaderData();
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [reportView, setReportView] = useState<"chart" | "table">("chart");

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
    return [
      { name: "Female", value: count("female") },
      { name: "Male", value: count("male") },
    ];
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


  // ---- Breakdown tables + filtered summary + DOCX/Print -----------------
  const filterSummary = [
    `Batch Year: ${filters.batch.length ? filters.batch.join(", ") : "All"}`,
    `College: ${filters.college.length ? filters.college.join(", ") : "All"}`,
    `Course: ${filters.course.length ? filters.course.join(", ") : "All"}`,
    `Education: ${filters.education.length ? filters.education.join(", ") : "All"}`,
    `Religion: ${filters.religion.length ? filters.religion.join(", ") : "All"}`,
    `Country: ${filters.country.length ? filters.country.join(", ") : "All"}`,
    `Province: ${filters.province.length ? filters.province.join(", ") : "All"}`,
    `Total matching graduates: ${filtered.length} of ${all.length}`,
  ];

  const perYearStats: ChartDatum[] = perYear
    .map((p) => ({ name: p.year || "-", value: p.count }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const collegeCourseStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filtered) {
      const college = r.college?.trim() || "Not provided";
      const course = r.course?.trim() || "Not provided";
      const key = `${college}|${course}`;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return [...map.entries()].map(([key, count]) => {
      const [college, course] = key.split("|");
      return { college: college ?? "", course: course ?? "", count };
    }).sort((a, b) => b.count - a.count);
  }, [filtered]);

  const genderStats = byGender.map((g) => ({ name: g.name, value: g.value }));

  const heritage = [...tribalSplit];
  const religionCounts = (() => {
    const map = new Map<string, number>();
    for (const r of filtered) {
      const name = r.religion?.trim() || "Not provided";
      map.set(name, (map.get(name) ?? 0) + 1);
    }
    return [...map.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  })();

  const educationStats = (() => {
    const map = new Map<string, number>();
    for (const r of filtered) {
      const levels = r.educationLevels.length ? r.educationLevels : ["Not provided"];
      for (const level of levels) map.set(level, (map.get(level) ?? 0) + 1);
    }
    return [...map.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  })();

  const orgStats = [
    { name: "Secular", value: filtered.filter((r) => r.affiliation === "Secular").length },
    { name: "Non-secular", value: filtered.filter((r) => r.affiliation === "Non-secular").length },
    { name: "No affiliation", value: filtered.filter((r) => r.affiliation === "No affiliation").length },
  ];
  const orgAffiliation = orgStats; // chart data
  const chartData1 = perYearStats;
  const chartData2 = heritage;
  const chartData3 = genderStats;
  const chartData4 = [
    { name: "Secular organizations", value: orgStats.find((o) => o.name === "Secular")?.value ?? 0 },
    { name: "Non-secular organizations", value: orgStats.find((o) => o.name === "Non-secular")?.value ?? 0 },
    { name: "No affiliation", value: orgStats.find((o) => o.name === "No affiliation")?.value ?? 0 },
  ];

  const handlePrint = () => {
    setReportView("chart"); // ensure all 4 charts render for print
    window.requestAnimationFrame(() => window.print());
  };

  const handleDownloadReport = async () => {
    // Capture all 4 rendered charts as high-resolution PNG (offscreen; tab-independent).
    const chartWidth = 900;
    const chartHeight = 480;
    const [png1, png2, png3, png4] = await Promise.all([
      svgToPng(barChartSvg("1. No. of graduates per year", chartData1, chartWidth, chartHeight), chartWidth, chartHeight),
      svgToPng(pieChartSvg("2. Tribal percentage - Muslim / Non-Muslim graduates", chartData2, chartWidth, chartHeight), chartWidth, chartHeight),
      svgToPng(pieChartSvg("3. No. of graduates by gender", chartData3, chartWidth, chartHeight), chartWidth, chartHeight),
      svgToPng(pieChartSvg("4. Group affiliations (secular / non-secular)", chartData4, chartWidth, chartHeight), chartWidth, chartHeight),
    ]);

    const yearRows = chartData1.map((p) => [p.name, String(p.value)]);
    const collegeCourseRows = collegeCourseStats.map((r) => [r.college, r.course, String(r.count)]);
    const genderRows = chartData3.map((g) => [g.name, String(g.value)]);
    const heritageRows = chartData2.map((h) => [h.name, String(h.value)]);
    const religionRows = religionCounts.map((r) => [r.name, String(r.value)]);
    const educationRows = educationStats.map((e) => [e.name, String(e.value)]);
    const orgRows = orgStats.map((o) => [o.name, String(o.value)]);

    await renderOfficialDocx({
      title: "Reports & Graduate Statistics",
      subtitle: "Graduate tracer study analytics and statistical breakdowns.",
      filterSummary,
      sections: [
        { kind: "heading", text: "1. No. of graduates per year" },
        { kind: "image", data: png1, width: 620, height: 330 },
        { kind: "table", headers: ["Year graduated", "Graduates"], rows: yearRows },
        { kind: "heading", text: "2. Tribal percentage - Muslim / Non-Muslim graduates" },
        { kind: "image", data: png2, width: 620, height: 330 },
        { kind: "table", headers: ["Classification", "Graduates"], rows: heritageRows },
        { kind: "table", title: "Specific religions", headers: ["Religion", "Graduates"], rows: religionRows },
        { kind: "heading", text: "3. No. of graduates by gender" },
        { kind: "image", data: png3, width: 620, height: 330 },
        { kind: "table", headers: ["Gender", "Graduates"], rows: genderRows },
        { kind: "heading", text: "4. Group affiliations (secular / non-secular)" },
        { kind: "image", data: png4, width: 620, height: 330 },
        { kind: "table", headers: ["Organization type", "Graduates"], rows: orgRows },
        { kind: "heading", text: "Breakdown by MSU-Main Campus College & Course" },
        { kind: "table", headers: ["College", "Course", "Graduates"], rows: collegeCourseRows },
        { kind: "heading", text: "Educational Attainment Level" },
        { kind: "table", headers: ["Level", "Graduates"], rows: educationRows },
      ],
      filename: `oarcc-reports-${new Date().toISOString().slice(0, 10)}.docx`,
    });
  };

  return (
    <AdminShell
      title="Reports & Graduate Statistics"
      subtitle="Graduate tracer study analytics and statistical breakdowns."
      action={
        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadReport()}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3 py-2 text-xs font-semibold text-brand-foreground hover:bg-brand-dark"
          >
            Download Report (.docx)
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-md border border-brand px-3 py-2 text-xs font-semibold text-brand hover:bg-brand hover:text-brand-foreground"
          >
            Print Report
          </button>
        </div>
      }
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

        {/* Global Chart View vs Table View */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Report view</p>
          <div role="group" aria-label="Report view" className="inline-flex items-center gap-0.5 rounded-full border border-border bg-muted/40 p-0.5">
            <button type="button" aria-pressed={reportView === "chart"} onClick={() => setReportView("chart")} className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${reportView === "chart" ? "bg-brand text-brand-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}>Chart View</button>
            <button type="button" aria-pressed={reportView === "table"} onClick={() => setReportView("table")} className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${reportView === "table" ? "bg-brand text-brand-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}>Table View</button>
          </div>
        </div>

        {/* Printed header */}
        <div className="print-only print-page-header">
          <p className="text-lg font-bold">MINDANAO STATE UNIVERSITY - MAIN CAMPUS</p>
          <p>Office of Alumni Relations and Career Center (OARCC)</p>
          <p className="mt-1 text-sm font-semibold">Reports &amp; Graduate Statistics</p>
          <p className="text-xs">Date generated: {new Date().toLocaleString("en-PH")}</p>
        </div>

        {reportView === "chart" ? (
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
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <StatTable title="1. Graduates by Year Graduated" headers={["Year", "Graduates"]} rows={chartData1.map((p) => [p.name, String(p.value)])} />
            <StatTable title="2. Breakdown by MSU-Main Campus College & Course" headers={["College", "Course", "Graduates"]} rows={collegeCourseStats.map((r) => [r.college, r.course, String(r.count)])} />
            <StatTable title="3. Gender Breakdown (Male / Female)" headers={["Gender", "Graduates"]} rows={chartData3.map((g) => [g.name, String(g.value)])} />
            <StatTable title="4. Heritage Classification (Muslim / Non-Muslim)" headers={["Classification", "Graduates"]} rows={chartData2.map((h) => [h.name, String(h.value)])} />
            <StatTable title="Specific Religions" headers={["Religion", "Graduates"]} rows={religionCounts.map((r) => [r.name, String(r.value)])} />
            <StatTable title="5. Educational Attainment Level" headers={["Level", "Graduates"]} rows={educationStats.map((e) => [e.name, String(e.value)])} />
            <StatTable title="6. Organization / Group Affiliation Type" headers={["Type", "Graduates"]} rows={orgStats.map((o) => [o.name, String(o.value)])} />
          </div>
        )}
      </div>
    </AdminShell>
  );
}
