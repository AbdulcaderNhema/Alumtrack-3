import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ChevronDown, ChevronUp, Loader2, Megaphone, Send, SlidersHorizontal, X } from "lucide-react";
import type { UIEvent } from "react";

import { ChatAttachmentComposer, type PendingAttachment } from "@/components/chat-attachment-composer";
import { ChatMessageItem } from "@/components/chat-message-item";
import { MultiFilterSelect } from "@/components/multi-filter-select";
import { COLLEGE_OPTIONS, COURSE_OPTIONS } from "@/lib/msu-colleges";
import { EDUCATION_LEVELS } from "@/lib/registration.types";
import {
  editOarccBroadcastAnnouncement,
  getBroadcastAudienceCount,
  getBroadcastAudienceOptions,
  sendOarccBroadcastAnnouncement,
} from "@/lib/chat.functions";
import type { BroadcastFilters, BroadcastHistoryItem } from "@/lib/chat.types";

const EMPTY_FILTERS: BroadcastFilters = {
  colleges: [],
  courses: [],
  batchYears: [],
  educationLevels: [],
};

function targetingLabel(count: number): string {
  return `${count.toLocaleString()} alumni`;
}

const COMPACT_CONTROL = "h-8 text-xs px-2.5 rounded-xl";

export function OarccBroadcastComposer({
  onClose,
  onSent,
  editingBroadcast,
  onCancelEdit,
  items,
  onDelete,
  onStartEdit,
  onOpenRecipients,
}: {
  onClose: () => void;
  onSent: () => void | Promise<void>;
  editingBroadcast: BroadcastHistoryItem | null;
  onCancelEdit: () => void;
  items: BroadcastHistoryItem[];
  onDelete: (messageId: number) => Promise<boolean>;
  onStartEdit: (message: BroadcastHistoryItem) => void;
  onOpenRecipients: (message: BroadcastHistoryItem) => void | Promise<void>;
}) {
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [filters, setFilters] = useState<BroadcastFilters>(EMPTY_FILTERS);
  const [count, setCount] = useState(0);
  const [totalVerified, setTotalVerified] = useState(0);

  const [batchYears, setBatchYears] = useState<string[]>([]);
  const [serverCourses, setServerCourses] = useState<string[]>([...COURSE_OPTIONS]);
  const [serverColleges, setServerColleges] = useState<string[]>([...COLLEGE_OPTIONS]);
  const [educationLevels, setEducationLevels] = useState<string[]>([...EDUCATION_LEVELS]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [isScrolledUp, setIsScrolledUp] = useState(false);

  const isEditing = editingBroadcast !== null;
  const feedRef = useRef<HTMLDivElement>(null);
  const initialScrollDoneRef = useRef(false);
  const isAtBottomRef = useRef(true);
  const lastBroadcastKeyRef = useRef<string | null>(null);

  const scrollToBottom = () => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    isAtBottomRef.current = true;
    setIsScrolledUp(false);
  };

  const scrollToBottomIfAtBottom = () => {
    if (isAtBottomRef.current) scrollToBottom();
  };

  const handleFeedScroll = (event: UIEvent<HTMLDivElement>) => {
    const el = event.currentTarget;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    isAtBottomRef.current = atBottom;
    setIsScrolledUp(!atBottom);
  };

  useEffect(() => {
    scrollToBottom();
  }, []);

  useEffect(() => {
    const lastBroadcast = items.at(-1);
    const lastKey = lastBroadcast ? String(lastBroadcast.broadcastId ?? lastBroadcast.id) : null;
    const isNewBroadcast = lastKey !== null && lastKey !== lastBroadcastKeyRef.current;
    if (!initialScrollDoneRef.current || isAtBottomRef.current || isNewBroadcast) scrollToBottom();
    lastBroadcastKeyRef.current = lastKey;
    initialScrollDoneRef.current = true;
  }, [items]);

  useEffect(() => {
    if (editingBroadcast) {
      setDraft(editingBroadcast.message);
      setPending([]);
    }
  }, [editingBroadcast]);

  // Live matching recipient counter + total verified alumni database size.
  useEffect(() => {
    let active = true;
    void getBroadcastAudienceCount({ data: filters })
      .then((result) => {
        if (!active) return;
        setCount(result.count);
        if (typeof result.totalVerifiedAlumni === "number") setTotalVerified(result.totalVerifiedAlumni);
      })
      .catch(() => {
        if (active) setCount(0);
      });
    return () => {
      active = false;
    };
  }, [filters]);

  // Cascading options, especially Majors strictly by selected college(s) + course(s).
  useEffect(() => {
    let active = true;
    void getBroadcastAudienceOptions({ data: filters })
      .then((result) => {
        if (!active) return;

        setBatchYears(result.batchYears);
        setServerCourses(result.courses);
        setServerColleges(result.colleges);
        setEducationLevels(result.educationLevels);
        if (typeof result.totalVerifiedAlumni === "number") setTotalVerified(result.totalVerifiedAlumni);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [filters]);

  const courseOptions = serverCourses;

  // Selecting colleges narrows downstream options but never removes sibling
  // options or prunes other selections; backend cascades real records.
  const onCollegesChange = (next: string[]) => {
    setFilters((prev) => ({ ...prev, colleges: next }));
  };

  const onCoursesChange = (next: string[]) => {
    setFilters((prev) => ({ ...prev, courses: next }));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = draft.trim();
    const attachments = pending.map((item) => item.attachment);
    if (sending) return;

    if (isEditing && editingBroadcast?.broadcastId) {
      if (!message) return;
      setSending(true);
      setError("");
      try {
        const result = await editOarccBroadcastAnnouncement({
          data: { broadcastId: editingBroadcast.broadcastId, message },
        });
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setDraft("");
        onCancelEdit();
        await onSent();
      } catch {
        setError("The announcement could not be updated.");
      } finally {
        setSending(false);
      }
      return;
    }

    if (!message && attachments.length === 0) return;
    setSending(true);
    setError("");
    try {
      const result = await sendOarccBroadcastAnnouncement({
        data: { message, attachments, filters },
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setDraft("");
      setPending([]);
      await onSent();
      scrollToBottom();
    } catch {
      setError("The announcement could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#FAF6F0]/50">
      <header className="shrink-0 border-b border-border bg-card px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-full bg-[#7A1315] text-white">
              <Megaphone className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-foreground">
                {isEditing ? "Edit Broadcast" : "OARCC Announcements"}
              </p>
              <p className="text-[11px] text-muted-foreground">Send a Messenger-style announcement to matching alumni.</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              aria-label={filtersOpen ? "Hide Filters" : "Show Filters"}
              aria-pressed={filtersOpen}
              title={filtersOpen ? "Hide Filters" : "Show Filters"}
              onClick={() => setFiltersOpen((prev) => !prev)}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-border px-2.5 text-[10px] font-bold text-foreground hover:bg-muted"
            >
              <SlidersHorizontal className="size-3.5" />
              {filtersOpen ? "Hide Filters" : "Show Filters"}
              {filtersOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            </button>
            <button type="button" aria-label="Close broadcast" onClick={onClose} className="flex size-8 items-center justify-center rounded-full hover:bg-muted">
              <X className="size-4" />
            </button>
          </div>
        </div>
      </header>

      {filtersOpen && (
      <div className="shrink-0 border-b border-border bg-card px-4 py-3 sm:px-6">
        <div className="rounded-xl border border-border bg-card p-2">
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">AUDIENCE FILTERS</p>
          {/* Single-row (1-line) compact filter bar: 4 multi-select dropdowns. */}
          <div className="grid grid-cols-4 gap-2">
            <MultiFilterSelect
              placeholder="All Batches"
              allLabel="All Batches"
              options={batchYears}
              value={filters.batchYears}
              onChange={(next) => setFilters((prev) => ({ ...prev, batchYears: next }))}
              compact
              controlClassName={COMPACT_CONTROL}
              hideSelectedChips
            />
            <MultiFilterSelect
              placeholder="All Colleges"
              allLabel="All Colleges"
              options={[...COLLEGE_OPTIONS]}
              value={filters.colleges}
              onChange={onCollegesChange}
              compact
              controlClassName={COMPACT_CONTROL}
              hideSelectedChips
            />
            <MultiFilterSelect
              placeholder="All Courses"
              allLabel="All Courses"
              options={courseOptions}
              value={filters.courses}
              onChange={onCoursesChange}
              compact
              controlClassName={COMPACT_CONTROL}
              hideSelectedChips
            />
            <MultiFilterSelect
              placeholder="All Education"
              allLabel="All Education"
              options={educationLevels}
              value={filters.educationLevels}
              onChange={(next) => setFilters((prev) => ({ ...prev, educationLevels: next }))}
              compact
              controlClassName={COMPACT_CONTROL}
              hideSelectedChips
            />
          </div>
          {/* Single compact status line below the 1-line filter row. */}
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-foreground">
              All Verified Alumni ({totalVerified.toLocaleString()})
            </p>
            <p className="inline-flex h-8 items-center rounded-xl bg-[#7A1315]/5 px-2.5 text-[10px] font-semibold leading-none text-[#7A1315]">
              Targeting: {targetingLabel(count)}
            </p>
          </div>
        </div>
      </div>
      )}

      {/* Scrollable Broadcast History feed. */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={feedRef}
          onScroll={handleFeedScroll}
          className="flex-1 min-h-0 space-y-3 overflow-y-auto px-4 py-4 sm:px-6"
        >
        {items.length === 0 ? (
          <p className="py-10 text-center text-xs text-muted-foreground">No broadcasts sent yet.</p>
        ) : (
          items.map((item) => (
            <div key={item.broadcastId ?? item.id} className="space-y-1">
              <ChatMessageItem
                message={item}
                own
                theme="admin"
                large
                onStartEdit={(message) => onStartEdit(message as BroadcastHistoryItem)}
                onDelete={onDelete}
                onOpenRecipients={(message) => void onOpenRecipients(message as BroadcastHistoryItem)}
                onImageLoad={scrollToBottomIfAtBottom}
              />
              <p className="px-2 text-[10px] text-muted-foreground">
                {item.broadcastFilterSummary ? item.broadcastFilterSummary : null}
              </p>
            </div>
          ))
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
        <p role="alert" className="mx-4 mb-2 rounded-lg bg-red-50 px-3 py-2 text-[11px] text-red-700">
          {error}
        </p>
      )}

      <form onSubmit={(event) => void submit(event)} className="shrink-0 border-t border-border bg-card p-4 sm:p-5">
        {isEditing && (
          <div className="mb-2 flex items-center justify-between rounded-lg border border-[#7a1c24]/15 bg-[#7a1c24]/10 px-3 py-1.5 text-[11px] font-semibold text-[#5c3a3e]">
            <span>Editing message</span>
            <button type="button" aria-label="Cancel editing" onClick={onCancelEdit} className="flex size-5 items-center justify-center rounded-full hover:bg-[#7a1c24]/10">
              <X className="size-3.5" />
            </button>
          </div>
        )}
        <ChatAttachmentComposer pending={pending} onChange={setPending} disabled={sending || isEditing}>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={4000}
            placeholder={isEditing ? "Edit message…" : "Write an announcement..."}
            aria-label="Write an announcement"
            className="min-w-0 flex-1 rounded-full border border-border bg-background px-4 py-3 text-sm text-foreground outline-none focus:border-brand"
          />
          <button
            type="submit"
            disabled={sending || (!draft.trim() && pending.length === 0)}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground hover:bg-brand-dark disabled:opacity-40"
            aria-label="Send announcement"
          >
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </button>
        </ChatAttachmentComposer>
      </form>
    </div>
  );
}
