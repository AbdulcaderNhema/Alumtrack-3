/** Shared strict capitalization & input validation helpers. */

/** Strip numeric digits + invalid symbols; keep letters, spaces, hyphens, apostrophes, periods. */
export function lettersOnly(value: string): string {
  return (value ?? "").replace(/[^\p{L}\s.'-]/gu, "");
}

/**
 * Smart capitalization that preserves intentional uppercase words/acronyms.
 *
 * Words typed with any uppercase letter (MSU, CIO, CEO, IT, Emirates, ...)
 * are kept exactly as typed. Words typed entirely in lowercase only receive
 * a capital first letter (per hyphen/apostrophe segment).
 */
export function titleCase(value: string): string {
  return (value ?? "").replace(/[\p{L}\p{N}]+(?:[.'-][\p{L}\p{N}]+)*/gu, (word) => {
    if (/\p{Lu}/u.test(word)) return word;
    return word.charAt(0).toUpperCase() + word.slice(1);
  });
}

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


/** Format a phone number for display with an international +dialCode prefix. */
export function formatPhoneDisplay(value: string | null | undefined, fallbackDial = "+63"): string {
  if (typeof value !== "string") return "";
  const raw = value.trim();
  if (!raw) return "";
  // Already international: +CC localdigits
  const intl = /^(\+\d+)\s*(.*)$/.exec(raw);
  if (intl) {
    const dial = intl[1] ?? "";
    const local = (intl[2] ?? "").replace(/\D/g, "");
    return local ? `${dial} ${local}` : dial;
  }
  const local = raw.replace(/\D/g, "");
  if (!local) return raw; // preserve non-numeric legacy (not expected)
  return `${fallbackDial} ${local}`;
}

/** Split an incoming phone into dialCode + local digits (leaves local digits untouched). */
export function parsePhoneNumber(value: string | null | undefined): { dialCode?: string; local: string } {
  if (typeof value !== "string") return { local: "" };
  const raw = value.trim();
  if (!raw) return { local: "" };
  const intl = /^(\+\d+)\s*(.*)$/.exec(raw);
  if (intl) return { dialCode: intl[1], local: (intl[2] ?? "").replace(/\D/g, "") };
  return { local: raw.replace(/\D/g, "") };
}

/** Combine a dialCode + local digits into a stored international phone. */
export function formatPhoneNumber(dialCode: string, localDigits: string | null | undefined): string {
  if (typeof localDigits !== "string") return "";
  const local = localDigits.replace(/\D/g, "");
  return local ? `${dialCode} ${local}` : "";
}
