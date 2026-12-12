import type { Connection, RowDataPacket, ResultSetHeader } from "mysql2/promise";

import { hashPassword } from "./auth.server";
import { nameCase, titleCase } from "./input-format";
import { getPool } from "./db.server";
import { savedLocation } from "./geo";
import { ensureOrganizationTypeColumn } from "./organization-type.server";
import { calculateAge, fullName } from "./profile-format";
import {
  AUTO_VERIFIED_MESSAGE,
  IDENTITY_CLAIM_BLOCKED_MESSAGE,
  ensureAlumniIdentitySchema,
  inspectAlumniMatch,
  logIdentitySecurityEvent,
} from "./alumni-identity.server";
import {
  isValidMsuStudentId,
  MSU_STUDENT_ID_FORMAT_MESSAGE,
  normalizeStudentId,
  TIER_2_MATCH_MESSAGE,
  TIER_3_BLOCK_MESSAGE,
  TIER_4_PROOF_REQUIRED_MESSAGE,
} from "./student-id";
import type {
  AddressInput,
  EducationInput,
  EmploymentInput,
  OrganizationInput,
  RegistrationInput,
  RegistrationResult,
  SupportingProof,
} from "./registration.types";
import { priorityBatchYear, primaryEducationRecord } from "./registration.types";

function optional(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

function isoDate(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

function isDuplicateEntry(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "ER_DUP_ENTRY"
  );
}

async function insertAddress(
  connection: Connection,
  userId: number,
  kind: "current" | "home",
  address: AddressInput,
): Promise<void> {
  await connection.execute(
    `INSERT INTO alumni_addresses
       (user_id, kind, building, house_no, block, street, subdivision, city, province, country, zip_code)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      kind,
      optional(address.building),
      optional(address.houseNo),
      optional(address.block),
      optional(address.street),
      optional(address.subdivision),
      optional(address.city),
      optional(address.province),
      optional(address.country),
      optional(address.zipCode),
    ],
  );
}

async function insertEducation(
  connection: Connection,
  userId: number,
  education: EducationInput,
): Promise<void> {
  await connection.execute(
    `INSERT INTO alumni_education
       (user_id, level, school_id_no, degree, major, college, school, school_address, graduated_on)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      education.level,
      optional(education.schoolIdNo),
      titleCase(education.degree.trim()),
      education.major.trim() ? titleCase(education.major.trim()) : null,
      education.college.trim() ? titleCase(education.college.trim()) : null,
      titleCase(education.school.trim()),
      education.schoolAddress.trim() ? titleCase(education.schoolAddress.trim()) : null,
      isoDate(education.graduatedOn),
    ],
  );
}

async function insertEmployment(
  connection: Connection,
  userId: number,
  employment: EmploymentInput,
): Promise<void> {
  await connection.execute(
    `INSERT INTO alumni_employment
       (user_id, is_current, position, company, company_address, length_of_employment,
        years_in_office, work_location, sector)
     VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      employment.position.trim() ? titleCase(employment.position.trim()) : null,
      employment.company.trim() ? titleCase(employment.company.trim()) : null,
      employment.companyAddress.trim() ? titleCase(employment.companyAddress.trim()) : null,
      optional(employment.lengthOfEmployment),
      optional(employment.yearsInOffice),
      optional(employment.workLocation),
      optional(employment.sector),
    ],
  );
}

async function insertOrganization(
  connection: Connection,
  userId: number,
  organization: OrganizationInput,
): Promise<void> {
  await ensureOrganizationTypeColumn();
  await connection.execute(
    `INSERT INTO alumni_organizations
       (user_id, name, address, position, contact_no, email, member_since, organization_type)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      titleCase(organization.name.trim()),
      organization.address.trim() ? titleCase(organization.address.trim()) : null,
      organization.position.trim() ? titleCase(organization.position.trim()) : null,
      optional(organization.contactNo),
      optional(organization.email),
      isoDate(organization.memberSince),
      organization.organizationType === "Non-secular" ? "Non-secular" : "Secular",
    ],
  );
}

async function insertEducationRecords(
  connection: Connection,
  userId: number,
  input: RegistrationInput,
): Promise<void> {
  const educationRecords = syncedEducationRecords(input);
  for (const education of educationRecords) await insertEducation(connection, userId, education);

  // Keep the official claimable School ID on the profile even when the
  // alumnus reports no Baccalaureate row. Matching uses school_id_no only,
  // so losing it here would re-open the ID to duplicate registration.
  const idNo = normalizeStudentId(input.idNo);
  const keepsSchoolId = educationRecords.some(
    (education) => normalizeStudentId(education.schoolIdNo) === idNo,
  );
  if (idNo && !keepsSchoolId) {
    const [updated] = await connection.execute<ResultSetHeader>(
      `UPDATE alumni_education SET school_id_no = ?
        WHERE user_id = ? AND (school_id_no IS NULL OR TRIM(school_id_no) = '')
        ORDER BY id ASC LIMIT 1`,
      [idNo, userId],
    );
    if (updated.affectedRows === 0) {
      await connection.execute(
        "UPDATE alumni_education SET school_id_no = ? WHERE user_id = ? ORDER BY id ASC LIMIT 1",
        [idNo, userId],
      );
    }
  }
}

function syncedEducationRecords(input: RegistrationInput): RegistrationInput["education"] {
  const idNo = normalizeStudentId(input.idNo);
  return input.education.map((education) =>
    education.level === "Baccalaureate Degree" ? { ...education, schoolIdNo: idNo } : education,
  );
}

async function replaceRelatedRecords(connection: Connection, userId: number, input: RegistrationInput): Promise<void> {
  const currentAddress = input.currentAddress;
  const homeAddress = input.sameAddress ? currentAddress : input.homeAddress;

  await connection.execute("DELETE FROM alumni_addresses WHERE user_id = ?", [userId]);
  await insertAddress(connection, userId, "current", currentAddress);
  await insertAddress(connection, userId, "home", homeAddress);

  await connection.execute("DELETE FROM alumni_education WHERE user_id = ?", [userId]);
  await insertEducationRecords(connection, userId, input);

  await connection.execute("DELETE FROM alumni_employment WHERE user_id = ?", [userId]);
  if (input.employmentStatus === "employed" && input.employment) {
    await insertEmployment(connection, userId, input.employment);
  }

  await connection.execute("DELETE FROM alumni_organizations WHERE user_id = ?", [userId]);
  if (input.organization?.name.trim()) await insertOrganization(connection, userId, input.organization);
}

function supportingProofList(input: RegistrationInput): SupportingProof[] {
  const list = Array.isArray(input.supportingProofs) && input.supportingProofs.length > 0
    ? input.supportingProofs
    : input.supportingProof
      ? [input.supportingProof]
      : [];
  return list.slice(0, 4);
}

function proofColumns(input: RegistrationInput): [string | null, string | null, string | null, number | null] {
  const first = supportingProofList(input)[0];
  return [first?.url ?? null, first?.name ?? null, first?.type ?? null, first?.size ?? null];
}

function proofJson(input: RegistrationInput): string | null {
  const list = supportingProofList(input);
  return list.length > 0 ? JSON.stringify(list) : null;
}

export async function registerAlumniAccount(input: RegistrationInput): Promise<RegistrationResult> {
  const email = input.accountEmail.trim().toLowerCase();
  const idNo = normalizeStudentId(input.idNo);
  const displayName = fullName(input.firstName, input.middleName, input.lastName);

  if (!isValidMsuStudentId(idNo)) {
    return { ok: false, message: MSU_STUDENT_ID_FORMAT_MESSAGE, field: "idNo" };
  }

  await ensureAlumniIdentitySchema();

  const match = await inspectAlumniMatch({
    idNo,
    firstName: input.firstName,
    middleName: input.middleName,
    lastName: input.lastName,
    birthDate: input.birthDate,
    batchYear: Number(priorityBatchYear(input.education)) || null,
  });

  if (match.matchType === "claimed_duplicate") {
    await logIdentitySecurityEvent("IDENTITY_CLAIM_BLOCKED", { idNo, name: displayName, source: "registration" });
    return { ok: false, message: IDENTITY_CLAIM_BLOCKED_MESSAGE, field: "idNo" };
  }
  if (match.matchType === "tier_identity_failed") {
    return { ok: false, message: TIER_3_BLOCK_MESSAGE, field: "birthDate" };
  }
  if (match.matchType === "tier_unlisted") {
    const proofs = supportingProofList(input);
    if (proofs.length < 2 || proofs.length > 4) {
      return { ok: false, message: TIER_4_PROOF_REQUIRED_MESSAGE, field: "supportingProofs" };
    }
  }

  let passwordHash: string;
  try {
    passwordHash = await hashPassword(input.password);
  } catch (error) {
    console.error("[registration] Password hashing failed:", error);
    return {
      ok: false,
      message: "We could not process your registration right now. Please try again.",
    };
  }

  const pool = getPool();
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existing] = await connection.execute<RowDataPacket[]>(
      "SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id <> ? LIMIT 1",
      [email, match.userId ?? 0],
    );

    if (existing.length > 0) {
      await connection.rollback();
      return {
        ok: false,
        field: "accountEmail",
        message: "An account with this email address already exists. Sign in instead.",
      };
    }

    // Case B - claim an existing unclaimed OARCC/Registrar record in place.
    if (
      (match.matchType === "tier_full_match" || match.matchType === "tier_partial_name_match") &&
      match.profileId &&
      match.userId
    ) {
      const autoVerified = match.matchType === "tier_full_match";
      const currentAddress = input.currentAddress;
      const homeAddress = input.sameAddress ? currentAddress : input.homeAddress;
      const region = currentAddress.province.trim() || currentAddress.city.trim() || null;
      const location = savedLocation(currentAddress);
      const employment = input.employmentStatus === "employed" ? input.employment : null;
      const organization = input.organization?.name.trim() ? input.organization : null;
      const primary = primaryEducationRecord(input.education);
      const course = primary?.degree.trim() || null;
      const college = primary?.college.trim() || null;
      const batchYearText = priorityBatchYear(input.education);
      const batchYear = batchYearText ? Number(batchYearText) : null;
      const proof = proofColumns(input);

      await connection.execute(
        "UPDATE users SET email = ?, password_hash = ?, full_name = ?, is_active = 1, is_deleted = 0 WHERE id = ?",
        [email, passwordHash, displayName, match.userId],
      );
      await connection.execute(
        `UPDATE alumni_profiles
            SET last_name = ?, first_name = ?, middle_name = ?, gender = ?, birth_date = ?, age = ?,
                ethnicity = ?, birth_place = ?, religion = ?, mobile_number = ?, contact_email = ?,
                akan_email = ?, facebook = ?, course = ?, college = ?, batch_year = ?,
                employment_status = ?, current_position = ?, current_company = ?, current_region = ?,
                current_city = ?, current_country = ?, latitude = ?, longitude = ?,
                id_no = ?, submitted_id_no = ?, is_claimed = 1,
                record_source = 'alumni_registered',
                verification_status = ?, verification_method = ?,
                name_mismatch_flag = ?, verified_at = IF(?, UTC_TIMESTAMP(), NULL), verified_by = NULL,
                supporting_proof_url = ?, supporting_proof_name = ?, supporting_proof_type = ?, supporting_proof_size = ?,
                supporting_proofs_json = ?
          WHERE id = ?`,
        [
          nameCase(input.lastName),
          nameCase(input.firstName),
          input.middleName.trim() ? nameCase(input.middleName) : null,
          input.gender,
          input.birthDate,
          calculateAge(input.birthDate) || null,
          titleCase(input.ethnicity.trim()),
          titleCase(input.birthPlace.trim()),
          input.religion.trim(),
          input.mobileNumber.trim(),
          (input.contactEmail.trim() || email).toLowerCase(),
          optional(input.akanEmail.toLowerCase()),
          optional(input.facebook),
          course,
          college,
          batchYear,
          input.employmentStatus,
          employment?.position.trim() || null,
          employment?.company.trim() || null,
          region,
          currentAddress.city.trim() || null,
          location.country,
          location.lat,
          location.lng,
          idNo,
          idNo,
          autoVerified ? "verified" : "pending",
          autoVerified ? "auto_id_name_match" : "name_mismatch",
          autoVerified ? 0 : 1,
          autoVerified ? 1 : 0,
          ...proof,
          proofJson(input),
          match.profileId,
        ],
      );

      await replaceRelatedRecords(connection, match.userId, input);
      await connection.execute(
        `INSERT INTO activity_log (actor_user_id, actor_name, action, entity_type, entity_id)
         VALUES (?, ?, ?, 'identity_verification', ?)`,
        [
          match.userId,
          displayName,
          autoVerified
            ? `AUTO_VERIFIED - ${displayName} - ${idNo}`
            : `NAME_MISMATCH - ${displayName} - ${idNo}`,
          match.profileId,
        ],
      );
      await connection.commit();
      return {
        ok: true,
        message: autoVerified
          ? `${AUTO_VERIFIED_MESSAGE}. Your profile is now verified.`
          : `${TIER_2_MATCH_MESSAGE} Your profile was submitted for OARCC review.`,
      };
    }

    const [userResult] = await connection.execute<ResultSetHeader>(
      "INSERT INTO users (email, password_hash, role, full_name) VALUES (?, ?, 'alumni', ?)",
      [email, passwordHash, displayName],
    );
    const userId = userResult.insertId;

    // Batch Year / Course / College priority: Baccalaureate first, then
    // Graduate, then Post Graduate (see `priorityBatchYear` /
    // `primaryEducationRecord`). The stored `batch_year` therefore always
    // matches the Year component of the primary Date Graduated.
    const primary = primaryEducationRecord(input.education);
    const course = primary?.degree.trim() || null;
    const college = primary?.college.trim() || null;
    const batchYearText = priorityBatchYear(input.education);
    const batchYear = batchYearText ? Number(batchYearText) : null;

    const currentAddress = input.currentAddress;
    const homeAddress = input.sameAddress ? currentAddress : input.homeAddress;
    const region = currentAddress.province.trim() || currentAddress.city.trim() || null;
    const location = savedLocation(currentAddress);

    const employment = input.employmentStatus === "employed" ? input.employment : null;
    const organization =
      input.organization && input.organization.name.trim() ? input.organization : null;

    await connection.execute(
      `INSERT INTO alumni_profiles
         (user_id, last_name, first_name, middle_name, gender, birth_date, age, ethnicity,
          birth_place, religion, mobile_number, contact_email, akan_email, facebook, course,
          college, batch_year, employment_status, current_position, current_company, current_region,
          current_city, current_country, latitude, longitude, verification_status,
          id_no, submitted_id_no, is_claimed, verification_method, name_mismatch_flag,
          supporting_proof_url, supporting_proof_name, supporting_proof_type, supporting_proof_size,
          supporting_proofs_json, record_source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending',
               ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 'alumni_registered')`,
      [
        userId,
        nameCase(input.lastName),
        nameCase(input.firstName),
        input.middleName.trim() ? nameCase(input.middleName) : null,
        input.gender,
        input.birthDate,
        calculateAge(input.birthDate) || null,
        titleCase(input.ethnicity.trim()),
        titleCase(input.birthPlace.trim()),
        input.religion.trim(),
        input.mobileNumber.trim(),
        (input.contactEmail.trim() || email).toLowerCase(),
        optional(input.akanEmail.toLowerCase()),
        optional(input.facebook),
        course,
        college,
        batchYear,
        input.employmentStatus,
        employment?.position.trim() || null,
        employment?.company.trim() || null,
        region,
        currentAddress.city.trim() || null,
        location.country,
        location.lat,
        location.lng,
        idNo,
        idNo,
        null,
        0,
        ...proofColumns(input),
        proofJson(input),
      ],
    );

    await insertAddress(connection, userId, "current", currentAddress);
    await insertAddress(connection, userId, "home", homeAddress);

    await insertEducationRecords(connection, userId, input);

    if (employment) {
      await insertEmployment(connection, userId, employment);
    }

    if (organization) {
      await insertOrganization(connection, userId, organization);
    }

    await connection.execute(
      `INSERT INTO activity_log (actor_user_id, actor_name, action, entity_type, entity_id)
       VALUES (?, ?, ?, 'registration', ?)`,
      [userId, displayName, `New alumni registration - ${displayName}`, userId],
    );

    if (match.matchType === "tier_unlisted") {
      await connection.execute(
        `INSERT INTO activity_log (actor_user_id, actor_name, action, entity_type, entity_id)
         VALUES (?, ?, ?, 'identity_verification', ?)`,
        [userId, displayName, `SUPPORTING_PROOF_REQUIRED - ${displayName} - ${idNo}`, userId],
      );
    }

    await connection.commit();

    return {
      ok: true,
      message:
        match.matchType === "tier_unlisted"
          ? "Registration submitted with supporting proof. Your account is pending OARCC review."
          : "Registration submitted! Your account is currently under review by the OARCC Admin team. Please wait for verification before logging in.",
    };
  } catch (error) {
    await connection.rollback();

    if (isDuplicateEntry(error)) {
      const detail = error instanceof Error ? error.message : String(error ?? "");
      if (detail.includes("uq_alumni_id_no") || detail.includes("id_no")) {
        await logIdentitySecurityEvent("IDENTITY_CLAIM_BLOCKED", { idNo, name: displayName, source: "duplicate" });
        return { ok: false, field: "idNo", message: IDENTITY_CLAIM_BLOCKED_MESSAGE };
      }
      return {
        ok: false,
        field: "accountEmail",
        message: "An account with this email address already exists. Sign in instead.",
      };
    }

    console.error("[registration] Alumni registration failed:", error);
    return {
      ok: false,
      message: "Registration is temporarily unavailable. Please try again in a moment.",
    };
  } finally {
    connection.release();
  }
}
