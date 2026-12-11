import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

import { triggerDownload } from "./office-docx";

export type DocxSection =
  | { kind: "heading"; text: string; level?: number }
  | { kind: "paragraph"; text: string }
  | { kind: "table"; title?: string; headers: string[]; rows: string[][] }
  | { kind: "image"; title?: string; data: Uint8Array; width?: number; height?: number };

const NO_BORDER = { style: BorderStyle.NONE } as const;
const LOGO_SIZE = 128;
const LOGO_ARTWORK_SIZE = 104;

async function fetchLogoBytes(sourceUrl: string): Promise<Uint8Array> {
  const response = await fetch(sourceUrl);
  if (!response.ok) throw new Error(`Could not load report logo: ${sourceUrl}`);
  return new Uint8Array(await response.arrayBuffer());
}

function loadImage(sourceUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not decode report logo: ${sourceUrl}`));
    image.src = sourceUrl;
  });
}

function canvasPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        reject(new Error("Could not render report logo circle."));
        return;
      }
      try {
        resolve(new Uint8Array(await blob.arrayBuffer()));
      } catch (error) {
        reject(error);
      }
    }, "image/png");
  });
}

/** Embed a logo inside an orange/violet circular badge; output remains a self-contained PNG. */
async function logoCircle(sourceUrl: string, backgroundColor: string): Promise<Uint8Array> {
  try {
    const image = await loadImage(sourceUrl);
    const canvas = document.createElement("canvas");
    canvas.width = LOGO_SIZE;
    canvas.height = LOGO_SIZE;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable for report logos.");

    context.clearRect(0, 0, LOGO_SIZE, LOGO_SIZE);
    context.beginPath();
    context.arc(LOGO_SIZE / 2, LOGO_SIZE / 2, LOGO_SIZE / 2, 0, Math.PI * 2);
    context.fillStyle = backgroundColor;
    context.fill();

    const sourceWidth = image.naturalWidth || image.width || LOGO_ARTWORK_SIZE;
    const sourceHeight = image.naturalHeight || image.height || LOGO_ARTWORK_SIZE;
    const scale = Math.min(LOGO_ARTWORK_SIZE / sourceWidth, LOGO_ARTWORK_SIZE / sourceHeight);
    const width = sourceWidth * scale;
    const height = sourceHeight * scale;
    context.drawImage(image, (LOGO_SIZE - width) / 2, (LOGO_SIZE - height) / 2, width, height);
    return await canvasPng(canvas);
  } catch {
    // Raw PNG bytes are still embedded in the DOCX; no external image links are used.
    return fetchLogoBytes(sourceUrl);
  }
}

function headerCell(children: Paragraph[], width?: number): TableCell {
  return new TableCell({
    children,
    borders: { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER },
    ...(width === undefined ? {} : { width: { size: width, type: WidthType.PERCENTAGE } }),
  });
}

async function headerChildren(title: string): Promise<(Paragraph | Table)[]> {
  const [msuLogo, oarccLogo] = await Promise.all([
    logoCircle("/assets/msu-logo.png", "#F59E0B"),
    logoCircle("/assets/oarcc-logo.png", "#7C3AED"),
  ]);
  const imageParagraph = (data: Uint8Array, altText: string): Paragraph =>
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new ImageRun({
          type: "png",
          data,
          transformation: { width: 64, height: 64 },
          altText: { title: altText, description: altText, name: altText },
        }),
      ],
    });

  return [
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: NO_BORDER,
        bottom: NO_BORDER,
        left: NO_BORDER,
        right: NO_BORDER,
        insideHorizontal: NO_BORDER,
        insideVertical: NO_BORDER,
      },
      rows: [
        new TableRow({
          children: [
            headerCell([imageParagraph(msuLogo, "MINDANAO STATE UNIVERSITY - MAIN CAMPUS Logo")], 22),
            headerCell(
              [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: "MINDANAO STATE UNIVERSITY - MAIN CAMPUS",
                      bold: true,
                      size: 22,
                      color: "5A0012",
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: "Office of Alumni Relations and Career Center (OARCC)", size: 18 })],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: title, bold: true, size: 24 })],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: `Date generated: ${new Date().toLocaleString("en-PH")}`,
                      size: 18,
                      color: "555555",
                    }),
                  ],
                }),
              ],
              56,
            ),
            headerCell([imageParagraph(oarccLogo, "Office of Alumni Relations and Career Center (OARCC) Logo")], 22),
          ],
        }),
      ],
    }),
    new Paragraph({ children: [] }),
  ];
}

function makeTable(headers: string[], rows: string[][]): Table {
  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map(
      (h) =>
        new TableCell({
          shading: { fill: "5A0012" },
          children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, color: "FFFFFF", size: 18 })] })],
        }),
    ),
  });
  const bodyRows = rows.map(
    (row, rIndex) =>
      new TableRow({
        children: headers.map(
          (_, i) =>
            new TableCell({
              ...(rIndex % 2 === 1 ? { shading: { fill: "F7F2EA" } } : {}),
              children: [new Paragraph({ children: [new TextRun({ text: String(row[i] ?? ""), size: 18 })] })],
            }),
        ),
      }),
  );
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [headerRow, ...bodyRows] });
}

export async function renderOfficialDocx(opts: {
  title: string;
  subtitle?: string;
  filterSummary?: string[];
  sections: DocxSection[];
  filename: string;
}): Promise<void> {
  const children: (Paragraph | Table)[] = [...(await headerChildren(opts.title))];
  if (opts.subtitle) children.push(new Paragraph({ children: [new TextRun({ text: opts.subtitle, italics: true })] }));
  if (opts.filterSummary && opts.filterSummary.length > 0) {
    children.push(new Paragraph({ children: [new TextRun({ text: "Active filters", bold: true })] }));
    for (const line of opts.filterSummary) children.push(new Paragraph({ children: [new TextRun({ text: `• ${line}` })] }));
  }
  children.push(new Paragraph({ children: [] }));

  for (const section of opts.sections) {
    if (section.kind === "heading") {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          children: [new TextRun({ text: section.text, bold: true, color: "5A0012" })],
        }),
      );
    } else if (section.kind === "paragraph") {
      children.push(new Paragraph({ children: [new TextRun({ text: section.text })] }));
    } else if (section.kind === "table") {
      if (section.title) children.push(new Paragraph({ children: [new TextRun({ text: section.title, bold: true })] }));
      children.push(makeTable(section.headers, section.rows));
      children.push(new Paragraph({ children: [] }));
    } else if (section.kind === "image") {
      if (section.title) children.push(new Paragraph({ children: [new TextRun({ text: section.title, bold: true })] }));
      children.push(
        new Paragraph({
          children: [
            new ImageRun({
              type: "png",
              data: section.data,
              transformation: { width: section.width ?? 620, height: section.height ?? 330 },
            }),
          ],
        }),
      );
      children.push(new Paragraph({ children: [] }));
    }
  }

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, opts.filename);
}
