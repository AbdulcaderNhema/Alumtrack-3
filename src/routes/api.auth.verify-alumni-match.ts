import { createFileRoute } from "@tanstack/react-router";

import { inspectAlumniMatch, logIdentitySecurityEvent } from "@/lib/alumni-identity.server";
import { isValidMsuStudentId, MSU_STUDENT_ID_FORMAT_MESSAGE, normalizeStudentId } from "@/lib/student-id";

const MAX_TEXT = 150;

function text(value: unknown, max = MAX_TEXT): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export const Route = createFileRoute("/api/auth/verify-alumni-match")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: Record<string, unknown>;
        try {
          const parsed = (await request.json()) as unknown;
          body = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
        } catch {
          return Response.json({ ok: false, message: "Send a valid JSON request." }, { status: 400 });
        }

        const idNo = normalizeStudentId(text(body["id_no"] ?? body["idNo"], 50));
        const firstName = text(body["first_name"] ?? body["firstName"]);
        const middleName = text(body["middle_name"] ?? body["middleName"]);
        const lastName = text(body["last_name"] ?? body["lastName"]);
        const birthDate = text(body["birth_date"] ?? body["birthDate"], 20);
        const batchYearRaw = body["batch_year"] ?? body["batchYear"];
        const batchYear = Number(batchYearRaw ?? 0);

        if (!isValidMsuStudentId(idNo)) {
          return Response.json({ ok: true, matchType: "invalid_format", message: MSU_STUDENT_ID_FORMAT_MESSAGE });
        }
        if (!firstName || !lastName) {
          return Response.json({ ok: false, message: "Enter first name and last name to check your OARCC record." }, { status: 400 });
        }

        try {
          const match = await inspectAlumniMatch({
            idNo,
            firstName,
            middleName,
            lastName,
            birthDate: birthDate || null,
            batchYear: Number.isFinite(batchYear) && batchYear > 0 ? batchYear : null,
          });
          if (match.matchType === "claimed_duplicate") {
            await logIdentitySecurityEvent("IDENTITY_CLAIM_BLOCKED", {
              idNo,
              name: [firstName, middleName, lastName].filter(Boolean).join(" "),
              source: "real_time_check",
              entityId: match.profileId ?? null,
            });
          }
          // Do not expose official names, internal IDs, or claimed status details.
          return Response.json({ ok: true, matchType: match.matchType, message: match.message });
        } catch (error) {
          console.error("[identity] Real-time alumni match failed:", error);
          return Response.json({ ok: false, message: "OARCC records could not be checked right now." }, { status: 503 });
        }
      },
    },
  },
});
