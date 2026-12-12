import type { AddressInput } from "./registration.types";

export type VerificationStatus = "pending" | "verified" | "rejected";
export type ProfileEmploymentStatus = "employed" | "unemployed" | "unknown";

/** Three-tier administrator hierarchy: head > standard > viewer. */
export type AdminAccountRole = "head" | "standard" | "viewer";

export type AdminAccount = {
  id: number;
  email: string;
  fullName: string;
  role: AdminAccountRole;
  active: boolean;
  createdAt: string;
  lastLogin: string;
  /** True for the signed-in administrator; blocks self-demotion controls in the UI. */
  isSelf: boolean;
};

export type AdminAccountList =
  { ok: true; accounts: AdminAccount[]; currentUserId: number } | { ok: false; message: string };

export type AdminAccountInput = {
  fullName: string;
  email: string;
  password: string;
  role: AdminAccountRole;
};

export type AdminAccountUpdate = {
  id: number;
  fullName: string;
  email: string;
  role: AdminAccountRole;
  active: boolean;
  password?: string | undefined;
};

export type AdminDashboardStats = {
  registeredAlumni: number;
  pendingVerification: number;
  verifiedAlumni: number;
  employedAlumni: number;
  activePosts: number;
  adminAccounts: number;
};

export type AdminActivityItem = {
  id: string;
  text: string;
  time: string;
  kind: "registration" | "verification" | "deletion" | "restoration" | "login" | "admin";
  /** Actor display name for the full-history view (Date/Time/User/Action). */
  actorName: string;
  /** Role of the actor, used to separate Admin and Alumni audit entries. */
  actorRole: "Admin" | "Alumni" | "Unknown";
  /** Full timestamp pieces for history + date filtering (local date parts). */
  date: string;
  clock: string;
  /** ISO timestamp for Day/Month/Year filtering. */
  stamp: string;
};

export type AdminRecentAlumnus = {
  id: number;
  name: string;
  course: string;
  batch: string;
  status: string;
  verificationStatus: VerificationStatus;
  /** Display date (DD-MM-YYYY). */
  createdAt: string;
  /** Raw Manila date (YYYY-MM-DD) for charting and Year/Month/Day filters. */
  registeredAt: string;
};

export type AdminDashboardData =
  | {
      ok: true;
      stats: AdminDashboardStats;
      activity: AdminActivityItem[];
      recentRegistrations: AdminRecentAlumnus[];
    }
  | { ok: false; message: string };

export type AdminEducationRecord = {
  id?: number;
  level: string;
  schoolIdNo: string;
  degree: string;
  major: string;
  college: string;
  school: string;
  schoolAddress: string;
  graduatedOn: string;
};

export type AdminEmploymentRecord = {
  id?: number;
  position: string;
  company: string;
  companyAddress: string;
  lengthOfEmployment: string;
  dateEmployed: string;
  dateSeparated: string;
  yearsInOffice: string;
  workLocation: string;
  sector: string;
  isCurrent: boolean;
};

export type AdminOrganizationRecord = {
  id?: number;
  name: string;
  address: string;
  position: string;
  contactNo: string;
  email: string;
  memberSince: string;
  organizationType: import("./organization-type").OrganizationType;
};

export type AdminAlumnus = {
  id: number;
  userId: number;
  /** Optional source ID number; generated alumni IDs remain available when absent. */
  idNo?: string;
  avatarUrl: string | null;
  name: string;
  firstName: string;
  middleName: string;
  lastName: string;
  gender: string;
  birthDate: string;
  age: string;
  ethnicity: string;
  birthPlace: string;
  religion: string;
  email: string;
  mobileNumber: string;
  contactEmail: string;
  akanEmail: string;
  facebook: string;
  course: string;
  college: string;
  batch: string;
  status: string;
  employmentStatus: ProfileEmploymentStatus;
  job: string;
  company: string;
  region: string;
  verificationStatus: VerificationStatus;
  verified: boolean;
  /** `auto_id_name_match`, `admin_verified`, `name_mismatch`, or null/legacy. */
  verificationMethod?: string | null;
  /** OARCC review flag for ID records whose submitted name did not match. */
  nameMismatchFlag?: boolean;
  /** `imported` (unclaimed OARCC masterlist) or `alumni_registered` (claimed/self-registered). */
  recordSource?: "imported" | "alumni_registered";
  supportingProofUrl?: string | null;
  supportingProofName?: string | null;
  supportingProofType?: string | null;
  supportingProofSize?: number | null;
  supportingProofs?: import("./registration.types").SupportingProof[];
  createdAt: string;
  currentAddress: string;
  homeAddress: string;
  /** Structured address parts for the View breakdown and Add/Edit form. */
  currentAddressParts: import("./registration.types").AddressInput;
  homeAddressParts: import("./registration.types").AddressInput;
  education: AdminEducationRecord[];
  employment: AdminEmploymentRecord[];
  organizations: AdminOrganizationRecord[];
};

export type AdminAlumniList = { ok: true; alumni: AdminAlumnus[] } | { ok: false; message: string };

export type AdminActionResult = { ok: true; message: string } | { ok: false; message: string };

/** Full payload from the Admin Add/Edit modal (Phases 1-5). */
export type AdminAlumniSaveInput = {
  idNo?: string;
  fullName: string;
  gender: string;
  birthDate: string;
  ethnicity: string;
  birthPlace: string;
  religion: string;
  currentAddress: import("./registration.types").AddressInput;
  homeAddress: import("./registration.types").AddressInput;
  mobileNumber: string;
  contactEmail: string;
  akanEmail: string;
  facebook: string;
  education: Array<{
    level: string;
    schoolIdNo: string;
    degree: string;
    major: string;
    college: string;
    school: string;
    schoolAddress: string;
    graduatedOn: string;
  }>;
  course: string;
  college: string;
  batch: string;
  region: string;
  employmentStatus: "employed" | "unemployed" | "unknown";
  /** All employment records (multi-record); empty array = unemployed / no jobs. */
  employment: AdminEmploymentRecord[];
  /** All organization / group affiliations (multi-record); empty array = none. */
  organization: AdminOrganizationRecord[];
};

export type AdminAlumniUpdateInput = AdminAlumniSaveInput & { id: number };

export type AdminImportResult =
  | {
      ok: true;
      message: string;
      created: number;
      updated: number;
      totalRows: number;
      errors: string[];
    }
  | { ok: false; message: string; errors: string[] };

export type AdminImportHistoryItem = {
  id: number;
  filename: string;
  totalRows: number;
  createdRows: number;
  updatedRows: number;
  importedAt: string;
  stamp: string;
};

export type AdminImportHistoryResult =
  { ok: true; history: AdminImportHistoryItem[] } | { ok: false; message: string; history: [] };

export type MyProfile = {
  userId: number;
  firstName: string;
  middleName: string;
  lastName: string;
  fullName: string;
  gender: string;
  birthDate: string;
  age: string;
  ethnicity: string;
  birthPlace: string;
  religion: string;
  mobileNumber: string;
  contactEmail: string;
  akanEmail: string;
  facebook: string;
  course: string;
  college: string;
  batch: string;
  status: string;
  employmentStatus: ProfileEmploymentStatus;
  job: string;
  company: string;
  region: string;
  verificationStatus: VerificationStatus;
  currentAddress: string;
  homeAddress: string;
  /** Structured address parts; the profile view only renders the non-empty ones. */
  currentAddressParts: AddressInput;
  homeAddressParts: AddressInput;
  education: AdminEducationRecord[];
  employment: AdminEmploymentRecord[];
  organizations: AdminOrganizationRecord[];
};

export type MyProfileResult =
  { ok: true; profile: MyProfile | null } | { ok: false; message: string };
