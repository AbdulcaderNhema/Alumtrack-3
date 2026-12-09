import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChartLine } from "lucide-react";

import { CHART_TYPE_OPTIONS, chartTypeLabel, type FlexibleChartType } from "@/lib/flexible-chart";

/** Compact chart-type dropdown (`ChartIcon + current type + chevron`). */
export function ChartTypeSelect({
  value,
  onChange,
  title,
  onOpen,
  active = false,
}: {
  value: FlexibleChartType;
  onChange: (value: FlexibleChartType) => void;
  title?: string;
  /** Called when the trigger is opened (e.g. return to chart view). */
  onOpen?: () => void;
  /** Whether chart view is currently active. */
  active?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && ref.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${title ? title + " " : ""}Chart type`}
        onClick={() => {
          onOpen?.();
          setOpen((v) => !v);
        }}
        className={`inline-flex h-8 max-w-[150px] items-center gap-1 rounded-full border px-2.5 text-[10px] font-semibold transition-colors ${
          active
            ? "border-[#6B1D2F] bg-[#6B1D2F] text-[#FAF6EE]"
            : "border-[#B08D57] bg-muted/40 text-muted-foreground hover:text-foreground"
        }`}
      >
        <ChartLine className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">{chartTypeLabel(value)}</span>
        <ChevronDown className={`size-3 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-1 w-52 rounded-lg border border-border bg-card p-1 shadow-lg">
          {CHART_TYPE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={value === option.value}
              onClick={() => {
                setOpen(false);
                onChange(option.value);
              }}
              className={`flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-xs font-semibold transition-colors hover:bg-muted ${
                value === option.value ? "text-[#6B1D2F]" : "text-foreground"
              }`}
            >
              <ChartLine className="size-3.5 shrink-0" />
              {option.label}
              {value === option.value && <span className="ml-auto text-[10px]">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
