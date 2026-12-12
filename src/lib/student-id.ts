/** MSU Main Campus student / admission ID helpers shared by registration and verification. */

export const MSU_STUDENT_ID_MIN_YEAR = 1961;
export const MSU_STUDENT_ID_MAX_YEAR = 2026;
export const MSU_STUDENT_ID_FORMAT_MESSAGE =
  "Enter a valid MSU Student ID: 9-digit MSU Main Campus ID (e.g. 202316099), legacy YYYY-XXXXXX, or YYYY-XXXXXXX; admission year 1961–2026.";
export const MSU_STUDENT_ID_HELPER_TEXT = "9-digit MSU Main Campus ID (e.g., 202316099)";

/** Normalized format; year bounds are checked separately by `isValidMsuStudentId`. */
export const MSU_STUDENT_ID_PATTERN =
  /^(?:\d{4}\d{5}|(?:196[1-9]|19[7-9]\d|20[0-1]\d|202[0-6])-\d{6,7})$/;

export function normalizeStudentId(value: string | null | undefined): string {
  return String(value ?? "").trim().replace(/\s+/g, "").toUpperCase();
}

/** Digit key used for cross-matching; optional hyphens are intentionally stripped. */
export function studentIdMatchKey(value: string | null | undefined): string {
  return normalizeStudentId(value).replace(/-/g, "");
}

export function isValidMsuStudentId(value: string | null | undefined): boolean {
  const normalized = normalizeStudentId(value);
  let admissionYearText: string | undefined;
  let hasRealMsuShape = false;

  const nineDigit = /^(\d{4})\d{5}$/.exec(normalized);
  if (nineDigit) {
    admissionYearText = nineDigit[1];
    hasRealMsuShape = true;
  } else {
    const legacy = /^((?:19|20)\d{2})-\d{6,7}$/.exec(normalized);
    if (legacy) {
      admissionYearText = legacy[1];
      hasRealMsuShape = true;
    }
  }
  if (!hasRealMsuShape || !admissionYearText) return false;

  const admissionYear = Number(admissionYearText);
  const currentYear = new Date().getFullYear();
  const maximumYear = Math.min(MSU_STUDENT_ID_MAX_YEAR, currentYear);
  return admissionYear >= MSU_STUDENT_ID_MIN_YEAR && admissionYear <= maximumYear;
}

export function normalizeNamePart(value: string | null | undefined): string {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeFullName(firstName: string, middleName: string, lastName: string): string {
  return [firstName, middleName, lastName].map((part) => normalizeNamePart(part)).filter(Boolean).join(" ");
}

/** Levenshtein distance with early exit; used only for conservative one-edit name typos. */
export function nameEditDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  if (Math.abs(a.length - b.length) > 1) return Math.abs(a.length - b.length);

  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMinimum = i;
    for (let j = 1; j <= b.length; j += 1) {
      const substitution = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      const insertion = (current[j - 1] ?? 0) + 1;
      const deletion = (previous[j] ?? 0) + 1;
      const value = Math.min(substitution, insertion, deletion);
      current[j] = value;
      rowMinimum = Math.min(rowMinimum, value);
    }
    if (rowMinimum > 1) return rowMinimum;
    previous = current;
  }
  return previous[b.length] ?? Math.max(a.length, b.length);
}

export function namePartMatches(entered: string | null | undefined, official: string | null | undefined): boolean {
  const left = normalizeNamePart(entered);
  const right = normalizeNamePart(official);
  if (!left || !right) return false;
  if (left === right) return true;
  // Conservative fuzzy match: one typo only for names long enough to remain unambiguous.
  return left.length >= 4 && right.length >= 4 && nameEditDistance(left, right) <= 1;
}

export type AlumniNameParts = { firstName: string; middleName?: string; lastName: string };

export function alumniNameMatches(entered: AlumniNameParts, official: AlumniNameParts): boolean {
  if (!namePartMatches(entered.firstName, official.firstName)) return false;
  if (!namePartMatches(entered.lastName, official.lastName)) return false;
  // Middle name is retained for full-name normalization but is not required
  // when omitted; automatic matching requires first + last (+ optional batch).
  return true;
}
