import { randomUUID } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { put } from "@vercel/blob";

const MAX_PROOF_BYTES = 30 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "application/pdf"]);
const ALLOWED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "pdf"]);

function extensionFor(name: string): string {
  return name.toLowerCase().split(".").pop() ?? "";
}

function safeFileName(name: string): string {
  const extension = extensionFor(name);
  return `${randomUUID()}.${ALLOWED_EXTENSIONS.has(extension) ? extension : "bin"}`;
}

export const Route = createFileRoute("/api/register/supporting-proof")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let formData: FormData;
        try {
          formData = await request.formData();
        } catch {
          return Response.json({ ok: false, message: "Upload a supporting proof file." }, { status: 400 });
        }

        const file = formData.get("file");
        if (!(file instanceof File) || file.size === 0) {
          return Response.json({ ok: false, message: "Upload a JPG, PNG, or PDF supporting proof file." }, { status: 400 });
        }
        if (file.size > MAX_PROOF_BYTES) {
          return Response.json({ ok: false, message: "Supporting proof must be 30 MB or smaller." }, { status: 400 });
        }

        const extension = extensionFor(file.name);
        const mimeType = file.type || (extension === "pdf" ? "application/pdf" : extension === "png" ? "image/png" : "image/jpeg");
        if (!ALLOWED_TYPES.has(mimeType) || !ALLOWED_EXTENSIONS.has(extension)) {
          return Response.json({ ok: false, message: "Only JPG, PNG, or PDF supporting proof files are accepted." }, { status: 400 });
        }

        const token = process.env["BLOB_READ_WRITE_TOKEN"]?.trim();
        if (!token) {
          return Response.json(
            { ok: false, message: "Supporting proof storage is not configured. Contact OARCC or submit registration without proof." },
            { status: 503 },
          );
        }

        try {
          const buffer = Buffer.from(await file.arrayBuffer());
          const blob = await put(`registration-supporting-proof/${safeFileName(file.name)}`, buffer, {
            access: "public",
            addRandomSuffix: false,
            contentType: mimeType,
            token,
          });
          return Response.json({
            ok: true,
            proof: { url: blob.url, name: file.name.slice(0, 255), type: mimeType, size: file.size },
          });
        } catch (error) {
          console.error("[registration] Supporting proof upload failed:", error);
          return Response.json({ ok: false, message: "Supporting proof could not be uploaded. Please try again." }, { status: 503 });
        }
      },
    },
  },
});
