import { useEffect } from "react";

/** Informational RA 10173 notice; intentionally has no consent or decline actions. */
export function DataPrivacyNoticeModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-[#2B1E1A]/45 p-4 backdrop-blur-sm"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="oarcc-data-privacy-title"
        className="relative my-auto max-h-[calc(100vh-2rem)] w-full max-w-2xl overflow-y-auto rounded-3xl border border-white/60 bg-white/85 p-6 shadow-2xl ring-1 ring-black/10 backdrop-blur-xl sm:p-8"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 inline-flex size-9 items-center justify-center rounded-full text-2xl leading-none text-slate-500 transition-colors hover:bg-black/5 hover:text-[#7A1C1C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#80001B]/30"
        >
          ×
        </button>

        <div className="pr-8">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">MSU-Main Campus · OARCC</p>
          <h2 id="oarcc-data-privacy-title" className="mt-2 text-xl font-bold text-[#2B2827] sm:text-2xl">
            OARCC Data Privacy &amp; Information Notice
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Mindanao State University - Main Campus, through the Office of Alumni Relations and Career Center
            (OARCC), processes alumni information to provide alumni services and maintain accurate records. This
            notice explains our practices under <strong>Republic Act No. 10173, the Data Privacy Act of 2012</strong>.
          </p>
        </div>

        <div className="mt-6 space-y-5 text-sm leading-relaxed text-slate-700">
          <section>
            <h3 className="text-base font-bold text-[#5A0012]">What We Collect</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Name, contact details, email address, mobile number, address, and account credentials.</li>
              <li>
                Alumni information such as batch, college, course or degree, graduation details, employment history,
                position, employer, work location, and organization or group affiliations.
              </li>
              <li>
                Profile content and updates you choose to provide, verification information, activity records, and
                information needed to respond to your requests.
              </li>
              <li>
                Limited technical information needed to secure, operate, and improve AlumTrack and OARCC services.
              </li>
            </ul>
          </section>

          <section>
            <h3 className="text-base font-bold text-[#5A0012]">How Your Information Is Used</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Maintain, verify, update, and protect your alumni profile and OARCC records.</li>
              <li>
                Contact you about alumni services, profile reminders, verification, events, employment opportunities,
                and other OARCC communications.
              </li>
              <li>
                Support alumni tracing, reporting, statistics, employment and organization tracking, and institutional
                planning, with appropriate safeguards.
              </li>
              <li>
                Share information only with authorized MSU-Main Campus / OARCC personnel and service providers when
                necessary for these purposes, or when required by law.
              </li>
              <li>
                Keep information only as needed for its purposes, secure it against unauthorized access or disclosure,
                and honor your rights under RA 10173, including access, correction, object, erasure or blocking,
                portability, and complaints to the National Privacy Commission, subject to legal limits.
              </li>
            </ul>
          </section>

          <section>
            <h3 className="text-base font-bold text-[#5A0012]">Your Choice</h3>
            <p>
              Providing information needed for OARCC alumni services is voluntary where the law permits, but incomplete
              information may limit services. You may request clarification or exercise applicable privacy rights by
              contacting OARCC. This notice does not require a separate acceptance to read this page.
            </p>
          </section>
        </div>
      </section>
    </div>
  );
}
