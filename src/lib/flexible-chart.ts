export type FlexibleChartType =
  | "line"
  | "pie"
  | "donut"
  | "bar"
  | "hbar"
  | "area"
  | "scatter"
  | "treemap";

export type FlexibleChartDatum = { name: string; value: number };

export const CHART_TYPE_OPTIONS: Array<{ value: FlexibleChartType; label: string }> = [
  { value: "line", label: "Line Graph" },
  { value: "pie", label: "Pie Chart" },
  { value: "donut", label: "Donut Chart" },
  { value: "bar", label: "Vertical Bar Chart" },
  { value: "hbar", label: "Horizontal Bar Chart" },
  { value: "area", label: "Area Chart" },
  { value: "scatter", label: "Scatter Plot" },
  { value: "treemap", label: "Treemap (Heat Map)" },
];

export const CHART_PALETTE = ["#6B1D2F", "#2F5D46", "#B08D57", "#3D5A80", "#9B5DE5", "#577590", "#F4A261"];
export const MSU_MAROON = "#6B1D2F";
export const FOREST_GREEN = "#2F5D46";
export const WARM_GOLD = "#B08D57";
export const CHARCOAL = "#2B1E1A";

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}
function pct(value: number, total: number): string {
  return total > 0 ? `${((value / total) * 100).toFixed(1)}%` : "0%";
}
function color(i: number): string {
  return CHART_PALETTE[i % CHART_PALETTE.length] ?? MSU_MAROON;
}
const FONT = 12;

export function chartTypeLabel(type: FlexibleChartType): string {
  return CHART_TYPE_OPTIONS.find((o) => o.value === type)?.label ?? type;
}

function renderGrid(padLeft: number, padTop: number, chartW: number, chartH: number, max: number): string {
  return [0, 0.5, 1]
    .map((f) => {
      const y = padTop + chartH - f * chartH;
      return `<line x1="${padLeft}" y1="${y}" x2="${padLeft + chartW}" y2="${y}" stroke="#E5DDD3"/><text x="${padLeft - 6}" y="${y + 4}" font-size="${FONT}" fill="${CHARCOAL}" text-anchor="end">${Math.round(f * max)}</text>`;
    })
    .join("");
}

function renderLineOrArea(data: FlexibleChartDatum[], width: number, height: number, area: boolean): string {
  const items = data.slice(0, 40);
  const padLeft = 34;
  const padRight = 18;
  const padTop = 24;
  const padBottom = 34;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const max = Math.max(1, ...items.map((d) => d.value));
  const stepX = items.length > 1 ? chartW / (items.length - 1) : chartW;
  const pts = items.map((d, i) => ({ x: padLeft + i * stepX, y: padTop + chartH - (d.value / max) * chartH, name: d.name, value: d.value }));
  const pathD = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const areaD = pts.length > 0 ? `${pathD} L ${(pts.at(-1)?.x ?? padLeft).toFixed(1)} ${padTop + chartH} L ${padLeft} ${padTop + chartH} Z` : "";
  const maxTicks = Math.max(2, Math.floor(chartW / 72));
  const everyNth = Math.max(1, Math.ceil(items.length / maxTicks));
  const dots = pts
    .map((p, i) => {
      const showTick = i % everyNth === 0;
      return `<circle class="chart-point" data-chart-point="true" data-label="${escapeXml(p.name)}" data-value="${p.value}" cx="${p.x}" cy="${p.y}" r="4" fill="${color(0)}"/>${showTick ? `<text x="${p.x}" y="${padTop + chartH + 17}" font-size="11" fill="${CHARCOAL}" text-anchor="middle">${escapeXml(p.name)}</text>` : ""}`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><!-- transparent glassmorphism surface -->${renderGrid(padLeft, padTop, chartW, chartH, max)}${area ? `<path d="${areaD}" fill="${color(0)}" fill-opacity="0.25" stroke="none"/>` : ""}<path d="${pathD}" fill="none" stroke="${color(0)}" stroke-width="2.5"/>${dots}</svg>`;
}

function renderBar(data: FlexibleChartDatum[], width: number, height: number): string {
  const items = data.slice(0, 16);
  const padLeft = 38;
  const padRight = 18;
  const padTop = 24;
  const padBottom = 56;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const max = Math.max(1, ...items.map((d) => d.value));
  const barW = items.length > 0 ? chartW / items.length : chartW;
  const maxTicks = Math.max(2, Math.floor(chartW / 72));
  const everyNth = Math.max(1, Math.ceil(items.length / maxTicks));
  const bars = items
    .map((d, i) => {
      const h = (d.value / max) * chartH;
      const x = padLeft + i * barW + barW * 0.15;
      const y = padTop + chartH - h;
      const w = barW * 0.7;
      const labelX = x + w / 2;
      const showTick = i % everyNth === 0;
      return `<rect class="chart-point" data-chart-point="true" data-label="${escapeXml(d.name)}" data-value="${d.value}" x="${x}" y="${y}" width="${w}" height="${h}" fill="${color(i)}"/>${showTick ? `<text x="${labelX}" y="${padTop + chartH + 17}" font-size="10" fill="${CHARCOAL}" text-anchor="end" transform="rotate(-32 ${labelX} ${padTop + chartH + 17})">${escapeXml(truncate(d.name, 12))}</text>` : ""}`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><!-- transparent glassmorphism surface -->${renderGrid(padLeft, padTop, chartW, chartH, max)}${bars}</svg>`;
}

function renderHBar(data: FlexibleChartDatum[], width: number, height: number): string {
  const items = [...data].sort((a, b) => b.value - a.value).slice(0, 12);
  // Generous left gutter keeps full category labels readable, and the right
  // gutter reserves room for the complete "count (percentage)" value text.
  const padLeft = Math.round(Math.min(124, Math.max(96, width * 0.24)));
  const padRight = Math.round(Math.min(150, Math.max(64, width * 0.16)));
  const padTop = 12;
  const padBottom = 12;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const max = Math.max(1, ...items.map((d) => d.value));
  const total = items.reduce((s, d) => s + d.value, 0);
  const rowH = items.length > 0 ? chartH / items.length : chartH;
  // Keep the longest bar at ~80% of the plot width so value labels never clip.
  const maxBarW = chartW * 0.8;
  const labelFont = 11;
  const bars = items
    .map((d, i) => {
      const w = (d.value / max) * maxBarW;
      const y = padTop + i * rowH + rowH * 0.15;
      const h = rowH * 0.7;
      return `<text x="${padLeft - 8}" y="${y + h / 2 + 4}" font-size="${labelFont}" fill="${CHARCOAL}" text-anchor="end">${escapeXml(d.name)}</text><rect class="chart-point" data-chart-point="true" data-label="${escapeXml(d.name)}" data-value="${d.value}" data-percentage="${(total > 0 ? (d.value / total) * 100 : 0).toFixed(1)}" x="${padLeft}" y="${y}" width="${w}" height="${h}" fill="${color(i)}"/><text x="${padLeft + w + 6}" y="${y + h / 2 + 4}" font-size="${labelFont}" font-weight="bold" fill="${CHARCOAL}">${d.value} (${pct(d.value, total)})</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><!-- transparent glassmorphism surface -->${bars}</svg>`;
}

function renderScatterFull(data: FlexibleChartDatum[], width: number, height: number): string {
  // Scatter + HTML-style legend appended in SVG legend strip (rendered below grid inside same viewBox).
  const items = data.slice(0, 40);
  const padLeft = 34;
  const padRight = 18;
  const padTop = 24;
  const padBottom = 46;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const max = Math.max(1, ...items.map((d) => d.value));
  const pts = items.map((d, i) => ({ x: padLeft + ((i + 1) / (items.length + 1)) * chartW, y: padTop + chartH - (d.value / max) * chartH, name: d.name, value: d.value }));
  const dots = pts
    .map(
      (p, i) =>
        `<circle class="chart-point" data-chart-point="true" data-label="${escapeXml(p.name)}" data-value="${p.value}" cx="${p.x}" cy="${p.y}" r="6" fill="${color(i)}" fill-opacity="0.85" stroke="white" stroke-width="1.5"/>`,
    )
    .join("");
  const legend = items
    .slice(0, 6)
    .map((d, i) => {
      const lx = padLeft + (i % 3) * (chartW / 3);
      const ly = padTop + chartH + 16 + Math.floor(i / 3) * 14;
      return `<circle cx="${lx}" cy="${ly - 4}" r="4" fill="${color(i)}" stroke="white" stroke-width="1"/><text x="${lx + 8}" y="${ly}" font-size="${FONT}" fill="${CHARCOAL}">${escapeXml(truncate(d.name, 12))} ${d.value}</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><!-- transparent glassmorphism surface -->${renderGrid(padLeft, padTop, chartW, chartH, max)}${dots}${legend}</svg>`;
}



function renderPie(data: FlexibleChartDatum[], width: number, height: number, donut: boolean): string {
  const items = data.filter((d) => d.value > 0);
  const total = items.reduce((s, d) => s + d.value, 0);
  // Side-by-side: LARGER pie/donut on LEFT, bounded legend panel on RIGHT.
  const pad = 8;
  const pieDiameter = Math.min(width * 0.46, height - pad * 2, 240); // ~190-220px+ diameter
  const pieDiameterClamped = Math.max(190, pieDiameter);
  const outerRadius = pieDiameterClamped / 2;
  const r = outerRadius;
  const innerRadius = donut ? outerRadius * 0.36 : 0;
  const cx = pad + outerRadius;
  const cy = height / 2;
  const legendX = pad + pieDiameterClamped + 16; // pl-4 separation from pie edge
  const legendW = Math.max(80, width - legendX - pad);
  const legendCols = items.length > 5 ? 2 : 1; // compact two-column layout for many items
  const legendRows = Math.max(1, Math.ceil(items.length / legendCols));
  const legendGapX = 12; // gap-x-3
  const legendGapY = 4; // gap-y-1
  const rowH = Math.max(11, (height - pad * 2 - legendGapY * (legendRows - 1)) / legendRows); // bounded compact rows
  let angle = -Math.PI / 2;
  const slices = items
    .map((d, i) => {
      const slice = total > 0 ? (d.value / total) * Math.PI * 2 : 0;
      const x1 = cx + r * Math.cos(angle);
      const y1 = cy + r * Math.sin(angle);
      const a0 = angle;
      angle += slice;
      const x2 = cx + r * Math.cos(angle);
      const y2 = cy + r * Math.sin(angle);
      const large = slice > Math.PI ? 1 : 0;
      let path: string;
      if (donut) {
        const ix1 = cx + innerRadius * Math.cos(a0);
        const iy1 = cy + innerRadius * Math.sin(a0);
        const ix2 = cx + innerRadius * Math.cos(angle);
        const iy2 = cy + innerRadius * Math.sin(angle);
        path = `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} L ${ix2} ${iy2} A ${innerRadius} ${innerRadius} 0 ${large} 0 ${ix1} ${iy1} Z`;
      } else {
        path = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
      }
      // Bold white percentage at exact ring midpoint; never clip against center hole.
      const share = total > 0 ? d.value / total : 0;
      const mid = a0 + slice / 2;
      const labelRadius = donut ? (innerRadius + outerRadius) / 2 : outerRadius * 0.58;
      const lx = cx + labelRadius * Math.cos(mid);
      const ly = cy + labelRadius * Math.sin(mid);
      const inside =
        share > 0
          ? `<text x="${lx}" y="${ly}" font-size="10" font-weight="bold" fill="#FFFFFF" text-anchor="middle" dominant-baseline="central">${Math.round(share * 100)}%</text>`
          : "";
      return `<path class="chart-point" data-chart-point="true" data-label="${escapeXml(d.name)}" data-value="${d.value}" data-percentage="${(share * 100).toFixed(1)}" d="${path}" fill="${color(i)}" stroke="#FAF6EE" stroke-width="2"/>${inside}`;
    })
    .join("");
  const cellW = (legendW - legendGapX * (legendCols - 1)) / legendCols;
  const legend = items
    .map((d, i) => {
      const col = i % legendCols;
      const row = Math.floor(i / legendCols);
      const lx = legendX + col * (cellW + legendGapX);
      const ly = pad + row * (rowH + legendGapY) + rowH / 2;
      return `<rect x="${lx}" y="${ly - 5}" width="10" height="10" fill="${color(i)}"/><text x="${lx + 14}" y="${ly}" font-size="11" fill="${CHARCOAL}">${escapeXml(d.name)} ${d.value} (${pct(d.value, total)})</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><!-- transparent glassmorphism surface -->${total === 0 ? `<text x="${cx}" y="${cy}" text-anchor="middle" font-size="${FONT}">No data</text>` : slices}${legend}</svg>`;
}

function renderTreemap(data: FlexibleChartDatum[], width: number, height: number): string {
  const items = [...data].filter((d) => d.value > 0).sort((a, b) => b.value - a.value).slice(0, 12);
  const total = items.reduce((s, d) => s + d.value, 0);
  const areaX = 4;
  const areaY = 4;
  const areaW = width - 8;
  const areaH = height - 8;
  let remaining = items.map((d) => ({ ...d }));
  let x = areaX;
  let y = areaY;
  let w = areaW;
  let h = areaH;
  let remainingValue = total;
  const rects: Array<{ x: number; y: number; w: number; h: number; name: string; value: number; i: number }> = [];
  let i = 0;
  while (remaining.length > 0) {
    const d = remaining.shift();
    if (!d) break;
    const ratio = remainingValue > 0 ? d.value / remainingValue : 0;
    remainingValue -= d.value;
    let rw = w;
    let rh = h;
    if (w >= h) rw = w * ratio;
    else rh = h * ratio;
    rects.push({ x, y, w: rw, h: rh, name: d.name, value: d.value, i });
    if (w >= h) { x += rw; w -= rw; } else { y += rh; h -= rh; }
    i += 1;
  }
  const blocks = rects
    .map((r) => {
      const showText = r.w > 48 && r.h > 26;
      return `<rect class="chart-point" data-chart-point="true" data-label="${escapeXml(r.name)}" data-value="${r.value}" data-percentage="${(total > 0 ? (r.value / total) * 100 : 0).toFixed(1)}" x="${r.x}" y="${r.y}" width="${Math.max(0, r.w)}" height="${Math.max(0, r.h)}" fill="${color(r.i)}" stroke="#FAF6EE" stroke-width="2"/>${showText ? `<text x="${r.x + 6}" y="${r.y + 15}" font-size="13" font-weight="bold" fill="#FAF6EE">${escapeXml(truncate(r.name, Math.floor(r.w / 7)))}</text><text x="${r.x + 6}" y="${r.y + 30}" font-size="13" font-weight="bold" fill="#FAF6EE">${r.value} (${pct(r.value, total)})</text>` : ""}`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><!-- transparent glassmorphism surface -->${total === 0 ? `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" font-size="${FONT}">No data</text>` : blocks}</svg>`;
}

export function renderFlexibleChartSvg(type: FlexibleChartType, _title: string, data: FlexibleChartDatum[], width = 460, height = 220): string {
  switch (type) {
    case "line":
      return renderLineOrArea(data, width, height, false);
    case "area":
      return renderLineOrArea(data, width, height, true);
    case "pie":
      return renderPie(data, width, height, false);
    case "donut":
      return renderPie(data, width, height, true);
    case "bar":
      return renderBar(data, width, height);
    case "hbar":
      return renderHBar(data, width, height);
    case "scatter":
      return renderScatterFull(data, width, height);
    case "treemap":
      return renderTreemap(data, width, height);
    default:
      return renderLineOrArea(data, width, height, false);
  }
}
