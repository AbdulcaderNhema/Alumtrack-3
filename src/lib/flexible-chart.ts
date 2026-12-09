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

export function chartTypeLabel(type: FlexibleChartType): string {
  return CHART_TYPE_OPTIONS.find((o) => o.value === type)?.label ?? type;
}

function renderGrid(padLeft: number, padTop: number, chartW: number, chartH: number, max: number): string {
  return [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const y = padTop + chartH - f * chartH;
      return `<line x1="${padLeft}" y1="${y}" x2="${padLeft + chartW}" y2="${y}" stroke="#E5DDD3"/><text x="${padLeft - 8}" y="${y + 3}" font-size="10" text-anchor="end">${Math.round(f * max)}</text>`;
    })
    .join("");
}

function renderLineOrArea(data: FlexibleChartDatum[], width: number, height: number, title: string, area: boolean): string {
  const items = data.slice(0, 40);
  const padLeft = 48;
  const padRight = 24;
  const padTop = 48;
  const padBottom = 48;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const max = Math.max(1, ...items.map((d) => d.value));
  const stepX = items.length > 1 ? chartW / (items.length - 1) : chartW;
  const pts = items.map((d, i) => {
    const x = padLeft + i * stepX;
    const y = padTop + chartH - (d.value / max) * chartH;
    return { x, y, name: d.name, value: d.value };
  });
  const pathD = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const areaD =
    pts.length > 0
      ? `${pathD} L ${(pts.at(-1)?.x ?? padLeft).toFixed(1)} ${padTop + chartH} L ${padLeft} ${padTop + chartH} Z`
      : "";
  const dots = pts
    .map(
      (p, i) =>
        `<circle cx="${p.x}" cy="${p.y}" r="3" fill="${color(0)}"/><text x="${p.x}" y="${p.y - 6}" font-size="9" text-anchor="middle">${p.value}</text><text x="${p.x}" y="${padTop + chartH + 14}" font-size="9" text-anchor="middle">${escapeXml(truncate(p.name, 8))}</text>`,
    )
    .join("");
  const titleEl = `<text x="${width / 2}" y="24" font-size="14" font-weight="bold" text-anchor="middle" fill="${MSU_MAROON}">${escapeXml(title)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/>${titleEl}${renderGrid(padLeft, padTop, chartW, chartH, max)}${area ? `<path d="${areaD}" fill="${color(0)}" fill-opacity="0.25" stroke="none"/>` : ""}<path d="${pathD}" fill="none" stroke="${color(0)}" stroke-width="2.5"/>${dots}</svg>`;
}

function renderBar(data: FlexibleChartDatum[], width: number, height: number, title: string): string {
  const items = data.slice(0, 24);
  const padLeft = 48;
  const padRight = 24;
  const padTop = 48;
  const padBottom = 56;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const max = Math.max(1, ...items.map((d) => d.value));
  const barW = items.length > 0 ? chartW / items.length : chartW;
  const bars = items
    .map((d, i) => {
      const h = (d.value / max) * chartH;
      const x = padLeft + i * barW + barW * 0.15;
      const y = padTop + chartH - h;
      const w = barW * 0.7;
      const labelX = x + w / 2;
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color(i)}"/><text x="${labelX}" y="${y - 4}" font-size="10" text-anchor="middle">${d.value}</text><text x="${labelX}" y="${padTop + chartH + 16}" font-size="9" text-anchor="end" transform="rotate(-35 ${labelX} ${padTop + chartH + 16})">${escapeXml(truncate(d.name, 12))}</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/><text x="${width / 2}" y="24" font-size="14" font-weight="bold" text-anchor="middle" fill="${MSU_MAROON}">${escapeXml(title)}</text>${renderGrid(padLeft, padTop, chartW, chartH, max)}${bars}</svg>`;
}

function renderHBar(data: FlexibleChartDatum[], width: number, height: number, title: string): string {
  const items = [...data].sort((a, b) => b.value - a.value).slice(0, 14);
  const padLeft = 120;
  const padRight = 48;
  const padTop = 44;
  const padBottom = 24;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const max = Math.max(1, ...items.map((d) => d.value));
  const rowH = items.length > 0 ? chartH / items.length : chartH;
  const bars = items
    .map((d, i) => {
      const w = (d.value / max) * chartW;
      const y = padTop + i * rowH + rowH * 0.15;
      const h = rowH * 0.7;
      return `<text x="${padLeft - 8}" y="${y + h / 2 + 3}" font-size="10" text-anchor="end">${escapeXml(truncate(d.name, 18))}</text><rect x="${padLeft}" y="${y}" width="${w}" height="${h}" fill="${color(i)}"/><text x="${padLeft + w + 4}" y="${y + h / 2 + 3}" font-size="10">${d.value}</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/><text x="${width / 2}" y="24" font-size="14" font-weight="bold" text-anchor="middle" fill="${MSU_MAROON}">${escapeXml(title)}</text>${bars}</svg>`;
}

function renderScatter(data: FlexibleChartDatum[], width: number, height: number, title: string): string {
  const items = data.slice(0, 40);
  const padLeft = 48;
  const padRight = 24;
  const padTop = 48;
  const padBottom = 48;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const max = Math.max(1, ...items.map((d) => d.value));
  const pts = items.map((d, i) => {
    const x = padLeft + ((i + 1) / (items.length + 1)) * chartW;
    const y = padTop + chartH - (d.value / max) * chartH;
    return { x, y, name: d.name, value: d.value };
  });
  const dots = pts
    .map(
      (p, i) =>
        `<circle cx="${p.x}" cy="${p.y}" r="5" fill="${color(i)}" fill-opacity="0.8"/><text x="${p.x}" y="${p.y - 8}" font-size="9" text-anchor="middle">${p.value}</text>`,
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/><text x="${width / 2}" y="24" font-size="14" font-weight="bold" text-anchor="middle" fill="${MSU_MAROON}">${escapeXml(title)}</text>${renderGrid(padLeft, padTop, chartW, chartH, max)}${dots}</svg>`;
}

function renderPie(data: FlexibleChartDatum[], width: number, height: number, title: string, donut: boolean): string {
  const items = data.filter((d) => d.value > 0).slice(0, 12);
  const total = items.reduce((s, d) => s + d.value, 0);
  const cx = width * 0.32;
  const cy = height / 2 + 8;
  const r = Math.min(width, height) * 0.27;
  const inner = donut ? r * 0.55 : 0;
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
        const ix1 = cx + inner * Math.cos(a0);
        const iy1 = cy + inner * Math.sin(a0);
        const ix2 = cx + inner * Math.cos(angle);
        const iy2 = cy + inner * Math.sin(angle);
        path = `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} L ${ix2} ${iy2} A ${inner} ${inner} 0 ${large} 0 ${ix1} ${iy1} Z`;
      } else {
        path = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
      }
      return `<path d="${path}" fill="${color(i)}"/>`;
    })
    .join("");
  const legend = items
    .map((d, i) => {
      const ly = 52 + i * 22;
      return `<rect x="${width * 0.58}" y="${ly - 10}" width="11" height="11" fill="${color(i)}"/><text x="${width * 0.58 + 16}" y="${ly}" font-size="11">${escapeXml(truncate(d.name, 22))} - ${d.value} (${pct(d.value, total)})</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/><text x="${width / 2}" y="24" font-size="14" font-weight="bold" text-anchor="middle" fill="${MSU_MAROON}">${escapeXml(title)}</text>${total === 0 ? `<text x="${cx}" y="${cy}" text-anchor="middle" font-size="12">No data</text>` : slices}${legend}</svg>`;
}

function renderTreemap(data: FlexibleChartDatum[], width: number, height: number, title: string): string {
  const items = [...data].filter((d) => d.value > 0).sort((a, b) => b.value - a.value).slice(0, 12);
  const total = items.reduce((s, d) => s + d.value, 0);
  const padTop = 44;
  const areaX = 8;
  const areaY = padTop;
  const areaW = width - 16;
  const areaH = height - padTop - 8;
  // simple squarified-ish slicing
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
    if (w >= h) {
      rw = w * ratio;
    } else {
      rh = h * ratio;
    }
    rects.push({ x, y, w: rw, h: rh, name: d.name, value: d.value, i });
    if (w >= h) {
      x += rw;
      w -= rw;
    } else {
      y += rh;
      h -= rh;
    }
    i += 1;
  }
  const blocks = rects
    .map((r) => {
      const showText = r.w > 40 && r.h > 22;
      return `<rect x="${r.x}" y="${r.y}" width="${Math.max(0, r.w)}" height="${Math.max(0, r.h)}" fill="${color(r.i)}" stroke="white" stroke-width="2"/>${showText ? `<text x="${r.x + 6}" y="${r.y + 14}" font-size="10" fill="white">${escapeXml(truncate(r.name, Math.floor(r.w / 6)))}</text><text x="${r.x + 6}" y="${r.y + 27}" font-size="10" fill="white">${pct(r.value, total)}</text>` : ""}`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/><text x="${width / 2}" y="24" font-size="14" font-weight="bold" text-anchor="middle" fill="${MSU_MAROON}">${escapeXml(title)}</text>${total === 0 ? `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" font-size="12">No data</text>` : blocks}</svg>`;
}

export function renderFlexibleChartSvg(type: FlexibleChartType, title: string, data: FlexibleChartDatum[], width = 900, height = 480): string {
  switch (type) {
    case "line":
      return renderLineOrArea(data, width, height, title, false);
    case "area":
      return renderLineOrArea(data, width, height, title, true);
    case "pie":
      return renderPie(data, width, height, title, false);
    case "donut":
      return renderPie(data, width, height, title, true);
    case "bar":
      return renderBar(data, width, height, title);
    case "hbar":
      return renderHBar(data, width, height, title);
    case "scatter":
      return renderScatter(data, width, height, title);
    case "treemap":
      return renderTreemap(data, width, height, title);
    default:
      return renderLineOrArea(data, width, height, title, false);
  }
}
