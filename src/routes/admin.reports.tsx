import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { ChevronDown, Download, FileSpreadsheet, FileText, Printer } from "lucide-react";
import type { FlexibleChartType } from "@/lib/flexible-chart";
import { AdminShell } from "@/components/admin-shell";
import { OfficialReportHeader } from "@/components/official-report-header";
import { useAdminRole } from "@/hooks/use-session";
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
import { normalizeCollegeName, normalizeCourseName, MSU_COLLEGES } from "@/lib/msu-colleges";
import { renderOfficialDocx } from "@/lib/office-docx-render";
import { triggerDownload } from "@/lib/office-docx";
import { svgToPng, type ChartDatum } from "@/lib/office-docx";
import { renderFlexibleChartSvg } from "@/lib/flexible-chart";
import {
  buildGraduatesByCollegeMatrix,
  buildOfficialMatrix,
  graduatesMatrixAoa,
  matrixCourseRows,
  OFFICIAL_MATRIX_HEADERS,
  OFFICIAL_SUMMARY_HEADERS,
  type GraduatesByCollegeMatrix,
  type OfficialMatrix,
  type YearCollegeBreakdown,
} from "@/lib/oarcc-statistical-matrix";
import type { DocxSection } from "@/lib/office-docx-render";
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


function num(value: number): string {
  return value.toLocaleString();
}

/**
 * Dedicated worksheet for the 14-college x years matrix. `!cols` gives
 * auto-sized widths; the `s` hints are honoured by styled SheetJS builds and
 * safely ignored by the community build.
 */
function graduatesMatrixSheet(matrix: GraduatesByCollegeMatrix) {
  const ws = XLSX.utils.aoa_to_sheet(graduatesMatrixAoa(matrix));
  const columnCount = matrix.years.length + 2;
  ws["!cols"] = Array.from({ length: columnCount }, (_, index) => ({
    wch: index === 0 ? 18 : index === columnCount - 1 ? 10 : 9,
  }));

  const headerRow = 2;
  const totalRow = 3 + matrix.rows.length;
  for (let column = 0; column < columnCount; column += 1) {
    const headerCell = ws[XLSX.utils.encode_cell({ r: headerRow, c: column })];
    if (headerCell) {
      headerCell.s = {
        fill: { fgColor: { rgb: "5A0012" } },
        font: { bold: true, color: { rgb: "FFFFFFFF" } },
      };
    }
    const totalCell = ws[XLSX.utils.encode_cell({ r: totalRow, c: column })];
    if (totalCell) {
      totalCell.s = {
        fill: { fgColor: { rgb: "FEF3C7" } },
        font: { bold: true, color: { rgb: "2B1E1A" } },
      };
    }
  }
  return ws;
}

type MatrixCardControls = {
  collegeFilter: string;
  onCollegeFilterChange: (value: string) => void;
  onExportExcel: () => void;
  onExportDocx: () => void;
};

function OfficialStatisticalMatrix({ matrix, controls }: { matrix: OfficialMatrix; controls: MatrixCardControls }) {
  return (
    <section className="print-keep-together space-y-5">
      <div className="overflow-x-auto rounded-lg border border-border bg-card p-3">
        <p className="mb-2 text-sm font-bold text-[#5A0012]">OARCC Graduate Statistical Table</p>
        <table className="w-full min-w-[640px] border-collapse text-left text-xs">
          <thead>
            <tr className="bg-[#5A0012] text-white">
              {OFFICIAL_MATRIX_HEADERS.map((h) => (<th key={h} className="border border-border px-2 py-1.5 font-semibold">{h}</th>))}
            </tr>
          </thead>
          <tbody>
            {matrix.colleges.length === 0 ? (
              <tr><td colSpan={8} className="px-2 py-4 text-center text-muted-foreground">No matching records.</td></tr>
            ) : matrix.colleges.map((college) => (
              <>
                <tr key={`college-${college.no}`} className="bg-[#D4AF37]/30 font-bold">
                  <td className="border border-border px-2 py-1.5">{college.no}</td>
                  <td className="border border-border px-2 py-1.5" colSpan={2}>{college.college}</td>
                  <td className="border border-border px-2 py-1.5">{num(college.total)}</td>
                  <td className="border border-border px-2 py-1.5">{num(college.male)}</td>
                  <td className="border border-border px-2 py-1.5">{num(college.female)}</td>
                  <td className="border border-border px-2 py-1.5">{num(college.muslim)}</td>
                  <td className="border border-border px-2 py-1.5">{num(college.nonMuslim)}</td>
                </tr>
                {college.courses.map((c, i) => (
                  c.subTotal ? (
                    <tr key={`${college.no}-sub-${i}`} className="italic">
                      <td className="border border-border px-2 py-1.5"></td>
                      <td className="border border-border px-2 py-1.5"></td>
                      <td className="border border-border px-2 py-1.5 italic">Sub-Total</td>
                      <td className="border border-border px-2 py-1.5">{num(c.total)}</td>
                      <td className="border border-border px-2 py-1.5">{num(c.male)}</td>
                      <td className="border border-border px-2 py-1.5">{num(c.female)}</td>
                      <td className="border border-border px-2 py-1.5">{num(c.muslim)}</td>
                      <td className="border border-border px-2 py-1.5">{num(c.nonMuslim)}</td>
                    </tr>
                  ) : (
                    <tr key={`${college.no}-c-${i}`}>
                      <td className="border border-border px-2 py-1.5"></td>
                      <td className="border border-border px-2 py-1.5">{c.degreeLevel}</td>
                      <td className="border border-border px-2 py-1.5">{c.course}</td>
                      <td className="border border-border px-2 py-1.5">{num(c.total)}</td>
                      <td className="border border-border px-2 py-1.5">{num(c.male)}</td>
                      <td className="border border-border px-2 py-1.5">{num(c.female)}</td>
                      <td className="border border-border px-2 py-1.5">{num(c.muslim)}</td>
                      <td className="border border-border px-2 py-1.5">{num(c.nonMuslim)}</td>
                    </tr>
                  )
                ))}
              </>
            ))}
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-card p-3">
        <p className="mb-2 text-sm font-bold text-[#5A0012]">OVERALL TOTAL NUMBER OF GRADUATES</p>
        <table className="w-full min-w-[480px] border-collapse text-left text-xs">
          <thead><tr className="bg-[#5A0012] text-white">{OFFICIAL_SUMMARY_HEADERS.map((h) => (<th key={h} className="border border-border px-2 py-1.5 font-semibold">{h}</th>))}</tr></thead>
          <tbody>
            <tr className="font-bold bg-[#D4AF37]/30">
              <td className="border border-border px-2 py-1.5">OVERALL TOTAL NUMBER OF GRADUATES</td>
              <td className="border border-border px-2 py-1.5">{num(matrix.grandTotal.total)}</td>
              <td className="border border-border px-2 py-1.5">{num(matrix.grandTotal.male)}</td>
              <td className="border border-border px-2 py-1.5">{num(matrix.grandTotal.female)}</td>
              <td className="border border-border px-2 py-1.5">{num(matrix.grandTotal.muslim)}</td>
              <td className="border border-border px-2 py-1.5">{num(matrix.grandTotal.nonMuslim)}</td>
            </tr>
            {matrix.perDegree.map((d) => (
              <tr key={d.category}>
                <td className="border border-border px-2 py-1.5">{d.category}</td>
                <td className="border border-border px-2 py-1.5">{num(d.total)}</td>
                <td className="border border-border px-2 py-1.5">{num(d.male)}</td>
                <td className="border border-border px-2 py-1.5">{num(d.female)}</td>
                <td className="border border-border px-2 py-1.5">{num(d.muslim)}</td>
                <td className="border border-border px-2 py-1.5">{num(d.nonMuslim)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="w-full min-w-0">
        <GraduatesPerYearMatrixCard years={matrix.graduatesPerYearByCollege} {...controls} />
      </div>
    </section>
  );
}

const ALL_COLLEGES = "all";

/** Same matrix in DOCX section form (landscape page, compact typography). */
function matrixDocxSection(matrix: GraduatesByCollegeMatrix): DocxSection {
  return {
    kind: "matrixLandscape",
    title: "Graduates per Year by College (14 MSU Colleges)",
    headers: ["College", ...matrix.years.map((year) => String(year)), "Total"],
    rows: [
      ...matrix.rows.map((row) => [
        row.code,
        ...row.counts.map((count) => (count > 0 ? String(count) : "-")),
        String(row.total),
      ]),
      ["Total", ...matrix.yearTotals.map(String), String(matrix.grandTotal)],
    ],
    legend: matrix.legend,
  };
}

/**
 * Plain-white Excel-style cross-tab: the 14 official MSU Main Campus colleges
 * as rows and every graduation year present in the live DB as columns.
 */
function GraduatesPerYearMatrixCard({
  years,
  collegeFilter,
  onCollegeFilterChange,
  onExportExcel,
  onExportDocx,
}: { years: YearCollegeBreakdown[] } & MatrixCardControls) {
  const [hoveredColumn, setHoveredColumn] = useState<string | null>(null);

  const matrix = useMemo(
    () =>
      buildGraduatesByCollegeMatrix(
        years,
        collegeFilter === ALL_COLLEGES ? null : collegeFilter,
      ),
    [years, collegeFilter],
  );
  const sortedYears = matrix.years;
  const matrixRows = matrix.rows;

  return (
    <div className="graduates-matrix-print w-full min-w-0 rounded-lg border border-border bg-card p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-[#5A0012]">Graduates per Year</p>
        <div className="no-print flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onExportExcel}
            title="Download this matrix as Excel (.xlsx)"
            className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-[11px] font-semibold text-[#5A0012] hover:bg-amber-50"
          >
            <FileSpreadsheet className="size-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={onExportDocx}
            title="Download this matrix as a single-page landscape Word (.docx)"
            className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-[11px] font-semibold text-[#5A0012] hover:bg-amber-50"
          >
            <FileText className="size-3.5" /> DOCX
          </button>
          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
            <span className="whitespace-nowrap">Filter by College</span>
            <select
              value={collegeFilter}
              onChange={(event) => onCollegeFilterChange(event.target.value)}
              aria-label="Filter graduates per year by college"
              className="max-w-[170px] rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium text-foreground outline-none focus:border-brand sm:max-w-[220px]"
            >
              <option value={ALL_COLLEGES}>All 14 Colleges</option>
              {MSU_COLLEGES.map((college) => (
                <option key={college.code} value={college.code}>
                  {college.code} - {college.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="w-full overflow-x-auto rounded-lg border border-stone-200">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-20 w-28 min-w-[96px] border border-stone-200 bg-[#7B1113] px-3 py-2 text-left font-semibold text-white"
              >
                College
              </th>
              {sortedYears.map((year) => (
                <th
                  key={year}
                  scope="col"
                  onMouseEnter={() => setHoveredColumn(year)}
                  className="min-w-[64px] border border-stone-200 bg-[#7B1113] px-2.5 py-2 text-center font-semibold tabular-nums text-white"
                >
                  {year}
                </th>
              ))}
              <th
                scope="col"
                className="sticky right-0 z-20 w-20 min-w-[76px] border border-stone-200 border-l border-white/20 bg-[#7B1113] px-3 py-2 text-center font-bold tabular-nums text-white"
              >
                Total
              </th>
            </tr>
          </thead>
          <tbody onMouseLeave={() => setHoveredColumn(null)}>
            {matrixRows.length === 0 || sortedYears.length === 0 ? (
              <tr>
                <td
                  colSpan={sortedYears.length + 2}
                  className="border border-stone-200 bg-white px-3 py-6 text-center text-stone-500"
                >
                  No matching records.
                </td>
              </tr>
            ) : (
              matrixRows.map((college) => (
                <tr key={college.code} className="group">
                  <th
                    scope="row"
                    title={college.label}
                    className="sticky left-0 z-10 w-28 min-w-[96px] border border-stone-200 bg-white px-3 py-2 text-left font-semibold group-hover:bg-amber-50/40"
                  >
                    {college.code}
                  </th>
                  {sortedYears.map((year, yearIndex) => {
                    const count = college.counts[yearIndex] ?? 0;
                    return (
                      <td
                        key={year}
                        onMouseEnter={() => setHoveredColumn(year)}
                        className={`min-w-[64px] border border-stone-200 px-2.5 py-2 text-center tabular-nums ${
                          hoveredColumn === year ? "bg-amber-50/40" : "bg-white"
                        } group-hover:bg-amber-50/40`}
                      >
                        {count > 0 ? String(count) : <span className="text-stone-300">-</span>}
                      </td>
                    );
                  })}
                  <td className="sticky right-0 z-10 w-20 min-w-[76px] border border-stone-200 border-l border-stone-200 bg-amber-50/90 px-3 py-2 text-center font-bold tabular-nums text-stone-900">
                    {String(college.total)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-stone-300 font-bold">
              <th
                scope="row"
                className="sticky bottom-0 left-0 z-30 w-28 min-w-[96px] border border-stone-200 bg-amber-50 px-3 py-2 text-left font-bold"
              >
                Total
              </th>
              {sortedYears.map((year, yearIndex) => (
                <td
                  key={year}
                  onMouseEnter={() => setHoveredColumn(year)}
                  className={`sticky bottom-0 z-20 min-w-[64px] border border-stone-200 px-2.5 py-2 text-center font-bold tabular-nums ${
                    hoveredColumn === year ? "bg-amber-100" : "bg-amber-50/90"
                  }`}
                >
                  {String(matrix.yearTotals[yearIndex] ?? 0)}
                </td>
              ))}
              <td className="sticky bottom-0 right-0 z-30 w-20 min-w-[76px] border border-stone-200 border-l border-stone-300 bg-amber-100/90 px-3 py-2 text-center font-bold tabular-nums text-stone-900">
                {String(matrix.grandTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="mt-3 border-t border-stone-200 pt-3">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-stone-500">
          College Acronym Legend
        </p>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
          {MSU_COLLEGES.map((college) => (
            <div key={college.code} className="flex items-start gap-2 text-[11px] text-stone-700">
              <dt className="min-w-[62px] shrink-0 font-bold text-[#7B1113]">{college.code}</dt>
              <dd>{college.name}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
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
  const adminRole = useAdminRole();
  const isHeadAdmin = adminRole === "head"; // Head Admin only
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [reportView, setReportView] = useState<"chart" | "table">("chart");
  const [matrixCollegeFilter, setMatrixCollegeFilter] = useState<string>(ALL_COLLEGES);
  const [downloadOpen, setDownloadOpen] = useState(false);
  // Per-card chart type (drives rendered chart + DOCX + print output).
  const [card1Type, setCard1Type] = useState<FlexibleChartType>("line");
  const [card2Type, setCard2Type] = useState<FlexibleChartType>("pie");
  const [card3Type, setCard3Type] = useState<FlexibleChartType>("pie");
  const [card4Type, setCard4Type] = useState<FlexibleChartType>("pie");
  const downloadRef = useRef<HTMLDivElement>(null);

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
      colleges: uniqueSorted(all.map((r) => normalizeCollegeName(r.college, r.course))),
      courses: uniqueSorted(all.map((r) => normalizeCourseName(r.course))),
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
        if (!matchesAnyCollege(normalizeCollegeName(r.college, r.course), filters.college)) return false;
        if (!matchesAnyCourse(normalizeCourseName(r.course), filters.course)) return false;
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
      { name: "Muslim", value: muslim },
      { name: "Non-Muslim", value: filtered.length - muslim },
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
        name: "Secular",
        value: filtered.filter((r) => r.affiliation === "Secular").length,
      },
      {
        name: "No Affiliation",
        value: filtered.filter((r) => r.affiliation === "No affiliation").length,
      },
      {
        name: "Non-Secular",
        value: filtered.filter((r) => r.affiliation === "Non-secular").length,
      },
    ],
    [filtered],
  );

  const officialMatrix = useMemo(() => buildOfficialMatrix(filtered), [filtered]);
  const graduatesMatrix = useMemo(
    () =>
      buildGraduatesByCollegeMatrix(
        officialMatrix.graduatesPerYearByCollege,
        matrixCollegeFilter === ALL_COLLEGES ? null : matrixCollegeFilter,
      ),
    [officialMatrix, matrixCollegeFilter],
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
    { name: "Secular", value: orgStats.find((o) => o.name === "Secular")?.value ?? 0 },
    { name: "Non-Secular", value: orgStats.find((o) => o.name === "Non-secular")?.value ?? 0 },
    { name: "No Affiliation", value: orgStats.find((o) => o.name === "No affiliation")?.value ?? 0 },
  ];

  const handleExportExcel = () => {
    const main = XLSX.utils.aoa_to_sheet([
      ["MINDANAO STATE UNIVERSITY - MAIN CAMPUS"],
      ["Office of Alumni Relations and Career Center (OARCC)"],
      ["Reports & Graduate Statistics - OARCC Graduate Statistical Table"],
      [`Date generated: ${new Date().toLocaleString("en-PH")}`],
      [],
      [...filterSummary],
      [],
      OFFICIAL_MATRIX_HEADERS,
      ...matrixCourseRows(officialMatrix),
    ]);
    const summary = XLSX.utils.aoa_to_sheet([
      OFFICIAL_SUMMARY_HEADERS,
      ["OVERALL TOTAL NUMBER OF GRADUATES", officialMatrix.grandTotal.total, officialMatrix.grandTotal.male, officialMatrix.grandTotal.female, officialMatrix.grandTotal.muslim, officialMatrix.grandTotal.nonMuslim],
      ...officialMatrix.perDegree.map((d) => [d.category, d.total, d.male, d.female, d.muslim, d.nonMuslim]),
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, main, "Statistical Matrix");
    XLSX.utils.book_append_sheet(wb, summary, "Overall Summary");
    XLSX.utils.book_append_sheet(wb, graduatesMatrixSheet(graduatesMatrix), "Graduates by College");
    const out = XLSX.write(wb, { type: "array", bookType: "xlsx", cellStyles: true });
    triggerDownload(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `oarcc-reports-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleExportMatrixExcel = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, graduatesMatrixSheet(graduatesMatrix), "Graduates by College");
    const out = XLSX.write(wb, { type: "array", bookType: "xlsx", cellStyles: true });
    triggerDownload(
      new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
      `graduates-by-college-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  };

  const handleExportMatrixDocx = async () => {
    await renderOfficialDocx({
      title: "Graduates per Year by College",
      subtitle: "14 MSU Main Campus colleges by graduation year.",
      filterSummary,
      sections: [matrixDocxSection(graduatesMatrix)],
      filename: `graduates-by-college-${new Date().toISOString().slice(0, 10)}.docx`,
    });
  };

  const handlePrint = () => {
    setReportView("chart"); // ensure all 4 charts render for print
    window.requestAnimationFrame(() => window.print());
  };

  const matrixControls: MatrixCardControls = {
    collegeFilter: matrixCollegeFilter,
    onCollegeFilterChange: setMatrixCollegeFilter,
    onExportExcel: handleExportMatrixExcel,
    onExportDocx: () => void handleExportMatrixDocx(),
  };

  const handleDownloadReport = async () => {
    // Capture all 4 rendered charts as high-resolution PNG (offscreen; tab-independent).
    const chartWidth = 900;
    const chartHeight = 480;
    const [png1, png2, png3, png4] = await Promise.all([
      svgToPng(renderFlexibleChartSvg(card1Type, "1. No. of graduates per year", chartData1, chartWidth, chartHeight), chartWidth, chartHeight),
      svgToPng(renderFlexibleChartSvg(card2Type, "2. Tribal percentage - Muslim / Non-Muslim graduates", chartData2, chartWidth, chartHeight), chartWidth, chartHeight),
      svgToPng(renderFlexibleChartSvg(card3Type, "3. No. of graduates by gender", chartData3, chartWidth, chartHeight), chartWidth, chartHeight),
      svgToPng(renderFlexibleChartSvg(card4Type, "4. Group affiliations (secular / non-secular)", chartData4, chartWidth, chartHeight), chartWidth, chartHeight),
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
        { kind: "heading", text: "OARCC Graduate Statistical Table" },
        { kind: "table", headers: OFFICIAL_MATRIX_HEADERS, rows: matrixCourseRows(officialMatrix) },
        { kind: "heading", text: "OVERALL TOTAL NUMBER OF GRADUATES" },
        {
          kind: "table",
          headers: OFFICIAL_SUMMARY_HEADERS,
          rows: [
            ["OVERALL TOTAL NUMBER OF GRADUATES", String(officialMatrix.grandTotal.total), String(officialMatrix.grandTotal.male), String(officialMatrix.grandTotal.female), String(officialMatrix.grandTotal.muslim), String(officialMatrix.grandTotal.nonMuslim)],
            ...officialMatrix.perDegree.map((d) => [d.category, String(d.total), String(d.male), String(d.female), String(d.muslim), String(d.nonMuslim)]),
          ],
        },
        matrixDocxSection(graduatesMatrix),
      ],
      filename: `oarcc-reports-${new Date().toISOString().slice(0, 10)}.docx`,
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
      title="Reports & Graduate Statistics"
      subtitle="Graduate tracer study analytics and statistical breakdowns."
      action={
        isHeadAdmin ? (
        <div className="no-print relative flex flex-wrap items-center gap-2" ref={downloadRef}>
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
              <button type="button" role="menuitem" onClick={() => { setDownloadOpen(false); void handleDownloadReport(); }} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-foreground hover:bg-muted">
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
        ) : undefined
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
        <OfficialReportHeader title="Reports & Graduate Statistics" />

        {reportView === "chart" ? (
          <div className="grid w-full max-w-full min-w-0 gap-3.5 md:grid-cols-2">
            <GraduatesPerYearCard data={perYear} numbered chartType={card1Type} onChartTypeChange={setCard1Type} />
            <TracerPieChartCard
              title="2. Tribal percentage - Muslim / Non-Muslim graduates"
              subtitle="Cultural and indigenous heritage classification of graduates (Muslim and Non-Muslim)."
              items={tribalSplit}
              chartType={card2Type}
              onChartTypeChange={setCard2Type}
            />
            <TracerPieChartCard
              title="3. No. of graduates by gender"
              subtitle="Breakdown of graduate records by reported sex/gender."
              items={byGender}
              chartType={card3Type}
              onChartTypeChange={setCard3Type}
            />
            <TracerPieChartCard
              title="4. Group affiliations (secular / non-secular)"
              subtitle="Membership in alumni organizations, non-religious (secular) and faith-based (non-secular)."
              items={byAffiliation}
              chartType={card4Type}
              onChartTypeChange={setCard4Type}
            />
          </div>
        ) : (
          <OfficialStatisticalMatrix matrix={officialMatrix} controls={matrixControls} />
        )}

        {/* Standalone landscape page for printing the matrix alongside the charts. */}
        <section className="print-only graduates-matrix-print print-keep-together">
          <OfficialReportHeader title="Reports & Graduate Statistics" />
          <h2 className="mb-2 mt-4 text-center text-sm font-bold text-[#5A0012]">
            Graduates per Year by College (14 MSU Colleges)
          </h2>
          <GraduatesPerYearMatrixCard years={officialMatrix.graduatesPerYearByCollege} {...matrixControls} />
        </section>
      </div>
    </AdminShell>
  );
}
