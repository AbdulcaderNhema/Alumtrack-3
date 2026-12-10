import { randomUUID } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { put } from "@vercel/blob";

import { requireAdmin } from "@/lib/admin.server";

const MAX_BANNER_BYTES = 10 * 1024 * 1024;
const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "gif", "avif"]);

function extensionFor(name: string): string {
  return name.toLowerCase().split(".").pop() ?? "";
}

export const Route = createFileRoute("/api/homepage-banner")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Head Admin only.
        const access = await requireAdmin("head");
        if (!access.ok) return Response.json({ ok: false, message: access.message }, { status: 403 });

        let formData: FormData;
        try {
          formData = await request.formData();
        } catch {
          return Response.json({ ok: false, message: "Upload an image." }, { status: 400 });
        }
        const file = formData.get("file");
        if (!(file instanceof File) || file.size === 0)
          return Response.json({ ok: false, message: "Upload an image." }, { status: 400 });
        if (file.size > MAX_BANNER_BYTES)
          return Response.json({ ok: false, message: "Maximum of 10 MB per image" }, { status: 400 });

        const name = file.name || "banner";
        const ext = extensionFor(name);
        const mimeType = file.type || "application/octet-stream";
        if (!mimeType.startsWith("image/") || (ext !== "" && !IMAGE_EXTENSIONS.has(ext))) {
          return Response.json({ ok: false, message: "Unsupported image type." }, { status: 400 });
        }
        const token = process.env["BLOB_READ_WRITE_TOKEN"]?.trim();
        if (!token)
          return Response.json(
            { ok: false, message: "Image storage is not configured." },
            { status: 500 },
          );

        const buffer = Buffer.from(await file.arrayBuffer());
        const safeExt = ext.replace(/[^a-z0-9]/g, "") || "png";
        const blob = await put(`homepage-banner/${randomUUID()}.${safeExt}`, buffer, {
          access: "public",
          addRandomSuffix: false,
          contentType: mimeType,
          token,
        });
        return Response.json({ ok: true, url: blob.url });
      },
    },
  },
});
