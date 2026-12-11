import { useRef, useState, type MouseEvent } from "react";
import {
  CHART_PALETTE,
  renderFlexibleChartSvg,
  type FlexibleChartDatum,
  type FlexibleChartType,
} from "@/lib/flexible-chart";

type TooltipState = { label: string; value: number; percentage?: number; x: number; y: number };
type PieSlice = { name: string; value: number; color: string; share: number; path: string; mid: number };

const COLORS = CHART_PALETTE;
const PIE_SIZE = 190;
const PIE_RADIUS = 82;

function findPoint(target: EventTarget | null): Element | null {
  return target instanceof Element ? target.closest("[data-chart-point]") : null;
}

function graduates(value: number): string {
  return `${value.toLocaleString()} ${value === 1 ? "graduate" : "graduates"}`;
}

function tooltipContent(type: FlexibleChartType, point: Element): Pick<TooltipState, "label" | "value" | "percentage"> {
  const label = point.getAttribute("data-label") ?? "";
  const rawValue = Number(point.getAttribute("data-value") ?? 0);
  const value = Number.isFinite(rawValue) ? rawValue : 0;
  const percentageAttr = point.getAttribute("data-percentage");
  const percentage = percentageAttr === null ? undefined : Number(percentageAttr);
  if ((type === "pie" || type === "donut") && percentage !== undefined && Number.isFinite(percentage)) {
    return { label: graduates(value), value, percentage };
  }
  return { label: `${label} · ${graduates(value)}`, value };
}

function tooltipText(tooltip: TooltipState): string {
  return tooltip.percentage === undefined
    ? tooltip.label
    : `${tooltip.label} · ${tooltip.percentage.toFixed(1)}%`;
}

function GlassTooltip({ tooltip }: { tooltip: TooltipState }) {
  return (
    <div
      role="status"
      className="pointer-events-none fixed z-[9999] max-w-[260px] rounded-xl border border-stone-200/80 bg-white/85 px-3 py-2 text-xs font-semibold text-[#2B1E1A] shadow-lg backdrop-blur-md"
      style={{ left: tooltip.x, top: tooltip.y }}
    >
      {tooltipText(tooltip)}
    </div>
  );
}

function buildSlices(data: FlexibleChartDatum[], donut: boolean): { slices: PieSlice[]; total: number } {
  // Keep every non-negative category (including zero-count periods) for the legend;
  // zero-value entries simply do not draw a slice or advance the pie angle.
  // No fixed slice cap: 16-year reports must retain every year + percentage.
  const items = (Array.isArray(data) ? data : [])
    .filter((d): d is FlexibleChartDatum => Boolean(d) && Number.isFinite(Number(d.value)) && Number(d.value) >= 0)
    .map((d) => ({ name: String(d.name ?? ""), value: Number(d.value) }));
  const total = items.reduce((sum, item) => sum + item.value, 0);
  let angle = -Math.PI / 2;
  const cx = PIE_SIZE / 2;
  const cy = PIE_SIZE / 2;
  const r = PIE_RADIUS;
  const inner = donut ? r * 0.36 : 0;
  const slices = items.map((item, index) => {
    const slice = total > 0 ? (item.value / total) * Math.PI * 2 : 0;
    const a0 = angle;
    angle += slice;
    const a1 = angle;
    const x1 = cx + r * Math.cos(a0);
    const y1 = cy + r * Math.sin(a0);
    const x2 = cx + r * Math.cos(a1);
    const y2 = cy + r * Math.sin(a1);
    const large = slice > Math.PI ? 1 : 0;
    let path: string;
    if (donut) {
      const ix1 = cx + inner * Math.cos(a0);
      const iy1 = cy + inner * Math.sin(a0);
      const ix2 = cx + inner * Math.cos(a1);
      const iy2 = cy + inner * Math.sin(a1);
      path = `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} L ${ix2} ${iy2} A ${inner} ${inner} 0 ${large} 0 ${ix1} ${iy1} Z`;
    } else {
      path = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
    }
    return {
      name: item.name,
      value: item.value,
      color: COLORS[index % COLORS.length] ?? COLORS[0] ?? "#6B1D2F",
      share: total > 0 ? item.value / total : 0,
      path,
      mid: a0 + slice / 2,
    };
  });
  return { slices, total };
}

function PieFlexibleChart({ type, title, data }: { type: FlexibleChartType; title: string; data: FlexibleChartDatum[] }) {
  const donut = type === "donut";
  const { slices, total } = buildSlices(data, donut);
  const manyItems = slices.length > 5;
  const outerRadius = PIE_RADIUS;
  const innerRadius = donut ? outerRadius * 0.36 : 0;
  const labelRadius = donut ? (innerRadius + outerRadius) / 2 : outerRadius * 0.58;
  const [active, setActive] = useState<number | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [clicked, setClicked] = useState<number | null>(null);

  const show = (event: MouseEvent, slice: PieSlice, index: number, percentage: number) => {
    setActive(index);
    setTooltip({
      label: graduates(slice.value),
      value: slice.value,
      percentage,
      x: event.clientX + 14,
      y: Math.max(12, event.clientY - 14),
    });
  };
  const clear = (index?: number) => {
    if (clicked !== null && index !== clicked) return;
    if (clicked === index) setClicked(null);
    setActive(null);
    setTooltip(null);
  };
  const activate = (event: MouseEvent, slice: PieSlice, index: number) => {
    event.stopPropagation();
    const percentage = slice.share * 100;
    if (clicked === index) {
      clear(index);
      return;
    }
    setClicked(index);
    show(event, slice, index, percentage);
  };

  return (
    <div className="report-chart flex h-full w-full min-w-0 items-center gap-3 overflow-hidden print:overflow-visible" aria-label={title}>
      <div className="h-[188px] w-[188px] shrink-0 overflow-hidden">
        <svg viewBox={`0 0 ${PIE_SIZE} ${PIE_SIZE}`} className="h-full w-full overflow-visible" role="img" aria-label={title}>
          {total === 0 ? (
            <text x={PIE_SIZE / 2} y={PIE_SIZE / 2} textAnchor="middle" fontSize="12">No data</text>
          ) : slices.map((slice, index) => {
            const mid = slice.mid;
            const lx = PIE_SIZE / 2 + labelRadius * Math.cos(mid);
            const ly = PIE_SIZE / 2 + labelRadius * Math.sin(mid);
            return (
              <g key={`${slice.name}-${index}`}>
                {slice.value > 0 && (
                <path
                  className={`chart-point ${active === index ? "chart-point-active" : ""}`}
                  data-chart-point="true"
                  data-label={slice.name}
                  data-value={slice.value}
                  data-percentage={(slice.share * 100).toFixed(1)}
                  d={slice.path}
                  fill={slice.color}
                  stroke="#FAF6EE"
                  strokeWidth={2}
                  onMouseEnter={(event) => show(event, slice, index, slice.share * 100)}
                  onMouseMove={(event) => show(event, slice, index, slice.share * 100)}
                  onMouseLeave={() => clear(index)}
                  onClick={(event) => activate(event, slice, index)}
                />
                )}
                {slice.value > 0 && slice.share > 0 && (
                  <text x={lx} y={ly} fontSize="10" fontWeight="bold" fill="#FFFFFF" textAnchor="middle" dominantBaseline="central">
                    {Math.round(slice.share * 100)}%
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <div
        className={`min-w-0 flex-1 overflow-hidden print:overflow-visible ${
          manyItems
            ? "grid max-h-[210px] grid-cols-2 gap-x-3 gap-y-1 text-[11px]"
            : "flex max-h-[210px] flex-col gap-2.5 text-[11px]"
        }`}
      >
        {slices.map((slice, index) => (
          <button
            key={`${slice.name}-legend-${index}`}
            type="button"
            className="flex w-full min-w-0 items-center gap-2 rounded-md px-1 py-0.5 text-left leading-tight text-[#2B1E1A] hover:bg-white/45"
            onMouseEnter={(event) => show(event, slice, index, slice.share * 100)}
            onMouseLeave={() => clear(index)}
            onClick={(event) => activate(event, slice, index)}
          >
            <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: slice.color }} />
            <span className="min-w-0 flex-1 truncate">{slice.name}</span>
            <span className="shrink-0 font-semibold">{(slice.share * 100).toFixed(1)}%</span>
          </button>
        ))}
      </div>
      {tooltip && <GlassTooltip tooltip={tooltip} />}
    </div>
  );
}

/** Inline responsive SVG chart rendering any FlexibleChartType inside a bounded box. */
export function FlexibleChart({ type, title, data }: { type: FlexibleChartType; title: string; data: FlexibleChartDatum[] }) {
  if (type === "pie" || type === "donut") return <PieFlexibleChart type={type} title={title} data={data} />;
  return <SvgFlexibleChart type={type} title={title} data={data} />;
}

function SvgFlexibleChart({ type, title, data }: { type: FlexibleChartType; title: string; data: FlexibleChartDatum[] }) {
  const svg = renderFlexibleChartSvg(type, title, data, 460, 220);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const highlighted = useRef<Element | null>(null);
  const clicked = useRef<Element | null>(null);

  const clearHighlight = (element: Element | null) => {
    element?.classList.remove("chart-point-active");
    if (clicked.current === element) clicked.current = null;
    if (highlighted.current === element) highlighted.current = null;
  };
  const highlight = (element: Element, x: number, y: number) => {
    if (highlighted.current && highlighted.current !== element) clearHighlight(highlighted.current);
    element.classList.add("chart-point-active");
    highlighted.current = element;
    const content = tooltipContent(type, element);
    setTooltip({ ...content, x: x + 14, y: Math.max(12, y - 14) });
  };

  return (
    <div
      className="report-chart relative h-full w-full"
      onMouseMove={(event) => {
        const point = findPoint(event.target);
        if (!point) {
          if (highlighted.current && !clicked.current) clearHighlight(highlighted.current);
          if (!clicked.current) setTooltip(null);
          return;
        }
        highlight(point, event.clientX, event.clientY);
      }}
      onMouseLeave={() => {
        if (clicked.current) return;
        if (highlighted.current) clearHighlight(highlighted.current);
        setTooltip(null);
      }}
      onClick={(event) => {
        const point = findPoint(event.target);
        if (!point) return;
        if (clicked.current === point) {
          clearHighlight(point);
          setTooltip(null);
          return;
        }
        if (highlighted.current && highlighted.current !== point) clearHighlight(highlighted.current);
        point.classList.add("chart-point-active");
        highlighted.current = point;
        clicked.current = point;
        const rect = point.getBoundingClientRect();
        const content = tooltipContent(type, point);
        setTooltip({ ...content, x: rect.right + 10, y: Math.max(12, rect.top - 10) });
      }}
    >
      <div className="h-full w-full [&>svg]:h-full [&>svg]:w-full [&>svg]:overflow-visible" dangerouslySetInnerHTML={{ __html: svg }} />
      {tooltip && <GlassTooltip tooltip={tooltip} />}
    </div>
  );
}
