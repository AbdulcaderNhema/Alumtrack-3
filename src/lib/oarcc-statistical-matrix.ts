import { MSU_COLLEGES, normalizeCollegeName, normalizeCourseName } from "./msu-colleges";
import type { ReportRecord } from "./reports.types";

export type OfficialCounts = {
  total: number;
  male: number;
  female: number;
  muslim: number;
  nonMuslim: number;
};

export type OfficialCourseRow = OfficialCounts & {
  no?: number;
  degreeLevel: string;
  course: string;
};

export type OfficialCollegeGroup = OfficialCounts & {
  no: number;
  college: string;
  courses: Array<OfficialCounts & { degreeLevel: string; course: string; subTotal?: boolean }>;
};

export type OfficialDegreeSummary = OfficialCounts & { category: string };

/** Graduate count for one of the 14 official MSU Main Campus colleges in a year. */
export type CollegeGraduateCount = {
  code: string;
  name: string;
  label: string;
  count: number;
};

/** Per-year graduate counts split across all 14 official colleges. */
export type YearCollegeBreakdown = {
  year: string;
  total: number;
  colleges: CollegeGraduateCount[];
  /** Graduates whose college is outside the 14 official colleges. */
  other: number;
};

/** One row of the 14-college x years cross-tab matrix. */
export type GraduatesMatrixRow = {
  code: string;
  name: string;
  label: string;
  /** One count per year, in the same order as `GraduatesByCollegeMatrix.years`. */
  counts: number[];
  total: number;
};

/** Shared data shape for the on-screen matrix and every export format. */
export type GraduatesByCollegeMatrix = {
  years: string[];
  rows: GraduatesMatrixRow[];
  yearTotals: number[];
  grandTotal: number;
  legend: Array<{ code: string; name: string }>;
};

export type OfficialMatrix = {
  colleges: OfficialCollegeGroup[];
  grandTotal: OfficialCounts & { category: string };
  perDegree: OfficialDegreeSummary[];
  organizationAffiliation: Array<{ name: string; value: number }>;
  graduatesPerYear: Array<{ name: string; value: number }>;
  /** `graduatesPerYear` with a full 14-college breakdown per year. */
  graduatesPerYearByCollege: YearCollegeBreakdown[];
};

export const OFFICIAL_MATRIX_HEADERS = [
  "NO.",
  "DEGREE LEVEL",
  "COURSE / DEGREE",
  "TOTAL",
  "MALE",
  "FEMALE",
  "MUSLIM",
  "NON-MUSLIM",
];

export const OFFICIAL_SUMMARY_HEADERS = [
  "CATEGORY",
  "TOTAL",
  "MALE",
  "FEMALE",
  "MUSLIM",
  "NON-MUSLIM",
];

const emptyCounts = (): OfficialCounts => ({ total: 0, male: 0, female: 0, muslim: 0, nonMuslim: 0 });

function isMuslim(r: ReportRecord): boolean {
  return /islam/i.test(r.religion ?? "");
}

function isMale(r: ReportRecord): boolean {
  return (r.gender ?? "").trim().toLowerCase() === "male";
}

function isFemale(r: ReportRecord): boolean {
  return (r.gender ?? "").trim().toLowerCase() === "female";
}

/** Degree-level bucket used by the official OARCC statistical table. */
export function degreeLevelOf(r: ReportRecord): string {
  const levels = r.educationLevels ?? [];
  const lower = levels.map((l) => l.toLowerCase());
  if (lower.includes("post-graduate")) return "Post Graduate";
  if (lower.includes("graduated")) return "Graduate";
  if (lower.includes("baccalaureate")) return "Baccalaureate";
  return "Diploma / Certificate";
}

function add(r: ReportRecord, counts: OfficialCounts): void {
  counts.total += 1;
  if (isMale(r)) counts.male += 1;
  if (isFemale(r)) counts.female += 1;
  if (isMuslim(r)) counts.muslim += 1;
  else counts.nonMuslim += 1;
}

function addCounts(target: OfficialCounts, source: OfficialCounts): void {
  target.total += source.total;
  target.male += source.male;
  target.female += source.female;
  target.muslim += source.muslim;
  target.nonMuslim += source.nonMuslim;
}

/** Build the official consolidated graduate statistical matrix from filtered records. */
export function buildOfficialMatrix(records: ReportRecord[]): OfficialMatrix {
  // Group by college, then degree level, then course/degree.
  const collegeMap = new Map<string, Map<string, Map<string, OfficialCounts & { degreeLevel: string; course: string }>>>();
  for (const r of records) {
    const college = normalizeCollegeName(r.college, r.course);
    const degreeLevel = degreeLevelOf(r);
    const course = normalizeCourseName(r.course) || "Not provided";
    const courses = collegeMap.get(college) ?? new Map();
    const levels = courses.get(degreeLevel) ?? new Map();
    const key = course;
    const counts = levels.get(key) ?? { ...emptyCounts(), degreeLevel, course };
    add(r, counts);
    levels.set(key, counts);
    courses.set(degreeLevel, levels);
    collegeMap.set(college, courses);
  }

  const colleges: OfficialCollegeGroup[] = [];
  let no = 0;
  for (const collegeName of [...collegeMap.keys()].sort((a, b) => a.localeCompare(b))) {
    no += 1;
    const levels = collegeMap.get(collegeName) ?? new Map();
    const groupTotals = emptyCounts();
    const coursesOut: OfficialCollegeGroup["courses"] = [];
    const degreeNames = [...levels.keys()].sort((a, b) => a.localeCompare(b));
    for (const degreeLevel of degreeNames) {
      const courseMap = levels.get(degreeLevel) ?? new Map();
      const levelTotals = emptyCounts();
      const courseRows = [...courseMap.values()].sort((a, b) => a.course.localeCompare(b.course));
      for (const c of courseRows) {
        coursesOut.push({ degreeLevel, course: c.course, total: c.total, male: c.male, female: c.female, muslim: c.muslim, nonMuslim: c.nonMuslim });
        addCounts(levelTotals, c);
      }
      // italicized Sub-Total per Degree Level
      coursesOut.push({ degreeLevel: `${degreeLevel} Sub-Total`, course: "Sub-Total", total: levelTotals.total, male: levelTotals.male, female: levelTotals.female, muslim: levelTotals.muslim, nonMuslim: levelTotals.nonMuslim, subTotal: true } as OfficialCollegeGroup["courses"][number]);
      addCounts(groupTotals, levelTotals);
    }
    colleges.push({ no, college: collegeName, ...groupTotals, courses: coursesOut });
  }

  // Grand total + per-degree summary.
  const grand = { ...emptyCounts(), category: "OVERALL TOTAL NUMBER OF GRADUATES" };
  const perDegreeMap = new Map<string, OfficialCounts>();
  for (const r of records) {
    add(r, grand);
    const degree = degreeLevelOf(r);
    const bucket = perDegreeMap.get(degree) ?? emptyCounts();
    add(r, bucket);
    perDegreeMap.set(degree, bucket);
  }
  const perDegree: OfficialDegreeSummary[] = [...perDegreeMap.entries()].map(([category, c]) => ({ category, ...c })).sort((a, b) => a.category.localeCompare(b.category));

  const organizationAffiliation = [
    { name: "Secular", value: records.filter((r) => r.affiliation === "Secular").length },
    { name: "Non-secular", value: records.filter((r) => r.affiliation === "Non-secular").length },
    { name: "No affiliation", value: records.filter((r) => r.affiliation === "No affiliation").length },
  ];

  const yearMap = new Map<string, number>();
  for (const r of records) {
    const year = (r.batch ?? "").trim();
    if (!year) continue;
    yearMap.set(year, (yearMap.get(year) ?? 0) + 1);
  }
  const graduatesPerYear = [...yearMap.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => a.name.localeCompare(b.name));

  // Per-year graduate counts across all 14 official MSU Main Campus colleges.
  // Colleges with zero graduates in a year are still listed with a 0 count.
  const officialCollegeLabels = new Set(MSU_COLLEGES.map((item) => item.label));
  const yearCollegeMap = new Map<string, Map<string, number>>();
  for (const r of records) {
    const year = (r.batch ?? "").trim();
    if (!year) continue;
    const college = normalizeCollegeName(r.college, r.course);
    const perCollege = yearCollegeMap.get(year) ?? new Map<string, number>();
    perCollege.set(college, (perCollege.get(college) ?? 0) + 1);
    yearCollegeMap.set(year, perCollege);
  }
  const graduatesPerYearByCollege: YearCollegeBreakdown[] = [...yearCollegeMap.entries()]
    .map(([year, perCollege]) => {
      const colleges = MSU_COLLEGES.map((item) => ({
        code: item.code,
        name: item.name,
        label: item.label,
        count: perCollege.get(item.label) ?? 0,
      }));
      let other = 0;
      for (const [college, count] of perCollege) {
        if (!officialCollegeLabels.has(college)) other += count;
      }
      const total = colleges.reduce((sum, item) => sum + item.count, 0) + other;
      return { year, total, colleges, other };
    })
    .sort((a, b) => a.year.localeCompare(b.year));

  return { colleges, grandTotal: grand, perDegree, organizationAffiliation, graduatesPerYear, graduatesPerYearByCollege };
}

/** Numeric graduation years first (chronological), then any legacy labels. */
function compareGraduationYears(a: string, b: string): number {
  const aIsYear = /^\d{4}$/.test(a);
  const bIsYear = /^\d{4}$/.test(b);
  if (aIsYear && bIsYear) return Number(a) - Number(b);
  if (aIsYear) return -1;
  if (bIsYear) return 1;
  return a.localeCompare(b);
}

/**
 * Build the cross-tab used by the Graduates per Year card, DOCX, print and
 * Excel. `collegeCode` narrows the rows to one official college; omit it (or
 * pass null) to include all 14.
 */
export function buildGraduatesByCollegeMatrix(
  breakdown: YearCollegeBreakdown[],
  collegeCode?: string | null,
): GraduatesByCollegeMatrix {
  const years = breakdown.map((row) => row.year).sort(compareGraduationYears);
  const countsByCodeYear = new Map<string, Map<string, number>>();
  for (const row of breakdown) {
    const perCode = new Map<string, number>();
    for (const college of row.colleges) perCode.set(college.code, college.count);
    if (row.other > 0) perCode.set("OTHER", row.other);
    countsByCodeYear.set(row.year, perCode);
  }
  const countAt = (code: string, year: string) => countsByCodeYear.get(year)?.get(code) ?? 0;

  const selected = collegeCode
    ? MSU_COLLEGES.filter((college) => college.code === collegeCode)
    : MSU_COLLEGES;
  const selectedCodes = new Set(selected.map((college) => college.code));
  const includeOther =
    !collegeCode &&
    years.some((year) => countAt("OTHER", year) > 0);

  const officialRows = selected.map((college) => ({
    code: college.code,
    name: college.name,
    label: college.label,
    counts: years.map((year) => countAt(college.code, year)),
    total: years.reduce((sum, year) => sum + countAt(college.code, year), 0),
  }));
  const otherRow = includeOther
    ? [
        {
          code: "OTHER",
          name: "Other / unmatched colleges",
          label: "Other / unmatched colleges",
          counts: years.map((year) => countAt("OTHER", year)),
          total: years.reduce((sum, year) => sum + countAt("OTHER", year), 0),
        },
      ]
    : [];

  // Unmatched graduates are included in the "all colleges" totals so the
  // bottom row always reconciles with the live record count.
  const rows = [...officialRows, ...otherRow];
  const yearTotals = years.map((year) => {
    const officialSum = MSU_COLLEGES.reduce((sum, college) => sum + countAt(college.code, year), 0);
    return selectedCodes.size === MSU_COLLEGES.length
      ? officialSum + countAt("OTHER", year)
      : rows.reduce((sum, row) => sum + countAt(row.code, year), 0);
  });

  return {
    years,
    rows,
    yearTotals,
    grandTotal: rows.reduce((sum, row) => sum + row.total, 0),
    legend: MSU_COLLEGES.map((college) => ({ code: college.code, name: college.name })),
  };
}

/** Plain-text worksheet rows for the dedicated Excel matrix tab. */
export function graduatesMatrixAoa(matrix: GraduatesByCollegeMatrix): string[][] {
  const aoa: string[][] = [
    ["Graduates per Year by College (14 MSU Colleges)"],
    [],
    ["College", ...matrix.years.map((year) => String(year)), "Total"],
    ...matrix.rows.map((row) => [
      row.code,
      ...row.counts.map((count) => (count > 0 ? String(count) : "-")),
      String(row.total),
    ]),
    ["Total", ...matrix.yearTotals.map(String), String(matrix.grandTotal)],
    [],
    ["College Acronym Legend"],
    ["Code", "College"],
    ...matrix.legend.map((item) => [item.code, item.name]),
  ];
  return aoa;
}

export function matrixCourseRows(matrix: OfficialMatrix): string[][] {
  const rows: string[][] = [];
  for (const college of matrix.colleges) {
    rows.push([
      String(college.no),
      `COLLEGE: ${college.college}`,
      `${college.college}`,
      String(college.total),
      String(college.male),
      String(college.female),
      String(college.muslim),
      String(college.nonMuslim),
    ]);
    let lastLevel = "";
    for (const c of college.courses) {
      if (c.subTotal) {
        rows.push(["", `${c.degreeLevel.replace(/ Sub-Total$/, "")}`, "Sub-Total", String(c.total), String(c.male), String(c.female), String(c.muslim), String(c.nonMuslim)]);
        lastLevel = "";
        continue;
      }
      rows.push(["", c.degreeLevel === lastLevel ? "" : c.degreeLevel, c.course, String(c.total), String(c.male), String(c.female), String(c.muslim), String(c.nonMuslim)]);
      lastLevel = c.degreeLevel;
    }
  }
  return rows;
}
