/**
 * Shared official OARCC / MSU-Main Campus printable + DOCX export helpers.
 */

export const OFFICIAL_HEADER = {
  institution: "Mindanao State University - Main Campus (MSU-Main)",
  office: "Office of Alumni Relations and Career Center (OARCC)",
  title: "",
};

export function todayLabel(): string {
  return new Date().toLocaleDateString("en-PH", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- SVG chart rendering ----------

const CHART_COLORS = ["#7A1315", "#D4AF37", "#3D5A80", "#2A9D8F", "#9B5DE5", "#F4A261", "#577590"];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export type ChartDatum = { name: string; value: number };

/** Simple grouped bar chart as standalone SVG. */
export function barChartSvg(title: string, data: ChartDatum[], width = 900, height = 480): string {
  const items = data.slice(0, 30);
  const padLeft = 56;
  const padRight = 24;
  const padTop = 56;
  const padBottom = 72;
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
      const tick = `<line x1="${labelX}" y1="${padTop + chartH}" x2="${labelX}" y2="${padTop + chartH + 6}" stroke="#888"/><text x="${labelX}" y="${padTop + chartH + 20}" font-size="10" text-anchor="end" transform="rotate(-35 ${labelX} ${padTop + chartH + 20})">${escapeXml(truncate(d.name, 14))}</text>`;
      const value = `<text x="${labelX}" y="${y - 4}" font-size="10" text-anchor="middle">${d.value}</text>`;
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${CHART_COLORS[i % CHART_COLORS.length]}"/>${value}${tick}`;
    })
    .join("");
  const gridlines = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const y = padTop + chartH - f * chartH;
      return `<line x1="${padLeft}" y1="${y}" x2="${padLeft + chartW}" y2="${y}" stroke="#E5DDD3"/><text x="${padLeft - 8}" y="${y + 3}" font-size="10" text-anchor="end">${Math.round(f * max)}</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="white"/><text x="${width / 2}" y="28" font-size="16" font-weight="bold" text-anchor="middle" fill="#5A0012">${escapeXml(title)}</text>${gridlines}${bars}</svg>`;
}

/** Simple pie/donut chart as standalone SVG. */
export function pieChartSvg(title: string, data: ChartDatum[], width = 900, height = 480): string {
  const items = data.filter((d) => d.value > 0).slice(0, 12);
  const total = items.reduce((sum, d) => sum + d.value, 0);
  const cx = width * 0.32;
  const cy = height / 2 + 10;
  const r = Math.min(width, height) * 0.28;
  let angle = -Math.PI / 2;
  const slices = items
    .map((d, i) => {
      const slice = total > 0 ? (d.value / total) * Math.PI * 2 : 0;
      const x1 = cx + r * Math.cos(angle);
      const y1 = cy + r * Math.sin(angle);
      angle += slice;
      const x2 = cx + r * Math.cos(angle);
      const y2 = cy + r * Math.sin(angle);
      const large = slice > Math.PI ? 1 : 0;
      const path = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
      return `<path d="${path}" fill="${CHART_COLORS[i % CHART_COLORS.length]}"/>`;
    })
    .join("");
  const pct = (value: number) => (total > 0 ? `${((value / total) * 100).toFixed(1)}%` : "0%");
  const legend = items
    .map((d, i) => {
      const ly = 60 + i * 24;
      return `<rect x="${width * 0.58}" y="${ly - 10}" width="12" height="12" fill="${CHART_COLORS[i % CHART_COLORS.length]}"/><text x="${width * 0.58 + 18}" y="${ly}" font-size="12">${escapeXml(truncate(d.name, 24))} - ${d.value} (${pct(d.value)})</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="white"/><text x="${width / 2}" y="28" font-size="16" font-weight="bold" text-anchor="middle" fill="#5A0012">${escapeXml(title)}</text>${total === 0 ? `<text x="${cx}" y="${cy}" text-anchor="middle" font-size="12" fill="#6B5B5B">No data</text>` : slices}${legend}</svg>`;
}

/** Render standalone SVG to PNG bytes via canvas. */
export async function svgToPng(svg: string, width: number, height: number): Promise<Uint8Array> {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.width = width;
    image.height = height;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("SVG render failed"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width * 2; // high-resolution
    canvas.height = height * 2;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(2, 2);
    ctx.drawImage(image, 0, 0, width, height);
    const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!pngBlob) throw new Error("PNG encode failed");
    return new Uint8Array(await pngBlob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}
