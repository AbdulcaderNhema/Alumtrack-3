import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { PrivacyConsentModal } from "@/components/privacy-consent-modal";
import { CountryPhoneInput, dialCodeForCountry } from "@/components/country-phone-input";

import { AddressFields } from "@/components/address-fields";
import { CollegeCourseSelect, CollegeOnlySelect } from "@/components/college-course-select";
import { OrganizationTypeSelect } from "@/components/organization-type-select";
import { isReligiousOrganizationName, type OrganizationType } from "@/lib/organization-type";
import { RoundedSelect } from "@/components/rounded-select";
import { ReligionCombobox } from "@/components/religion-select";

import { calculateAge } from "@/lib/profile-format";
import { nameCase, titleCase, uppercaseClean, digitsOnly } from "@/lib/input-format";
import { formatDuration, yearsAssumed } from "@/lib/employment-duration";
import { registerAlumni } from "@/lib/registration.functions";
import {
  EDUCATION_LEVELS,
  primaryEducationRecord,
  priorityBatchYear,
  type AddressInput,
  type EducationInput,
  type EducationLevel,
  type RegistrationInput,
  type SupportingProof,
} from "@/lib/registration.types";
import {
  GLOBAL_ID_BLOCKED_MESSAGE,
  isValidMsuStudentId,
  MSU_STUDENT_ID_FORMAT_MESSAGE,
  MSU_STUDENT_ID_HELPER_TEXT,
  normalizeStudentId,
  TIER_1_MATCH_MESSAGE,
  TIER_2_MATCH_MESSAGE,
  TIER_3_BLOCK_MESSAGE,
  TIER_4_PROOF_CALLOUT,
  TIER_4_PROOF_REQUIRED_MESSAGE,
} from "@/lib/student-id";

export const Route = createFileRoute("/register")({
  head: () => ({
    meta: [
      { title: "Alumni Registration - AlumTrack MSU Main Campus" },
      {
        name: "description",
        content:
          "Register your MSU Main Campus alumni profile in five phases: personal details, address and contacts, education, employment, and organization affiliation.",
      },
      { property: "og:title", content: "Alumni Registration - AlumTrack" },
      {
        property: "og:description",
        content: "Create your MSU Main Campus alumni profile in five guided phases.",
      },
    ],
  }),
  component: RegisterPage,
});

const PHASES = [
  "Personal Details",
  "Address & Contact",
  "Educational Background",
  "Employment",
  "Organization Affiliation",
] as const;

const DEGREES = EDUCATION_LEVELS;

type DegreeDetail = Omit<EducationInput, "level">;

type EmploymentForm = {
  isCurrent: boolean;
  position: string;
  company: string;
  companyAddress: string;
  lengthOfEmployment: string;
  dateEmployed: string;
  dateSeparated: string;
  yearsInOffice: string;
  workLocation: "" | "Local" | "Abroad";
  sector:
    "" | "Government" | "Non-Government / Private Institution" | "Freelance / Entrepreneurial";
};

type OrganizationForm = {
  name: string;
  address: string;
  position: string;
  contactNo: string;
  email: string;
  memberSince: string;
  organizationType: OrganizationType;
};

type FormState = {
  idNo: string;
  firstName: string;
  middleName: string;
  lastName: string;
  gender: "" | "Male" | "Female";
  birthDate: string;
  ethnicity: string;
  birthPlace: string;
  religion: string;
  accountEmail: string;
  password: string;
  confirmPassword: string;
  sameAddress: boolean;
  currentAddress: AddressInput;
  homeAddress: AddressInput;
  mobileNumber: string;
  contactEmail: string;
  akanEmail: string;
  facebook: string;
  degrees: EducationLevel[];
  degreeDetails: Partial<Record<EducationLevel, DegreeDetail>>;
  employmentStatus: "" | "employed" | "unemployed";
  employment: EmploymentForm;
  affiliated: "" | "yes" | "no";
  organization: OrganizationForm;
};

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

function emptyDegree(): DegreeDetail {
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

function emptyEmployment(): EmploymentForm {
  return {
    isCurrent: true,
    position: "",
    company: "",
    companyAddress: "",
    lengthOfEmployment: "",
    dateEmployed: "",
    dateSeparated: "",
    yearsInOffice: "",
    workLocation: "",
    sector: "",
  };
}

function emptyOrganization(): OrganizationForm {
  return {
    name: "",
    address: "",
    position: "",
    contactNo: "",
    email: "",
    memberSince: "",
    organizationType: "Secular",
  };
}

function initialForm(): FormState {
  return {
    idNo: "",
    firstName: "",
    middleName: "",
    lastName: "",
    gender: "",
    birthDate: "",
    ethnicity: "",
    birthPlace: "",
    religion: "",
    accountEmail: "",
    password: "",
    confirmPassword: "",
    sameAddress: false,
    currentAddress: emptyAddress(),
    homeAddress: emptyAddress(),
    mobileNumber: "",
    contactEmail: "",
    akanEmail: "",
    facebook: "",
    degrees: [],
    degreeDetails: {},
    employmentStatus: "",
    employment: emptyEmployment(),
    affiliated: "",
    organization: emptyOrganization(),
  };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function trim(value: string): string {
  return value.trim();
}

type MatchState = { matchType: string; message: string };

const IDLE_MATCH: MatchState = { matchType: "idle", message: "" };

function phase1IdentityError(form: FormState, match: MatchState, proofs: File[]): string | null {
  if (!trim(form.idNo)) return "Enter your MSU Student ID.";
  if (!isValidMsuStudentId(trim(form.idNo))) return MSU_STUDENT_ID_FORMAT_MESSAGE;
  if (match.matchType === "claimed_duplicate") {
    return match.message || GLOBAL_ID_BLOCKED_MESSAGE;
  }
  if (match.matchType === "tier_identity_failed") {
    return TIER_3_BLOCK_MESSAGE;
  }
  if (match.matchType === "tier_unlisted") {
    if (proofs.length < 2 || proofs.length > 4) return TIER_4_PROOF_REQUIRED_MESSAGE;
  }
  return null;
}

function validateStep(step: number, form: FormState, match: MatchState = IDLE_MATCH, proofs: File[] = []): string | null {
  if (step === 0) {
    if (!trim(form.idNo)) return "Enter your MSU Student ID.";
    if (!isValidMsuStudentId(trim(form.idNo))) return MSU_STUDENT_ID_FORMAT_MESSAGE;
    if (!trim(form.firstName)) return "Enter your first name.";
    if (!trim(form.lastName)) return "Enter your last name.";
    if (!form.gender) return "Select your gender.";
    if (!form.birthDate) return "Enter your date of birth.";
    if (!trim(form.ethnicity)) return "Enter your ethnicity or tribe.";
    if (!trim(form.birthPlace)) return "Enter your place of birth.";
    if (!trim(form.religion)) return "Enter your religious affiliation.";
    if (!EMAIL_PATTERN.test(trim(form.accountEmail)))
      return "Enter a valid email address for your account.";
    if (form.password.length < 8) return "Use at least 8 characters for your password.";
    if (form.password !== form.confirmPassword) return "The passwords do not match.";
    return phase1IdentityError(form, match, proofs);
  }

  if (step === 1) {
    if (
      !trim(form.currentAddress.country) ||
      !trim(form.currentAddress.province) ||
      !trim(form.currentAddress.city)
    )
      return "Complete the country, province or state, and city of your current address.";
    if (
      !form.sameAddress &&
      (!trim(form.homeAddress.country) ||
        !trim(form.homeAddress.province) ||
        !trim(form.homeAddress.city))
    )
      return "Complete the country, province or state, and city of your home address.";
    if (!trim(form.mobileNumber)) return "Enter your active mobile number.";
    if (!EMAIL_PATTERN.test(trim(form.contactEmail))) return "Enter a valid active email address.";
    if (form.akanEmail && !EMAIL_PATTERN.test(trim(form.akanEmail)))
      return "Enter a valid Akan email address or leave it blank.";
    return null;
  }

  if (step === 2) {
    if (form.degrees.length === 0) return "Select at least one degree you have earned.";

    for (const level of form.degrees) {
      const detail = form.degreeDetails[level] ?? emptyDegree();
      if (!trim(detail.degree)) return `Enter the degree for ${level}.`;
      if (!trim(detail.major)) return `Enter the major for ${level}.`;
      if (!trim(detail.college)) return `Enter the college for ${level}.`;
      if (!trim(detail.school)) return `Enter the school attended for ${level}.`;
      if (!trim(detail.schoolAddress)) return `Enter the school address for ${level}.`;
      if (!detail.graduatedOn) return `Enter the graduation date for ${level}.`;
    }
    return null;
  }

  if (step === 3 && form.employmentStatus === "employed") {
    if (!trim(form.employment.position)) return "Enter your present position or job.";
    if (!trim(form.employment.company)) return "Enter your present company or agency.";
    if (!form.employment.workLocation) return "Select your employment location.";
    if (!form.employment.sector) return "Select your present employment sector.";
    return null;
  }

  if (step === 4 && form.affiliated === "yes") {
    if (!trim(form.organization.name)) return "Enter the organization or group name.";
    if (form.organization.email && !EMAIL_PATTERN.test(trim(form.organization.email)))
      return "Enter a valid organization email address or leave it blank.";
  }

  return null;
}

function buildPayload(form: FormState, supportingProofs: SupportingProof[] = []): RegistrationInput {
  const employmentStatus =
    form.employmentStatus === "employed"
      ? "employed"
      : form.employmentStatus === "unemployed"
        ? "unemployed"
        : "unknown";

  return {
    idNo: normalizeStudentId(trim(form.idNo)),
    firstName: trim(form.firstName),
    middleName: trim(form.middleName),
    lastName: trim(form.lastName),
    gender: form.gender as RegistrationInput["gender"],
    birthDate: form.birthDate,
    ethnicity: trim(form.ethnicity),
    birthPlace: trim(form.birthPlace),
    religion: trim(form.religion),
    accountEmail: trim(form.accountEmail),
    password: form.password,
    sameAddress: form.sameAddress,
    currentAddress: form.currentAddress,
    homeAddress: form.sameAddress ? form.currentAddress : form.homeAddress,
    mobileNumber: trim(form.mobileNumber),
    contactEmail: trim(form.contactEmail) || trim(form.accountEmail),
    akanEmail: trim(form.akanEmail),
    facebook: trim(form.facebook),
    education: [...form.degrees]
      .sort((a, b) => DEGREES.indexOf(a) - DEGREES.indexOf(b))
      .map((level) => ({
        level,
        ...(form.degreeDetails[level] ?? emptyDegree()),
        ...(level === "Baccalaureate Degree" ? { schoolIdNo: normalizeStudentId(form.idNo) } : {}),
      })),
    employmentStatus,
    employment:
      employmentStatus === "employed"
        ? {
            position: trim(form.employment.position),
            company: trim(form.employment.company),
            companyAddress: trim(form.employment.companyAddress),
            lengthOfEmployment: trim(form.employment.lengthOfEmployment),
            yearsInOffice: trim(form.employment.yearsInOffice),
            workLocation: form.employment.workLocation,
            sector: form.employment.sector,
          }
        : null,
    organization:
      form.affiliated === "yes"
        ? {
            name: trim(form.organization.name),
            address: trim(form.organization.address),
            position: trim(form.organization.position),
            contactNo: trim(form.organization.contactNo),
            email: trim(form.organization.email),
            memberSince: form.organization.memberSince,
            organizationType: form.organization.organizationType,
          }
        : null,
    supportingProof: supportingProofs[0] ?? null,
    supportingProofs,
  };
}

const SUPPORTING_PROOF_TYPES = new Set(["image/jpeg", "image/png", "application/pdf"]);
const SUPPORTING_PROOF_EXTENSIONS = /\.(jpe?g|png|pdf)$/i;
const SUPPORTING_PROOF_MAX_BYTES = 30 * 1024 * 1024;

function validateSupportingProof(file: File): string | null {
  const extensionValid = SUPPORTING_PROOF_EXTENSIONS.test(file.name);
  const typeValid = SUPPORTING_PROOF_TYPES.has(file.type) || (!file.type && extensionValid);
  if (!typeValid || !extensionValid) return "Choose a JPG, PNG, or PDF supporting proof file.";
  if (file.size === 0) return "The selected supporting proof file is empty.";
  if (file.size > SUPPORTING_PROOF_MAX_BYTES) return "Supporting proof must be 30 MB or smaller.";
  return null;
}

async function uploadSupportingProof(file: File): Promise<SupportingProof> {
  const validation = validateSupportingProof(file);
  if (validation) throw new Error(validation);
  const formData = new FormData();
  formData.append("file", file);
  const response = await fetch("/api/register/supporting-proof", { method: "POST", body: formData });
  const result = (await response.json().catch(() => null)) as
    | { ok?: boolean; proof?: SupportingProof; message?: string }
    | null;
  if (!response.ok || !result?.ok || !result.proof) throw new Error(result?.message ?? "Supporting proof could not be uploaded.");
  return result.proof;
}

function RegisterPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [privacyAccepted, setPrivacyAccepted] = useState<boolean>(false);
  const [mobileDialCode, setMobileDialCode] = useState("+63");
  const [orgDialCode, setOrgDialCode] = useState("+63");
  useEffect(() => {
    try { setPrivacyAccepted(window.sessionStorage.getItem("privacy_accepted") === "true"); } catch { /* ignore */ }
  }, []);
  const [form, setForm] = useState<FormState>(initialForm);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [doneMessage, setDoneMessage] = useState("");
  const [supportingProofFiles, setSupportingProofFiles] = useState<File[]>([]);
  const proofInputRef = useRef<HTMLInputElement | null>(null);
  const [matchState, setMatchState] = useState<MatchState>(IDLE_MATCH);
  const [matchChecking, setMatchChecking] = useState(false);

  // Append newly selected proof files to the existing list (max 4). Keeping the
  // native input hidden removes the unstyled "No file chosen" browser text.
  const addSupportingProofFiles = (selected: File[]) => {
    if (selected.length === 0) return;
    const invalid = selected.map(validateSupportingProof).find(Boolean);
    if (invalid) {
      setError(invalid);
      return;
    }
    const merged = [...supportingProofFiles];
    for (const file of selected) {
      const duplicate = merged.some(
        (existing) =>
          existing.name === file.name &&
          existing.size === file.size &&
          existing.lastModified === file.lastModified,
      );
      if (!duplicate) merged.push(file);
    }
    if (merged.length > 4) {
      setError("You can upload a maximum of 4 supporting proof files.");
      return;
    }
    setSupportingProofFiles(merged);
    setError(null);
  };

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((previous) => ({ ...previous, [key]: value }));

  const updateStudentId = (value: string) => {
    const idNo = normalizeStudentId(value);
    setForm((previous) => ({
      ...previous,
      idNo,
      degreeDetails: {
        ...previous.degreeDetails,
        "Baccalaureate Degree": {
          ...(previous.degreeDetails["Baccalaureate Degree"] ?? emptyDegree()),
          schoolIdNo: idNo,
        },
      },
    }));
  };

  // Real-time OARCC cross-match. The registration server repeats every check;
  // this badge is advisory and cannot grant verification by itself.
  useEffect(() => {
    const idNo = normalizeStudentId(form.idNo);
    const firstName = form.firstName.trim();
    const middleName = form.middleName.trim();
    const lastName = form.lastName.trim();

    if (!idNo) {
      setMatchState(IDLE_MATCH);
      return;
    }
    if (!isValidMsuStudentId(idNo)) {
      setMatchState({ matchType: "invalid_format", message: MSU_STUDENT_ID_FORMAT_MESSAGE });
      return;
    }
    if (!firstName || !lastName || !form.birthDate) {
      setMatchState(IDLE_MATCH);
      return;
    }

    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch("/api/auth/verify-alumni-match", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id_no: idNo,
              first_name: firstName,
              middle_name: middleName,
              last_name: lastName,
              birth_date: form.birthDate,
              batch_year: Number(priorityBatchYear(selectedEducation)) || null,
            }),
            signal: controller.signal,
          });
          const result = (await response.json().catch(() => null)) as { ok?: boolean; matchType?: string; message?: string } | null;
          if (!active) return;
          setMatchState({ matchType: result?.matchType ?? "idle", message: result?.message ?? "" });
        } catch (caught) {
          if (active && !(caught instanceof DOMException && caught.name === "AbortError")) {
            setMatchState({ matchType: "unavailable", message: "OARCC records could not be checked right now." });
          }
        }
      })();
    }, 350);

    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [form.idNo, form.firstName, form.middleName, form.lastName, form.birthDate]);

  const setAccountEmail = (value: string) =>
    setForm((previous) => ({
      ...previous,
      accountEmail: value,
      contactEmail:
        previous.contactEmail === "" || previous.contactEmail === previous.accountEmail
          ? value
          : previous.contactEmail,
    }));

  const updateAddress = (target: "currentAddress" | "homeAddress", next: AddressInput) =>
    setForm((previous) => ({ ...previous, [target]: next }));

  const updateEmployment = <K extends keyof EmploymentForm>(field: K, value: EmploymentForm[K]) =>
    setForm((previous) => ({
      ...previous,
      employment: { ...previous.employment, [field]: value },
    }));

  // Auto-computed Length of Employment + Years Assumed from Date Employed / Date Separated.
  const empCurrent = form.employment.isCurrent;
  const empStart = form.employment.dateEmployed;
  const empEnd = form.employment.dateSeparated;
  useEffect(() => {
    if (!empStart) return;
    const duration = formatDuration(empStart, empCurrent ? null : empEnd, empCurrent);
    setForm((previous) => ({ ...previous, employment: { ...previous.employment, lengthOfEmployment: duration } }));
    if (empCurrent) {
      const years = yearsAssumed(empStart, null, true);
      if (years) setForm((previous) => ({ ...previous, employment: { ...previous.employment, yearsInOffice: years } }));
    } else if (empEnd) {
      const years = yearsAssumed(empStart, empEnd, false);
      if (years) setForm((previous) => ({ ...previous, employment: { ...previous.employment, yearsInOffice: years } }));
    }
  }, [empStart, empEnd, empCurrent]);

  const updateOrganization = <K extends keyof OrganizationForm>(
    field: K,
    value: OrganizationForm[K],
  ) =>
    setForm((previous) => ({
      ...previous,
      organization: { ...previous.organization, [field]: value },
    }));

  const toggleDegree = (level: EducationLevel) =>
    setForm((previous) => {
      const selected = previous.degrees.includes(level);
      return {
        ...previous,
        degrees: selected
          ? previous.degrees.filter((item) => item !== level)
          : [...previous.degrees, level],
        degreeDetails: {
          ...previous.degreeDetails,
          [level]: previous.degreeDetails[level] ?? emptyDegree(),
        },
      };
    });

  const updateDegree = (level: EducationLevel, field: keyof DegreeDetail, value: string) =>
    setForm((previous) => ({
      ...previous,
      degreeDetails: {
        ...previous.degreeDetails,
        [level]: { ...(previous.degreeDetails[level] ?? emptyDegree()), [field]: value },
      },
    }));

  const updateDegreeCollegeCourse = (level: EducationLevel, college: string, course: string) =>
    setForm((previous) => ({
      ...previous,
      degreeDetails: {
        ...previous.degreeDetails,
        [level]: {
          ...(previous.degreeDetails[level] ?? emptyDegree()),
          college,
          degree: course,
        },
      },
    }));

  const last = step === PHASES.length - 1;
  const computedAge = form.birthDate ? calculateAge(form.birthDate) : "";
  const proofRequired = matchState.matchType === "tier_unlisted";

  // Phase 3 dedup + Batch Year auto-sync (live preview of what the server
  // stores in `alumni_profiles.course / college / batch_year`): Course and
  // College come from the primary degree (Baccalaureate first, then
  // Graduate, then Post Graduate) and Batch Year is the Year component of
  // that primary Date Graduated, falling back in the same priority when the
  // Baccalaureate date is missing. No separate Course/College/Batch inputs
  // are needed, so the user cannot enter conflicting values.
  const selectedEducation = form.degrees.map((level) => ({
    level,
    ...(form.degreeDetails[level] ?? emptyDegree()),
  }));
  const primaryEducation = primaryEducationRecord(selectedEducation);
  const syncedBatchYear = priorityBatchYear(selectedEducation);
  const syncedCourse = primaryEducation?.degree.trim() || "-";
  const syncedCollege = primaryEducation?.college.trim() || "-";

  const runMatchCheck = async (): Promise<MatchState> => {
    const idNo = normalizeStudentId(form.idNo);
    if (!isValidMsuStudentId(idNo)) {
      const next = { matchType: "invalid_format", message: MSU_STUDENT_ID_FORMAT_MESSAGE };
      setMatchState(next);
      return next;
    }
    if (!form.firstName.trim() || !form.lastName.trim() || !form.birthDate) {
      const next = IDLE_MATCH;
      setMatchState(next);
      return next;
    }

    setMatchChecking(true);
    try {
      const response = await fetch("/api/auth/verify-alumni-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id_no: idNo,
          first_name: form.firstName.trim(),
          middle_name: form.middleName.trim(),
          last_name: form.lastName.trim(),
          birth_date: form.birthDate,
          batch_year: Number(priorityBatchYear(selectedEducation)) || null,
        }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; matchType?: string; message?: string } | null;
      const next: MatchState = { matchType: result?.matchType ?? "unavailable", message: result?.message ?? "" };
      setMatchState(next);
      return next;
    } catch {
      const next: MatchState = { matchType: "unavailable", message: "OARCC records could not be checked right now." };
      setMatchState(next);
      return next;
    } finally {
      setMatchChecking(false);
    }
  };

  const goToStep = async (target: number) => {
    if (target <= step) {
      setStep(target);
      setError(null);
      return;
    }

    const freshMatch = step === 0 ? await runMatchCheck() : matchState;
    for (let index = step; index < target; index += 1) {
      const message = validateStep(index, form, freshMatch, supportingProofFiles);
      if (message) {
        setStep(index);
        setError(message);
        return;
      }
    }

    setStep(target);
    setError(null);
  };

  const goNext = async () => {
    const freshMatch = step === 0 ? await runMatchCheck() : matchState;
    const message = validateStep(step, form, freshMatch, supportingProofFiles);
    if (message) {
      setError(message);
      return;
    }
    setError(null);
    setStep((current) => Math.min(PHASES.length - 1, current + 1));
  };

  const submit = async () => {
    const freshMatch = await runMatchCheck();
    for (let index = 0; index < PHASES.length; index += 1) {
      const message = validateStep(index, form, freshMatch, supportingProofFiles);
      if (message) {
        setStep(index);
        setError(message);
        return;
      }
    }

    for (const proof of supportingProofFiles) {
      const proofError = validateSupportingProof(proof);
      if (proofError) {
        setStep(0);
        setError(proofError);
        return;
      }
    }

    setError(null);
    setPending(true);

    try {
      const uploadedProofs: SupportingProof[] = [];
      for (const proof of supportingProofFiles) uploadedProofs.push(await uploadSupportingProof(proof));
      const result = await registerAlumni({ data: buildPayload(form, uploadedProofs) });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setDoneMessage(result.message);
      setDone(true);
    } catch (caught) {
      console.error(caught);
      setError("We could not submit your registration right now. Please try again.");
    } finally {
      setPending(false);
    }
  };

  if (done) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-success text-success-foreground">
          <Check className="size-7" />
        </span>
        <h1 className="mt-6 text-2xl font-bold text-foreground">Registration submitted!</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {doneMessage ||
            "Your account is currently under review by the OARCC Admin team. Please wait for verification before logging in."}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Registered email:{" "}
          <span className="font-semibold text-foreground">{form.accountEmail}</span>
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            to="/login"
            className="inline-flex rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground hover:bg-brand-dark"
          >
            Go to Login
          </Link>
          <Link
            to="/"
            className="inline-flex rounded-lg border border-border px-5 py-2.5 text-sm font-semibold text-foreground hover:border-brand"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  if (!privacyAccepted) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <PrivacyConsentModal
          onAccept={() => {
            setPrivacyAccepted(true);
            try { window.sessionStorage.setItem("privacy_accepted", "true"); } catch { /* ignore */ }
          }}
          onDecline={() => void navigate({ to: "/" })}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="flex items-center gap-3">
        <BrandMark className="h-12 w-12 shrink-0 sm:h-14 sm:w-14" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Alumni Registration</h1>
          <p className="text-sm text-muted-foreground">
            Complete all five phases - from personal details and contacts to education, employment,
            and organization affiliation - to create your verified AlumTrack profile.
          </p>
        </div>
      </div>

      <ol className="mt-8 grid gap-2 sm:grid-cols-5">
        {PHASES.map((phase, index) => (
          <li key={phase}>
            <button
              type="button"
              onClick={() => void goToStep(index)}
              className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors ${
                index === step
                  ? "border-brand bg-brand text-brand-foreground"
                  : index < step
                    ? "border-success/40 bg-success/10 text-foreground"
                    : "border-border bg-card text-muted-foreground hover:border-brand"
              }`}
            >
              <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] opacity-80">
                Phase {index + 1}
              </span>
              <span className="block text-xs font-semibold leading-snug">{phase}</span>
            </button>
          </li>
        ))}
      </ol>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (last) void submit();
          else void goNext();
        }}
        className="mt-6 rounded-xl border-t-4 border-brand bg-card p-6 shadow-sm sm:p-8"
      >
        {error && (
          <p
            role="alert"
            className="mb-5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        {step === 0 && (
          <Section title="Phase 1 - Personal Details">
            <div className="mb-7 rounded-lg border border-border bg-muted/40 p-4">
              <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-brand">
                Account access
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                You will use this email and password to sign in after registration.
              </p>
              <div className="mt-3">
                <Grid>
                  <Field
                    label="Email Address"
                    type="email"
                    autoComplete="email"
                    value={form.accountEmail}
                    onChange={setAccountEmail}
                    placeholder="you@example.com"
                    required
                  />
                  <Field
                    label="Password"
                    type="password"
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(value) => update("password", value)}
                    placeholder="At least 8 characters"
                    required
                  />
                  <Field
                    label="Confirm Password"
                    type="password"
                    autoComplete="new-password"
                    value={form.confirmPassword}
                    onChange={(value) => update("confirmPassword", value)}
                    placeholder="Re-enter your password"
                    required
                  />
                </Grid>
              </div>
            </div>

            <Grid>
              <Field
                label="MSU Student ID"
                value={form.idNo}
                onChange={updateStudentId}
                placeholder="e.g. 202316099"
                required
              />
              <p className="-mt-2 text-xs leading-relaxed text-muted-foreground sm:col-span-2">
                {MSU_STUDENT_ID_HELPER_TEXT}
              </p>
              <Field
                label="Last Name"
                value={form.lastName}
                onChange={(value) => update("lastName", nameCase(value))}
                required
              />
              <Field
                label="First Name"
                value={form.firstName}
                onChange={(value) => update("firstName", nameCase(value))}
                required
              />
              <Field
                label="Middle Name (Optional)"
                value={form.middleName}
                onChange={(value) => update("middleName", nameCase(value))}
              />
              <Select
                label="Gender"
                value={form.gender}
                onChange={(value) => update("gender", value as FormState["gender"])}
                options={["Male", "Female"]}
                required
              />
              <Field
                label="Date of Birth"
                type="date"
                value={form.birthDate}
                onChange={(value) => update("birthDate", value)}
                required
              />
              <Field
                label="Age"
                value={computedAge}
                onChange={() => undefined}
                readOnly
                placeholder="Computed from date of birth"
              />
              <Field
                label="Ethnicity / Tribe"
                value={form.ethnicity}
                onChange={(value) => update("ethnicity", titleCase(value))}
                placeholder="e.g. Maranao"
                required
              />
              <Field
                label="Place of Birth"
                value={form.birthPlace}
                onChange={(value) => update("birthPlace", titleCase(value))}
                placeholder="Barangay, City/Municipality, Province"
                required
              />
              <ReligionCombobox
                label="Religious Affiliation"
                value={form.religion}
                onChange={(value) => update("religion", value)}
                required
              />
            </Grid>

            {matchState.matchType === "tier_full_match" && (
              <p role="status" className="mt-4 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm font-semibold text-success">
                {matchState.message || TIER_1_MATCH_MESSAGE}
              </p>
            )}
            {matchState.matchType === "tier_partial_name_match" && (
              <p role="alert" className="mt-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
                {matchState.message || TIER_2_MATCH_MESSAGE}
              </p>
            )}
            {matchState.matchType === "claimed_duplicate" && (
              <p role="alert" className="mt-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
                {matchState.message || GLOBAL_ID_BLOCKED_MESSAGE}
              </p>
            )}
            {matchState.matchType === "tier_identity_failed" && (
              <p role="alert" className="mt-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
                {matchState.message || TIER_3_BLOCK_MESSAGE}
              </p>
            )}
            {matchState.matchType === "invalid_format" && matchState.message && (
              <p className="mt-4 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
                {matchState.message}
              </p>
            )}

            <div
              className={`mt-4 rounded-lg p-4 ${
                proofRequired ? "border border-red-500 bg-red-50/70" : "border border-border bg-muted/30"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <label htmlFor="supporting-proof" className={`text-sm font-bold ${proofRequired ? "text-red-700" : "text-foreground"}`}>
                    {proofRequired ? "Supporting Proof (Required - Upload 2 to 4 Files)*" : "Supporting Proof (Optional)"}
                  </label>
                  <p className={`mt-1 text-xs ${proofRequired ? "font-medium text-red-700" : "text-muted-foreground"}`}>
                    {proofRequired
                      ? "JPG, PNG, or PDF, up to 30 MB each."
                      : "School ID, Alumni ID, Diploma, or TOR - JPG, PNG, or PDF, up to 30 MB."}
                  </p>
                </div>
                {proofRequired && <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-600" aria-hidden="true" />}
              </div>

              {proofRequired && (
                <p role="alert" className="mt-3 rounded-md border border-red-300 bg-white/70 px-3 py-2 text-xs leading-relaxed text-red-700">
                  {TIER_4_PROOF_CALLOUT}
                </p>
              )}

              <input
                ref={proofInputRef}
                id="supporting-proof"
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                onChange={(event) => {
                  addSupportingProofFiles(Array.from(event.currentTarget.files ?? []));
                  event.currentTarget.value = "";
                }}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
              />

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                {supportingProofFiles.length < 4 && (
                  <button
                    type="button"
                    onClick={() => proofInputRef.current?.click()}
                    className="inline-flex items-center rounded-md border border-brand bg-brand px-3 py-2 text-xs font-semibold text-brand-foreground transition-colors hover:bg-brand-dark"
                  >
                    {supportingProofFiles.length === 0 ? "+ Add File" : "+ Add More Files"}
                  </button>
                )}
                <p
                  className={`text-xs font-semibold ${
                    proofRequired
                      ? supportingProofFiles.length >= 2
                        ? "text-success"
                        : "text-red-700"
                      : "text-muted-foreground"
                  }`}
                >
                  {proofRequired
                    ? `${supportingProofFiles.length} / 4 files uploaded - minimum 2 required`
                    : `${supportingProofFiles.length} / 4 files uploaded`}
                </p>
              </div>

              {supportingProofFiles.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {supportingProofFiles.map((file, index) => (
                    <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 rounded-md border border-border bg-card px-3 py-2 text-xs text-foreground">
                      <span className="min-w-0 truncate">{file.name}</span>
                      <button
                        type="button"
                        onClick={() => setSupportingProofFiles((files) => files.filter((_, fileIndex) => fileIndex !== index))}
                        aria-label={`Remove ${file.name}`}
                        className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-red-600"
                      >
                        <X className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {matchChecking && <p className="mt-3 text-xs text-muted-foreground">Checking OARCC records…</p>}
            </div>
          </Section>
        )}

        {step === 1 && (
          <div className="space-y-8">
            <Section title="Phase 2 - Current Address">
              <AddressFields
                value={form.currentAddress}
                onChange={(next) => updateAddress("currentAddress", next)}
              />
            </Section>
            <Section title="Home Address">
              <label className="mb-4 flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={form.sameAddress}
                  onChange={(event) => update("sameAddress", event.target.checked)}
                  className="size-4 accent-brand"
                />
                Same as current address
              </label>
              {!form.sameAddress && (
                <AddressFields
                  value={form.homeAddress}
                  onChange={(next) => updateAddress("homeAddress", next)}
                />
              )}
            </Section>
            <Section title="Contact Details">
              <Grid>
                <CountryPhoneInput
                  label="Active Mobile Number"
                  value={form.mobileNumber}
                  onChange={(value) => update("mobileNumber", value)}
                  dialCode={mobileDialCode}
                  onDialCodeChange={setMobileDialCode}
                  required
                />
                <Field
                  label="Active Email Address"
                  type="email"
                  value={form.contactEmail}
                  onChange={(value) => update("contactEmail", value)}
                  required
                />
                <Field
                  label="Akan Email Address"
                  type="email"
                  value={form.akanEmail}
                  onChange={(value) => update("akanEmail", value)}
                  placeholder="you@msumain.edu.ph"
                />
                <Field
                  label="Facebook Account"
                  value={form.facebook}
                  onChange={(value) => update("facebook", value)}
                  placeholder="facebook.com/username"
                />
              </Grid>
            </Section>
          </div>
        )}

        {step === 2 && (
          <Section title="Phase 3 - Educational Background">
            <p className="mb-3 text-sm text-muted-foreground">
              Select every degree you have earned. Details are requested per degree. Baccalaureate
              Degree is the primary (default) degree; Graduate and Post Graduate are only used when
              Baccalaureate is not selected. Baccalaureate School ID No. is synced from
              MSU Student ID in Phase 1; other school IDs remain in Phase 3.
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {DEGREES.map((degree) => (
                <label
                  key={degree}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-3 text-sm font-medium transition-colors ${
                    form.degrees.includes(degree)
                      ? "border-brand bg-brand/5 text-brand"
                      : "border-border text-foreground hover:border-brand"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={form.degrees.includes(degree)}
                    onChange={() => toggleDegree(degree)}
                    className="size-4 accent-brand"
                  />
                  {degree}
                </label>
              ))}
            </div>

            {form.degrees.length === 0 && (
              <p className="mt-6 rounded-lg bg-muted px-4 py-3 text-sm text-muted-foreground">
                Check at least one degree to continue.
              </p>
            )}

            {DEGREES.filter((degree) => form.degrees.includes(degree)).map((degree) => {
              const detail = form.degreeDetails[degree] ?? emptyDegree();
              return (
                <div key={degree} className="mt-6 rounded-lg border border-border p-5">
                  <h3 className="mb-4 text-sm font-bold uppercase tracking-wide text-brand">
                    {degree}
                  </h3>
                  <Grid>
                    <Field
                      label="School ID No."
                      value={degree === "Baccalaureate Degree" ? form.idNo : detail.schoolIdNo}
                      onChange={(value) => {
                        if (degree !== "Baccalaureate Degree") updateDegree(degree, "schoolIdNo", value);
                      }}
                      placeholder={degree === "Baccalaureate Degree" ? "Synced with MSU Student ID" : "School ID No."}
                      readOnly={degree === "Baccalaureate Degree"}
                    />
                    {degree === "Baccalaureate Degree" ? (
                      <CollegeCourseSelect
                        className="sm:col-span-2"
                        college={detail.college}
                        course={detail.degree}
                        onChange={({ college, course }) =>
                          updateDegreeCollegeCourse(degree, college, course)
                        }
                        collegeLabel="Name of College"
                        courseLabel="Degree / Course"
                      />
                    ) : (
                      <div className="grid grid-cols-1 gap-4 sm:col-span-2 md:grid-cols-2">
                        <CollegeOnlySelect
                          label="Name of College"
                          value={detail.college}
                          onChange={(value) => updateDegree(degree, "college", value)}
                          placeholder="Select college..."
                        />
                        <Field
                          label="Degree / Program"
                          value={detail.degree}
                          onChange={(value) => updateDegree(degree, "degree", value)}
                          placeholder={
                            degree === "Graduate Degree"
                              ? "e.g. Master in English"
                              : "e.g. Doctor of Philosophy"
                          }
                          inputClassName="rounded-xl"
                        />
                      </div>
                    )}
                    <Field
                      label="Major"
                      value={detail.major}
                      onChange={(value) => updateDegree(degree, "major", titleCase(value))}
                      required
                    />
                    <Field
                      label="University / School Attended"
                      value={detail.school}
                      onChange={(value) => updateDegree(degree, "school", titleCase(value))}
                      required
                    />
                    <Field
                      label="University / School Address"
                      value={detail.schoolAddress}
                      onChange={(value) => updateDegree(degree, "schoolAddress", titleCase(value))}
                      required
                    />
                    <Field
                      label="Date Graduated"
                      type="date"
                      value={detail.graduatedOn}
                      onChange={(value) => updateDegree(degree, "graduatedOn", value)}
                      required
                    />
                  </Grid>
                </div>
              );
            })}

            <div className="mt-6 rounded-lg border-l-4 border-brand bg-muted/40 p-4">
              <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-brand">
                Auto-synced directory details
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Course, College, and Batch Year are copied automatically from your primary degree -
                Baccalaureate first, then Graduate, then Post Graduate. Batch Year is the year of
                that Date Graduated (e.g. 2015). You do not need to enter them again.
              </p>
              <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Course (from Degree)
                  </dt>
                  <dd className="mt-0.5 font-semibold text-foreground">{syncedCourse}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    College
                  </dt>
                  <dd className="mt-0.5 font-semibold text-foreground">{syncedCollege}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Batch Year (auto-synced)
                  </dt>
                  <dd className="mt-0.5 font-semibold text-foreground">{syncedBatchYear || "-"}</dd>
                </div>
              </dl>
            </div>
          </Section>
        )}

        {step === 3 && (
          <Section title="Phase 4 - Employment (Optional)">
            <div className="grid gap-2 sm:grid-cols-2">
              <Radio
                name="employment"
                label="Currently Unemployed"
                checked={form.employmentStatus === "unemployed"}
                onChange={() => update("employmentStatus", "unemployed")}
              />
              <Radio
                name="employment"
                label="Currently Employed"
                checked={form.employmentStatus === "employed"}
                onChange={() => update("employmentStatus", "employed")}
              />
            </div>

            {form.employmentStatus === "employed" && (
              <div className="mt-6 space-y-5 rounded-lg border border-border p-5">
                <label className="mb-2 flex items-center gap-2 text-xs font-semibold text-foreground">
                  <input
                    type="checkbox"
                    checked={form.employment.isCurrent}
                    onChange={(event) => updateEmployment("isCurrent", event.target.checked)}
                    className="size-4 accent-brand"
                  />
                  Current job
                </label>
                <Grid>
                  <Field
                    label="Present Position / Job"
                    value={form.employment.position}
                    onChange={(value) => updateEmployment("position", titleCase(value))}
                    required
                  />
                  <Field
                    label="Present Company / Agency Name"
                    value={form.employment.company}
                    onChange={(value) => updateEmployment("company", titleCase(value))}
                    required
                  />
                  <Field
                    label="Company Address"
                    value={form.employment.companyAddress}
                    onChange={(value) => updateEmployment("companyAddress", titleCase(value))}
                  />
                  <Field
                    label="Date Employed"
                    type="date"
                    value={form.employment.dateEmployed}
                    onChange={(value) => updateEmployment("dateEmployed", value)}
                  />
                  {form.employment.isCurrent ? (
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Date Separated / End Date</p>
                      <p className="mt-2 rounded-xl border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">Present</p>
                    </div>
                  ) : (
                    <Field
                      label="Date Separated / End Date"
                      type="date"
                      value={form.employment.dateSeparated}
                      onChange={(value) => updateEmployment("dateSeparated", value)}
                    />
                  )}
                  <Field
                    label="Length of Employment"
                    value={form.employment.lengthOfEmployment}
                    onChange={(value) => updateEmployment("lengthOfEmployment", value)}
                    placeholder="Auto-computed"
                    readOnly
                  />
                  <Field
                    label="Years Assumed in Current Office / Agency"
                    value={form.employment.yearsInOffice}
                    onChange={(value) => updateEmployment("yearsInOffice", value)}
                    placeholder="e.g. 2"
                  />
                </Grid>
                <ChoiceRow
                  label="Location of Employment"
                  options={["Local", "Abroad"]}
                  value={form.employment.workLocation}
                  onChange={(value) =>
                    updateEmployment("workLocation", value as EmploymentForm["workLocation"])
                  }
                />
                <ChoiceRow
                  label="Present Employment Sector"
                  options={[
                    "Government",
                    "Non-Government / Private Institution",
                    "Freelance / Entrepreneurial",
                  ]}
                  value={form.employment.sector}
                  onChange={(value) =>
                    updateEmployment("sector", value as EmploymentForm["sector"])
                  }
                />
              </div>
            )}
          </Section>
        )}

        {step === 4 && (
          <Section title="Phase 5 - Organization / Group Affiliation (Optional)">
            <div className="grid gap-2 sm:grid-cols-2">
              <Radio
                name="affiliation"
                label="Not involved in any organization"
                checked={form.affiliated === "no"}
                onChange={() => update("affiliated", "no")}
              />
              <Radio
                name="affiliation"
                label="Involved in an organization / group"
                checked={form.affiliated === "yes"}
                onChange={() => update("affiliated", "yes")}
              />
            </div>

            {form.affiliated === "yes" && (
              <div className="mt-6 rounded-lg border border-border p-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  <Field
                    label="ORGANIZATION NAME"
                    value={form.organization.name}
                    onChange={(value) => {
                      updateOrganization("name", titleCase(value));
                      if (isReligiousOrganizationName(value)) {
                        updateOrganization("organizationType", "Non-secular");
                      }
                    }}
                    required
                  />
                  <OrganizationTypeSelect
                    value={form.organization.organizationType}
                    onChange={(value) => updateOrganization("organizationType", value)}
                  />
                  <Field
                    label="ORGANIZATION ADDRESS"
                    value={form.organization.address}
                    onChange={(value) => updateOrganization("address", titleCase(value))}
                  />
                  <Field
                    label="Position"
                    value={form.organization.position}
                    onChange={(value) => updateOrganization("position", titleCase(value))}
                  />
                  <CountryPhoneInput
                    label="Contact No."
                    value={form.organization.contactNo}
                    onChange={(value) => updateOrganization("contactNo", value)}
                    dialCode={orgDialCode}
                    onDialCodeChange={setOrgDialCode}
                  />
                  <Field
                    label="Email Address"
                    type="email"
                    value={form.organization.email}
                    onChange={(value) => updateOrganization("email", value)}
                  />
                  <Field
                    label="Membership Since"
                    type="date"
                    value={form.organization.memberSince}
                    onChange={(value) => updateOrganization("memberSince", value)}
                  />
                </div>
              </div>
            )}
          </Section>
        )}

        <div className="mt-8 flex items-center justify-between border-t border-border pt-6">
          <button
            type="button"
            disabled={step === 0 || pending}
            onClick={() => setStep((current) => Math.max(0, current - 1))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-brand hover:text-brand disabled:opacity-40"
          >
            <ChevronLeft className="size-4" /> Back
          </button>
          <p className="hidden text-xs text-muted-foreground sm:block">
            Phase {step + 1} of {PHASES.length}
          </p>
          <button
            type="submit"
            disabled={pending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-70"
          >
            {pending && <Loader2 className="size-4 animate-spin" />}
            {pending ? "Submitting..." : last ? "Submit Registration" : "Next"}
            {!last && !pending && <ChevronRight className="size-4" />}
          </button>
        </div>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already registered?{" "}
        <Link to="/login" className="font-semibold text-brand hover:underline">
          Sign in here
        </Link>
      </p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-5 border-l-4 border-brand pl-3 text-lg font-bold text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2">{children}</div>;
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <label className="text-xs font-semibold uppercase tracking-wide text-foreground">
      {children}
    </label>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  required,
  readOnly,
  autoComplete,
  inputClassName,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  required?: boolean;
  readOnly?: boolean;
  autoComplete?: string;
  inputClassName?: string;
}) {
  return (
    <div>
      <Label>
        {label}
        {required && <span className="ml-0.5 text-brand">*</span>}
      </Label>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        readOnly={readOnly}
        autoComplete={autoComplete}
        className={`mt-2 w-full border border-border bg-background px-3 py-2 text-sm outline-none focus:border-brand ${
          inputClassName ?? "rounded-xl"
        } ${readOnly ? "cursor-not-allowed bg-muted text-muted-foreground" : ""}`}
      />
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
  required,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  required?: boolean;
}) {
  return (
    <div>
      <Label>
        {label}
        {required && <span className="ml-0.5 text-brand">*</span>}
      </Label>
      <div className="mt-2">
        <RoundedSelect
          value={value}
          onChange={onChange}
          placeholder="Select..."
          hideLabel
          ariaLabel={label}
          required={required === true}
          options={options.map((option) => ({ value: option, label: option }))}
        />
      </div>
    </div>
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
      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-3 text-sm font-medium transition-colors ${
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

function ChoiceRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option}
            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
              value === option
                ? "border-brand bg-brand/5 text-brand"
                : "border-border text-foreground hover:border-brand"
            }`}
          >
            <input
              type="radio"
              name={label}
              checked={value === option}
              onChange={() => onChange(option)}
              className="size-4 accent-brand"
            />
            {option}
          </label>
        ))}
      </div>
    </div>
  );
}
