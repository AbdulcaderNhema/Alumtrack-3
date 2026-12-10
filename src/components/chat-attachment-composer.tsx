import { useRef, useState, type ReactNode } from "react";
import { ImagePlus, Paperclip, X } from "lucide-react";
import type { ChatAttachment } from "@/lib/chat.types";

export type PendingAttachment = { id: string; attachment: ChatAttachment };
const MAX_IMAGES = 5;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const FILE_EXTENSIONS = ".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip";

async function uploadChatAttachment(file: File): Promise<ChatAttachment> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/messages/upload", { method: "POST", body: form });
  const result = (await response.json()) as { ok?: boolean; message?: string; attachment?: ChatAttachment };
  if (!response.ok || !result.ok || !result.attachment) throw new Error(result.message || "Upload failed.");
  return result.attachment;
}

export function ChatAttachmentComposer({
  pending,
  onChange,
  disabled,
  children,
}: {
  pending: PendingAttachment[];
  onChange: (value: PendingAttachment[]) => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [warning, setWarning] = useState("");
  const [uploading, setUploading] = useState(false);
  const imageCount = pending.filter((item) => item.attachment.type === "image").length;

  const addImages = async (files: File[]) => {
    const remaining = MAX_IMAGES - imageCount;
    if (files.length > remaining) setWarning("Maximum of 5 pictures per send");
    else setWarning("");
    const selected = files.filter((file) => file.size <= MAX_FILE_BYTES).slice(0, Math.max(0, remaining));
    if (files.some((file) => file.size > MAX_FILE_BYTES)) setWarning("Maximum of 10 MB per file");
    if (selected.length === 0) return;
    setUploading(true);
    try {
      const uploaded = await Promise.all(
        selected.map(async (file) => ({ id: `${Date.now()}-${Math.random()}`, attachment: await uploadChatAttachment(file) })),
      );
      onChange([...pending, ...uploaded]);
    } catch (error) {
      setWarning(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const addFile = async (file: File) => {
    if (file.size > MAX_FILE_BYTES) {
      setWarning("Maximum of 10 MB per file");
      return;
    }
    setWarning("");
    setUploading(true);
    try {
      onChange([...pending, { id: `${Date.now()}-${Math.random()}`, attachment: await uploadChatAttachment(file) }]);
    } catch (error) {
      setWarning(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="w-full space-y-2">
      {pending.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap gap-2">
            {pending.map((item) => (
              <div
                key={item.id}
                className="relative flex max-w-[180px] items-center gap-2 rounded-xl border border-[#7a1c24]/15 bg-white/65 p-1.5 text-[10px] backdrop-blur-sm"
              >
                {item.attachment.type === "image" ? (
                  <img src={item.attachment.url} alt={item.attachment.name} className="size-10 rounded-lg object-cover" />
                ) : (
                  <span className="truncate px-1">{item.attachment.name}</span>
                )}
                <button
                  type="button"
                  aria-label={`Remove ${item.attachment.name}`}
                  onClick={() => onChange(pending.filter((p) => p.id !== item.id))}
                  className="ml-auto flex size-5 shrink-0 items-center justify-center rounded-full bg-muted hover:bg-brand hover:text-white"
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-muted-foreground">{imageCount}/5 photos</p>
        </div>
      )}
      <p className="text-[10px] text-muted-foreground">Max 10 MB</p>
      {warning && (
        <p role="alert" className="rounded-lg bg-red-50 px-2 py-1 text-[11px] text-red-700">
          {warning}
        </p>
      )}
      <div className="flex items-center gap-2">
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          disabled={disabled || uploading || imageCount >= MAX_IMAGES}
          onChange={(e) => {
            void addImages(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept={FILE_EXTENSIONS}
          className="hidden"
          disabled={disabled || uploading}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void addFile(file);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          disabled={disabled || uploading || imageCount >= MAX_IMAGES}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-brand hover:border-brand disabled:opacity-40"
          aria-label="Attach Image"
          title="Attach Image · Max 10 MB"
        >
          <ImagePlus className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || uploading}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-brand hover:border-brand disabled:opacity-40"
          aria-label="Attach File"
          title="Attach File · Max 10 MB"
        >
          <Paperclip className="size-4" />
        </button>
        {children}
      </div>
    </div>
  );
}
