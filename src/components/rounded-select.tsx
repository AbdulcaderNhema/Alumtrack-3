import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export type RoundedSelectOption = { value: string; label: string; disabled?: boolean };

/**
 * Custom `rounded-xl` dropdown replacing native `<select>` in forms/modals.
 * Rectangular trigger + `rounded-xl` white floating menu, chevron, and
 * maroon-tinted hover/active states matching `NAME OF COLLEGE`.
 */
export function RoundedSelect({
  value,
  onChange,
  options,
  placeholder = "Select...",
  label,
  hideLabel = false,
  disabled = false,
  required = false,
  id,
  name,
  ariaLabel,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  options: RoundedSelectOption[];
  placeholder?: string;
  label?: string;
  hideLabel?: boolean;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(
    null,
  );
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const selectedLabel = useMemo(
    () => options.find((option) => option.value === value)?.label,
    [options, value],
  );

  const close = () => {
    setOpen(false);
    setActiveIndex(0);
  };

  const toggle = () => {
    if (disabled) return;
    if (open) {
      close();
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.max(rect.width, 220);
    const top = rect.bottom + 8;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    setPosition({ top, left, width });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (buttonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      close();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  const choose = (option: RoundedSelectOption) => {
    if (option.disabled) return;
    onChange(option.value);
    close();
  };

  return (
    <div className={`block min-w-0 ${className}`}>
      {!hideLabel && label && (
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
        </span>
      )}
      <button
        ref={buttonRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel ?? label ?? placeholder}
        aria-required={required}
        disabled={disabled}
        onClick={toggle}
        className="mt-1 flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-left text-sm text-foreground outline-none transition-colors hover:border-brand focus:border-brand disabled:opacity-60"
      >
        <span
          className={`min-w-0 flex-1 truncate text-left ${selectedLabel ? "" : "text-[#6B5B5B]"}`}
        >
          {selectedLabel || placeholder}
        </span>
        <ChevronDown className="size-4 shrink-0 text-[#7A1315]" />
      </button>
      {name && (
        <input
          type="hidden"
          name={name}
          value={value}
          readOnly
          required={required}
          aria-hidden="true"
        />
      )}

      {open &&
        position &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={panelRef}
            role="listbox"
            aria-label={ariaLabel ?? label ?? placeholder}
            className="fixed z-[9999] overflow-hidden rounded-xl border border-[#E5DDD3] bg-white shadow-xl"
            style={{ top: position.top, left: position.left, width: position.width }}
          >
            <div className="max-h-60 overflow-y-auto py-1">
              {options.length === 0 ? (
                <p className="px-3 py-3 text-center text-xs text-muted-foreground">No options.</p>
              ) : (
                options.map((option, index) => {
                  const isSelected = option.value === value;
                  return (
                    <button
                      key={`${option.value}-${index}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={option.disabled}
                      onClick={() => choose(option)}
                      className={`flex w-full items-center gap-2 rounded-xl px-4 py-2 text-left text-xs text-[#3D2E2E] transition-colors hover:bg-[#7A1315]/5 disabled:cursor-not-allowed disabled:opacity-50 ${
                        index === activeIndex ? "bg-[#7A1315]/5" : ""
                      } ${isSelected ? "font-semibold text-[#7A1315]" : ""}`}
                    >
                      {isSelected && <Check className="size-3.5 shrink-0 text-[#7A1315]" />}
                      <span className="min-w-0 break-words">{option.label}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
