export const ORGANIZATION_TYPES = ["Secular", "Non-secular"] as const;
export type OrganizationType = (typeof ORGANIZATION_TYPES)[number];

export const ORGANIZATION_TYPE_OPTIONS = [
  { value: "Secular", label: "Secular (Civic, Academic, Professional)" },
  { value: "Non-secular", label: "Non-secular (Faith-based / Religious)" },
] as const;

export const ORGANIZATION_TYPE_HELP =
  "Secular: Civic, academic, or professional groups. Non-secular: Faith-based or religious organizations.";

/** Existing religious-keyword rule used for legacy rows and auto-suggestion. */
export const RELIGIOUS_ORGANIZATION_KEYWORDS = [
  "muslim",
  "islam",
  "mosque",
  "church",
  "christian",
  "catholic",
  "bible",
  "ministry",
  "parish",
  "ulama",
  "faith",
  "christ",
] as const;

export function isReligiousOrganizationName(name: string): boolean {
  const value = name.toLowerCase();
  return RELIGIOUS_ORGANIZATION_KEYWORDS.some((keyword) => value.includes(keyword));
}

export function normalizeOrganizationType(value: unknown): OrganizationType | null {
  if (value === "Non-secular") return "Non-secular";
  if (value === "Secular") return "Secular";
  return null;
}

export function suggestOrganizationType(name: string): OrganizationType {
  return isReligiousOrganizationName(name) ? "Non-secular" : "Secular";
}
