/** MSU Main Campus student / admission ID helpers shared by registration and verification. */

export const MSU_STUDENT_ID_MIN_YEAR = 1961;
export const MSU_STUDENT_ID_MAX_YEAR = 2026;
export const MSU_STUDENT_ID_FORMAT_MESSAGE =
  "Invalid MSU Student ID. Please enter a 9-digit number only (e.g., 202316099).";
export const MSU_STUDENT_ID_HELPER_TEXT = "9-digit MSU Main Campus ID (e.g., 202316099)";

/** Where an alumni profile came from. Imported records stay claimable. */
export type AlumniRecordSource = "imported" | "alumni_registered";
export const RECORD_SOURCE_IMPORTED: AlumniRecordSource = "imported";
export const RECORD_SOURCE_ALUMNI_REGISTERED: AlumniRecordSource = "alumni_registered";
export const GLOBAL_ID_BLOCKED_MESSAGE =
  "This Student ID is already registered and verified under an existing AlumTrack account (across Baccalaureate, Graduate, or Post-Graduate records). Registration cannot proceed.";
export const TIER_1_MATCH_MESSAGE =
  "✓ Full Identity Match (ID, Birth Date & Full Name) — Automatic Verification Enabled";
export const TIER_2_MATCH_MESSAGE =
  "⚠ Name Mismatch Detected — You may proceed, but OARCC Admin Review is required";
export const TIER_3_BLOCK_MESSAGE =
  "Identity verification failed: Your Birth Date and your Full Name must match the OARCC official record for this Student ID.";
export const TIER_4_PROOF_REQUIRED_MESSAGE =
  "Please attach 2 to 4 supporting proof documents before proceeding to Phase 2.";
export const TIER_4_PROOF_CALLOUT =
  "No pre-imported OARCC record found for this Student ID. To verify that you are a legitimate MSU graduate, please attach at least 2 to 4 clear photos or PDFs of your supporting documents (e.g., School ID Front & Back, Diploma, TOR, or Certificate of Graduation).";

/** Strict format: 9 digits only. Year bounds are checked by `isValidMsuStudentId`. */
export const MSU_STUDENT_ID_PATTERN = /^\d{9}$/;

/** Trim only; hyphens/spaces are never accepted in user input. */
export function normalizeStudentId(value: string | null | undefined): string {
  return String(value ?? "").trim();
}

/**
 * Digit key used for cross-matching against `alumni_education.school_id_no`.
 * Legacy rows in the database may still contain hyphens, so both sides are
 * normalized here even though the registration form only accepts 9 digits.
 */
export function studentIdMatchKey(value: string | null | undefined): string {
  return normalizeStudentId(value).replace(/[-\s]/g, "");
}

export function isValidMsuStudentId(value: string | null | undefined): boolean {
  const normalized = normalizeStudentId(value);
  const match = /^(\d{4})\d{5}$/.exec(normalized);
  if (!match?.[1]) return false;

  const admissionYear = Number(match[1]);
  const currentYear = new Date().getFullYear();
  const maximumYear = Math.min(MSU_STUDENT_ID_MAX_YEAR, currentYear);
  return admissionYear >= MSU_STUDENT_ID_MIN_YEAR && admissionYear <= maximumYear;
}

/** Normalize birth dates to YYYY-MM-DD for exact Tier 1/2 comparison. */
export function normalizeBirthDateKey(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const raw = String(value).trim();
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (iso?.[1]) return iso[1];
  const display = /^(\d{2})-(\d{2})-(\d{4})$/.exec(raw);
  return display ? `${display[3]}-${display[2]}-${display[1]}` : null;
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

/**
 * 100% exact spelling match for identity verification.
 *
 * Zero fuzzy tolerance: a single different, missing, or extra letter in a
 * name part is a mismatch. Only case, surrounding whitespace, repeated spaces
 * and diacritics are normalized before the strict `===` comparison.
 */
export function namePartMatches(entered: string | null | undefined, official: string | null | undefined): boolean {
  const left = normalizeNamePart(entered);
  const right = normalizeNamePart(official);
  return left === right;
}

export type AlumniNameParts = { firstName: string; middleName?: string; lastName: string };

export function alumniNameMatches(entered: AlumniNameParts, official: AlumniNameParts): boolean {
  if (!namePartMatches(entered.firstName, official.firstName)) return false;
  if (!namePartMatches(entered.lastName, official.lastName)) return false;
  // Middle name is part of the full-name comparison (exact when both are provided).
  return namePartMatches(entered.middleName ?? "", official.middleName ?? "");
}

/** Count how many of the three official name parts match the entered values. */
export function countMatchingNameParts(entered: AlumniNameParts, official: AlumniNameParts): number {
  return [entered.firstName, entered.middleName ?? "", entered.lastName].filter((part, index) =>
    namePartMatches(part, [official.firstName, official.middleName ?? "", official.lastName][index] ?? ""),
  ).length;
}
