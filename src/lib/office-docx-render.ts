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
const REPORT_LOGO_SIZE = 84;

async function fetchLogoBytes(sourceUrl: string): Promise<Uint8Array> {
  const response = await fetch(sourceUrl);
  if (!response.ok) throw new Error(`Could not load report logo: ${sourceUrl}`);
  return new Uint8Array(await response.arrayBuffer());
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
    fetchLogoBytes("/assets/msu-logo.png"),
    fetchLogoBytes("/assets/oarcc-logo.png"),
  ]);
  const imageParagraph = (data: Uint8Array, altText: string): Paragraph =>
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new ImageRun({
          type: "png",
          data,
          transformation: { width: REPORT_LOGO_SIZE, height: REPORT_LOGO_SIZE },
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
