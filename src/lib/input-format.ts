/** Shared strict capitalization & input validation helpers. */

/** Strip numeric digits + invalid symbols; keep letters, spaces, hyphens, apostrophes, periods. */
export function lettersOnly(value: string): string {
  return (value ?? "").replace(/[^\p{L}\s.'’-]/gu, "");
}

/** Title Case: "david morretti" -> "David Morretti"; preserves internal apostrophes/hyphens. */
export function titleCase(value: string): string {
  return (value ?? "").replace(/[\p{L}\p{N}]+(?:[.'’-][\p{L}\p{N}]+)*/gu, (word) =>
    word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
  );
}

/** Strict letters-only + Title Case name field. */
export function nameCase(value: string): string {
  return titleCase(lettersOnly(value));
}

/** Uppercase alphanumeric + postal-safe symbols. */
export function uppercaseClean(value: string): string {
  return (value ?? "").toUpperCase();
}

/** Strictly digits only. */
export function digitsOnly(value: string): string {
  return (value ?? "").replace(/\D+/g, "");
}

/** Sentence/word capitalization: capitalize first letter + letters after separators, keep rest. */
export function capitalize(value: string): string {
  return titleCase(value);
}

/** Normalize a list of free-text fields in a payload. */
export function normalizeCapitalized<T extends Record<string, unknown>>(input: T, keys: Array<keyof T>): T {
  const out = { ...input };
  for (const key of keys) {
    const current = out[key];
    if (typeof current === "string") out[key] = (titleCase(current.trim()) as T[keyof T]);
  }
  return out;
}
