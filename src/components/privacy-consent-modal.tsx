import { ShieldCheck, X } from "lucide-react";

/** Blocking OARCC Data Privacy & Information Consent Modal (Republic Act No. 10173). */
export function PrivacyConsentModal({
  onAccept,
  onDecline,
}: {
  onAccept: () => void;
  onDecline: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-foreground/60 p-4 backdrop-blur-sm">
      <div className="my-auto w-full max-w-2xl rounded-xl border-t-4 border-brand bg-card p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-brand" />
            <h3 className="text-base font-bold text-foreground">OARCC Data Privacy &amp; Information Consent</h3>
          </div>
          <button onClick={onDecline} aria-label="Decline" className="text-muted-foreground hover:text-foreground">
            <X className="size-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Mindanao State University - Main Campus, Office of Alumni Relations and Career Center
            (<span className="font-semibold text-foreground">OARCC</span>), collects and processes your personal,
            educational, and employment information in compliance with
            <span className="font-semibold text-foreground"> Republic Act No. 10173 - Data Privacy Act of 2012</span>{" "}
            and MSU-Main Campus OARCC data collection policies.
          </p>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">What we collect</p>
          <ul className="list-disc space-y-1 pl-5 text-xs">
            <li>Personal details (name, contact, address, gender, birth date, ethnicity, religion, photo)</li>
            <li>Educational background (degree, course, college, school, graduation, achievements)</li>
            <li>Employment history (position, company/agency, workplace, dates, sector, location)</li>
            <li>Organization / group affiliations and alumni contact details</li>
          </ul>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">How your information is used</p>
          <ul className="list-disc space-y-1 pl-5 text-xs">
            <li>Official alumni tracer records and verification by OARCC</li>
            <li>Campus graduate statistics, reporting, and research</li>
            <li>Alumni directory, events, career services, and job/opportunity referrals</li>
            <li>GIS alumni map and employment placement tracking (subject to your privacy settings)</li>
            <li>Communications and announcements from OARCC / MSU-Main Campus</li>
          </ul>
          <p className="text-xs">
            Your information will only be shared with authorized OARCC staff and, where you allow it,
            with fellow alumni or public directory listings. You may review and update your profile
            and privacy settings at any time. For concerns, contact OARCC / MSU-Main Campus Data
            Protection Office.
          </p>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onDecline}
            className="inline-flex items-center justify-center rounded-md border border-border px-5 py-2.5 text-sm font-semibold text-foreground hover:border-brand"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={onAccept}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground hover:bg-brand-dark"
          >
            <ShieldCheck className="size-4" /> Yes, I Accept &amp; Consent
          </button>
        </div>
      </div>
    </div>
  );
}
