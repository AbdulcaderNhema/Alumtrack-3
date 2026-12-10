import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";

import { digitsOnly } from "@/lib/input-format";

export type DialCountry = { name: string; code: string; dial: string; flag?: string };

const FALLBACK_COUNTRIES: DialCountry[] = [
  { name: "Philippines", code: "PH", dial: "+63", flag: "🇵🇭" },
  { name: "United Arab Emirates", code: "AE", dial: "+971", flag: "🇦🇪" },
  { name: "Saudi Arabia", code: "SA", dial: "+966", flag: "🇸🇦" },
  { name: "Qatar", code: "QA", dial: "+974", flag: "🇶🇦" },
  { name: "Kuwait", code: "KW", dial: "+965", flag: "🇰🇼" },
  { name: "Singapore", code: "SG", dial: "+65", flag: "🇸🇬" },
  { name: "Malaysia", code: "MY", dial: "+60", flag: "🇲🇾" },
  { name: "United States", code: "US", dial: "+1", flag: "🇺🇸" },
  { name: "Canada", code: "CA", dial: "+1", flag: "🇨🇦" },
  { name: "United Kingdom", code: "GB", dial: "+44", flag: "🇬🇧" },
  { name: "Australia", code: "AU", dial: "+61", flag: "🇦🇺" },
  { name: "Japan", code: "JP", dial: "+81", flag: "🇯🇵" },
  { name: "South Korea", code: "KR", dial: "+82", flag: "🇰🇷" },
];

let cachedCountries: DialCountry[] | null = null;

async function loadCountries(): Promise<DialCountry[]> {
  if (cachedCountries) return cachedCountries;
  try {
    const mod = await import("country-state-city");
    const getAllCountries = (mod as { Country?: { getAllCountries?: () => Array<Record<string, unknown>> } }).Country?.getAllCountries;
    const raw = typeof getAllCountries === "function" ? getAllCountries() : [];
    const list: DialCountry[] = raw
      .map((c) => {
        const name = typeof c["name"] === "string" ? c["name"] : "";
        const code = typeof c["isoCode"] === "string" ? c["isoCode"] : (typeof c["code"] === "string" ? c["code"] : "");
        let phone = typeof c["phonecode"] === "string" ? c["phonecode"] : (typeof c["dialCode"] === "string" ? c["dialCode"] : "");
        if (!phone) return null;
        const dial = phone.startsWith("+") ? phone : `+${phone}`;
        const flag = typeof c["flag"] === "string" ? c["flag"] : undefined;
        return { name, code, dial, flag } as DialCountry;
      })
      .filter((c): c is DialCountry => c !== null && c.name !== "" && c.dial !== "+");
    // Merge fallbacks; real dataset wins, keep fallbacks first.
    const seen = new Set(list.map((c) => c.name.toLowerCase()));
    const merged = [...FALLBACK_COUNTRIES.filter((f) => !seen.has(f.name.toLowerCase())), ...list];
    cachedCountries = merged.sort((a, b) => a.name.localeCompare(b.name));
    return cachedCountries;
  } catch {
    cachedCountries = [...FALLBACK_COUNTRIES];
    return cachedCountries;
  }
}

/** Normalize a country name for matching. */
function norm(value: string): string {
  return value.trim().toLowerCase();
}

const ALIASES: Record<string, string> = {
  pilipinas: "philippines",
  "republic of the philippines": "philippines",
  philippines: "philippines",
  uae: "united arab emirates",
  "dubai": "united arab emirates",
  "abu dhabi": "united arab emirates",
  ksa: "saudi arabia",
  usa: "united states",
  us: "united states",
  uk: "united kingdom",
  korea: "south korea",
};

export function dialCodeForCountry(name: string, countries: DialCountry[] = cachedCountries ?? FALLBACK_COUNTRIES): string | null {
  const key = norm(name);
  if (!key) return null;
  const target = ALIASES[key] ?? key;
  const match = countries.find((c) => norm(c.name) === target) ?? countries.find((c) => norm(c.name).includes(target));
  return match?.dial ?? null;
}

export function CountryPhoneInput({
  label,
  value,
  onChange,
  dialCode,
  onDialCodeChange,
  required,
  placeholder,
}: {
  label: string;
  value: string; // digits only
  onChange: (value: string) => void;
  dialCode: string;
  onDialCodeChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
}) {
  const [countries, setCountries] = useState<DialCountry[]>(FALLBACK_COUNTRIES);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => { void loadCountries().then(setCountries); }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && ref.current?.contains(event.target)) return;
      setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return countries;
    return countries.filter((c) => c.name.toLowerCase().includes(term) || c.dial.includes(term) || c.code.toLowerCase().includes(term));
  }, [countries, query]);

  const selected = countries.find((c) => c.dial === dialCode) ?? FALLBACK_COUNTRIES.find((c) => c.dial === dialCode);

  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      <div className="mt-1 flex gap-2">
        <div className="relative shrink-0" ref={ref}>
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-2.5 text-xs font-semibold text-foreground outline-none hover:border-brand focus:border-brand"
          >
            {selected?.flag ? <span>{selected.flag}</span> : null}
            <span className="truncate max-w-[120px]">{selected ? `${selected.name} (${selected.dial})` : dialCode}</span>
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
          </button>
          {open && (
            <div className="absolute left-0 z-50 mt-1 w-72 rounded-lg border border-border bg-card shadow-lg">
              <div className="flex items-center gap-2 border-b border-border px-3 py-2">
                <Search className="size-4 shrink-0 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search country or +code..."
                  className="w-full bg-transparent text-xs outline-none"
                />
              </div>
              <div className="max-h-56 overflow-y-auto py-1">
                {filtered.map((c) => (
                  <button
                    key={`${c.code}-${c.dial}-${c.name}`}
                    type="button"
                    role="option"
                    aria-selected={c.dial === dialCode}
                    onClick={() => { onDialCodeChange(c.dial); setOpen(false); setQuery(""); }}
                    className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-muted ${c.dial === dialCode ? "font-semibold text-brand" : "text-foreground"}`}
                  >
                    {c.flag ? <span>{c.flag}</span> : <span className="inline-block w-4" />}
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    <span className="shrink-0 font-semibold">{c.dial}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={value}
          onChange={(event) => onChange(digitsOnly(event.target.value))}
          onPaste={(event) => {
            event.preventDefault();
            event.stopPropagation();
            const pasted = event.clipboardData.getData("text").replace(/\D/g, "");
            // Strictly numeric paste; replace current selection with digits-only.
            const target = event.currentTarget;
            const start = target.selectionStart ?? target.value.length;
            const end = target.selectionEnd ?? target.value.length;
            const next = (target.value.slice(0, start) + pasted + target.value.slice(end)).replace(/\D/g, "");
            onChange(next);
          }}
          placeholder={placeholder ?? "9123456789"}
          required={required}
          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-brand"
        />
      </div>
    </label>
  );
}
