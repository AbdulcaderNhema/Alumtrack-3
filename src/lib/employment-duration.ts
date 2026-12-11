/** Employment duration + years-assumed auto-computation (Asia/Manila dates). */

function parseIso(value: string | null | undefined): { y: number; m: number; d: number } | null {
  if (!value || typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return { y, m, d };
}

function todayParts(): { y: number; m: number; d: number } {
  const now = new Date();
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

function totalMonths(startIso: string, endIso?: string | null, current?: boolean): number | null {
  const start = parseIso(startIso);
  if (!start) return null;
  const end = current || !endIso ? todayParts() : parseIso(endIso);
  if (!end) return null;
  let months = (end.y - start.y) * 12 + (end.m - start.m);
  if (end.d < start.d) months -= 1;
  return Math.max(0, months);
}

/** Human-readable `"3 years, 5 months"` / `"8 months"` / `"1 year"`. */
export function formatDuration(startIso: string, endIso?: string | null, current?: boolean): string {
  const months = totalMonths(startIso, endIso, current);
  if (months === null) return "";
  const years = Math.floor(months / 12);
  const rem = months % 12;
  const parts: string[] = [];
  if (years > 0) parts.push(`${years} ${years === 1 ? "year" : "years"}`);
  if (rem > 0) parts.push(`${rem} ${rem === 1 ? "month" : "months"}`);
  if (parts.length === 0) parts.push("0 months");
  return parts.join(", ");
}

/** Whole/decimal years (e.g. `"3"` or `"3.4"`); `""` when no start. */
export function yearsAssumed(startIso: string, endIso?: string | null, current?: boolean): string {
  const months = totalMonths(startIso, endIso, current);
  if (months === null) return "";
  const years = months / 12;
  if (years === 0) return "0";
  const rounded = Math.round(years * 10) / 10;
  return rounded % 1 === 0 ? String(Math.floor(rounded)) : String(rounded);
}
