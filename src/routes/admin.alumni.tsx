import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  BadgeCheck,
  Upload,
  FileSpreadsheet,
  Loader2,
  CheckCircle2,
  GraduationCap,
  Briefcase,
  Users,
  MapPin,
  Download,
  Phone,
  UserRound,
} from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { AdminRenderBoundary } from "@/components/render-error-boundary";
import { AlumniProfileDetailsErrorBoundary } from "@/components/alumni-profile-error-boundary";
import {
  CollegeCourseSelect,
  CollegeOnlySelect,
  SearchableFilterSelect,
} from "@/components/college-course-select";
import { MultiFilterSelect } from "@/components/multi-filter-select";
import { RoundedSelect } from "@/components/rounded-select";
import { MultiCollegeCourseSelect } from "@/components/multi-college-course-select";
import { OrganizationTypeSelect } from "@/components/organization-type-select";
import { CountryPhoneInput, dialCodeForCountry } from "@/components/country-phone-input";
import { matchesAny, matchesAnyCollege, matchesAnyCourse } from "@/lib/multi-filter";
import { ReligionCombobox } from "@/components/religion-select";
import { AvatarImage, ProfileAvatar } from "@/components/profile-avatar";
import { AddressFields } from "@/components/address-fields";
import { Modal, LabeledInput, PrimaryButton } from "@/components/modal";
import { useAdminRole } from "@/hooks/use-session";
import { BATCHES, initials } from "@/data/alumni";
import { sameCollege, sameCourse } from "@/lib/msu-colleges";
import { isReligiousOrganizationName, type OrganizationType } from "@/lib/organization-type";
import { CSV_IMPORT_LIMITS, splitCsvIntoChunks, type CsvChunk } from "@/lib/csv-chunk";
import { toast } from "sonner";

import {
  createAlumni,
  deleteAlumni,
  getAdminAlumni,
  getImportHistory,
  importAlumni,
  logAlumniExport,
  updateAlumni,
  verifyAlumni,
} from "@/lib/admin.functions";
import type {
  AdminAlumnus as Alumnus,
  AdminEmploymentRecord,
  AdminImportHistoryItem,
  AdminImportResult,
  AdminOrganizationRecord,
} from "@/lib/admin.types";
import { calculateAge, toIsoDate } from "@/lib/profile-format";
import { formatPhoneDisplay, nameCase, titleCase, uppercaseClean } from "@/lib/input-format";
import { formatDuration, yearsAssumed } from "@/lib/employment-duration";
import { isValidMsuStudentId, MSU_STUDENT_ID_FORMAT_MESSAGE, normalizeStudentId } from "@/lib/student-id";
import { sendYearlyProfileUpdateRemindersData } from "@/lib/yearly-profile-reminder.functions";
import {
  primaryEducationRecord,
  priorityBatchYear,
  type AddressInput,
} from "@/lib/registration.types";

export const Route = createFileRoute("/admin/alumni")({
  head: () => ({
    meta: [
      { title: "Alumni Directory - AlumTrack Admin" },
      {
        name: "description",
        content:
          "Add, edit, search, and delete alumni records and verify submitted professional information.",
      },
      { property: "og:title", content: "Alumni Directory - AlumTrack Admin" },
      {
        property: "og:description",
        content: "Full control over alumni records and verification of professional info.",
      },
    ],
  }),
  loader: async () => getAdminAlumni(),
  component: AdminAlumni,
});

function safeString(value: unknown, fallback = ""): string {
  if (value === null || value === undefined) return fallback;
  try {
    return String(value);
  } catch {
    return fallback;
  }
}

function safeObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function safeField(item: Record<string, unknown>, key: string): unknown {
  try {
    return item[key];
  } catch {
    return undefined;
  }
}

function safeArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function safeNumber(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "string" && value.trim() === "") return fallback;
  try {
    const parsed = typeof value === "number" ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function safeIsoDate(value: unknown): string {
  try {
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
    }
    const normalized = toIsoDate(safeString(value).trim());
    if (!normalized) return "";
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
    if (!match) return "";
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const probe = new Date(Date.UTC(year, month - 1, day));
    return probe.getUTCFullYear() === year &&
      probe.getUTCMonth() + 1 === month &&
      probe.getUTCDate() === day
      ? normalized
      : "";
  } catch {
    return "";
  }
}

function safeFormatDate(value: unknown): string {
  if (value === null || value === undefined || safeString(value).trim() === "") return "-";
  try {
    if (value instanceof Date)
      return Number.isNaN(value.getTime()) ? "-" : formatDateSafeInput(value);
    const raw = safeString(value).trim();
    if (!raw || raw === "Invalid Date") return "-";
    const normalized = safeIsoDate(raw);
    if (normalized) return formatDateSafeInput(normalized);
    // `toIsoDate` recognizes DD-MM-YYYY / US dates; `safeIsoDate` validates
    // already-normalized ISO dates. Accept any other native date only after
    // verifying its timestamp, never letting `RangeError` reach rendering.
    const converted = toIsoDate(raw);
    if (converted) return safeIsoDate(converted) ? formatDateSafeInput(converted) : "-";
    const parsed = typeof value === "number" ? new Date(value) : new Date(raw);
    return Number.isNaN(parsed.getTime()) ? "-" : formatDateSafeInput(parsed);
  } catch {
    return "-";
  }
}

function formatDateSafeInput(value: Date | string): string {
  try {
    let date: Date;
    if (value instanceof Date) {
      date = value;
    } else {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
      if (!match) return "-";
      date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    }
    if (Number.isNaN(date.getTime())) return "-";
    const day = String(date.getUTCDate()).padStart(2, "0");
    const month = String(date.getUTCMonth() + 1).padStart(2, "0");
    const year = String(date.getUTCFullYear());
    return `${day}-${month}-${year}`;
  } catch {
    return "-";
  }
}

function idNumber(a: Alumnus): string {
  try {
    const source = safeObject(a);
    const explicitId = safeString(
      safeField(source, "idNo") ??
        safeField(source, "id_no") ??
        safeField(source, "idNumber") ??
        "",
    ).trim();
    if (explicitId) return explicitId;
    const batch = safeString(a?.batch ?? "").trim() || "-";
    const numericId = safeNumber(a?.id, 0);
    return `${batch}-${30000 + numericId * 137}`;
  } catch {
    return "-";
  }
}

function verificationMethodLabel(record: Partial<Alumnus>): string {
  if (record.verified === true) {
    return record.verificationMethod === "auto_id_name_match"
      ? "Auto-Verified (ID & Name Match)"
      : "Admin Verified";
  }
  return "Pending Review";
}

function VerificationMethodBadge({ record }: { record: Partial<Alumnus> }) {
  const pendingReview = record.verified !== true;
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1">
      <span
        className={`inline-flex rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
          record.verified ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"
        }`}
      >
        {pendingReview ? "Pending Review" : verificationMethodLabel(record)}
      </span>
      {record.nameMismatchFlag && (
        <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-red-700">
          Name Mismatch Flag
        </span>
      )}
    </span>
  );
}

const ALUMNI_PAGE_SIZE = 25;

function RecordSourceBadge({ value }: { value: string | null | undefined }) {
  const imported = value === "imported";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
        imported
          ? "border-amber-400 bg-amber-50 text-amber-700"
          : "border-emerald-300 bg-emerald-50 text-emerald-700"
      }`}
    >
      {imported ? "Imported" : "Alumni Registered"}
    </span>
  );
}

function safeSupportingProofs(value: unknown): Array<{
  url: string;
  name: string;
  type: "image/jpeg" | "image/png" | "application/pdf";
  size: number;
}> {
  return safeArray(value)
    .map((entry) => {
      const item = safeObject(entry);
      const rawType = safeString(item["type"]).trim();
      return {
        url: safeString(item["url"]).trim(),
        name: safeString(item["name"]).trim(),
        type: (rawType === "image/jpeg" || rawType === "image/png" || rawType === "application/pdf"
          ? rawType
          : "application/pdf") as "image/jpeg" | "image/png" | "application/pdf",
        size: safeNumber(item["size"], 0),
      };
    })
    .filter((proof) => proof.url !== "")
    .slice(0, 4);
}

function sanitizeAlumniRecordInner(raw: unknown): Alumnus {
  const source =
    raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const pick = (...keys: string[]): unknown => {
    for (const key of keys) {
      let value: unknown;
      try {
        value = source[key];
      } catch {
        continue;
      }
      if (value !== null && value !== undefined) return value;
    }
    return undefined;
  };
  const pickValue = (...values: unknown[]): unknown => {
    for (const value of values) if (value !== null && value !== undefined) return value;
    return undefined;
  };
  const text = (value: unknown, fallback = ""): string => safeString(value, fallback);
  const numberValue = safeNumber;
  const isoDate = safeIsoDate;
  const arrayValue = safeArray;
  const objectValue = safeObject;
  const addressValue = (value: unknown): AddressInput => {
    let item = objectValue(value);
    if (typeof value === "string" && value.trim()) {
      try {
        item = objectValue(JSON.parse(value));
      } catch {
        item = {};
      }
    }
    const result: AddressInput = {
      building: text(safeField(item, "building")),
      houseNo: text(pickValue(safeField(item, "houseNo"), safeField(item, "house_no"))),
      block: text(safeField(item, "block")),
      street: text(safeField(item, "street")),
      subdivision: text(pickValue(safeField(item, "subdivision"), safeField(item, "barangay"))),
      city: text(safeField(item, "city")),
      province: text(
        pickValue(
          safeField(item, "province"),
          safeField(item, "province_or_state"),
          safeField(item, "state"),
        ),
      ),
      country: text(safeField(item, "country")),
      zipCode: text(
        pickValue(
          safeField(item, "zipCode"),
          safeField(item, "zip_code"),
          safeField(item, "postal_code"),
        ),
      ),
    };
    if (
      safeField(item, "latitude") !== null &&
      safeField(item, "latitude") !== undefined &&
      safeField(item, "latitude") !== ""
    ) {
      const latitude = numberValue(safeField(item, "latitude"), Number.NaN);
      if (Number.isFinite(latitude)) result.latitude = latitude;
    }
    if (
      safeField(item, "longitude") !== null &&
      safeField(item, "longitude") !== undefined &&
      safeField(item, "longitude") !== ""
    ) {
      const longitude = numberValue(safeField(item, "longitude"), Number.NaN);
      if (Number.isFinite(longitude)) result.longitude = longitude;
    }
    return result;
  };

  const education = arrayValue(pick("education", "education_records", "educationHistory")).map(
    (entry, index) => {
      const item = objectValue(entry);
      const numericId = numberValue(safeField(item, "id"), Number.NaN);
      return {
        ...(Number.isFinite(numericId) ? { id: numericId } : {}),
        level: text(safeField(item, "level"), "Baccalaureate Degree") || "Baccalaureate Degree",
        schoolIdNo: text(pickValue(safeField(item, "schoolIdNo"), safeField(item, "school_id_no"))),
        degree: text(safeField(item, "degree")),
        major: text(safeField(item, "major")),
        college: text(safeField(item, "college")),
        school: text(safeField(item, "school")),
        schoolAddress: text(
          pickValue(safeField(item, "schoolAddress"), safeField(item, "school_address")),
        ),
        graduatedOn: isoDate(
          pickValue(
            safeField(item, "graduatedOn"),
            safeField(item, "date_graduated"),
            safeField(item, "graduated_on"),
          ),
        ),
      };
    },
  );

  const employment = arrayValue(pick("employment", "employment_records", "employmentRecords")).map(
    (entry, index) => {
      const item = objectValue(entry);
      const numericId = numberValue(safeField(item, "id"), Number.NaN);
      return {
        ...(Number.isFinite(numericId) ? { id: numericId } : {}),
        position: text(safeField(item, "position")),
        company: text(safeField(item, "company")),
        companyAddress: text(
          pickValue(safeField(item, "companyAddress"), safeField(item, "company_address")),
        ),
        lengthOfEmployment: text(
          pickValue(safeField(item, "lengthOfEmployment"), safeField(item, "length_of_employment")),
        ),
        dateEmployed: isoDate(
          pickValue(
            safeField(item, "dateEmployed"),
            safeField(item, "date_hired"),
            safeField(item, "date_employed"),
          ),
        ),
        dateSeparated: isoDate(
          pickValue(
            safeField(item, "dateSeparated"),
            safeField(item, "date_assumed"),
            safeField(item, "date_separated"),
            safeField(item, "date_separated"),
          ),
        ),
        yearsInOffice: text(
          pickValue(safeField(item, "yearsInOffice"), safeField(item, "years_in_office")),
        ),
        workLocation: text(
          pickValue(safeField(item, "workLocation"), safeField(item, "work_location")),
        ),
        sector: text(safeField(item, "sector")),
        isCurrent:
          safeField(item, "isCurrent") === true ||
          safeField(item, "isCurrent") === 1 ||
          safeField(item, "isCurrent") === "1" ||
          safeField(item, "isCurrent") === "true" ||
          safeField(item, "is_current") === true ||
          safeField(item, "is_current") === 1 ||
          safeField(item, "is_current") === "1" ||
          safeField(item, "is_current") === "true",
      };
    },
  );

  const organizations = arrayValue(
    pick("organizations", "organization_records", "organization"),
  ).map((entry, index) => {
    const item = objectValue(entry);
    const numericId = numberValue(safeField(item, "id"), Number.NaN);
    return {
      ...(Number.isFinite(numericId) ? { id: numericId } : {}),
      name: text(safeField(item, "name")),
      address: text(safeField(item, "address")),
      position: text(safeField(item, "position")),
      contactNo: text(pickValue(safeField(item, "contactNo"), safeField(item, "contact_no"))),
      email: text(safeField(item, "email")),
      memberSince: isoDate(
        pickValue(
          safeField(item, "memberSince"),
          safeField(item, "member_since"),
          safeField(item, "date_assumed"),
          safeField(item, "date_hired"),
        ),
      ),
      organizationType:
        safeField(item, "organizationType") === "Non-secular" ||
        safeField(item, "organization_type") === "Non-secular"
          ? ("Non-secular" as OrganizationType)
          : ("Secular" as OrganizationType),
    };
  });

  const rawEmploymentStatus = text(pick("employmentStatus", "employment_status"), "unknown");
  const employmentStatus =
    rawEmploymentStatus === "employed" ||
    rawEmploymentStatus === "unemployed" ||
    rawEmploymentStatus === "unknown"
      ? rawEmploymentStatus
      : "unknown";
  const rawVerificationStatus = text(pick("verificationStatus", "verification_status"), "pending");
  const verificationStatus =
    rawVerificationStatus === "verified" ||
    rawVerificationStatus === "rejected" ||
    rawVerificationStatus === "pending"
      ? rawVerificationStatus
      : "pending";
  const verifiedFlag = pick("verified");
  const verified =
    verifiedFlag === true ||
    verifiedFlag === 1 ||
    verifiedFlag === "1" ||
    verifiedFlag === "true" ||
    verificationStatus === "verified";
  const avatarUrl = text(pick("avatarUrl", "avatar_url", "avatar")).trim();

  return {
    id: numberValue(pick("id"), 0),
    userId: numberValue(pick("userId", "user_id"), 0),
    idNo: text(pick("idNo", "id_no", "idNumber", "id_number", "msu_id_no")),
    avatarUrl: avatarUrl || null,
    name: text(pick("name", "full_name")),
    firstName: text(pick("firstName", "first_name")),
    middleName: text(pick("middleName", "middle_name")),
    lastName: text(pick("lastName", "last_name")),
    gender: text(pick("gender")),
    birthDate: isoDate(pick("birthDate", "birth_date")),
    age: text(pick("age")),
    ethnicity: text(pick("ethnicity")),
    birthPlace: text(pick("birthPlace", "birth_place")),
    religion: text(pick("religion")),
    email: text(pick("email", "account_email", "email_address")),
    mobileNumber: text(pick("mobileNumber", "mobile", "mobile_number")),
    contactEmail: text(pick("contactEmail", "contact_email")),
    akanEmail: text(pick("akanEmail", "akan_email")),
    facebook: text(pick("facebook")),
    course: text(pick("course")),
    college: text(pick("college")),
    batch: text(pick("batch", "batch_year")),
    status: text(pick("status")),
    employmentStatus,
    job: text(pick("job")),
    company: text(pick("company")),
    region: text(pick("region")),
    verificationStatus:
      verified && verificationStatus === "pending" ? "verified" : verificationStatus,
    verified,
    verificationMethod: text(pick("verificationMethod", "verification_method")) || null,
    nameMismatchFlag:
      pick("nameMismatchFlag", "name_mismatch_flag") === true ||
      pick("nameMismatchFlag", "name_mismatch_flag") === 1 ||
      pick("nameMismatchFlag", "name_mismatch_flag") === "1" ||
      pick("nameMismatchFlag", "name_mismatch_flag") === "true",
    supportingProofUrl: text(pick("supportingProofUrl", "supporting_proof_url")) || null,
    supportingProofName: text(pick("supportingProofName", "supporting_proof_name")) || null,
    supportingProofType: text(pick("supportingProofType", "supporting_proof_type")) || null,
    supportingProofSize: numberValue(pick("supportingProofSize", "supporting_proof_size"), 0) || null,
    supportingProofs: safeSupportingProofs(pick("supportingProofs", "supporting_proofs_json")),
    recordSource:
      text(pick("recordSource", "record_source")) === "imported" ? "imported" : "alumni_registered",
    createdAt: text(pick("createdAt", "created_at")),
    currentAddress: text(
      pick("currentAddress", "current_address", "present_address", "presentAddress"),
    ),
    homeAddress: text(pick("homeAddress", "home_address")),
    currentAddressParts: addressValue(
      pick(
        "currentAddressParts",
        "current_address_parts",
        "present_address",
        "current_address",
        "currentAddress",
      ),
    ),
    homeAddressParts: addressValue(
      pick("homeAddressParts", "home_address_parts", "home_address", "homeAddress"),
    ),
    education,
    employment,
    organizations,
  };
}

/** Public hardened boundary: malformed/null/legacy records can never crash a row click. */
export function sanitizeAlumniRecord(raw: unknown): Alumnus {
  try {
    return sanitizeAlumniRecordInner(raw);
  } catch {
    return sanitizeAlumniRecordInner({});
  }
}

function emptyAddress(): AddressInput {
  return {
    building: "",
    houseNo: "",
    block: "",
    street: "",
    subdivision: "",
    city: "",
    province: "",
    country: "",
    zipCode: "",
  };
}

const EXPORT_FIELDS = [
  "Last Name",
  "First Name",
  "Middle Name",
  "College",
  "Degree / Course",
  "Date Graduated",
  "Home Address",
  "Employment and Business Address",
  "Position",
  "Present Address",
  "MSU ID No.",
  "Email Address",
  "Contact Number",
  "Gender",
  "Religion",
];

const CSV_TEMPLATE_COLUMNS = [
  // Phase 1 - personal details
  "Last Name",
  "First Name",
  "Middle Name",
  "Gender",
  "Birth Date",
  "Ethnicity",
  "Religion",
  "Birth Place",
  // Phase 2 - address & contact
  "Home Address",
  "Present Address",
  "Contact Number",
  "Email Address",
  "Facebook Link",
  // Phase 3 - educational background
  "College",
  "Degree/Course taken",
  "Date Graduated",
  "Campus Graduated",
  "MSU ID No.",
  // Phase 4 - employment
  "Employment Status",
  "Employer",
  "Sector",
  "Position",
  "Workplace Address",
  // Phase 5 - organization affiliation
  "Organization Name",
  "Organization Position",
  "Organization Address",
  "Organization Contact",
  "Organization Email",
  "Member Since",
] as const;

const CSV_COLUMNS = CSV_TEMPLATE_COLUMNS.join(", ");

const CSV_INSTRUCTIONS = [
  { phase: "Phase 1", detail: "Personal details → users and alumni_profiles" },
  { phase: "Phase 2", detail: "Address and contact → alumni_addresses and alumni_profiles" },
  { phase: "Phase 3", detail: "Educational background → alumni_education (primary course synced)" },
  { phase: "Phase 4", detail: "Employment → alumni_employment and GIS map coordinates" },
  { phase: "Phase 5", detail: "Organization affiliation → alumni_organizations" },
] as const;

const IMPORT_TEMPLATE_FILENAME = "alumtrack-alumni-import-template.csv";

function recalcEmploymentDuration(entry: AdminEmploymentRecord): AdminEmploymentRecord {
  const start = entry.dateEmployed;
  if (!start) return entry;
  const current = entry.isCurrent;
  const end = current ? null : entry.dateSeparated;
  const lengthOfEmployment = formatDuration(start, end, current);
  const autoYears = current
    ? yearsAssumed(start, null, true)
    : entry.dateSeparated
      ? yearsAssumed(start, entry.dateSeparated, false)
      : "";
  return { ...entry, lengthOfEmployment, yearsInOffice: autoYears || entry.yearsInOffice };
}

const PHASE_STEPS = [
  "Personal details",
  "Address & contact",
  "Educational background",
  "Employment",
  "Organization",
] as const;

/** Display order: Baccalaureate (primary/default) → Graduate → Post Graduate. */
const DEGREE_TYPES = ["Baccalaureate Degree", "Graduate Degree", "Post Graduate Degree"] as const;

type DegreeDetail = {
  schoolIdNo: string;
  degree: string;
  major: string;
  college: string;
  school: string;
  schoolAddress: string;
  graduatedOn: string;
};

function emptyDegreeDetail(): DegreeDetail {
  return {
    schoolIdNo: "",
    degree: "",
    major: "",
    college: "",
    school: "",
    schoolAddress: "",
    graduatedOn: "",
  };
}

function AdminAlumni() {
  const data = Route.useLoaderData();
  const router = useRouter();
  const adminRole = useAdminRole();
  // Viewers get the read-only directory; null is the pre-hydration state.
  const canManage = adminRole === "head" || adminRole === "standard";
  const isHeadAdmin = adminRole === "head";
  const [query, setQuery] = useState("");
  const [directoryTab, setDirectoryTab] = useState<"all" | "pending" | "verified">("all");
  const [course, setCourse] = useState<string[]>([]);
  const [college, setCollege] = useState<string[]>([]);
  const [batch, setBatch] = useState<string[]>([]);
  const [education, setEducation] = useState<string[]>([]);
  const [employmentStatus, setEmploymentStatus] = useState<string[]>([]);
  const [recordSource, setRecordSource] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const alumniListRef = useRef<HTMLDivElement>(null);
  const [viewing, setViewing] = useState<Alumnus | null>(null);
  const [verificationTarget, setVerificationTarget] = useState<Alumnus | null>(null);
  const [verificationOverrides, setVerificationOverrides] = useState<
    Record<number, { verified: boolean; verificationStatus: "verified" | "pending" }>
  >({});
  const [editing, setEditing] = useState<Alumnus | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Alumnus | null>(null);
  const [importing, setImporting] = useState(false);
  const [importFile, setImportFile] = useState<{
    name: string;
    size: number;
    chunks: CsvChunk[];
    totalRows: number;
  } | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState<AdminImportResult | null>(null);
  const [importDone, setImportDone] = useState(false);
  const [importProgress, setImportProgress] = useState<{
    processed: number;
    total: number;
  } | null>(null);
  const [importHistory, setImportHistory] = useState<AdminImportHistoryItem[]>([]);
  const [exporting, setExporting] = useState(false);
  const [confirmingExport, setConfirmingExport] = useState(false);
  const [exportBatch, setExportBatch] = useState("");
  const [exportCollege, setExportCollege] = useState("");
  const [exportCourse, setExportCourse] = useState("");
  const [exportGender, setExportGender] = useState("");
  const [step, setStep] = useState(0);
  const [currentAddress, setCurrentAddress] = useState<AddressInput>(emptyAddress);
  const [homeAddress, setHomeAddress] = useState<AddressInput>(emptyAddress);
  // Auto-sync mobile dial code when current address country changes.
  useEffect(() => {
    const country = currentAddress.country;
    if (!country.trim()) return;
    const dial = dialCodeForCountry(country);
    if (dial) setMobileDialCode(dial);
  }, [currentAddress.country]);
  const [sameAddress, setSameAddress] = useState(false);
  const [wizardGender, setWizardGender] = useState("");
  const [wizardDob, setWizardDob] = useState("");
  const [wizardAge, setWizardAge] = useState("");
  const [wizardFullName, setWizardFullName] = useState("");
  const [wizardIdNo, setWizardIdNo] = useState("");
  const [wizardEthnicity, setWizardEthnicity] = useState("");
  const [wizardBirthPlace, setWizardBirthPlace] = useState("");
  const [wizardReligion, setWizardReligion] = useState("");
  const [wizardMobile, setWizardMobile] = useState("");
  const [mobileDialCode, setMobileDialCode] = useState("+63");
  const [orgDialCode, setOrgDialCode] = useState("+63");
  const [wizardContactEmail, setWizardContactEmail] = useState("");
  const [wizardAkanEmail, setWizardAkanEmail] = useState("");
  const [wizardFacebook, setWizardFacebook] = useState("");
  const [wizardDegreeDetails, setWizardDegreeDetails] = useState<
    Partial<Record<string, DegreeDetail>>
  >({});
  const [wizardCourse, setWizardCourse] = useState("");
  const [wizardCollege, setWizardCollege] = useState("");
  const [wizardBatch, setWizardBatch] = useState("");
  const [wizardRegion, setWizardRegion] = useState("");
  const [wizardEmployments, setWizardEmployments] = useState<AdminEmploymentRecord[]>([]);
  const [wizardOrganizations, setWizardOrganizations] = useState<AdminOrganizationRecord[]>([]);
  const [degreeTypes, setDegreeTypes] = useState<string[]>([]);
  const [employed, setEmployed] = useState<"employed" | "unemployed" | "">("");
  const [affiliated, setAffiliated] = useState<"yes" | "no" | "">("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [actionMessage, setActionMessage] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const initWizard = (input: Alumnus | null) => {
    // Re-sanitize at the Edit boundary; legacy rows, JSON records, null fields,
    // invalid dates, and malformed nested lists all receive safe defaults.
    const record = input ? sanitizeAlumniRecord(input) : null;
    const currentAddressParts = { ...emptyAddress(), ...(record?.currentAddressParts ?? {}) };
    const homeAddressParts = { ...emptyAddress(), ...(record?.homeAddressParts ?? {}) };
    setCurrentAddress(currentAddressParts);
    setHomeAddress(homeAddressParts);
    setSameAddress(false);
    setWizardGender(safeString(record?.gender ?? ""));
    setWizardDob(record?.birthDate ? safeIsoDate(record.birthDate) : "");
    setWizardAge(safeString(record?.age ?? ""));
    setWizardFullName(safeString(record?.name ?? ""));
    setWizardEthnicity(safeString(record?.ethnicity ?? ""));
    setWizardBirthPlace(safeString(record?.birthPlace ?? ""));
    setWizardReligion(safeString(record?.religion ?? ""));
    setWizardMobile(safeString(record?.mobileNumber ?? ""));
    setWizardContactEmail(safeString(record?.contactEmail ?? ""));
    setWizardAkanEmail(safeString(record?.akanEmail ?? ""));
    setWizardFacebook(safeString(record?.facebook ?? ""));
    const education = Array.isArray(record?.education) ? record.education : [];
    setWizardIdNo(
      safeString(record?.idNo ?? "") ||
        safeString(education.find((entry) => entry.level === "Baccalaureate Degree")?.schoolIdNo ?? ""),
    );
    setDegreeTypes(
      education.map((entry) => safeString(entry.level).trim() || "Baccalaureate Degree"),
    );
    const details: Partial<Record<string, DegreeDetail>> = {};
    for (const entry of education) {
      const level = safeString(entry.level).trim() || "Baccalaureate Degree";
      details[level] = {
        schoolIdNo: safeString(entry.schoolIdNo ?? ""),
        degree: safeString(entry.degree ?? ""),
        major: safeString(entry.major ?? ""),
        college: safeString(entry.college ?? ""),
        school: safeString(entry.school ?? ""),
        schoolAddress: safeString(entry.schoolAddress ?? ""),
        graduatedOn: entry.graduatedOn ? safeIsoDate(entry.graduatedOn) : "",
      };
    }
    setWizardDegreeDetails(details);
    // Dedup + Batch auto-sync on load: Course/College/Batch come from the
    // primary education record (Baccalaureate → Graduate → Post Graduate)
    // when one exists, so the upper Phase 3 fields and the lower dropdowns
    // can never show conflicting values. Fall back to the stored profile
    // values only when no education year/degree is on record.
    const educationForSync = Object.entries(details).map(([level, detail]) => ({
      level,
      degree: detail?.degree ?? "",
      college: detail?.college ?? "",
      graduatedOn: detail?.graduatedOn ?? "",
    }));
    const primaryEducation = primaryEducationRecord(educationForSync);
    const syncedBatch = priorityBatchYear(educationForSync);
    // New records start completely blank; existing records keep their saved
    // values. Nothing is pre-filled until the admin actually enters data.
    setWizardCourse(primaryEducation?.degree.trim() || safeString(record?.course ?? "") || "");
    setWizardCollege(primaryEducation?.college.trim() || safeString(record?.college ?? "") || "");
    setWizardBatch(syncedBatch || safeString(record?.batch ?? "") || "");
    setWizardRegion(safeString(record?.region ?? ""));
    const employmentRecords = (Array.isArray(record?.employment) ? record.employment : []).map(
      (entry, index) => ({
        ...entry,
        position: safeString(entry.position ?? ""),
        company: safeString(entry.company ?? ""),
        companyAddress: safeString(entry.companyAddress ?? ""),
        lengthOfEmployment: safeString(entry.lengthOfEmployment ?? ""),
        dateEmployed: safeIsoDate(entry.dateEmployed ?? ""),
        dateSeparated: safeIsoDate(entry.dateSeparated ?? ""),
        yearsInOffice: safeString(entry.yearsInOffice ?? ""),
        workLocation: safeString(entry.workLocation ?? ""),
        sector: safeString(entry.sector ?? ""),
        isCurrent: entry.isCurrent === true,
      }),
    );
    if (employmentRecords.length > 0 && !employmentRecords.some((entry) => entry.isCurrent)) {
      const first = employmentRecords[0];
      if (first) employmentRecords[0] = { ...first, isCurrent: true };
    }
    setEmployed(
      record?.employmentStatus === "employed" || record?.employmentStatus === "unemployed"
        ? record.employmentStatus
        : "",
    );
    // Fallbacks for legacy records with no employment rows.
    setWizardEmployments(
      employmentRecords.length > 0
        ? employmentRecords
        : record?.employmentStatus === "employed"
          ? [
              {
                position: safeString(record?.job ?? ""),
                company: safeString(record?.company ?? ""),
                companyAddress: "",
                lengthOfEmployment: "",
                dateEmployed: "",
                dateSeparated: "",
                yearsInOffice: "",
                workLocation: "",
                sector: "",
                isCurrent: true,
              },
            ]
          : [],
    );
    const organizationRecords = (
      Array.isArray(record?.organizations) ? record.organizations : []
    ).map((organization) => ({
      ...organization,
      name: safeString(organization.name ?? ""),
      address: safeString(organization.address ?? ""),
      position: safeString(organization.position ?? ""),
      contactNo: safeString(organization.contactNo ?? ""),
      email: safeString(organization.email ?? ""),
      memberSince: organization.memberSince ? safeIsoDate(organization.memberSince) : "",
      organizationType: (organization.organizationType === "Non-secular"
        ? "Non-secular"
        : "Secular") as OrganizationType,
    }));
    setAffiliated(organizationRecords.length > 0 ? "yes" : "");
    setWizardOrganizations(organizationRecords);
  };

  const resetWizard = () => {
    setStep(0);
    initWizard(null);
  };

  // Auto-calculate age (years) from date of birth.
  useEffect(() => {
    setWizardAge(calculateAge(wizardDob) || "");
  }, [wizardDob]);

  /**
   * Phase 3 dedup + Batch Year auto-sync.
   * - Editing a primary degree's Degree/College copies it into the lower
   *   Course/College dropdowns (and vice versa below), so the two sections
   *   always hold the same value.
   * - Editing any Date Graduated re-derives Batch Year with priority
   *   Baccalaureate → Graduate → Post Graduate. An empty result (all dates
   *   cleared) keeps the current batch instead of blanking it.
   */
  const primaryLevel = (_details: Partial<Record<string, DegreeDetail>>, selected: string[]) =>
    DEGREE_TYPES.find((level) => selected.includes(level)) ?? null;

  const syncFromEducation = (
    details: Partial<Record<string, DegreeDetail>>,
    selected: string[],
  ) => {
    const entries = selected.map((level) => ({
      level,
      degree: details[level]?.degree ?? "",
      college: details[level]?.college ?? "",
      graduatedOn: details[level]?.graduatedOn ?? "",
    }));
    const primary = primaryEducationRecord(
      // Only levels the admin actually checked count as the primary source.
      entries.filter((entry) => selected.includes(entry.level)),
    );
    if (primary?.degree.trim()) setWizardCourse(primary.degree.trim());
    if (primary?.college.trim()) setWizardCollege(primary.college.trim());
    const batch = priorityBatchYear(entries);
    if (batch) setWizardBatch(batch);
  };

  const updateWizardDegree = (level: string, field: keyof DegreeDetail, value: string) => {
    const nextDetails = {
      ...wizardDegreeDetails,
      [level]: { ...(wizardDegreeDetails[level] ?? emptyDegreeDetail()), [field]: value },
    };
    setWizardDegreeDetails(nextDetails);
    syncFromEducation(nextDetails, degreeTypes);
  };

  const toggleDegreeType = (level: string) => {
    const nextSelected = degreeTypes.includes(level)
      ? degreeTypes.filter((item) => item !== level)
      : [...degreeTypes, level];
    setDegreeTypes(nextSelected);
    // Checking a degree makes it a candidate primary; sync any values it
    // already holds (e.g. when editing an existing record). Unchecking the
    // primary falls back to the next selected level.
    syncFromEducation(wizardDegreeDetails, nextSelected);
  };

  const updateWizardDegreeCollegeCourse = (level: string, college: string, degree: string) => {
    const nextDetails = {
      ...wizardDegreeDetails,
      [level]: {
        ...(wizardDegreeDetails[level] ?? emptyDegreeDetail()),
        college,
        degree,
      },
    };
    setWizardDegreeDetails(nextDetails);
    if (primaryLevel(wizardDegreeDetails, degreeTypes) === level) {
      setWizardCollege(college);
      setWizardCourse(degree);
    }
  };

  const handleWizardCollegeCourse = ({
    college: nextCollege,
    course: nextCourse,
  }: {
    college: string;
    course: string;
  }) => {
    setWizardCollege(nextCollege);
    setWizardCourse(nextCourse);
    const level = primaryLevel(wizardDegreeDetails, degreeTypes);
    if (level) {
      setWizardDegreeDetails((prev) => ({
        ...prev,
        [level]: {
          ...(prev[level] ?? emptyDegreeDetail()),
          college: nextCollege,
          degree: nextCourse,
        },
      }));
    }
  };
  const wizardBatchOptions = Array.from(new Set([wizardBatch, ...BATCHES]))
    .filter((value) => /^\d{4}$/.test(value))
    .sort((a, b) => Number(b) - Number(a));

  const handleDelete = async (record: Alumnus) => {
    setBusyId(record.id);
    setActionMessage(null);
    try {
      const result = await deleteAlumni({ data: { id: record.id } });
      setActionMessage({ tone: result.ok ? "success" : "error", text: result.message });
      if (result.ok) {
        setDeleting(null);
        await router.invalidate();
      }
    } catch (error) {
      console.error(error);
      setActionMessage({
        tone: "error",
        text: "We could not delete this record right now. Please try again.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const confirmVerificationChange = async (record: Alumnus, verified: boolean) => {
    setBusyId(record.id);
    setActionMessage(null);
    try {
      const result = await verifyAlumni({ data: { id: record.id, verified } });
      setActionMessage({ tone: result.ok ? "success" : "error", text: result.message });
      if (result.ok) {
        setVerificationTarget(null);
        setVerificationOverrides((previous) => ({
          ...previous,
          [record.id]: { verified, verificationStatus: verified ? "verified" : "pending" },
        }));
        await router.invalidate();
        setVerificationOverrides((previous) => {
          const next = { ...previous };
          delete next[record.id];
          return next;
        });
      }
    } catch (error) {
      console.error(error);
      setActionMessage({
        tone: "error",
        text: "We could not update this verification right now. Please try again.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const [saving, setSaving] = useState(false);

  const sendYearlyUpdateReminders = async () => {
    setActionMessage(null);
    try {
      const result = await sendYearlyProfileUpdateRemindersData();
      setActionMessage({ tone: result.ok ? "success" : "error", text: result.message });
    } catch (error) {
      console.error(error);
      setActionMessage({
        tone: "error",
        text: "Could not send yearly update reminders right now. Please try again.",
      });
    }
  };

  const handleSave = async () => {
    if (wizardIdNo.trim() && !isValidMsuStudentId(wizardIdNo)) {
      setActionMessage({ tone: "error", text: MSU_STUDENT_ID_FORMAT_MESSAGE });
      return;
    }
    setSaving(true);
    try {
      if (wizardGender !== "Male" && wizardGender !== "Female") {
        setActionMessage({ tone: "error", text: "Select Male or Female." });
        setSaving(false);
        return;
      }
      const payloadGender: "Male" | "Female" = wizardGender === "Female" ? "Female" : "Male";
      const payloadEmploymentStatus: "employed" | "unemployed" | "unknown" =
        employed === "employed" ? "employed" : employed === "unemployed" ? "unemployed" : "unknown";
      const payload = {
        idNo: normalizeStudentId(wizardIdNo),
        fullName: wizardFullName,
        gender: payloadGender,
        birthDate: wizardDob,
        ethnicity: wizardEthnicity,
        birthPlace: wizardBirthPlace,
        religion: wizardReligion,
        currentAddress,
        homeAddress: sameAddress ? currentAddress : homeAddress,
        mobileNumber: wizardMobile,
        contactEmail: wizardContactEmail,
        akanEmail: wizardAkanEmail,
        facebook: wizardFacebook,
        education: [...degreeTypes]
          .sort(
            (a, b) =>
              DEGREE_TYPES.indexOf(a as (typeof DEGREE_TYPES)[number]) -
              DEGREE_TYPES.indexOf(b as (typeof DEGREE_TYPES)[number]),
          )
          .map((level) => ({
            level: DEGREE_TYPES.find((candidate) => candidate === level) ?? "Baccalaureate Degree",
            ...(wizardDegreeDetails[level] ?? emptyDegreeDetail()),
          })),
        course: wizardCourse,
        college: wizardCollege,
        batch: wizardBatch,
        region: wizardRegion,
        employmentStatus: payloadEmploymentStatus,
        employment: employed === "employed" ? wizardEmployments : [],
        organization:
          affiliated === "yes"
            ? wizardOrganizations.filter((organization) => organization.name.trim())
            : [],
      };
      const result = editing
        ? await updateAlumni({ data: { id: editing.id, ...payload } })
        : await createAlumni({ data: payload });
      if (result.ok) {
        toast.success(
          editing ? "Alumni record updated successfully!" : "Alumni record added successfully!",
        );
        setActionMessage({ tone: "success", text: result.message });
        setAdding(false);
        setEditing(null);
        await router.invalidate();
      } else {
        setActionMessage({ tone: "error", text: result.message });
      }
    } catch (error) {
      console.error(error);
      setActionMessage({
        tone: "error",
        text: "We could not save this record right now. Please try again.",
      });
    } finally {
      setSaving(false);
    }
  };

  const openImport = () => {
    setImportFile(null);
    setImportResult(null);
    setImportDone(false);
    setImporting(true);
  };

  useEffect(() => {
    if (!importing) return;
    let active = true;
    void getImportHistory()
      .then((result) => {
        if (active && result.ok) setImportHistory(result.history);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [importing]);

  const closeImport = () => {
    if (importBusy) return;
    setImporting(false);
    setImportFile(null);
    setImportResult(null);
    setImportDone(false);
    setImportProgress(null);
  };

  const downloadImportTemplate = () => {
    const blob = new Blob([`${CSV_COLUMNS}\r\n`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = IMPORT_TEMPLATE_FILENAME;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;

    if (!/\.csv$/i.test(file.name)) {
      setImportResult({ ok: false, message: "Please choose a .csv file.", errors: [] });
      return;
    }

    if (file.size > 5_000_000) {
      setImportResult({
        ok: false,
        message: "The CSV file is larger than 5 MB. Split it into smaller files.",
        errors: [],
      });
      return;
    }

    try {
      const text = await file.text();
      const { chunks, totalRows } = splitCsvIntoChunks(text);
      if (totalRows < CSV_IMPORT_LIMITS.minRows) {
        setImportResult({
          ok: false,
          message: "The selected CSV file has no data rows to import.",
          errors: [],
        });
        return;
      }
      if (totalRows > CSV_IMPORT_LIMITS.maxRows) {
        setImportResult({
          ok: false,
          message:
            "Maximum 1,000 rows allowed per CSV file. Please split larger files into batches of 1,000 rows or fewer.",
          errors: [],
        });
        return;
      }
      setImportFile({ name: file.name, size: file.size, chunks, totalRows });
      setImportResult(null);
    } catch (error) {
      console.error(error);
      setImportResult({
        ok: false,
        message: "The selected file could not be read. Please try again.",
        errors: [],
      });
    }
  };

  const handleImport = async () => {
    if (!importFile || importBusy) return;

    const { name: filename, chunks, totalRows } = importFile;
    setImportDone(false);
    setImportBusy(true);
    setImportResult(null);
    setImportProgress({ processed: 0, total: totalRows });

    let created = 0;
    let updated = 0;
    let totalImportedRows = 0;
    let processed = 0;
    const errors: string[] = [];

    try {
      // Small sequential requests keep each one well under Vercel's function
      // timeout, even for a full 1,000-row file.
      for (let index = 0; index < chunks.length; index += 1) {
        const chunk = chunks[index];
        if (!chunk) continue;

        const result = await importAlumni({
          data: {
            csv: chunk.csv,
            filename,
            isFirstChunk: index === 0,
            isLastChunk: index === chunks.length - 1,
            totalFileRows: totalRows,
            totalCreated: created,
            totalUpdated: updated,
          },
        });
        if (!result.ok) {
          setImportResult(result);
          return;
        }

        created += result.created;
        updated += result.updated;
        totalImportedRows += result.totalRows;
        errors.push(...result.errors);
        processed += chunk.rows;
        setImportProgress({ processed, total: totalRows });
      }

      const skipped = errors.length;
      setImportResult({
        ok: true,
        message: `Imported ${totalImportedRows} of ${totalRows} row${
          totalRows === 1 ? "" : "s"
        }: ${created} new, ${updated} updated${skipped > 0 ? `, ${skipped} skipped` : ""}.`,
        created,
        updated,
        totalRows: totalImportedRows,
        errors,
      });
      setImportDone(true);
      setImportFile(null);
      await router.invalidate();
      const historyResult = await getImportHistory();
      if (historyResult.ok) setImportHistory(historyResult.history);
    } catch (error) {
      console.error(error);
      setImportResult({
        ok: false,
        message: "The import could not be completed right now. Please try again.",
        errors: [],
      });
    } finally {
      setImportBusy(false);
    }
  };

  if (!data.ok) {
    return (
      <AdminShell
        title="Alumni Directory"
        subtitle="Add, edit, search, delete and verify alumni professional information."
      >
        <div className="rounded-lg border-t-4 border-brand bg-card p-6">
          <h2 className="text-sm font-bold text-foreground">Administrator sign-in required</h2>
          <p className="mt-2 text-sm text-muted-foreground">{data.message}</p>
          <Link
            to="/login"
            className="mt-5 inline-flex rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground hover:bg-brand-dark"
          >
            Go to Login
          </Link>
        </div>
      </AdminShell>
    );
  }

  const alumni = useMemo<Alumnus[]>(
    () =>
      data.ok
        ? data.alumni.map((record) => {
            const override = verificationOverrides[record.id];
            return override
              ? {
                  ...record,
                  verified: override.verified,
                  verificationStatus: override.verificationStatus,
                }
              : record;
          })
        : [],
    [data, verificationOverrides],
  );
  const batchOptions = [...new Set(alumni.map((record) => record.batch))]
    .filter((value) => value && value !== "-")
    .sort((a, b) => Number(b) - Number(a));
  const exportGenderOptions = [
    ...new Set(["Male", "Female", ...alumni.map((record) => record.gender.trim()).filter(Boolean)]),
  ].sort();

  const rows = alumni.filter((a) => {
    const levels = a.education.map((record) => record.level.trim().toLowerCase());
    const educationMatch =
      education.length === 0 ||
      education.some((selected) => {
        const key = selected.toLowerCase();
        return levels.some(
          (level) =>
            level.includes(key) ||
            (key === "graduated" && level.includes("graduate") && !level.includes("post")) ||
            (key === "post-graduate" && level.includes("post")),
        );
      });
    const employmentMatch =
      employmentStatus.length === 0 ||
      employmentStatus.includes(a.employmentStatus === "employed" ? "Employed" : "Unemployed");
    const recordSourceMatch =
      recordSource.length === 0 ||
      recordSource.includes(
        a.recordSource === "imported" ? "Imported" : "Alumni Registered",
      );
    return (
      a.name.toLowerCase().includes(query.toLowerCase()) &&
      (directoryTab === "all" || (directoryTab === "pending" ? !a.verified : a.verified)) &&
      matchesAnyCourse(a.course, course) &&
      matchesAnyCollege(a.college, college) &&
      matchesAny(a.batch, batch) &&
      educationMatch &&
      employmentMatch &&
      recordSourceMatch
    );
  });

  const pageCount = Math.max(1, Math.ceil(rows.length / ALUMNI_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pagedRows = rows.slice(
    (currentPage - 1) * ALUMNI_PAGE_SIZE,
    currentPage * ALUMNI_PAGE_SIZE,
  );
  const pageStart = rows.length === 0 ? 0 : (currentPage - 1) * ALUMNI_PAGE_SIZE + 1;
  const pageEnd = Math.min(currentPage * ALUMNI_PAGE_SIZE, rows.length);

  useEffect(() => {
    setPage(1);
  }, [query, directoryTab, college, course, batch, education, employmentStatus, recordSource]);

  const changePage = (nextPage: number) => {
    const boundedPage = Math.min(pageCount, Math.max(1, nextPage));
    setPage(boundedPage);
    alumniListRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Cascading export filters - independent of the directory search filters above.
  // College/course matching is normalized so legacy values with or without
  // trailing acronyms (e.g. "(CICS)") still match the standardized MSU labels.
  const exportRows = alumni.filter(
    (a) =>
      (exportBatch ? a.batch === exportBatch : true) &&
      (exportCollege ? sameCollege(a.college, exportCollege) : true) &&
      (exportCourse ? sameCourse(a.course, exportCourse) : true) &&
      (exportGender ? a.gender.trim() === exportGender : true),
  );

  const handleExport = () => {
    if (exportRows.length === 0) return;
    const escapeCsv = (value: string) => {
      const text = String(value ?? "");
      return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const fieldValue = (a: Alumnus, field: string) => {
      const employmentAddress = a.employment.find((entry) => entry.isCurrent)?.companyAddress ?? "";
      const values: Record<string, string> = {
        "Last Name": a.lastName,
        "First Name": a.firstName,
        "Middle Name": a.middleName,
        College: a.college,
        "Degree / Course": a.course,
        "Date Graduated": a.batch,
        "Home Address": a.homeAddress,
        "Employment and Business Address": employmentAddress,
        Position: a.job,
        "Present Address": a.currentAddress,
        "MSU ID No.": idNumber(a),
        "Email Address": a.contactEmail || a.email,
        "Contact Number": a.mobileNumber,
        Gender: a.gender,
        Religion: a.religion,
      };
      return values[field] ?? "";
    };
    const lines = [
      EXPORT_FIELDS.join(","),
      ...exportRows.map((a) => EXPORT_FIELDS.map((f) => escapeCsv(fieldValue(a, f))).join(",")),
    ];
    const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "alumtrack-alumni-export.csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    // Record the export so it appears in Recent Admin Activity.
    void logAlumniExport({ data: { count: exportRows.length } }).catch(() => undefined);
    setConfirmingExport(false);
    setExporting(false);
    setExportBatch("");
    setExportCollege("");
    setExportCourse("");
    setExportGender("");
    // Reset/clear the active directory filters after a successful export.
    setQuery("");
    setCourse([]);
    setBatch([]);
    setEducation([]);
    setEmploymentStatus([]);
    setRecordSource([]);
  };

  const open = adding || editing !== null;
  const importRowCount = importFile?.totalRows ?? 0;

  return (
    <AdminShell
      title="Alumni Directory"
      subtitle="Add, edit, search, delete and verify alumni professional information."
      action={
        <div className="flex flex-wrap gap-2">
          {isHeadAdmin && (
            <button
              onClick={() => setExporting(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-brand px-3 py-2 text-xs font-semibold text-brand hover:bg-brand hover:text-brand-foreground"
            >
              <Download className="size-3.5" /> Export
            </button>
          )}
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => void sendYearlyUpdateReminders()}
                className="inline-flex items-center gap-1.5 rounded-md border border-brand px-3 py-2 text-xs font-semibold text-brand hover:bg-brand hover:text-brand-foreground"
              >
                <BadgeCheck className="size-3.5" /> Send Yearly Update Reminder
              </button>
              <button
                onClick={openImport}
                className="inline-flex items-center gap-1.5 rounded-md border border-brand px-3 py-2 text-xs font-semibold text-brand hover:bg-brand hover:text-brand-foreground"
              >
                <Upload className="size-3.5" /> Import
              </button>
              <button
                onClick={() => {
                  resetWizard();
                  setAdding(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3 py-2 text-xs font-semibold text-brand-foreground hover:bg-brand-dark"
              >
                <Plus className="size-3.5" /> Add alumni
              </button>
            </>
          )}
        </div>
      }
    >
      <div className="mt-3 inline-flex rounded-lg border border-border bg-card p-1">
        {(["all", "pending", "verified"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setDirectoryTab(tab)}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              directoryTab === tab
                ? "bg-brand text-brand-foreground"
                : "text-muted-foreground hover:text-brand"
            }`}
          >
            {tab === "all" ? "All" : tab === "pending" ? "Pending Verification" : "Verified"}
          </button>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-1 items-center gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-7">
        <div className="relative min-w-0">
          <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#7A1315]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search alumni by name, ID, email"
            className="h-9 w-full rounded-full border border-[#E5DDD3] bg-white/75 pl-9 pr-3 text-xs text-[#3D2E2E] shadow-sm backdrop-blur-md outline-none transition-all hover:border-[#7A1315]/50 focus:border-[#7A1315]"
          />
        </div>
        <MultiCollegeCourseSelect
          bare
          compact
          colleges={college}
          courses={course}
          onCollegesChange={setCollege}
          onCoursesChange={setCourse}
        />
        <MultiFilterSelect
          compact
          placeholder="All batches"
          options={batchOptions}
          value={batch}
          onChange={setBatch}
          allLabel="All batches"
        />
        <MultiFilterSelect
          compact
          placeholder="All education"
          options={["Baccalaureate", "Graduated", "Post-graduate"]}
          value={education}
          onChange={setEducation}
          allLabel="All education"
        />
        <MultiFilterSelect
          compact
          placeholder="All status"
          options={["Employed", "Unemployed"]}
          value={employmentStatus}
          onChange={setEmploymentStatus}
          allLabel="All status"
        />
        <MultiFilterSelect
          compact
          placeholder="All record sources"
          options={["Imported", "Alumni Registered"]}
          value={recordSource}
          onChange={setRecordSource}
          allLabel="All record sources"
        />
      </div>

      {actionMessage && (
        <p
          role="status"
          className={`mt-3 rounded-lg border px-3 py-2 text-sm ${
            actionMessage.tone === "success"
              ? "border-success/40 bg-success/10 text-foreground"
              : "border-red-300 bg-red-50 text-red-700"
          }`}
        >
          {actionMessage.text}
        </p>
      )}

      <p className="mt-3 text-xs text-muted-foreground">
        {rows.length} record{rows.length === 1 ? "" : "s"} found
      </p>

      <div className="mt-3 hidden max-h-[580px] w-full max-w-full overflow-x-auto overflow-y-auto rounded-lg border border-border bg-card md:block md:overflow-x-hidden">
        <table className="w-full table-fixed text-left text-sm">
          <colgroup>
            <col className="w-[25%]" />
            <col className="w-[19%]" />
            <col className="w-[21%]" />
            <col className="w-[12%]" />
            <col className="w-[11%]" />
            <col className="w-[12%]" />
          </colgroup>
          <thead className="border-b border-border bg-muted/60">
            <tr className="text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="px-4 py-3 font-semibold">Alumni</th>
              <th className="px-4 py-3 font-semibold">Course / Batch</th>
              <th className="px-4 py-3 font-semibold">Employment</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Record Source</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No alumni records match your filters yet.
                </td>
              </tr>
            )}
            {pagedRows.map((a) => {
              const verified = a.verified;
              return (
                <tr key={a.id} className="align-top">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        aria-label={`View ${a.name}'s details`}
                        onClick={() => setViewing(sanitizeAlumniRecord(a))}
                        className="cursor-pointer rounded-full transition-shadow hover:ring-2 hover:ring-brand"
                      >
                        <AvatarImage
                          userId={a.userId}
                          name={a.name}
                          initials={initials(a.name)}
                          avatarUrl={a.avatarUrl}
                          sizeClassName="size-9"
                          textClassName="text-[11px]"
                        />
                      </button>
                      <div className="min-w-0 break-words">
                        <button
                          type="button"
                          onClick={() => setViewing(sanitizeAlumniRecord(a))}
                          className="cursor-pointer break-words text-left font-semibold text-foreground hover:text-brand hover:underline"
                        >
                          {a.name}
                        </button>
                        <p className="break-words text-xs text-muted-foreground">
                          ID No. {idNumber(a)}
                        </p>
                        <p className="break-words text-xs text-muted-foreground">{a.region}</p>
                      </div>
                    </div>
                  </td>
                  <td className="break-words px-4 py-3 text-xs text-muted-foreground">
                    {a.course}
                    <br />
                    Batch {a.batch}
                  </td>
                  <td className="break-words px-4 py-3 text-xs text-muted-foreground">
                    {a.job}
                    <br />
                    {a.company}
                  </td>
                  <td className="px-4 py-3">
                    {canManage ? (
                      <button
                        type="button"
                        onClick={() => setVerificationTarget(a)}
                        disabled={busyId === a.id}
                        title={verified ? "Click to unverify" : "Click to verify"}
                        aria-label={verified ? "Click to unverify" : "Click to verify"}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide transition-all hover:brightness-110 hover:ring-2 hover:ring-brand disabled:cursor-not-allowed disabled:opacity-50 ${
                          verified
                            ? "bg-success text-success-foreground"
                            : "bg-highlight text-highlight-foreground"
                        }`}
                      >
                        <BadgeCheck className="size-3" />
                        {verified ? "Verified" : "For verification"}
                      </button>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                          verified
                            ? "bg-success text-success-foreground"
                            : "bg-highlight text-highlight-foreground"
                        }`}
                      >
                        <BadgeCheck className="size-3" />
                        {verified ? "Verified" : "For verification"}
                      </span>
                    )}
                    <VerificationMethodBadge record={a} />
                  </td>
                  <td className="px-4 py-3">
                    <RecordSourceBadge value={a.recordSource} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                      {canManage && (
                        <button
                          onClick={() => setDeleting(a)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-brand hover:underline"
                        >
                          <Trash2 className="size-3" /> Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-3 hidden items-center justify-between gap-2 md:flex">
        <p className="text-xs text-muted-foreground">
          Showing {pageStart}–{pageEnd} of {rows.length.toLocaleString()}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => changePage(currentPage - 1)}
            disabled={currentPage <= 1}
            className="rounded-xl border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50"
          >
            Prev
          </button>
          <span className="text-xs text-muted-foreground">
            Page {currentPage} of {pageCount}
          </span>
          <button
            type="button"
            onClick={() => changePage(currentPage + 1)}
            disabled={currentPage >= pageCount}
            className="rounded-xl border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>

      <div className="mt-3 rounded-2xl border border-[#7A1C1C]/12 bg-white/60 p-2.5 md:hidden">
        <div
          ref={alumniListRef}
          className="max-h-[65vh] space-y-3 overflow-y-auto overscroll-contain pr-1.5 custom-scrollbar"
        >
          {rows.length === 0 && (
            <p className="rounded-lg border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
              No alumni records match your filters yet.
            </p>
          )}
          {pagedRows.map((a) => {
            const verified = a.verified;
            return (
              <div key={a.id} className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    aria-label={`View ${a.name}'s details`}
                    onClick={() => setViewing(sanitizeAlumniRecord(a))}
                    className="shrink-0 cursor-pointer rounded-full transition-shadow hover:ring-2 hover:ring-brand"
                  >
                    <AvatarImage
                      userId={a.userId}
                      name={a.name}
                      initials={initials(a.name)}
                      avatarUrl={a.avatarUrl}
                      sizeClassName="size-11"
                      textClassName="text-[11px]"
                    />
                  </button>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setViewing(sanitizeAlumniRecord(a))}
                      className="cursor-pointer break-words text-left font-semibold text-foreground hover:text-brand hover:underline"
                    >
                      {a.name}
                    </button>
                    <p className="break-words text-xs text-muted-foreground">
                      ID No. {idNumber(a)}
                    </p>
                    <p className="break-words text-xs text-muted-foreground">{a.region}</p>
                  </div>
                </div>

                <div className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                  <p className="break-words">
                    {a.course}
                    <br />
                    Batch {a.batch}
                  </p>
                  <p className="break-words">
                    {a.job}
                    <br />
                    {a.company}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#7A121C]/10 pt-3">
                  {canManage ? (
                    <button
                      type="button"
                      onClick={() => setVerificationTarget(a)}
                      disabled={busyId === a.id}
                      title={verified ? "Click to unverify" : "Click to verify"}
                      aria-label={verified ? "Click to unverify" : "Click to verify"}
                      className={`inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide transition-all hover:brightness-110 hover:ring-2 hover:ring-brand disabled:cursor-not-allowed disabled:opacity-50 ${
                        verified
                          ? "bg-success text-success-foreground"
                          : "bg-highlight text-highlight-foreground"
                      }`}
                    >
                      <BadgeCheck className="size-3" />
                      {verified ? "Verified" : "For verification"}
                    </button>
                  ) : (
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        verified
                          ? "bg-success text-success-foreground"
                          : "bg-highlight text-highlight-foreground"
                      }`}
                    >
                      <BadgeCheck className="size-3" />
                      {verified ? "Verified" : "For verification"}
                    </span>
                  )}
                  <VerificationMethodBadge record={a} />
                  <RecordSourceBadge value={a.recordSource} />
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setDeleting(a)}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 px-2 text-xs font-semibold text-muted-foreground hover:text-brand hover:underline"
                    >
                      <Trash2 className="size-3" /> Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#7A1C1C]/12 pt-2.5">
          <p className="text-[11px] text-muted-foreground">
            Showing {pageStart}–{pageEnd} of {rows.length.toLocaleString()}
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => changePage(currentPage - 1)}
              disabled={currentPage <= 1}
              className="rounded-xl border border-border px-2.5 py-1 text-[11px] font-semibold hover:bg-muted disabled:opacity-50"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => changePage(currentPage + 1)}
              disabled={currentPage >= pageCount}
              className="rounded-xl border border-border px-2.5 py-1 text-[11px] font-semibold hover:bg-muted disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {exporting && (
        <Modal
          title="Export alumni records"
          onClose={() => {
            setExporting(false);
            setConfirmingExport(false);
          }}
        >
          <div className="space-y-4">
            <p className="rounded-md border-l-4 border-highlight bg-muted/50 px-3 py-2 text-[11px] text-muted-foreground">
              Filter the alumni records to include in the CSV export. The count updates as you
              change the filters.
            </p>

            <div className="grid gap-3">
              <SearchableFilterSelect
                placeholder="All batch years"
                options={batchOptions}
                value={exportBatch}
                onChange={setExportBatch}
              />
              <CollegeCourseSelect
                stacked
                allowEmpty
                filterStyle
                college={exportCollege}
                course={exportCourse}
                onChange={({ college, course }) => {
                  setExportCollege(college);
                  setExportCourse(course);
                }}
              />
              <SearchableFilterSelect
                placeholder="All genders"
                options={exportGenderOptions}
                value={exportGender}
                onChange={setExportGender}
              />
            </div>

            <p className="text-xs text-muted-foreground">
              Showing <span className="font-semibold text-foreground">{exportRows.length}</span> of{" "}
              {alumni.length} alumni
            </p>

            <div className="max-h-[220px] overflow-y-auto rounded-lg border border-border">
              {exportRows.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                  No alumni match the selected filters.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {exportRows.map((a) => (
                    <li key={a.id} className="flex items-center gap-3 px-3 py-2">
                      <AvatarImage
                        userId={a.userId}
                        name={a.name}
                        initials={initials(a.name)}
                        avatarUrl={a.avatarUrl}
                        sizeClassName="size-8"
                        textClassName="text-[10px]"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-foreground">{a.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {a.course} · Batch {a.batch} · {a.gender}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => {
                  setExporting(false);
                  setConfirmingExport(false);
                }}
                className="rounded-md border border-border py-2.5 text-sm font-semibold text-foreground hover:border-brand"
              >
                Cancel
              </button>
              <button
                disabled={exportRows.length === 0}
                onClick={() => setConfirmingExport(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-brand py-2.5 text-sm font-semibold text-brand-foreground hover:bg-brand-dark disabled:opacity-40"
              >
                <FileSpreadsheet className="size-4" /> Export {exportRows.length} data from alumni
              </button>
            </div>

            {confirmingExport && (
              <div className="rounded-lg border border-brand/40 bg-brand/5 px-4 py-3">
                <p className="text-sm font-semibold text-foreground">
                  Are you sure you want to export?
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setConfirmingExport(false)}
                    className="rounded-md border border-border py-2.5 text-sm font-semibold text-foreground hover:border-brand"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleExport}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md bg-brand py-2.5 text-sm font-semibold text-brand-foreground hover:bg-brand-dark"
                  >
                    <FileSpreadsheet className="size-4" /> Yes, Export
                  </button>
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {canManage && importing && (
        <Modal title="Import alumni records" onClose={closeImport}>
          <div className="space-y-4">
            <p className="rounded-md border-l-4 border-highlight bg-muted/50 px-3 py-2 text-[11px] text-muted-foreground">
              Use import to add many alumni at once through a CSV file instead of encoding each
              record manually. All five registration phases are written to the database.
            </p>

            <div className="rounded-lg border border-border p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-brand">
                Instructions
              </p>
              <ol className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                <li>1. Download the official AlumTrack CSV template below.</li>
                <li>2. Fill in one row per alumnus. The template covers all five phases:</li>
              </ol>
              <ul className="mt-1.5 space-y-1 pl-4 text-xs text-muted-foreground">
                {CSV_INSTRUCTIONS.map((item) => (
                  <li key={item.phase}>
                    <span className="font-semibold text-foreground">{item.phase}</span> -{" "}
                    {item.detail}
                  </li>
                ))}
              </ul>
              <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                <li>
                  • Imported rows are marked{" "}
                  <span className="font-semibold text-foreground">verified</span> and can sign in
                  with the default password{" "}
                  <span className="font-semibold text-foreground">Alumtrack2026!</span>.
                </li>
                <li>
                  • Dates accept DD-MM-YYYY or YYYY-MM-DD. Last Name and First Name are required;
                  blank optional phases are skipped.
                </li>
                <li>
                  • Headers are matched automatically, so variants such as “Course” or “Contact
                  Number” also work. Rows with an existing email are updated instead of duplicated.
                </li>
              </ul>
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-semibold text-brand">
                  Recommended column order
                </summary>
                <p className="mt-2 break-words rounded bg-muted/60 px-2 py-1.5 text-[11px] text-muted-foreground">
                  {CSV_COLUMNS}
                </p>
              </details>
              <button
                type="button"
                onClick={downloadImportTemplate}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
              >
                <FileSpreadsheet className="size-3.5" /> Download CSV template
              </button>

              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-semibold text-brand">
                  Imported CSV files
                </summary>
                <div className="mt-2 max-h-40 overflow-y-auto rounded bg-muted/60 px-2 py-1.5">
                  {importHistory.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">No imported CSV files yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {importHistory.map((item) => (
                        <li
                          key={item.id}
                          className="text-[11px] leading-snug text-muted-foreground"
                        >
                          <span className="font-semibold text-foreground">{item.filename}</span>
                          {" · "}
                          {item.importedAt}
                          {" · "}
                          {item.createdRows + item.updatedRows} imported row
                          {item.createdRows + item.updatedRows === 1 ? "" : "s"}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border px-4 py-6 text-center transition-colors hover:border-brand">
              <Upload className="size-5 text-brand" />
              <span className="text-xs font-semibold text-foreground">
                {importFile ? "Choose a different CSV file" : "Upload CSV file"}
              </span>
              <span className="text-[11px] text-muted-foreground">
                Click to browse or drag and drop - .csv only, 1 to 1,000 rows per file.
              </span>
              <input
                key={importFile?.name ?? "empty"}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                disabled={importBusy}
                onChange={(event) => {
                  void handleImportFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>

            {importFile && (
              <div className="rounded-lg border border-brand/40 bg-brand/5 px-3 py-2 text-xs">
                <p className="font-semibold text-foreground">{importFile.name}</p>
                <p className="text-muted-foreground">
                  {(importFile.size / 1024).toFixed(1)} KB · about {importRowCount} data row
                  {importRowCount === 1 ? "" : "s"}
                </p>
              </div>
            )}

            {importResult && (
              <div
                role="status"
                className={`rounded-lg border px-3 py-2 text-xs ${
                  importResult.ok
                    ? "border-success/40 bg-success/10 text-foreground"
                    : "border-red-300 bg-red-50 text-red-700"
                }`}
              >
                <p className="font-semibold">{importResult.message}</p>
                {importResult.ok && (
                  <p className="mt-1 text-muted-foreground">
                    New accounts: {importResult.created} · Updated: {importResult.updated} · Rows
                    read: {importResult.totalRows}
                  </p>
                )}
                {importResult.errors.length > 0 && (
                  <div className="mt-2">
                    <p className="font-semibold">Rows that need attention:</p>
                    <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto">
                      {importResult.errors.slice(0, 10).map((message, index) => (
                        <li key={`${index}-${message}`}>{message}</li>
                      ))}
                    </ul>
                    {importResult.errors.length > 10 && (
                      <p className="mt-1">+{importResult.errors.length - 10} more…</p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={closeImport}
                disabled={importBusy}
                className="rounded-md border border-border py-2.5 text-sm font-semibold text-foreground hover:border-brand disabled:opacity-50"
              >
                {importResult?.ok ? "Close" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={() => void handleImport()}
                disabled={!importFile || importBusy}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-brand py-2.5 text-sm font-semibold text-brand-foreground hover:bg-brand-dark disabled:opacity-40"
              >
                {importBusy ? "Importing…" : "Confirm import"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {canManage && importing && (importBusy || importDone) && (
        <div
          role="alertdialog"
          aria-live="polite"
          aria-label={
            importDone ? "Import completed successfully" : "Importing alumni records, please wait"
          }
          className="fixed inset-0 z-[60] flex items-center justify-center bg-foreground/60 p-4"
        >
          <div className="w-full max-w-sm rounded-lg bg-card p-6 text-center shadow-xl">
            {importBusy ? (
              <>
                <Loader2 className="mx-auto size-10 animate-spin text-brand" />
                <p className="mt-4 text-sm font-bold text-foreground">
                  Importing records
                  {importProgress && importProgress.total > 0
                    ? `... ${importProgress.processed} / ${importProgress.total} rows (${Math.round(
                        (importProgress.processed / importProgress.total) * 100,
                      )}%)`
                    : "..."}
                </p>
                <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-brand transition-all duration-300"
                    style={{
                      width: `${
                        importProgress && importProgress.total > 0
                          ? Math.round((importProgress.processed / importProgress.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  Please do not close or refresh this tab. Records are uploaded in small batches.
                </p>
              </>
            ) : (
              <>
                <CheckCircle2 className="mx-auto size-10 text-success" />
                <p className="mt-4 text-sm font-bold text-foreground">
                  Import completed successfully!
                </p>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {importResult?.ok
                    ? `${importResult.created + importResult.updated} alumni records added/updated.`
                    : "Import finished."}
                </p>
                <button
                  type="button"
                  onClick={closeImport}
                  className="mt-5 w-full rounded-md bg-brand py-2.5 text-sm font-semibold text-brand-foreground hover:bg-brand-dark"
                >
                  OK
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {canManage && open && (
        <Modal
          wide
          title={editing ? "Edit alumni record" : "Add alumni record"}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        >
          <AdminRenderBoundary
            resetKey={editing?.id ?? "add"}
            onReset={() => {
              setAdding(false);
              setEditing(null);
            }}
            fallbackTitle="Could not render this alumni record."
          >
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!saving) void handleSave();
              }}
            >
              <ol className="flex flex-wrap gap-1.5">
                {PHASE_STEPS.map((s, i) => (
                  <li key={s}>
                    <button
                      type="button"
                      onClick={() => setStep(i)}
                      className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide transition-colors ${
                        i === step
                          ? "border-brand bg-brand text-brand-foreground"
                          : i < step
                            ? "border-success bg-success/10 text-success"
                            : "border-border text-muted-foreground hover:border-brand"
                      }`}
                    >
                      {i + 1}. {s}
                    </button>
                  </li>
                ))}
              </ol>

              {step === 0 && (
                <div className="space-y-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-brand">
                    Phase 1 - Personal details
                  </p>
                  <LabeledInput
                    label="Full name"
                    value={wizardFullName}
                    onChange={(value) => setWizardFullName(nameCase(value))}
                  />
                  <LabeledInput
                    label="MSU Student ID"
                    value={wizardIdNo}
                    onChange={(value) => {
                      const idNo = normalizeStudentId(value);
                      setWizardIdNo(idNo);
                      setWizardDegreeDetails((previous) => ({
                        ...previous,
                        "Baccalaureate Degree": {
                          ...(previous["Baccalaureate Degree"] ?? emptyDegreeDetail()),
                          schoolIdNo: idNo,
                        },
                      }));
                    }}
                    placeholder="e.g. 202316099"
                  />
                  <p className="-mt-2 text-xs text-muted-foreground">
                    9-digit MSU Main Campus ID (e.g., 202316099).
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="block">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Gender
                      </span>
                      <RoundedSelect
                        value={wizardGender}
                        onChange={setWizardGender}
                        hideLabel
                        ariaLabel="Gender"
                        placeholder="Select..."
                        options={[
                          { value: "", label: "Select..." },
                          { value: "Male", label: "Male" },
                          { value: "Female", label: "Female" },
                        ]}
                      />
                    </div>
                    <LabeledInput
                      label="Date of birth"
                      type="date"
                      value={wizardDob}
                      onChange={setWizardDob}
                    />
                    <LabeledInput label="Age" value={wizardAge} disabled />
                    <LabeledInput
                      label="Ethnicity / Tribe"
                      value={wizardEthnicity}
                      onChange={(value) => setWizardEthnicity(titleCase(value))}
                      placeholder="e.g. Maranao"
                    />
                  </div>
                  <LabeledInput
                    label="Place of birth"
                    value={wizardBirthPlace}
                    onChange={(value) => setWizardBirthPlace(titleCase(value))}
                    placeholder="Barangay, City/Municipality, Province"
                  />
                  <ReligionCombobox
                    label="Religious affiliation"
                    value={wizardReligion}
                    onChange={setWizardReligion}
                  />
                </div>
              )}

              {step === 1 && (
                <div className="space-y-6">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-brand">
                    Phase 2 - Address and contact details
                  </p>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-foreground">
                      Current address
                    </p>
                    <AddressFields value={currentAddress} onChange={setCurrentAddress} />
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-foreground">
                      Home address
                    </p>
                    <label className="mt-2 flex items-center gap-2 text-sm text-foreground">
                      <input
                        type="checkbox"
                        checked={sameAddress}
                        onChange={(e) => {
                          setSameAddress(e.target.checked);
                          if (e.target.checked) setHomeAddress(currentAddress);
                        }}
                        className="size-4 accent-brand"
                      />
                      Same as current address
                    </label>
                    {!sameAddress && (
                      <AddressFields value={homeAddress} onChange={setHomeAddress} />
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-foreground">
                      Contact details
                    </p>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      <CountryPhoneInput
                        label="Active mobile number"
                        value={wizardMobile}
                        onChange={setWizardMobile}
                        dialCode={mobileDialCode}
                        onDialCodeChange={setMobileDialCode}
                        placeholder="9XX XXX XXXX"
                      />
                      <LabeledInput
                        label="Active email address"
                        type="email"
                        value={wizardContactEmail}
                        onChange={setWizardContactEmail}
                      />
                      <LabeledInput
                        label="Akan email address"
                        type="email"
                        value={wizardAkanEmail}
                        onChange={setWizardAkanEmail}
                        placeholder="you@msumain.edu.ph"
                      />
                      <LabeledInput
                        label="Facebook account"
                        value={wizardFacebook}
                        onChange={setWizardFacebook}
                        placeholder="facebook.com/username"
                      />
                    </div>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-brand">
                    Phase 3 - Educational background
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Select every degree earned. Details are requested per degree. Baccalaureate
                    Degree is the primary (default) degree; Graduate and Post Graduate are used only
                    when Baccalaureate is not selected. Baccalaureate School ID No. is synced
                    from MSU Student ID in Phase 1; other school IDs remain in Phase 3.
                  </p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {DEGREE_TYPES.map((d) => (
                      <label
                        key={d}
                        className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-3 text-xs font-semibold transition-colors ${
                          degreeTypes.includes(d)
                            ? "border-brand bg-brand/5 text-brand"
                            : "border-border text-foreground hover:border-brand"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={degreeTypes.includes(d)}
                          onChange={() => toggleDegreeType(d)}
                          className="size-4 accent-brand"
                        />
                        {d}
                      </label>
                    ))}
                  </div>

                  {degreeTypes.length === 0 && (
                    <p className="rounded-md bg-muted px-4 py-3 text-xs text-muted-foreground">
                      Check at least one degree to continue.
                    </p>
                  )}

                  {DEGREE_TYPES.filter((d) => degreeTypes.includes(d)).map((d) => (
                    <div key={d} className="rounded-md border border-border p-4">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-brand">
                        {d}
                      </p>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <LabeledInput
                          label="School ID No."
                          value={d === "Baccalaureate Degree" ? wizardIdNo : (wizardDegreeDetails[d]?.schoolIdNo ?? "")}
                          onChange={(value) => {
                            if (d !== "Baccalaureate Degree") updateWizardDegree(d, "schoolIdNo", value);
                          }}
                          placeholder={d === "Baccalaureate Degree" ? "Synced with MSU Student ID" : "School ID No."}
                          disabled={d === "Baccalaureate Degree"}
                        />
                        {d === "Baccalaureate Degree" ? (
                          <CollegeCourseSelect
                            className="sm:col-span-2"
                            college={wizardDegreeDetails[d]?.college ?? ""}
                            course={wizardDegreeDetails[d]?.degree ?? ""}
                            onChange={({ college, course }) =>
                              updateWizardDegreeCollegeCourse(d, college, course)
                            }
                            collegeLabel="Name of College"
                            courseLabel="Degree / Course"
                            collegePlaceholder="Select college..."
                            coursePlaceholder="Select degree / course..."
                          />
                        ) : (
                          <div className="grid grid-cols-1 gap-4 sm:col-span-2 md:grid-cols-2">
                            <CollegeOnlySelect
                              label="Name of College"
                              value={wizardDegreeDetails[d]?.college ?? ""}
                              onChange={(value) => updateWizardDegree(d, "college", value)}
                              placeholder="Select college..."
                            />
                            <LabeledInput
                              label="Degree / Program"
                              value={wizardDegreeDetails[d]?.degree ?? ""}
                              onChange={(value) =>
                                updateWizardDegree(d, "degree", titleCase(value))
                              }
                              placeholder={
                                d === "Graduate Degree"
                                  ? "e.g. Master in English"
                                  : "e.g. Doctor of Philosophy"
                              }
                              inputClassName="rounded-xl"
                            />
                          </div>
                        )}
                        <LabeledInput
                          label="Major"
                          value={wizardDegreeDetails[d]?.major ?? ""}
                          onChange={(value) => updateWizardDegree(d, "major", titleCase(value))}
                        />
                        <LabeledInput
                          label="University / school attended"
                          value={wizardDegreeDetails[d]?.school ?? ""}
                          onChange={(value) => updateWizardDegree(d, "school", titleCase(value))}
                        />
                        <LabeledInput
                          label="University / school address"
                          value={wizardDegreeDetails[d]?.schoolAddress ?? ""}
                          onChange={(value) =>
                            updateWizardDegree(d, "schoolAddress", titleCase(value))
                          }
                        />
                        <LabeledInput
                          label="Date graduated"
                          type="date"
                          value={wizardDegreeDetails[d]?.graduatedOn ?? ""}
                          onChange={(value) => updateWizardDegree(d, "graduatedOn", value)}
                        />
                      </div>
                    </div>
                  ))}

                  <div className="rounded-md border-l-4 border-brand bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
                    Course, College, and Batch Year below are auto-synced from the primary degree
                    above - Baccalaureate first, then Graduate, then Post Graduate. Editing either
                    side updates the other; Batch Year is the year of that Date Graduated (e.g.
                    2015).
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <CollegeCourseSelect
                      className="sm:col-span-2"
                      college={wizardCollege}
                      course={wizardCourse}
                      onChange={handleWizardCollegeCourse}
                      collegeLabel="Name of College"
                      courseLabel="Degree / Course"
                      collegePlaceholder="Select college..."
                      coursePlaceholder="Select degree / course..."
                    />
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Batch year
                      </label>
                      <RoundedSelect
                        value={wizardBatch}
                        onChange={setWizardBatch}
                        hideLabel
                        ariaLabel="Batch year"
                        placeholder="Select batch year..."
                        options={[
                          { value: "", label: "Select batch year..." },
                          ...wizardBatchOptions.map((b) => ({ value: b, label: b })),
                        ]}
                      />
                    </div>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-brand">
                    Phase 4 - Employment (optional)
                  </p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <Radio
                      name="employment"
                      label="Currently unemployed"
                      checked={employed === "unemployed"}
                      onChange={() => setEmployed("unemployed")}
                    />
                    <Radio
                      name="employment"
                      label="Currently employed"
                      checked={employed === "employed"}
                      onChange={() => setEmployed("employed")}
                    />
                  </div>

                  {employed === "" && (
                    <p className="mt-3 rounded-md bg-muted px-4 py-3 text-xs text-muted-foreground">
                      Select an employment status to continue.
                    </p>
                  )}

                  {employed === "employed" && (
                    <div className="mt-4 space-y-4">
                      {wizardEmployments.map((employment, empIndex) => (
                        <div
                          key={employment.id ?? `emp-${empIndex}`}
                          className="space-y-3 rounded-md border border-border p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-brand">
                              Employment record {empIndex + 1}
                            </p>
                            <div className="flex items-center gap-3">
                              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                                <input
                                  type="checkbox"
                                  checked={employment.isCurrent}
                                  onChange={(event) =>
                                    setWizardEmployments((prev) =>
                                      prev.map((entry, i) =>
                                        recalcEmploymentDuration({
                                          ...entry,
                                          isCurrent: i === empIndex ? event.target.checked : false,
                                        }),
                                      ),
                                    )
                                  }
                                />
                                Current job
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  setWizardEmployments((prev) =>
                                    prev.filter((_, i) => i !== empIndex),
                                  )
                                }
                                className="rounded-md border border-destructive px-2 py-1 text-[11px] font-semibold text-destructive hover:bg-destructive/10"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <LabeledInput
                              label="Present / Past Position / Job"
                              value={employment.position}
                              onChange={(value) =>
                                setWizardEmployments((prev) =>
                                  prev.map((entry, i) =>
                                    i === empIndex
                                      ? { ...entry, position: titleCase(value) }
                                      : entry,
                                  ),
                                )
                              }
                            />
                            <LabeledInput
                              label="Present / Past Company / Agency Name"
                              value={employment.company}
                              onChange={(value) =>
                                setWizardEmployments((prev) =>
                                  prev.map((entry, i) =>
                                    i === empIndex
                                      ? { ...entry, company: titleCase(value) }
                                      : entry,
                                  ),
                                )
                              }
                            />
                            <LabeledInput
                              label="Company Address"
                              value={employment.companyAddress}
                              onChange={(value) =>
                                setWizardEmployments((prev) =>
                                  prev.map((entry, i) =>
                                    i === empIndex
                                      ? { ...entry, companyAddress: titleCase(value) }
                                      : entry,
                                  ),
                                )
                              }
                            />
                            <label className="block">
                              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                Date Employed
                              </span>
                              <input
                                type="date"
                                value={employment.dateEmployed}
                                onChange={(event) =>
                                  setWizardEmployments((prev) =>
                                    prev.map((entry, i) =>
                                      i === empIndex
                                        ? recalcEmploymentDuration({
                                            ...entry,
                                            dateEmployed: event.target.value,
                                          })
                                        : entry,
                                    ),
                                  )
                                }
                                className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-brand"
                              />
                            </label>
                            {employment.isCurrent ? (
                              <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                  Date Separated / End Date
                                </p>
                                <p className="mt-1 w-full rounded-xl border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
                                  Present
                                </p>
                              </div>
                            ) : (
                              <label className="block">
                                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                  Date Separated / End Date
                                </span>
                                <input
                                  type="date"
                                  value={employment.dateSeparated}
                                  onChange={(event) =>
                                    setWizardEmployments((prev) =>
                                      prev.map((entry, i) =>
                                        i === empIndex
                                          ? recalcEmploymentDuration({
                                              ...entry,
                                              dateSeparated: event.target.value,
                                            })
                                          : entry,
                                      ),
                                    )
                                  }
                                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-brand"
                                />
                              </label>
                            )}
                            <label className="block">
                              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                Length of Employment
                              </span>
                              <input
                                type="text"
                                readOnly
                                value={employment.lengthOfEmployment}
                                placeholder="Auto-computed"
                                className="mt-1 w-full rounded-xl border border-border bg-muted px-3 py-2 text-sm text-muted-foreground"
                              />
                            </label>
                            <LabeledInput
                              label="Years Assumed in Current Office / Agency"
                              value={employment.yearsInOffice}
                              onChange={(value) =>
                                setWizardEmployments((prev) =>
                                  prev.map((entry, i) =>
                                    i === empIndex ? { ...entry, yearsInOffice: value } : entry,
                                  ),
                                )
                              }
                              placeholder="e.g. 2"
                            />
                          </div>
                          <CheckRow
                            label="Location of Employment"
                            name={`location-${empIndex}`}
                            options={["Local", "Abroad"]}
                            value={employment.workLocation}
                            onChange={(value) =>
                              setWizardEmployments((prev) =>
                                prev.map((entry, i) =>
                                  i === empIndex ? { ...entry, workLocation: value } : entry,
                                ),
                              )
                            }
                          />
                          <CheckRow
                            label="Present Employment Sector"
                            name={`sector-${empIndex}`}
                            options={[
                              "Government",
                              "Non-Government / Private Institution",
                              "Freelance / Entrepreneurial",
                            ]}
                            value={employment.sector}
                            onChange={(value) =>
                              setWizardEmployments((prev) =>
                                prev.map((entry, i) =>
                                  i === empIndex ? { ...entry, sector: value } : entry,
                                ),
                              )
                            }
                          />
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setWizardEmployments((prev) => [
                            ...prev,
                            {
                              position: "",
                              company: "",
                              companyAddress: "",
                              lengthOfEmployment: "",
                              dateEmployed: "",
                              dateSeparated: "",
                              yearsInOffice: "",
                              workLocation: "",
                              sector: "",
                              isCurrent: prev.length === 0,
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-brand px-3 py-2 text-xs font-semibold text-brand hover:bg-brand hover:text-brand-foreground"
                      >
                        <Plus className="size-3.5" /> Add employment record
                      </button>
                    </div>
                  )}
                </div>
              )}

              {step === 4 && (
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-brand">
                    Phase 5 - Organization / group affiliation (optional)
                  </p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <Radio
                      name="affiliation"
                      label="Not involved in any organization"
                      checked={affiliated === "no"}
                      onChange={() => setAffiliated("no")}
                    />
                    <Radio
                      name="affiliation"
                      label="Involved in an organization / group"
                      checked={affiliated === "yes"}
                      onChange={() => setAffiliated("yes")}
                    />
                  </div>

                  {affiliated === "" && (
                    <p className="mt-3 rounded-md bg-muted px-4 py-3 text-xs text-muted-foreground">
                      Select an option to continue.
                    </p>
                  )}

                  {affiliated === "yes" && (
                    <div className="mt-4 space-y-4">
                      {wizardOrganizations.map((organization, orgIndex) => (
                        <div
                          key={organization.id ?? `org-${orgIndex}`}
                          className="space-y-3 rounded-md border border-border p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-brand">
                              Organization {orgIndex + 1}
                            </p>
                            <button
                              type="button"
                              onClick={() =>
                                setWizardOrganizations((prev) =>
                                  prev.filter((_, i) => i !== orgIndex),
                                )
                              }
                              className="rounded-md border border-destructive px-2 py-1 text-[11px] font-semibold text-destructive hover:bg-destructive/10"
                            >
                              Remove
                            </button>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                            <LabeledInput
                              label="Group / Organization Name"
                              value={organization.name}
                              onChange={(value) =>
                                setWizardOrganizations((prev) =>
                                  prev.map((entry, i) =>
                                    i === orgIndex
                                      ? {
                                          ...entry,
                                          name: titleCase(value),
                                          organizationType: isReligiousOrganizationName(value)
                                            ? "Non-secular"
                                            : entry.organizationType,
                                        }
                                      : entry,
                                  ),
                                )
                              }
                            />
                            <OrganizationTypeSelect
                              value={organization.organizationType}
                              onChange={(value) =>
                                setWizardOrganizations((prev) =>
                                  prev.map((entry, i) =>
                                    i === orgIndex ? { ...entry, organizationType: value } : entry,
                                  ),
                                )
                              }
                            />
                            <LabeledInput
                              label="Group / Organization Address"
                              value={organization.address}
                              onChange={(value) =>
                                setWizardOrganizations((prev) =>
                                  prev.map((entry, i) =>
                                    i === orgIndex
                                      ? { ...entry, address: titleCase(value) }
                                      : entry,
                                  ),
                                )
                              }
                            />
                            <LabeledInput
                              label="Position"
                              value={organization.position}
                              onChange={(value) =>
                                setWizardOrganizations((prev) =>
                                  prev.map((entry, i) =>
                                    i === orgIndex
                                      ? { ...entry, position: titleCase(value) }
                                      : entry,
                                  ),
                                )
                              }
                            />
                            <CountryPhoneInput
                              label="Contact No."
                              value={organization.contactNo}
                              onChange={(value) =>
                                setWizardOrganizations((prev) =>
                                  prev.map((entry, i) =>
                                    i === orgIndex ? { ...entry, contactNo: value } : entry,
                                  ),
                                )
                              }
                              dialCode={orgDialCode}
                              onDialCodeChange={setOrgDialCode}
                            />
                            <LabeledInput
                              label="Email Address"
                              type="email"
                              value={organization.email}
                              onChange={(value) =>
                                setWizardOrganizations((prev) =>
                                  prev.map((entry, i) =>
                                    i === orgIndex ? { ...entry, email: value } : entry,
                                  ),
                                )
                              }
                            />
                            <LabeledInput
                              label="Membership Since"
                              type="date"
                              value={organization.memberSince}
                              onChange={(value) =>
                                setWizardOrganizations((prev) =>
                                  prev.map((entry, i) =>
                                    i === orgIndex ? { ...entry, memberSince: value } : entry,
                                  ),
                                )
                              }
                            />
                          </div>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setWizardOrganizations((prev) => [
                            ...prev,
                            {
                              name: "",
                              address: "",
                              position: "",
                              contactNo: "",
                              email: "",
                              memberSince: "",
                              organizationType: "Secular",
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-brand px-3 py-2 text-xs font-semibold text-brand hover:bg-brand hover:text-brand-foreground"
                      >
                        <Plus className="size-3.5" /> Add another organization
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  disabled={step === 0}
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                  className="rounded-md border border-border py-2.5 text-sm font-semibold text-foreground hover:border-brand disabled:opacity-40"
                >
                  Back
                </button>
                {step < PHASE_STEPS.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setStep((s) => s + 1)}
                    className="rounded-md bg-brand py-2.5 text-sm font-semibold text-brand-foreground hover:bg-brand-dark"
                  >
                    Next phase
                  </button>
                ) : (
                  <PrimaryButton type="submit" disabled={saving}>
                    {saving ? "Saving…" : "Save changes"}
                  </PrimaryButton>
                )}
              </div>
            </form>
          </AdminRenderBoundary>
        </Modal>
      )}

      {viewing && (
        <AlumniProfileDetailsErrorBoundary resetKey={viewing.id} onReset={() => setViewing(null)}>
          <Modal wide title="Alumni Profile Details" onClose={() => setViewing(null)}>
            <div className="space-y-4">
              <div className="md:col-span-2 flex items-center gap-3 rounded-lg border-t-4 border-brand bg-card p-4">
                <ProfileAvatar
                  userId={safeNumber(viewing.userId, 0)}
                  name={safeString(viewing.name)}
                  initials={initials(safeString(viewing.name))}
                  avatarUrl={viewing.avatarUrl ? safeString(viewing.avatarUrl) : null}
                  sizeClassName="size-14"
                  textClassName="text-sm"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-foreground">
                    {safeString(viewing.name).trim() || "-"}
                  </p>
                  <p className="text-xs text-muted-foreground">ID No. {idNumber(viewing)}</p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="size-3 text-brand" />{" "}
                    {safeString(viewing.region).trim() || "-"}
                  </p>
                </div>
                <div className="ml-auto shrink-0 text-right">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                      viewing.verified
                        ? "bg-success text-success-foreground"
                        : "bg-highlight text-highlight-foreground"
                    }`}
                  >
                    {viewing.verified
                      ? "Verified"
                      : viewing.verificationStatus === "rejected"
                        ? "Rejected"
                        : "For verification"}
                  </span>
                  <VerificationMethodBadge record={viewing} />
                  <div className="mt-1 flex justify-end">
                    <RecordSourceBadge value={viewing.recordSource} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: "Batch", value: safeString(viewing.batch).trim() || "-" },
                  {
                    label: "Degrees",
                    value: String(Array.isArray(viewing.education) ? viewing.education.length : 0),
                  },
                  { label: "Registered", value: safeFormatDate(viewing.createdAt) },
                ].map((s) => (
                  <div key={s.label} className="rounded-lg border border-border bg-card p-3">
                    <p className="text-base font-bold text-foreground">{s.value}</p>
                    <p className="text-[11px] text-muted-foreground">{s.label}</p>
                  </div>
                ))}
              </div>

              <div className="columns-1 md:columns-2 gap-4">
                <MiniCard icon={UserRound} title="Personal details">
                  <Row label="Full name" value={viewing.name} />
                  <Row label="Gender" value={viewing.gender} />
                  <Row label="Date of birth" value={safeFormatDate(viewing.birthDate)} />
                  <Row label="Age" value={safeString(viewing.age).trim() || "-"} />
                  <Row label="Ethnicity / Tribe" value={viewing.ethnicity} />
                  <Row label="Place of birth" value={viewing.birthPlace} />
                  <Row label="Religious affiliation" value={viewing.religion} />
                </MiniCard>

                <MiniCard icon={MapPin} title="Addresses">
                  <p className="pt-1 text-[11px] font-bold uppercase tracking-wide text-brand">
                    Present address
                  </p>
                  <AddressBreakdown
                    parts={viewing.currentAddressParts}
                    fallback={viewing.currentAddress}
                  />
                  <p className="mt-3 border-t border-border pt-3 text-[11px] font-bold uppercase tracking-wide text-brand">
                    Home address
                  </p>
                  <AddressBreakdown
                    parts={viewing.homeAddressParts}
                    fallback={viewing.homeAddress}
                  />
                </MiniCard>

                <MiniCard icon={Phone} title="Contact details">
                  <Row
                    label="Mobile number"
                    value={
                      viewing.mobileNumber
                        ? formatPhoneDisplay(safeString(viewing.mobileNumber))
                        : ""
                    }
                  />
                  <Row label="Email address" value={viewing.contactEmail || viewing.email} />
                  <Row label="Akan email address" value={viewing.akanEmail} />
                  <Row label="Facebook account" value={viewing.facebook} />
                </MiniCard>

                {(() => {
                  const proofs = viewing.supportingProofs?.length
                    ? viewing.supportingProofs
                    : viewing.supportingProofUrl
                      ? [
                          {
                            url: viewing.supportingProofUrl,
                            name: viewing.supportingProofName ?? "",
                            type: (viewing.supportingProofType ?? "application/pdf") as
                              | "image/jpeg"
                              | "image/png"
                              | "application/pdf",
                            size: viewing.supportingProofSize ?? 0,
                          },
                        ]
                      : [];
                  if (proofs.length === 0) return null;
                  return (
                    <MiniCard icon={GraduationCap} title="Supporting Proof">
                      <div className="grid gap-2 sm:grid-cols-2">
                        {proofs.map((proof, index) => (
                          <a
                            key={`${safeString(proof.url)}-${index}`}
                            href={safeString(proof.url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs font-semibold text-brand hover:border-brand hover:bg-muted"
                          >
                            <Download className="size-3.5 shrink-0" />
                            <span className="min-w-0">
                              <span className="block">Proof {index + 1}</span>
                              <span className="block truncate font-normal text-muted-foreground">
                                {safeString(proof.name).trim() || safeString(proof.type)}
                              </span>
                            </span>
                          </a>
                        ))}
                      </div>
                    </MiniCard>
                  );
                })()}

            <MiniCard icon={GraduationCap} title="Education">
                  {!Array.isArray(viewing.education) || viewing.education.length === 0 ? (
                    <p className="rounded-md bg-muted px-3 py-2">
                      No education records submitted yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {viewing.education.map((record, index) => (
                        <div
                          key={`${safeString(record?.degree)}-${index}`}
                          className="rounded-md border-l-2 border-brand bg-muted/40 p-3"
                        >
                          <p className="font-semibold text-foreground">
                            {safeString(record?.degree).trim() || "-"}
                          </p>
                          <p>
                            {safeString(record?.college).trim() ||
                              safeString(viewing.college).trim() ||
                              "-"}
                          </p>
                          {safeString(record?.schoolIdNo).trim() && (
                            <p>School ID No. {safeString(record.schoolIdNo)}</p>
                          )}
                          <p>
                            Batch {safeString(viewing.batch).trim() || "-"} ·{" "}
                            {safeString(record?.school).trim() || "-"}
                          </p>
                          <p className="text-[11px]">
                            {safeString(record?.level).trim() || "-"}
                            {safeString(record?.major).trim()
                              ? ` · ${safeString(record.major)}`
                              : ""}
                            {safeString(record?.graduatedOn).trim()
                              ? ` · Graduated ${safeFormatDate(record.graduatedOn)}`
                              : ""}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </MiniCard>

                <MiniCard icon={Briefcase} title="Employment">
                  {!Array.isArray(viewing.employment) || viewing.employment.length === 0 ? (
                    <p className="rounded-md bg-muted px-3 py-2">
                      Employment status: {safeString(viewing.status).trim() || "-"}. No employment
                      record submitted.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {viewing.employment.map((record, index) => (
                        <div
                          key={`${safeString(record?.position)}-${index}`}
                          className={`rounded-md p-3 ${
                            record?.isCurrent
                              ? "border-l-4 border-success bg-success/10"
                              : "border-l-2 border-border bg-muted/40"
                          }`}
                        >
                          <p className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                            {safeString(record?.position).trim() || "Position not provided"}
                            {record?.isCurrent && (
                              <span className="rounded-full bg-success px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success-foreground">
                                Current job
                              </span>
                            )}
                          </p>
                          <p>{safeString(record?.company).trim() || "Company not provided"}</p>
                          <p className="text-[11px]">
                            {[record?.sector, record?.workLocation, record?.yearsInOffice]
                              .map((part) => safeString(part).trim())
                              .filter(Boolean)
                              .join(" · ") || "Sector and location not provided"}
                          </p>
                          {safeString(record?.companyAddress).trim() && (
                            <p className="text-[11px]">{safeString(record.companyAddress)}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </MiniCard>

                <MiniCard icon={Users} title="Organization">
                  {!Array.isArray(viewing.organizations) || viewing.organizations.length === 0 ? (
                    <p className="rounded-md bg-muted px-3 py-2">
                      No organization or group affiliation on record.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {viewing.organizations.map((record, index) => (
                        <div
                          key={`${safeString(record?.name)}-${index}`}
                          className="rounded-md border-l-4 border-success bg-success/10 p-3"
                        >
                          <p className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                            {safeString(record?.name).trim() || "-"}
                            <span className="rounded-full bg-success px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success-foreground">
                              Affiliated
                            </span>
                          </p>
                          <p>
                            {safeString(record?.position).trim() || "Member"}
                            {safeString(record?.memberSince).trim()
                              ? ` · since ${safeFormatDate(record.memberSince)}`
                              : ""}
                          </p>
                          <p className="text-[11px]">
                            {[record?.address, record?.email]
                              .map((part) => safeString(part).trim())
                              .filter(Boolean)
                              .join(" · ") || "No contact details provided"}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </MiniCard>
              </div>
              <div
                className={
                  "flex flex-row items-center justify-between sm:justify-end gap-3 w-full" +
                  (canManage ? "" : "")
                }
              >
                <button
                  type="button"
                  onClick={() => setViewing(null)}
                  className="inline-flex items-center justify-center flex-1 sm:flex-initial sm:min-w-[120px] px-4 sm:px-6 py-2.5 whitespace-nowrap rounded-md border border-border text-sm font-semibold text-foreground hover:border-brand"
                >
                  Close
                </button>
                {canManage && (
                  <>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={viewing.verified === true}
                      onClick={() => setVerificationTarget(sanitizeAlumniRecord(viewing))}
                      disabled={busyId === safeNumber(viewing.id, 0)}
                      className="inline-flex items-center justify-center flex-1 gap-1.5 rounded-md border border-brand px-4 py-2.5 text-sm font-semibold text-brand hover:bg-brand hover:text-brand-foreground disabled:opacity-50 sm:flex-initial"
                    >
                      <BadgeCheck className="size-3.5" />
                      {viewing.verified ? "Unverify" : "Verify"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const safeRecord = sanitizeAlumniRecord(viewing);
                        setStep(0);
                        initWizard(safeRecord);
                        setEditing(safeRecord);
                        setViewing(null);
                      }}
                      className="inline-flex items-center justify-center flex-1 sm:flex-initial sm:min-w-[140px] px-4 sm:px-6 py-2.5 whitespace-nowrap gap-1.5 rounded-md bg-brand text-sm font-semibold text-brand-foreground hover:bg-brand-dark"
                    >
                      <Pencil className="size-3.5" /> Edit Profile
                    </button>
                  </>
                )}
              </div>
            </div>
          </Modal>
        </AlumniProfileDetailsErrorBoundary>
      )}
      {verificationTarget && (
        <VerificationConfirmationModal
          record={verificationTarget}
          busy={busyId === verificationTarget.id}
          onCancel={() => setVerificationTarget(null)}
          onConfirm={() =>
            void confirmVerificationChange(verificationTarget, !verificationTarget.verified)
          }
        />
      )}

      {canManage && deleting && (
        <Modal title="Delete alumni record" onClose={() => setDeleting(null)}>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete {deleting.lastName || deleting.name}&apos;s record? This
            permanently deletes the alumni account, profile, and all related records from the
            database.
          </p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              onClick={() => setDeleting(null)}
              disabled={busyId === deleting.id}
              className="rounded-md border border-border py-2.5 text-sm font-semibold text-foreground hover:border-brand disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={() => void handleDelete(deleting)}
              disabled={busyId === deleting.id}
              className="rounded-md bg-brand py-2.5 text-sm font-semibold text-brand-foreground hover:bg-brand-dark disabled:opacity-60"
            >
              {busyId === deleting.id ? "Deleting…" : "Delete record"}
            </button>
          </div>
        </Modal>
      )}
    </AdminShell>
  );
}

function VerificationConfirmationModal({
  record,
  busy,
  onCancel,
  onConfirm,
}: {
  record: Alumnus;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const verified = record?.verified === true;
  const displayName = safeString(record?.name).trim() || "-";
  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-foreground/50 p-4"
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="verification-confirm-title"
        aria-busy={busy}
        className="w-full max-w-md rounded-xl border-t-4 border-brand bg-card p-6 shadow-2xl"
      >
        <h3 id="verification-confirm-title" className="text-base font-bold text-foreground">
          {verified ? "Confirm Unverification" : "Confirm Verification"}
        </h3>
        <p className="mt-3 text-sm font-medium text-foreground">
          {verified
            ? `Are you sure you want to unverify ${displayName}?`
            : `Are you sure you want to verify ${displayName}?`}
        </p>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          {verified
            ? "This alumnus will return to For Verification status and will be blocked from logging in until verified again."
            : "This alumnus will be marked as Verified and allowed to log in to the Alumnus portal."}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-md border border-border py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-brand disabled:cursor-not-allowed disabled:opacity-50"
          >
            No
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`rounded-md py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              verified
                ? "bg-[#C99A2E] text-[#2B2827] hover:bg-[#B38726]"
                : "bg-[#4A6B53] text-white hover:bg-[#3A5641]"
            }`}
          >
            {busy ? "Saving…" : "Yes"}
          </button>
        </div>
      </div>
    </div>
  );
}

function MiniCard({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof GraduationCap;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="h-fit w-full break-inside-avoid mb-4 rounded-lg border border-border bg-card p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Icon className="size-4 text-brand" /> {title}
      </p>
      <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">{children}</div>
    </div>
  );
}

/** Complete address breakdown in fixed order: Country → Province → City → Barangay → Street → Block → House. */
function AddressBreakdown({
  parts,
  fallback = "",
}: {
  parts: AddressInput | undefined;
  fallback?: string;
}) {
  const address = safeObject(parts);
  const rows: Array<[string, unknown]> = [
    ["Country", safeField(address, "country")],
    ["Province / State", safeField(address, "province")],
    ["City / Municipality", safeField(address, "city")],
    ["Subdivision / Barangay", safeField(address, "subdivision")],
    ["Street", safeField(address, "street")],
    ["Block", safeField(address, "block")],
    ["House No.", safeField(address, "houseNo")],
    ["Zip Code", safeField(address, "zipCode")],
  ];
  const hasParts = rows.some(([, value]) => safeString(value).trim());
  const fallbackText = safeString(fallback).trim();
  if (!hasParts && fallbackText) return <Row label="Address" value={fallbackText} />;
  return (
    <>
      {rows.map(([label, value]) => (
        <Row key={label} label={label} value={safeString(value).trim() || "-"} />
      ))}
    </>
  );
}

function Row({ label, value }: { label: string; value: unknown }) {
  const rendered = safeString(value).trim() || "-";
  return (
    <p className="flex flex-wrap justify-between gap-2">
      <span>{safeString(label)}</span>
      <span className="font-semibold text-foreground">{rendered}</span>
    </p>
  );
}

function Radio({
  name,
  label,
  checked,
  onChange,
}: {
  name: string;
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-3 text-sm font-medium transition-colors ${
        checked
          ? "border-brand bg-brand/5 text-brand"
          : "border-border text-foreground hover:border-brand"
      }`}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="size-4 accent-brand"
      />
      {label}
    </label>
  );
}

function CheckRow({
  label,
  name,
  options,
  value,
  onChange,
}: {
  label: string;
  name: string;
  options: string[];
  value?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o}
            className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm text-foreground hover:border-brand ${
              value === o ? "border-brand bg-brand/5 text-brand" : "border-border"
            }`}
          >
            <input
              type="radio"
              name={name}
              checked={value === o}
              onChange={() => onChange?.(o)}
              className="size-4 accent-brand"
            />
            {o}
          </label>
        ))}
      </div>
    </div>
  );
}
