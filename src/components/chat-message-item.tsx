import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Download, FileText, MoreVertical, Pencil, Trash2, X } from "lucide-react";

import type { ChatMessage } from "@/lib/chat.types";

/** Only one message action menu may be open at a time across both chat surfaces. */
let closeCurrentMenu: (() => void) | null = null;

type ChatMessageItemProps = {
  message: ChatMessage;
  /** True when the current viewer is the sender of this message. */
  own: boolean;
  theme: "alumni" | "admin";
  /** Slightly larger bubbles for the expanded admin inbox. */
  large?: boolean;
  onDelete: (messageId: number) => Promise<boolean>;
  onImageLoad?: () => void;
  /** Request editing this message in the parent's bottom composer bar. */
  onStartEdit?: (message: ChatMessage) => void;
  /** Open the clickable recipient list for a sent broadcast. */
  onOpenRecipients?: (message: ChatMessage) => void;
};

const themeStyles = {
  alumni: {
    bubbleOwn:
      "bg-[#7a1c24]/15 backdrop-blur-md border border-[#7a1c24]/25 text-[#2b1417] shadow-sm rounded-br-sm",
    bubbleOther: "border border-[#E6DFD5] bg-white text-[#312B27] rounded-bl-sm",
    timeOwn: "text-[#5c3a3e]/75",
    timeOther: "text-[#6B625B]/65",
    botLabel: "text-[#7A1315]/65",
    nameOwn: "text-[#5c3a3e]",
    nameOther: "text-[#7A1315]",
    link: "text-[#7A1315] hover:text-[#5A0012]",
    historyBubble: "border-[#E6DFD5] bg-white/80 text-[#6B625B]",
    editBg: "bg-white text-[#312B27] border-[#E6DFD5]",
  },
  admin: {
    bubbleOwn:
      "bg-[#7a1c24]/15 backdrop-blur-md border border-[#7a1c24]/25 text-[#2b1417] shadow-sm rounded-br-sm",
    bubbleOther: "border border-border bg-card text-foreground rounded-bl-sm",
    timeOwn: "text-[#5c3a3e]/75",
    timeOther: "text-muted-foreground",
    botLabel: "text-brand",
    nameOwn: "text-[#5c3a3e]",
    nameOther: "text-brand",
    link: "text-brand hover:underline",
    historyBubble: "border-border bg-card text-muted-foreground",
    editBg: "bg-background text-foreground border-border",
  },
} as const;

type LightboxImage = { url: string; name: string };

/**
 * Download an image as a real file. Fetch -> blob -> object URL -> temporary
 * <a download>. Falls back cleanly if CORS blocks fetch. Never triggers
 * image zoom or opens a zoomed browser tab.
 */
async function downloadImage(imageUrl: string, filename: string): Promise<void> {
  const safeName = (filename || "image").replace(/[\\/:*?"<>|]+/g, "_").trim() || "image";
  try {
    const response = await fetch(imageUrl);
    if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = safeName;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } catch {
    // CORS / network fallback: let the browser download directly.
    const anchor = document.createElement("a");
    anchor.href = imageUrl;
    anchor.download = safeName;
    anchor.rel = "noopener noreferrer";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }
}

function Lightbox({
  images,
  initialIndex,
  onClose,
}: {
  images: LightboxImage[];
  initialIndex: number;
  onClose: () => void;
}) {
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const imagesLength = images.length;

  useEffect(() => {
    setActiveIndex(initialIndex);
  }, [initialIndex, images]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      } else if (event.key === "ArrowLeft" && imagesLength > 1) {
        event.preventDefault();
        setActiveIndex((index) => (index - 1 + imagesLength) % imagesLength);
      } else if (event.key === "ArrowRight" && imagesLength > 1) {
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % imagesLength);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, imagesLength]);

  const current = images[activeIndex];
  if (!current) return null;

  const goPrevious = () => setActiveIndex((index) => (index - 1 + imagesLength) % imagesLength);
  const goNext = () => setActiveIndex((index) => (index + 1) % imagesLength);

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/85 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Image lightbox"
    >
      <button
        type="button"
        aria-label="Close image"
        onClick={onClose}
        className="absolute right-4 top-4 flex size-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
      >
        <X className="size-5" />
      </button>

      {imagesLength > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous image"
            onClick={(event) => {
              event.stopPropagation();
              goPrevious();
            }}
            className="absolute left-3 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/20 text-white shadow-lg backdrop-blur-sm transition hover:bg-white/30 sm:left-5"
          >
            <ChevronLeft className="size-6" />
            <span className="sr-only">&lt;</span>
          </button>
          <button
            type="button"
            aria-label="Next image"
            onClick={(event) => {
              event.stopPropagation();
              goNext();
            }}
            className="absolute right-3 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/20 text-white shadow-lg backdrop-blur-sm transition hover:bg-white/30 sm:right-5"
          >
            <ChevronRight className="size-6" />
            <span className="sr-only">&gt;</span>
          </button>
        </>
      )}

      <div className="max-h-[90vh] max-w-[95vw]" onClick={(event) => event.stopPropagation()}>
        <img src={current.url} alt={current.name} className="max-h-[82vh] max-w-full rounded-xl object-contain" />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              event.preventDefault();
              void downloadImage(current.url, current.name);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-bold text-[#5A0012] hover:bg-[#F5EFE6]"
          >
            <Download className="size-4" /> Save
          </button>
          {imagesLength > 1 && (
            <span className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white">
              {activeIndex + 1} / {imagesLength}
            </span>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function formatFileSize(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return "0 KB";
  if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

export function ChatMessageItem({
  message,
  own,
  theme,
  large = false,
  onDelete,
  onImageLoad,
  onStartEdit,
  onOpenRecipients,
}: ChatMessageItemProps) {
  const styles = themeStyles[theme];
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [error, setError] = useState("");
  const [lightbox, setLightbox] = useState<{ images: LightboxImage[]; index: number } | null>(null);
  const dotsRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const closeMenu = () => {
    setMenuOpen(false);
    setMenuPosition(null);
    if (closeCurrentMenu === closeMenuRef.current) closeCurrentMenu = null;
  };
  const closeMenuRef = useRef(closeMenu);
  closeMenuRef.current = closeMenu;

  const openMenu = () => {
    closeCurrentMenu?.();
    const rect = dotsRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 128;
    const menuHeight = 84;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const top =
      rect.bottom + menuHeight + 8 <= window.innerHeight
        ? rect.bottom + 6
        : Math.max(8, rect.top - menuHeight - 6);
    setMenuPosition({ top, left });
    setMenuOpen(true);
    closeCurrentMenu = () => closeMenuRef.current();
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (dotsRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      closeMenuRef.current();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenuRef.current();
    };
    const onScroll = () => closeMenuRef.current();
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [menuOpen]);

  useEffect(() => () => closeMenuRef.current(), []);

  const canManage = own && !message.isDeleted;

  const handleDelete = async () => {
    closeMenu();
    if (busy) return;
    setBusy(true);
    setError("");
    const ok = await onDelete(message.id);
    setBusy(false);
    if (!ok) setError("Could not delete this message. Try again.");
  };

  const hasEdits = message.isEdited && !message.isDeleted;
  const hasHistory = hasEdits && message.editHistory.length > 0;
  const recipientCount = (message as ChatMessage & { recipientCount?: number }).recipientCount ?? null;
  const images = message.attachments.filter((attachment) => attachment.type === "image");
  const documents = message.attachments.filter((attachment) => attachment.type === "file");

  return (
    <div className={`flex items-end gap-1.5 ${own ? "justify-end" : "justify-start"}`}>
      {canManage && (
        <button
          ref={dotsRef}
          type="button"
          aria-label="Message options"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          disabled={busy}
          onClick={menuOpen ? closeMenu : openMenu}
          className={`mb-0.5 flex size-6 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-40 ${styles.link} hover:bg-black/5`}
        >
          <MoreVertical className="size-4" />
        </button>
      )}

      <div className="max-w-[88%] min-w-0">
        {hasEdits && (
          <div className="mb-1 flex flex-col items-start gap-1">
            {hasHistory ? (
              <button
                type="button"
                onClick={() => setShowHistory((value) => !value)}
                className={`text-[9px] font-semibold ${styles.link}`}
              >
                {showHistory ? "Hide edits" : "Edited"}
              </button>
            ) : (
              <span className={`text-[9px] font-semibold ${styles.link}`}>Edited</span>
            )}
            {hasHistory && showHistory && (
              <div className="flex w-full flex-col gap-1">
                {message.editHistory.map((version, index) => (
                  <div
                    key={`${message.id}-history-${index}`}
                    className={`rounded-lg border px-2 py-1 text-[10px] leading-snug italic ${styles.historyBubble}`}
                  >
                    <span className="whitespace-pre-wrap break-words">{version.message}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div
          className={`rounded-2xl leading-relaxed shadow-sm ${
            large ? "px-4 py-2.5 text-sm" : "px-3 py-2 text-xs"
          } ${own ? styles.bubbleOwn : styles.bubbleOther}`}
        >
          {message.isDeleted ? (
            <p className="italic opacity-70">
              {message.isAnnouncement ? "This announcement was deleted" : own ? "You deleted a message" : "This message was deleted"}
            </p>
          ) : (
            <>
              {message.isAnnouncement && (
                <p className={`mb-1 text-[10px] font-semibold ${styles.botLabel}`}>OARCC Announcement</p>
              )}
              {message.senderType === "bot" && (
                <p className={`mb-1 text-[10px] font-semibold ${styles.botLabel}`}>
                  Sent by chat bot
                </p>
              )}
              {message.senderName && message.senderType !== "alumni" && (
                <p
                  className={`mb-1 text-[10px] font-semibold ${own ? styles.nameOwn : styles.nameOther}`}
                >
                  {message.senderName}
                </p>
              )}
              {message.message && <p className="whitespace-pre-wrap break-words">{message.message}</p>}
              {images.length > 0 && (
                <div className={`mt-2 grid gap-1.5 ${images.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
                  {images.map((image, index) => (
                    <button key={`${image.url}-${index}`} type="button" onClick={() => setLightbox({ images: images.map((entry) => ({ url: entry.url, name: entry.name })), index })} className="block overflow-hidden rounded-xl border border-[#7a1c24]/15 bg-white/65 backdrop-blur-sm">
                      <img src={image.url} alt={image.name} className="max-h-56 w-full object-cover transition hover:opacity-90" onLoad={onImageLoad} />
                    </button>
                  ))}
                </div>
              )}
              {message.isAnnouncement && recipientCount !== null && (
                <button
                  type="button"
                  onClick={() => onOpenRecipients?.(message)}
                  className="mt-2 inline-flex h-8 items-center rounded-xl border border-[#7a1c24]/15 bg-white/65 px-2.5 text-[10px] font-semibold text-[#5A0012] backdrop-blur-sm hover:border-brand"
                >
                  {recipientCount.toLocaleString()} recipient{recipientCount === 1 ? "" : "s"}
                </button>
              )}
              {documents.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  {documents.map((document, index) => (
                    <button
                      key={`${document.url}-${index}`}
                      type="button"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        void downloadImage(document.url, document.name);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl border border-[#7a1c24]/15 bg-white/65 px-3 py-2 text-left text-[11px] backdrop-blur-sm hover:border-brand"
                    >
                      <FileText className="size-4 shrink-0" />
                      <span className="min-w-0 flex-1 truncate font-semibold">{document.name}</span>
                      <span className="shrink-0 opacity-70">{formatFileSize(document.size)}</span>
                      <Download className="size-3.5 shrink-0" />
                      <span className="sr-only">Download</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          <p className={`mt-1 text-right text-[9px] ${own ? styles.timeOwn : styles.timeOther}`}>
            {message.timeLabel}
          </p>
        </div>
        {error && <p className="mt-1 text-[9px] text-red-600">{error}</p>}
      </div>

      {lightbox && <Lightbox images={lightbox.images} initialIndex={lightbox.index} onClose={() => setLightbox(null)} />}

      {menuOpen &&
        menuPosition &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            className="fixed z-[9999] w-32 rounded-xl border border-border bg-card p-1 shadow-xl"
            style={{ top: menuPosition.top, left: menuPosition.left }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu();
                onStartEdit?.(message);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-foreground hover:bg-muted"
            >
              <Pencil className="size-3.5 text-brand" /> Edit
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => void handleDelete()}
              disabled={busy}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="size-3.5" /> Delete
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}
