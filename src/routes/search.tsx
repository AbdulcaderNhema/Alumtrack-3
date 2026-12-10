import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  LayoutGrid,
  List,
  Briefcase,
  MapPin,
  X,
  ShieldCheck,
  Lock,
  Database,
  Phone,
  Mail,
  Globe,
} from "lucide-react";
import { MultiFilterSelect } from "@/components/multi-filter-select";
import { MultiCollegeCourseSelect } from "@/components/multi-college-course-select";
import { matchesAny, matchesAnyCollege, matchesAnyCourse } from "@/lib/multi-filter";
import { getPublicAlumni } from "@/lib/search.functions";
import { initials } from "@/lib/profile-format";
import { formatPhoneDisplay } from "@/lib/input-format";
import type { PublicAlumnus } from "@/lib/search.types";
import { AvatarImage, ProfileAvatar } from "@/components/profile-avatar";
import { AlumniProfileModal } from "@/components/alumni-profile-modal";

export const Route = createFileRoute("/search")({
  head: () => ({
    meta: [
      { title: "Search Alumni - AlumTrack MSU Main Campus" },
      {
        name: "description",
        content:
          "Search MSU Main Campus graduates by name, course, college, region, and batch year, and view their current job, company, and location.",
      },
      { property: "og:title", content: "Search Alumni - AlumTrack" },
      {
        property: "og:description",
        content: "Find MSU Main Campus alumni by name, course, college, region, and batch year.",
      },
    ],
  }),
  loader: async () => getPublicAlumni(),
  component: SearchPage,
});

type Filters = {
  course: string[];
  college: string[];
  batch: string[];
};

const empty: Filters = { course: [], college: [], batch: [] };
const SEARCH_PAGE_SIZE = 25;

function SearchPage() {
  const data = Route.useLoaderData();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(empty);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [selected, setSelected] = useState<PublicAlumnus | null>(null);
  const [page, setPage] = useState(1);
  const searchListRef = useRef<HTMLDivElement>(null);

  const alumni = useMemo(() => (data.ok ? data.alumni : []), [data]);
  const signedIn = data.ok && data.signedIn;

  // Identical to the Map's batch list: derived from live records, excludes the
  // "-" placeholder, sorted newest-first with localeCompare.
  const batchOptions = useMemo(
    () =>
      [...new Set(alumni.map((a) => a.batch))]
        .filter((b) => b !== "-")
        .sort((a, b) => b.localeCompare(a)),
    [alumni],
  );

  const set = (key: keyof Filters, value: string[]) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  };

  const results = useMemo(() => {
    // Text search matches the alumni NAME only: every typed word must appear
    // in first/middle/last name (case-insensitive), so "Naimah" shows only
    // Naimah Tomawis Abdulcader and "abdul" shows only the Abdul/Abdulcader
    // names - never alumni whose name does not match the query.
    const q = query.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    return alumni.filter((a) => {
      if (tokens.length > 0) {
        const nameParts = [a.firstName ?? "", a.middleName ?? "", a.lastName ?? ""].map((part) =>
          part.toLowerCase(),
        );
        const nameWords = a.name.toLowerCase().split(/\s+/).filter(Boolean);
        const nameText = `${nameParts.join(" ")} ${nameWords.join(" ")}`.trim();
        const matches = tokens.every((token) => {
          if (nameParts.some((part) => part.includes(token))) return true;
          if (nameText.includes(token)) return true;
          return nameWords.some((word) => word.includes(token));
        });
        if (!matches) return false;
      }
      if (!matchesAnyCourse(a.course, filters.course)) return false;
      if (!matchesAnyCollege(a.college, filters.college)) return false;
      if (!matchesAny(a.batch, filters.batch)) return false;
      return true;
    });
  }, [alumni, query, filters]);

  const pageCount = Math.max(1, Math.ceil(results.length / SEARCH_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pagedResults = results.slice(
    (currentPage - 1) * SEARCH_PAGE_SIZE,
    currentPage * SEARCH_PAGE_SIZE,
  );
  const pageStart = results.length === 0 ? 0 : (currentPage - 1) * SEARCH_PAGE_SIZE + 1;
  const pageEnd = Math.min(currentPage * SEARCH_PAGE_SIZE, results.length);

  useEffect(() => {
    setPage(1);
  }, [query, filters.college, filters.course, filters.batch]);

  const changePage = (nextPage: number) => {
    const boundedPage = Math.min(pageCount, Math.max(1, nextPage));
    setPage(boundedPage);
    searchListRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const activeCount = Object.values(filters).reduce((count, values) => count + values.length, 0);

  return (
    <div className="mx-auto w-full max-w-[1720px] px-3 py-10 sm:px-5 lg:px-6 xl:px-8">
      <div className="border-l-4 border-brand pl-4">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Search Alumni</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Browse the public directory of Mindanao State University - Main Campus graduates.
        </p>
      </div>

      <div className="mt-5 flex items-start gap-3 rounded-lg border-l-4 border-highlight bg-card p-4">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand" />
        <p className="text-xs leading-relaxed text-muted-foreground">
          <span className="font-semibold text-foreground">Privacy-protected results.</span> Public
          cards show only name, degree, batch year, employment status, company, and general region.
          Exact addresses, mobile numbers, and Akan email addresses stay private to verified alumni
          and OARCC administrators.
        </p>
      </div>

      <div className="mt-3 flex items-center gap-2 text-[11px] font-semibold text-muted-foreground">
        <Database className="size-3.5 text-brand" />
        {data.ok ? (
          <>
            Live records from the OARCC alumni database · {alumni.length} verified{" "}
            {alumni.length === 1 ? "alumnus" : "alumni"}
          </>
        ) : (
          <span className="text-red-600">{data.message}</span>
        )}
      </div>

      <div className="mt-6 flex items-center gap-2 rounded-sm border border-border bg-card px-3 py-2 focus-within:border-brand">
        <Search className="size-4 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
          placeholder="Search by name..."
          className="w-full bg-transparent py-1.5 text-sm outline-none placeholder:text-muted-foreground"
        />
        {query && (
          <button
            onClick={() => {
              setQuery("");
              setPage(1);
            }}
            aria-label="Clear search"
          >
            <X className="size-4 text-muted-foreground hover:text-brand" />
          </button>
        )}
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[260px_1fr]">
        <aside className="space-y-6">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-foreground">
              Filters
            </p>
            {activeCount > 0 && (
              <button
                onClick={() => {
                  setFilters(empty);
                  setPage(1);
                }}
                className="text-xs font-medium text-brand hover:underline"
              >
                Clear all ({activeCount})
              </button>
            )}
          </div>
          <div className="flex w-full flex-col gap-3">
            <MultiCollegeCourseSelect
              stacked
              colleges={filters.college}
              courses={filters.course}
              onCollegesChange={(v) => set("college", v)}
              onCoursesChange={(v) => set("course", v)}
            />
            <MultiFilterSelect
              placeholder="All batch years"
              options={batchOptions}
              value={filters.batch}
              onChange={(v) => set("batch", v)}
              allLabel="All batch years"
            />
          </div>
        </aside>

        <section>
          <div className="flex items-center justify-between border-b border-border pb-3">
            <p className="text-sm text-muted-foreground">
              Showing <span className="font-semibold text-foreground">{results.length}</span> of{" "}
              {alumni.length} verified alumni
            </p>
            <div className="flex items-center gap-1">
              <ViewButton
                active={view === "grid"}
                onClick={() => setView("grid")}
                label="Grid view"
              >
                <LayoutGrid className="size-4" />
              </ViewButton>
              <ViewButton
                active={view === "list"}
                onClick={() => setView("list")}
                label="List view"
              >
                <List className="size-4" />
              </ViewButton>
            </div>
          </div>

          {results.length === 0 ? (
            <p className="py-16 text-center text-sm text-muted-foreground">
              {alumni.length === 0
                ? data.ok
                  ? "No verified alumni are available yet. Records appear here once the OARCC verifies them."
                  : "The alumni directory is temporarily unavailable."
                : "No alumni match your search. Try adjusting the filters."}
            </p>
          ) : (
            <>
              {/* Mobile: bounded inner scroll + 25-per-page pagination. */}
              <div className="mt-6 rounded-2xl border border-[#7A1C1C]/12 bg-white/60 p-2.5 md:hidden">
                <div ref={searchListRef} className="max-h-[65vh] space-y-3 overflow-y-auto overscroll-contain pr-1.5 custom-scrollbar">
                  {pagedResults.map((a) => (
                    <AlumniCard
                      key={`mobile-${a.id}`}
                      alumnus={a}
                      signedIn={signedIn}
                      onOpen={() => setSelected(a)}
                    />
                  ))}
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#7A1C1C]/12 pt-2.5">
                  <p className="text-[11px] text-muted-foreground">
                    Showing {pageStart}–{pageEnd} of {results.length.toLocaleString()}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => changePage(currentPage - 1)} disabled={currentPage <= 1} className="rounded-xl border border-border px-2.5 py-1 text-[11px] font-semibold hover:bg-muted disabled:opacity-50">
                      Prev
                    </button>
                    <button type="button" onClick={() => changePage(currentPage + 1)} disabled={currentPage >= pageCount} className="rounded-xl border border-border px-2.5 py-1 text-[11px] font-semibold hover:bg-muted disabled:opacity-50">
                      Next
                    </button>
                  </div>
                </div>
              </div>

              {/* Desktop keeps existing grid/list presentation with 25-per-page. */}
              <div
                className={
                  view === "grid"
                    ? "mt-6 hidden max-h-[650px] gap-4 overflow-y-auto pr-2 scroll-smooth md:grid md:grid-cols-2 xl:grid-cols-3"
                    : "mt-6 hidden max-h-[650px] space-y-3 overflow-y-auto pr-2 scroll-smooth md:block"
                }
              >
                {pagedResults.map((a) => (
                  <AlumniCard
                    key={`desktop-${a.id}`}
                    alumnus={a}
                    signedIn={signedIn}
                    onOpen={() => setSelected(a)}
                  />
                ))}
              </div>
              <div className="mt-3 hidden items-center justify-between gap-2 md:flex">
                <p className="text-xs text-muted-foreground">
                  Showing {pageStart}–{pageEnd} of {results.length.toLocaleString()}
                </p>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => changePage(currentPage - 1)} disabled={currentPage <= 1} className="rounded-xl border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50">
                    Prev
                  </button>
                  <span className="text-xs text-muted-foreground">Page {currentPage} of {pageCount}</span>
                  <button type="button" onClick={() => changePage(currentPage + 1)} disabled={currentPage >= pageCount} className="rounded-xl border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50">
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {selected && (
        <AlumniProfileModal
          alumnus={selected}
          signedIn={signedIn}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function ViewButton({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`inline-flex size-8 items-center justify-center rounded-sm border transition-colors ${
        active
          ? "border-brand bg-brand text-brand-foreground"
          : "border-border text-muted-foreground hover:text-brand"
      }`}
    >
      {children}
    </button>
  );
}

/**
 * Unified card: same header → details → footer structure in grid and list
 * views (like the fully-shared Naimah Tomawis card), with rows hidden
 * dynamically by the server-side privacy gates. Employment and location rows
 * always render (with a private placeholder when hidden) so cards line up;
 * contact rows render only when the owner allows them.
 */
function AlumniCard({
  alumnus,
  signedIn,
  onOpen,
}: {
  alumnus: PublicAlumnus;
  signedIn: boolean;
  onOpen: () => void;
}) {
  const statusColor =
    alumnus.status === "Employed"
      ? "bg-success/12 text-success"
      : alumnus.status === "Unemployed"
        ? "bg-highlight/25 text-highlight-foreground"
        : "bg-muted text-muted-foreground";

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      className="group cursor-pointer rounded-sm border border-border bg-card p-4 transition-colors hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
    >
      <div className="flex items-center gap-3">
        <AvatarImage
          userId={alumnus.userId}
          name={alumnus.name}
          initials={initials(alumnus.name)}
          avatarUrl={alumnus.avatarUrl}
          sizeClassName="size-14"
          textClassName="text-lg"
        />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold leading-snug text-foreground group-hover:text-brand">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onOpen();
              }}
              className="text-left hover:underline"
            >
              {alumnus.name}
            </button>
          </h2>
          <p className="text-xs text-muted-foreground">{alumnus.course}</p>
          <p className="mt-0.5 text-xs font-medium text-brand">Batch {alumnus.batch}</p>
        </div>
        <span
          className={`shrink-0 rounded-sm px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${statusColor}`}
        >
          {alumnus.status}
        </span>
      </div>

      <div className="mt-4 border-t border-border pt-3">
        <Details alumnus={alumnus} />
      </div>

      {!signedIn && (
        <p className="mt-3 flex items-center gap-1.5 border-t border-border pt-3 text-[10px] text-muted-foreground">
          <Lock className="size-3" /> Shared contact details - sign in as alumni to view more
        </p>
      )}
    </article>
  );
}

function Details({ alumnus }: { alumnus: PublicAlumnus }) {
  const locationText = alumnus.location ?? alumnus.region;
  return (
    <dl className="space-y-1.5 text-xs">
      <div className="flex gap-2">
        <Briefcase className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
        <dd className="text-foreground">
          {alumnus.job !== null ? (
            <>
              {alumnus.job} · <span className="text-muted-foreground">{alumnus.company}</span>
            </>
          ) : (
            <span className="text-muted-foreground">Employment details private</span>
          )}
        </dd>
      </div>
      <div className="flex gap-2">
        <MapPin className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
        <dd className="text-muted-foreground">{locationText ?? "Location is private"}</dd>
      </div>
      {alumnus.mobile && (
        <div className="flex gap-2">
          <Phone className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <dd className="text-foreground">{formatPhoneDisplay(alumnus.mobile)}</dd>
        </div>
      )}
      {alumnus.emails.map((email) => (
        <div key={email} className="flex gap-2">
          <Mail className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <dd className="break-all text-foreground">{email}</dd>
        </div>
      ))}
      {alumnus.facebook && (
        <div className="flex gap-2">
          <Globe className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <dd className="break-all text-foreground">{alumnus.facebook}</dd>
        </div>
      )}
    </dl>
  );
}
