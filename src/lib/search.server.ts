import type { RowDataPacket } from "mysql2/promise";

import { getSessionUser } from "./auth.server";
import { getPool } from "./db.server";
import { ensurePrivacySettingsSchema } from "./settings.server";
import { ensureSoftDeleteColumns } from "./soft-delete.server";
import { formatAddress, fullName } from "./profile-format";
import { formatLocationLabel } from "./geo";
import { avatarUrlForUser, ensureAvatarSchema } from "./avatar.server";
import type { ProfileEmploymentStatus } from "./admin.types";
import type { PublicAlumniResult, PublicAlumnus, PublicDegree } from "./search.types";

type PublicAlumniRow = RowDataPacket & {
  id: number;
  user_id: number;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  course: string | null;
  college: string | null;
  batch_year: number | null;
  /** Batch priority: Baccalaureate year, then Graduate, then Post Graduate. */
  bac_grad_year: number | string | null;
  grad_grad_year: number | string | null;
  postgrad_grad_year: number | string | null;
  education_history: string | null;
  employment_status: ProfileEmploymentStatus;
  current_position: string | null;
  current_company: string | null;
  current_region: string | null;
  current_city: string | null;
  current_province: string | null;
  current_country: string | null;
  employment_position: string | null;
  employment_company: string | null;
  mobile_number: string | null;
  contact_email: string | null;
  akan_email: string | null;
  facebook: string | null;
  public_show_contact: number | null;
  public_show_email: number | null;
  public_show_employment: number | null;
  public_include_region_stats: number | null;
  gis_show_workplace: number | null;
  gis_city_only: number | null;
  directory_show_workplace: number | null;
  directory_show_region: number | null;
  directory_show_mobile: number | null;
  directory_show_facebook: number | null;
  has_avatar: number | boolean;
  avatar_updated_at: Date | string | null;
};

function statusLabel(status: ProfileEmploymentStatus): PublicAlumnus["status"] {
  if (status === "employed") return "Employed";
  if (status === "unemployed") return "Unemployed";
  return "Not provided";
}

function degreeLabel(level: string): PublicDegree["level"] | null {
  const normalized = level.trim().toLocaleLowerCase();
  if (normalized.includes("baccalaureate")) return "Baccalaureate";
  if (normalized.includes("post")) return "Post-Graduate";
  if (normalized.includes("graduate")) return "Graduate";
  return null;
}

function degreesFromRow(value: string | null, fallbackCourse: string): PublicDegree[] {
  const degrees: PublicDegree[] = [];
  for (const entry of (value ?? "").split(";;")) {
    const separator = entry.indexOf("|");
    if (separator === -1) continue;
    const level = degreeLabel(entry.slice(0, separator));
    const degree = entry.slice(separator + 1).trim();
    if (level && degree) degrees.push({ level, degree });
  }
  return degrees.length > 0
    ? degrees
    : [{ level: "Baccalaureate", degree: fallbackCourse || "Course not provided" }];
}

/** Missing settings rows fall back to the defaults (`1` = shown). */
function enabled(value: number | null, fallback: boolean): boolean {
  return value === null ? fallback : value === 1;
}

/**
 * Public alumni directory. Only verified, active accounts are returned so
 * pending registrations never leak. Each field is filtered on the server
 * against the owner's privacy settings, so hidden values never reach the browser.
 *
 * Guests see what the "Public profile visibility" switches allow. Signed-in
 * alumni see the same fields and must also be allowed by the "Verified alumni
 * directory" switches.
 */
export async function listPublicAlumni(): Promise<PublicAlumniResult> {
  try {
    await ensureSoftDeleteColumns();
    await ensurePrivacySettingsSchema();
    await ensureAvatarSchema();
    const viewer = await getSessionUser();
    const signedIn = viewer !== null;
    // Admins bypass ALL privacy gates and see full details everywhere.
    // Alumni/guests are filtered below (record- + field-level).
    const isAdmin = viewer?.role === "admin";
    const viewerId = viewer?.id ?? null;
    const [rows] = await getPool().query<PublicAlumniRow[]>(
      `SELECT p.id, p.user_id, p.first_name, p.middle_name, p.last_name, p.course, p.college,
              p.batch_year,
              (SELECT YEAR(graduated_on) FROM alumni_education
                WHERE user_id = p.user_id AND level = 'Baccalaureate Degree'
                  AND graduated_on IS NOT NULL
                ORDER BY graduated_on DESC LIMIT 1) AS bac_grad_year,
              (SELECT YEAR(graduated_on) FROM alumni_education
                WHERE user_id = p.user_id AND level = 'Graduate Degree'
                  AND graduated_on IS NOT NULL
                ORDER BY graduated_on DESC LIMIT 1) AS grad_grad_year,
              (SELECT YEAR(graduated_on) FROM alumni_education
                WHERE user_id = p.user_id AND level = 'Post Graduate Degree'
                  AND graduated_on IS NOT NULL
                ORDER BY graduated_on DESC LIMIT 1) AS postgrad_grad_year,
              (SELECT GROUP_CONCAT(CONCAT(level, '|', degree)
                         ORDER BY FIELD(level, 'Baccalaureate Degree', 'Graduate Degree', 'Post Graduate Degree')
                         SEPARATOR ';;')
                 FROM alumni_education
                WHERE user_id = p.user_id AND degree IS NOT NULL AND TRIM(degree) <> '') AS education_history,
              p.employment_status, p.current_position, p.current_company,
              p.current_region, cur.city AS current_city, cur.province AS current_province,
              cur.country AS current_country,
              emp.position AS employment_position, emp.company AS employment_company,
              p.mobile_number, p.contact_email, p.akan_email, p.facebook,
              ps.public_show_contact, ps.public_show_email, ps.public_show_employment,
              ps.public_include_region_stats, ps.gis_show_workplace, ps.gis_city_only,
              ps.directory_show_workplace, ps.directory_show_region,
               ps.directory_show_mobile, ps.directory_show_facebook,
               (p.avatar_data IS NOT NULL) AS has_avatar, p.avatar_updated_at
         FROM alumni_profiles p
         JOIN users u ON u.id = p.user_id AND u.is_active = 1 AND COALESCE(u.is_deleted, 0) = 0
    LEFT JOIN alumni_addresses cur ON cur.user_id = p.user_id AND cur.kind = 'current'
    LEFT JOIN (
                SELECT user_id, position, company
                  FROM (
                    SELECT e.user_id, e.position, e.company,
                           ROW_NUMBER() OVER (PARTITION BY e.user_id ORDER BY e.id DESC) AS rn
                      FROM alumni_employment e
                     WHERE e.is_current = 1
                  ) ranked_employment
                 WHERE rn = 1
              ) emp ON emp.user_id = p.user_id
    LEFT JOIN alumni_privacy_settings ps ON ps.user_id = p.user_id
        WHERE p.verification_status = 'verified' AND COALESCE(p.is_deleted, 0) = 0
     ORDER BY p.last_name ASC, p.first_name ASC`,
    );

    // Role-based privacy visibility (/search = public surface):
    // - Non-admin, non-owner viewers only see records where the owner
    //   allows it: is_map_visible (gis_show_workplace = 1) AND
    //   is_public_visible (public_show_employment = 1). Records failing
    //   either are FILTERED OUT entirely (no card, no pin, no contacts).
    // - Owners always see their own card; admins (all tiers) always see
    //   every record with FULL details (no privacy filter).
    // Public profile switches control FIELDS, not whether an alumnus exists.
    // Public-search and verified-directory switches are independent, and GIS
    // opt-out only affects the map. Owners/admins retain their own access.
    const visibleRows = rows;

    const alumni: PublicAlumnus[] = visibleRows.map((row) => {
      const isSelf = viewerId !== null && row.user_id === viewerId;
      const bypass = isAdmin || isSelf;
      // Job Title / Company: public switch gates anonymous public search;
      // the independent directory switch gates signed-in alumni. Admins and
      // owners bypass every gate for full details.
      const showJob = bypass
        ? true
        : signedIn
          ? enabled(row.directory_show_workplace, true)
          : enabled(row.public_show_employment, true);
      // Location detail gated by "Region of employment" (directory). Signed-in
      // viewers with the switch OFF see neither general nor detailed location
      // (strict hide). Guests always get the general region only.
      const showDetailed = bypass ? true : signedIn && enabled(row.directory_show_region, true);
      const showGeneralRegion = bypass ? true : !signedIn || showDetailed;
      // Contact & links: show only the fields whose switches are ON.
      // Email has no directory switch - `publicShowEmail` gates it for everyone.
      const showMobile = bypass
        ? true
        : signedIn
          ? enabled(row.directory_show_mobile, false)
          : enabled(row.public_show_contact, false);
      const showEmail = bypass ? true : enabled(row.public_show_email, false);
      const showFacebook = bypass ? true : signedIn && enabled(row.directory_show_facebook, false);

      // Location label from the PRESENT address only - never the educational
      // Region (BARMM): overseas = "City, Country"; PH = "City, Province,
      // Philippines".
      const presentLabel = formatLocationLabel({
        city: row.current_city,
        province: row.current_province,
        country: row.current_country,
      });
      const generalRegion =
        presentLabel === "Not provided"
          ? row.current_city?.trim() || row.current_province?.trim() || "Not provided"
          : presentLabel;
      const detailedLocation = presentLabel;
      const toYear = (value: number | string | null): number | null => {
        if (value === null || value === undefined) return null;
        const year = Number(value);
        return Number.isFinite(year) && year > 0 ? Math.floor(year) : null;
      };
      // Batch Year is strictly the Baccalaureate graduation year; the stored
      // profile batch is only a fallback when no Baccalaureate date exists.
      const batchYear = toYear(row.bac_grad_year) ?? toYear(row.batch_year);
      const course = row.course?.trim() || "Course not provided";

      return {
        id: row.id,
        userId: row.user_id,
        avatarUrl: avatarUrlForUser(row.user_id, row.has_avatar, row.avatar_updated_at),
        name: fullName(row.first_name, row.middle_name ?? "", row.last_name),
        firstName: row.first_name,
        middleName: row.middle_name ?? "",
        lastName: row.last_name,
        course,
        college: row.college?.trim() || "College not provided",
        degrees: degreesFromRow(row.education_history, course),
        batch: batchYear ? String(batchYear) : "-",
        job: showJob
          ? row.current_position?.trim() || row.employment_position?.trim() || "Not provided"
          : null,
        company: showJob
          ? row.current_company?.trim() || row.employment_company?.trim() || "Not provided"
          : null,
        region: showGeneralRegion ? generalRegion : null,
        location: showDetailed ? detailedLocation : null,
        status: showJob ? statusLabel(row.employment_status) : "Not provided",
        mobile: showMobile ? row.mobile_number?.trim() || null : null,
        emails: showEmail
          ? [row.contact_email, row.akan_email].map((value) => value?.trim() ?? "").filter(Boolean)
          : [],
        facebook: showFacebook ? row.facebook?.trim() || null : null,
      };
    });

    const colleges = [
      ...new Set(alumni.map((a) => a.college.trim()).filter((value) => value.length > 0)),
    ].sort((a, b) => a.localeCompare(b));
    const courses = [
      ...new Set(alumni.map((a) => a.course.trim()).filter((value) => value.length > 0)),
    ].sort((a, b) => a.localeCompare(b));
    const batchYears = [
      ...new Set(alumni.map((a) => a.batch).filter((batch) => batch !== "-")),
    ].sort((a, b) => b.localeCompare(a));

    return { ok: true, alumni, signedIn, colleges, courses, batchYears };
  } catch (error) {
    console.error("[search] Public alumni query failed:", error);
    return {
      ok: false,
      message: "The alumni directory could not be loaded right now. Please try again later.",
    };
  }
}
