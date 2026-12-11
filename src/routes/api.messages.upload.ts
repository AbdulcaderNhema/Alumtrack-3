import { randomUUID } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { put } from "@vercel/blob";

import { requireAdmin } from "@/lib/admin.server";
import { getSessionUser } from "@/lib/auth.server";
import type { ChatAttachment } from "@/lib/chat.types";

const MAX_ATTACHMENT_BYTES = 30 * 1024 * 1024;
const FILE_EXTENSIONS = new Set(["pdf", "doc", "docx", "xls", "xlsx", "csv", "txt", "zip"]);

function extensionFor(name: string): string {
  return name.toLowerCase().split(".").pop() ?? "";
}

export const Route = createFileRoute("/api/messages/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const user = await getSessionUser();
        const admin = user?.role === "admin" ? await requireAdmin("standard") : null;
        const allowed = user?.role === "alumni" || admin?.ok === true;
        if (!allowed) return Response.json({ ok: false, message: "Sign in to upload chat attachments." }, { status: 401 });

        let formData: FormData;
        try { formData = await request.formData(); } catch { return Response.json({ ok: false, message: "Upload a file." }, { status: 400 }); }
        const file = formData.get("file");
        if (!(file instanceof File) || file.size === 0) return Response.json({ ok: false, message: "Upload a file." }, { status: 400 });
        if (file.size > MAX_ATTACHMENT_BYTES) return Response.json({ ok: false, message: "Maximum of 30 MB per file" }, { status: 400 });

        const name = file.name || "attachment";
        const ext = extensionFor(name);
        const mimeType = file.type || "application/octet-stream";
        const isImage = mimeType.startsWith("image/");
        if (!isImage && !FILE_EXTENSIONS.has(ext)) {
          return Response.json({ ok: false, message: "Unsupported file type." }, { status: 400 });
        }
        const token = process.env["BLOB_READ_WRITE_TOKEN"]?.trim();
        if (!token) return Response.json({ ok: false, message: "Attachment storage is not configured." }, { status: 500 });

        const buffer = Buffer.from(await file.arrayBuffer());
        const safeExt = ext.replace(/[^a-z0-9]/g, "") || (isImage ? "png" : "bin");
        const blob = await put(`messages/${randomUUID()}.${safeExt}`, buffer, {
          access: "public",
          addRandomSuffix: false,
          contentType: mimeType,
          token,
        });
        const attachment: ChatAttachment = {
          url: blob.url,
          name,
          type: isImage ? "image" : "file",
          mimeType,
          size: file.size,
        };
        return Response.json({ ok: true, attachment });
      },
    },
  },
});
