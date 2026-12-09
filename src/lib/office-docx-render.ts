import {
  AlignmentType,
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

function headerParagraphs(title: string): Paragraph[] {
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: "MINDANAO STATE UNIVERSITY - MAIN CAMPUS", bold: true, size: 24, color: "5A0012" })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: "Office of Alumni Relations and Career Center (OARCC)", size: 20 })],
    }),
    new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: title, bold: true, size: 28 })] }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: `Date generated: ${new Date().toLocaleString("en-PH")}`, size: 18, color: "555555" })],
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
  const children: (Paragraph | Table)[] = [...headerParagraphs(opts.title)];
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
