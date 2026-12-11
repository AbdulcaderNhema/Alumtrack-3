/**
 * Single source of truth for the 14 MSU-Main Campus colleges and their
 * undergraduate degree/course offerings. Used by registration, profile and
 * admin forms, map/search/report filters, and the cascading combobox.
 */
export type MSUCollege = {
  code: string;
  name: string;
  label: string;
  courses: string[];
};

function college(code: string, name: string, courses: string[]): MSUCollege {
  return { code, name, label: `${name} (${code})`, courses };
}

export const MSU_COLLEGES: readonly MSUCollege[] = [
  college("COA", "College of Agriculture", ["BS Agriculture", "BS Agribusiness Management"]),
  college("CBAA", "College of Business Administration and Accountancy", [
    "BS Accountancy",
    "BS Business Administration (BSBA)",
  ]),
  college("CED", "College of Education", [
    "Bachelor of Elementary Education (BEEd)",
    "Bachelor of Early Childhood Education (BECEd)",
    "Bachelor of Secondary Education (BSEd)",
    "Bachelor of Technology and Livelihood Education (BTLEd)",
    "Bachelor of Technical-Vocational Teacher Education (BTVTEd)",
  ]),
  college("COE", "College of Engineering", [
    "BS Civil Engineering",
    "BS Chemical Engineering",
    "BS Electrical Engineering",
    "BS Electronics Engineering",
    "BS Mechanical Engineering",
    "BS Agricultural and Biosystems Engineering",
    "BS Engineering Technology",
  ]),
  college("CFAS", "College of Fisheries and Aquatic Sciences", ["BS Fisheries"]),
  college("CFES", "College of Forestry and Environmental Studies", [
    "BS Forestry",
    "BS Environmental Science",
  ]),
  college("CHS", "College of Health Sciences", ["BS Nursing", "BS Midwifery", "BS Pharmacy"]),
  college("CHTM", "College of Hospitality and Tourism Management", [
    "BS Hospitality Management",
    "BS Tourism Management",
  ]),
  college("CICS", "College of Information and Computing Sciences", [
    "BS Information Technology",
    "BS Information Systems",
    "BS Computer Science",
  ]),
  college("KFCIAAS", "King Faisal Center for Islamic, Arabic and Asian Studies", [
    "BS International Relations",
    "AB Islamic Studies",
    "BS Teaching Arabic",
  ]),
  college("CNSM", "College of Natural Sciences and Mathematics", [
    "BS Biology",
    "BS Chemistry",
    "BS Mathematics",
    "BS Physics",
    "BS Statistics",
  ]),
  college("CPA", "College of Public Affairs", [
    "BS Social Work",
    "BS Sustainable Development",
    "Bachelor of Public Administration",
  ]),
  college("CSSH", "College of Social Sciences and Humanities", [
    "AB History",
    "AB Political Science",
    "AB English",
    "AB Filipino",
    "AB Sociology",
    "BS Psychology",
    "BS Library and Information Science",
  ]),
  college("CSPEAR", "College of Sports, Physical Education and Recreation", [
    "BS Physical Education",
  ]),
];

/** Normalize legacy values (case, spacing, and trailing codes such as `(CICS)`). */
export function normalizeText(value: string): string {
  return value
    .trim()
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export const COLLEGE_OPTIONS: string[] = MSU_COLLEGES.map((item) => item.label);
export const COURSE_OPTIONS: string[] = Array.from(
  new Set(MSU_COLLEGES.flatMap((item) => item.courses)),
);

/** Legacy shorthand / misspellings found in older alumni records. */
const COLLEGE_ALIASES: Record<string, string> = {
  "college of information computing science": "cics",
  "college of information computing sciences": "cics",
  "college of information and computing science": "cics",
  "college of information and computing sciences": "cics",
  "college of information technology": "cics",
  kfass: "kfciaas",
  kfcias: "kfciaas",
  kfciaas: "kfciaas",
  "king faisal center for islamic arabic and asian studies": "kfciaas",
};

export function resolveCollege(value: string): MSUCollege | undefined {
  const target = normalizeText(value);
  if (!target) return undefined;
  const canonicalTarget = normalizeText(COLLEGE_ALIASES[target] ?? target);
  return MSU_COLLEGES.find(
    (item) =>
      normalizeText(item.name) === canonicalTarget ||
      normalizeText(item.label) === canonicalTarget ||
      item.code.toLowerCase() === canonicalTarget ||
      normalizeText(item.code) === canonicalTarget,
  );
}

/** Canonical college label (with code), or the trimmed legacy value if unmatched. */
export function canonicalCollege(value: string): string {
  return resolveCollege(value)?.label ?? value.trim();
}

export function coursesForCollege(value: string): string[] {
  return resolveCollege(value)?.courses ?? [];
}

export function collegeForCourse(value: string): string | undefined {
  const target = canonicalCourse(value);
  if (!target) return undefined;
  return MSU_COLLEGES.find((item) =>
    item.courses.some((course) => sameCourse(course, target)),
  )?.label;
}

/** Legacy course shorthand / misspellings mapped to official course labels. */
const COURSE_ALIASES: Record<string, string> = {
  bsit: "BS Information Technology",
  "bs information tech": "BS Information Technology",
  "bs information technology": "BS Information Technology",
  bsis: "BS Information Systems",
  "bs information system": "BS Information Systems",
  "bs information systems": "BS Information Systems",
  bscs: "BS Computer Science",
  "bs computer science": "BS Computer Science",
  bsba: "BS Business Administration (BSBA)",
  "bs business administration": "BS Business Administration (BSBA)",
  bsed: "Bachelor of Secondary Education (BSEd)",
  "bachelor of secondary education": "Bachelor of Secondary Education (BSEd)",
  beed: "Bachelor of Elementary Education (BEEd)",
  "bachelor of elementary education": "Bachelor of Elementary Education (BEEd)",
  beced: "Bachelor of Early Childhood Education (BECEd)",
  "bachelor of early childhood education": "Bachelor of Early Childhood Education (BECEd)",
  btled: "Bachelor of Technology and Livelihood Education (BTLEd)",
  btvted: "Bachelor of Technical-Vocational Teacher Education (BTVTEd)",
  bsit: "BS Information Technology",
  "bachelor of science in information technology": "BS Information Technology",
  "bachelor of information technology": "BS Information Technology",
  "bachelor of science in computer science": "BS Computer Science",
  "bachelor in computer science": "BS Computer Science",
  "bachelor of science in agribusiness": "BS Agribusiness Management",
  "bachelor of science in agribusiness management": "BS Agribusiness Management",
  "bs agribusiness": "BS Agribusiness Management",
  "bachelor of science in accountancy": "BS Accountancy",
  "bachelor in accountancy": "BS Accountancy",
  bsa: "BS Accountancy",
  "bs business administration": "BS Business Administration (BSBA)",
  "bachelor of science in business administration": "BS Business Administration (BSBA)",
  "bachelor of science in business administration (bsba)": "BS Business Administration (BSBA)",
  bsba: "BS Business Administration (BSBA)",
  "bachelor of elementary education": "Bachelor of Elementary Education (BEEd)",
  "bachelor of elementary education (beed)": "Bachelor of Elementary Education (BEEd)",
  beed: "Bachelor of Elementary Education (BEEd)",
  "bachelor of secondary education": "Bachelor of Secondary Education (BSEd)",
  "bachelor of secondary education (bsed)": "Bachelor of Secondary Education (BSEd)",
  "bs secondary education": "Bachelor of Secondary Education (BSEd)",
  bsed: "Bachelor of Secondary Education (BSEd)",
  "bachelor of science in civil engineering": "BS Civil Engineering",
  "bachelor in civil engineering": "BS Civil Engineering",
  "bachelor of science in nursing": "BS Nursing",
  "bachelor in nursing": "BS Nursing",
  "bachelor of science in hospitality management": "BS Hospitality Management",
  "bachelor in hospitality management": "BS Hospitality Management",
  "bachelor of science in biology": "BS Biology",
  "bachelor in biology": "BS Biology",
  "bachelor of arts in political science": "AB Political Science",
  law: "Bachelor of Laws (LLB) / Juris Doctor",
  llb: "Bachelor of Laws (LLB) / Juris Doctor",
  "juris doctor": "Bachelor of Laws (LLB) / Juris Doctor",
  "bachelor of laws": "Bachelor of Laws (LLB) / Juris Doctor",
  "bachelor of laws (llb)": "Bachelor of Laws (LLB) / Juris Doctor"
};

/** Canonical course label, or the trimmed legacy value if unmatched. */
export function canonicalCourse(value: string): string {
  const target = normalizeText(value);
  if (!target) return "";
  const aliased = COURSE_ALIASES[target] ?? target;
  const match = COURSE_OPTIONS.find((course) => normalizeText(course) === normalizeText(aliased));
  return match ?? value.trim();
}

export function sameCollege(a: string, b: string): boolean {
  if (!a || !b) return false;
  const left = resolveCollege(a)?.label ?? canonicalCollege(a);
  const right = resolveCollege(b)?.label ?? canonicalCollege(b);
  return normalizeText(left) === normalizeText(right);
}

export function sameCourse(a: string, b: string): boolean {
  if (!a || !b) return false;
  return normalizeText(canonicalCourse(a)) === normalizeText(canonicalCourse(b));
}






function aliasKey(value: string): string {
  return normalizeText(value).replace(/\s+/g, " ").trim();
}

/** Normalize a course/degree to canonical display name, merging synonyms. */
export function normalizeCourseName(rawCourse: string | null | undefined): string {
  const raw = (rawCourse ?? "").trim();
  if (!raw) return "";
  const key = aliasKey(raw);
  const aliased = COURSE_ALIASES[key];
  if (aliased) return aliased;
  const stripped = aliasKey(raw.replace(/\s*\([^)]*\)\s*$/, ""));
  const aliasedStripped = COURSE_ALIASES[stripped];
  if (aliasedStripped) return aliasedStripped;
  return canonicalCourse(raw);
}

/**
 * Normalize raw college + course into one of the 14 official MSU-Main colleges.
 * Empty / "College not provided" / legacy variants are merged; known courses
 * infer their official college when college is missing or unknown.
 */
export function normalizeCollegeName(rawCollege: string | null | undefined, rawCourse: string | null | undefined): string {
  const raw = (rawCollege ?? "").trim();
  const course = normalizeCourseName(rawCourse);

  // Canonical raw name including legacy suffix / codes / aliases.
  const known = raw ? resolveCollege(raw) : undefined;
  if (known) return known.label;

  const rawKey = raw ? normalizeText(raw) : "";
  const missing =
    raw === "" ||
    /^(college|course|program) not provided$/i.test(raw) ||
    /^not provided$/i.test(raw) ||
    /^unknown$/i.test(raw) ||
    /^n\/?a$/i.test(raw) ||
    rawKey === "college not provided" ||
    rawKey === "not provided";

  if (missing || !known) {
    const inferred = collegeForCourse(course);
    if (inferred) return inferred;
  }

  return raw || "College not provided";
}
