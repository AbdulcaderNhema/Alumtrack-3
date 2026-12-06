import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, Bot, MessageCircle, Send, X } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { ChatAttachmentComposer, type PendingAttachment } from "@/components/chat-attachment-composer";
import { ChatMessageItem } from "@/components/chat-message-item";
import { deleteMessage, editMessage } from "@/lib/chat-message-client";
import {
  getAlumniChat,
  getAlumniChatUnread,
  handoffAlumniChat,
  sendAlumniChat,
} from "@/lib/chat.functions";
import type { AlumniChatSession, ChatAttachment, ChatMessage, ChatMode } from "@/lib/chat.types";
import { OPEN_ALUMNI_CHAT_EVENT } from "@/lib/chat-widget";

function isHumanAgent(mode: ChatMode | undefined): boolean {
  return mode === "agent" || mode === "agent_active";
}

const FAQS = [
  "How can I view job postings or career opportunities?",
  "How do I join or update my alumni organization & chapter?",
  "How do I request an Alumni ID or certificate?",
  "What are OARCC office hours & location?",
];

export function AlumniChatWidget() {
  const [open, setOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<string>("chat");
  // Restore persisted state after mount (SSR-safe).
  useEffect(() => {
    try {
      setOpen(window.sessionStorage.getItem("alumtrack-chat-open") === "1");
      setActiveTab(window.sessionStorage.getItem("alumtrack-chat-tab") || "chat");
    } catch { /* ignore */ }
  }, []);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [thread, setThread] = useState<AlumniChatSession | null>(null);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [error, setError] = useState("");
  const [unread, setUnread] = useState(0);
  const [editing, setEditing] = useState<{ id: number; original: string } | null>(null);
  const [editingBackup, setEditingBackup] = useState("");
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLFormElement>(null);
  const isAtBottomRef = useRef(true);
  const initialScrollDoneRef = useRef(false);

  // Persist open/minimized + active tab across Back navigation.
  useEffect(() => {
    try { window.sessionStorage.setItem("alumtrack-chat-open", open ? "1" : "0"); } catch { /* ignore */ }
  }, [open]);
  useEffect(() => {
    try { window.sessionStorage.setItem("alumtrack-chat-tab", activeTab); } catch { /* ignore */ }
  }, [activeTab]);

  const refreshThread = useCallback(async () => {
    try {
      const result = await getAlumniChat();
      if (result.ok) {
        setThread(result.session);
        setError("");
      } else {
        setError(result.message);
      }
    } catch (loadError) {
      console.error("[alumni-chat] Thread refresh failed:", loadError);
      setError("OARCC chat could not be loaded. Please try again.");
    }
  }, []);

  useEffect(() => {
    if (!open || thread) return;
    let active = true;
    setLoading(true);
    void getAlumniChat()
      .then((result) => {
        if (!active) return;
        if (result.ok) setThread(result.session);
        else setError(result.message);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        console.error("[alumni-chat] Initial load failed:", loadError);
        setError("OARCC chat could not be loaded. Please try again.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, thread]);

  useEffect(() => {
    const onOpenRequest = () => setOpen(true);
    window.addEventListener(OPEN_ALUMNI_CHAT_EVENT, onOpenRequest);
    try {
      if (window.sessionStorage.getItem(OPEN_ALUMNI_CHAT_EVENT) === "1") {
        window.sessionStorage.removeItem(OPEN_ALUMNI_CHAT_EVENT);
        setOpen(true);
      }
    } catch {
      // Storage may be unavailable; in-page events still work.
    }
    return () => window.removeEventListener(OPEN_ALUMNI_CHAT_EVENT, onOpenRequest);
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => void refreshThread(), 3500);
    return () => window.clearInterval(timer);
  }, [open, refreshThread]);

  const scrollToBottom = useCallback(() => {
    const apply = () => {
      const el = threadRef.current;
      if (!el) return;
      el.scrollTop = el.scrollHeight;
      isAtBottomRef.current = true;
      setIsScrolledUp(false);
    };
    apply();
    if (typeof window !== "undefined") window.requestAnimationFrame(apply);
  }, []);

  const handleScroll = useCallback(() => {
    const el = threadRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    isAtBottomRef.current = atBottom;
    setIsScrolledUp(!atBottom);
  }, []);

  const handleImageLoad = useCallback(() => {
    if (!initialScrollDoneRef.current || isAtBottomRef.current) scrollToBottom();
  }, [scrollToBottom]);

  const cancelEditing = useCallback(() => {
    setEditing(null);
    setDraft(editingBackup);
    setEditingBackup("");
  }, [editingBackup]);

  const startEdit = useCallback(
    (message: ChatMessage) => {
      setEditingBackup((prev) => (editing ? prev : draft));
      setEditing({ id: message.id, original: message.message });
      setDraft(message.message);
      setPending([]);
      setTimeout(() => {
        const input = inputRef.current;
        input?.focus();
        input?.setSelectionRange(message.message.length, message.message.length);
      }, 0);
    },
    [draft, editing],
  );

  // Escape or clicking outside the composer cancels editing without sending.
  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        cancelEditing();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (composerRef.current?.contains(target)) return;
      cancelEditing();
    };
    document.addEventListener("keydown", onKeyDown);
    const timer = window.setTimeout(() => document.addEventListener("pointerdown", onPointerDown), 0);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [editing, cancelEditing]);

  // Reset initial-scroll tracking when the drawer opens.
  useEffect(() => {
    if (!open) return;
    initialScrollDoneRef.current = false;
    isAtBottomRef.current = true;
    setIsScrolledUp(false);
  }, [open]);

  // Smart scroll: jump to latest ONCE on open + initial render. Never force-scroll on
  // background polling or re-renders; user scroll freedom preserved.
  useEffect(() => {
    if (!open || loading) return;
    if (!initialScrollDoneRef.current) {
      scrollToBottom();
      initialScrollDoneRef.current = true;
    }
  }, [open, loading, thread, scrollToBottom]);

  // Background unread polling for admin replies, even before opening the chat.
  const refreshUnread = useCallback(async () => {
    try {
      const count = await getAlumniChatUnread();
      setUnread(Number.isFinite(count) ? count : 0);
    } catch (unreadError) {
      console.error("[alumni-chat] Unread count failed:", unreadError);
    }
  }, []);

  useEffect(() => {
    if (open) {
      // Opening the drawer marks admin replies read; clear badge immediately.
      setUnread(0);
      return;
    }
    void refreshUnread();
    const timer = window.setInterval(() => void refreshUnread(), 5000);
    return () => window.clearInterval(timer);
  }, [open, refreshUnread]);

  const submitMessage = async (value: string, attachments: ChatAttachment[] = []) => {
    const message = value.trim();
    if ((!message && attachments.length === 0) || sending) return;
    setSending(true);
    setError("");
    setDraft("");
    try {
      const result = await sendAlumniChat({ data: { message, attachments } });
      if (result.ok) {
        setThread(result.session);
        // Auto-scroll back to bottom only for the user's own new message.
        scrollToBottom();
      } else {
        setDraft(message);
        setError(result.message);
      }
    } catch (sendError) {
      console.error("[alumni-chat] Send failed:", sendError);
      setDraft(message);
      setError("Your message could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const requestAgent = async () => {
    if (sending) return;
    setSending(true);
    setError("");
    try {
      const result = await handoffAlumniChat();
      if (result.ok) setThread(result.session);
      else setError(result.message);
    } catch (handoffError) {
      console.error("[alumni-chat] Agent handoff failed:", handoffError);
      setError("We could not connect you to an OARCC agent. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const submitForm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    // Messenger-style editing: saving happens in the main bottom bar.
    if (editing) {
      void saveEditedMessage();
      return;
    }

    const attachments = pending.map((item) => item.attachment);
    const message = draft.trim();
    if (!message && attachments.length === 0) return;
    void submitMessage(message, attachments);
    setPending([]);
  };

  const saveEditedMessage = async () => {
    if (!editing || sending) return;
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    setError("");
    try {
      const ok = await editMessage(editing.id, text);
      if (!ok) {
        setError("Could not save this edit. Try again.");
        return;
      }
      setEditing(null);
      setEditingBackup("");
      setDraft("");
      await refreshThread();
    } catch (editError) {
      console.error("[alumni-chat] Edit failed:", editError);
      setError("Could not save this edit. Try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-4 right-4 z-[55] flex max-w-[calc(100vw-2rem)] flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open && (
        <section
          aria-label="OARCC support chat"
          className="flex h-[min(600px,calc(100vh-115px))] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[#E6DFD5] bg-[#FAF6F0] shadow-2xl sm:w-[430px]"
        >
          <header className="flex shrink-0 items-center gap-3 bg-[#7A1315] px-4 py-3 text-white transition-colors duration-300">
            {isHumanAgent(thread?.mode) ? (
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#FAF6F0] p-1 transition-all duration-300">
                <BrandMark className="size-full" />
              </span>
            ) : (
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 transition-all duration-300">
                <Bot className="size-5" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">
                {isHumanAgent(thread?.mode) ? "OARCC Support Agent" : "OARCC Virtual Assistant"}
              </p>
              <p className="text-[10px] text-white/75">
                {isHumanAgent(thread?.mode) ? "Live support" : "Automated support"}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close chat"
              onClick={() => setOpen(false)}
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
            >
              <X className="size-4" />
            </button>
          </header>

          <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              ref={threadRef}
              onScroll={handleScroll}
              className="flex-1 min-h-0 space-y-3 overflow-y-auto px-3 py-4 sm:px-4"
            >
              {loading && !thread && (
                <p className="text-center text-xs text-[#6B625B]">Loading OARCC chat…</p>
              )}
              {thread?.messages.map((item) => (
                <ChatMessageItem
                  key={item.id}
                  message={item}
                  own={item.senderType === "alumni"}
                  theme="alumni"
                  onImageLoad={handleImageLoad}
                  onStartEdit={startEdit}
                  onDelete={async (id) => {
                    const ok = await deleteMessage(id);
                    if (ok) await refreshThread();
                    return ok;
                  }}
                />
              ))}
              {thread?.mode === "bot" && (
                <div className="space-y-2 rounded-xl border border-[#E6DFD5] bg-white/70 p-3">
                  <p className="text-[11px] font-semibold text-[#766C64]">
                    How can I help you today?
                  </p>
                  {FAQS.map((question) => (
                    <button
                      key={question}
                      type="button"
                      disabled={sending}
                      onClick={() => void submitMessage(question)}
                      className="block w-full rounded-xl border border-[#7A1315]/20 bg-white px-3 py-2 text-left text-[11px] leading-snug text-[#7A1315] transition-colors hover:bg-[#7A1315]/5 disabled:opacity-50"
                    >
                      {question}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {isScrolledUp && (
              <button
                type="button"
                onClick={scrollToBottom}
                aria-label="Scroll to latest"
                title="Scroll to latest"
                className="absolute bottom-3 right-3 z-10 flex w-9 h-9 items-center justify-center rounded-full border border-[#7A1C1C]/20 bg-white/75 shadow-[0_4px_14px_rgba(0,0,0,0.10)] backdrop-blur-md transition-all hover:scale-105 hover:bg-white/90 active:scale-95"
              >
                <ArrowDown className="w-4 h-4 text-[#7A1C1C]" strokeWidth={2.5} />
              </button>
            )}
          </div>

          {error && (
            <p
              role="alert"
              className="mx-3 mb-2 rounded-lg bg-red-50 px-3 py-2 text-[11px] text-red-700 sm:mx-4"
            >
              {error}
            </p>
          )}

          <div className="shrink-0 border-t border-[#E6DFD5] bg-white/80 px-3 py-3 sm:px-4">
            {thread?.mode === "bot" && (
              <p className="mb-2 text-[11px] text-[#6B625B]">
                Need more help?{" "}
                <button
                  type="button"
                  onClick={() => void requestAgent()}
                  disabled={sending}
                  className="font-bold text-[#7A1315] underline underline-offset-2 disabled:opacity-50"
                >
                  Chat with OARCC agent
                </button>
              </p>
            )}
            <form ref={composerRef} onSubmit={submitForm}>
              {editing && (
                <div className="mb-2 flex items-center justify-between rounded-lg border border-[#7a1c24]/15 bg-[#7a1c24]/10 px-3 py-1.5 text-[11px] font-semibold text-[#5c3a3e]">
                  <span>Editing message</span>
                  <button
                    type="button"
                    aria-label="Cancel editing"
                    onClick={cancelEditing}
                    className="flex size-5 items-center justify-center rounded-full text-[#5c3a3e] hover:bg-[#7a1c24]/10"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              )}
              <ChatAttachmentComposer
                pending={pending}
                onChange={setPending}
                disabled={sending || !!editing}
              >
                <input
                  ref={inputRef}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  maxLength={4000}
                  placeholder={editing ? "Edit message…" : isHumanAgent(thread?.mode) ? "Message OARCC…" : "Ask a question…"}
                  aria-label="Type a support message"
                  className="min-w-0 flex-1 rounded-full border border-[#E6DFD5] bg-[#FAF6F0] px-4 py-2.5 text-xs text-[#312B27] outline-none focus:border-[#7A1315]"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  disabled={editing ? !draft.trim() || sending : (!draft.trim() && pending.length === 0) || sending}
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#7A1315] text-white transition-colors hover:bg-[#5A0012] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send className="size-4" />
                </button>
              </ChatAttachmentComposer>
            </form>
          </div>
        </section>
      )}

      <button
        type="button"
        aria-label={open ? "Close OARCC support chat" : `Open OARCC support chat${unread > 0 ? ` (${unread} unread)` : ""}`}
        onClick={() => setOpen((value) => !value)}
        className="relative flex size-14 items-center justify-center rounded-full bg-[#7A1315] text-white shadow-lg ring-2 ring-white/80 transition-transform hover:scale-105 hover:bg-[#5A0012]"
      >
        {open ? <X className="size-6" /> : <MessageCircle className="size-6" />}
        {!open && unread > 0 && (
          <span
            aria-live="polite"
            className="absolute -right-1 -top-1 flex min-w-[20px] items-center justify-center rounded-full bg-yellow-400 px-1.5 py-0.5 text-[11px] font-bold leading-none text-[#5A0012] ring-2 ring-white"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
    </div>
  );
}
