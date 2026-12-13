import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  PageOrientation,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ISectionOptions,
} from "docx";

import { triggerDownload } from "./office-docx";

export type DocxSection =
  | { kind: "heading"; text: string; level?: number }
  | { kind: "paragraph"; text: string }
  | { kind: "table"; title?: string; headers: string[]; rows: string[][] }
  | { kind: "matrixLandscape"; title: string; headers: string[]; rows: string[][]; legend: Array<{ code: string; name: string }> }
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

type MatrixLandscapeSection = Extract<DocxSection, { kind: "matrixLandscape" }>;

const MATRIX_FONT = 15; // 7.5pt
const MATRIX_MARGINS = { top: 24, bottom: 24, left: 30, right: 30 };
const LANDSCAPE_WIDTH = 15840;
const LANDSCAPE_HEIGHT = 12240;

function matrixCell(
  text: string,
  options: {
    width?: number;
    fill?: string;
    bold?: boolean;
    color?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
  } = {},
): TableCell {
  return new TableCell({
    ...(options.width === undefined ? {} : { width: { size: options.width, type: WidthType.DXA } }),
    margins: MATRIX_MARGINS,
    ...(options.fill ? { shading: { fill: options.fill } } : {}),
    children: [
      new Paragraph({
        alignment: options.align ?? AlignmentType.CENTER,
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text,
            size: MATRIX_FONT,
            ...(options.bold === undefined ? {} : { bold: options.bold }),
            ...(options.color ? { color: options.color } : {}),
          }),
        ],
      }),
    ],
  });
}

/** One compact table plus legend that fits on a single landscape sheet. */
function makeLandscapeMatrix(section: MatrixLandscapeSection): (Paragraph | Table)[] {
  const yearCount = Math.max(1, section.headers.length - 2);
  const usableWidth = LANDSCAPE_WIDTH - 1440; // 0.5in margins either side
  const collegeWidth = 900;
  const totalWidth = 760;
  const yearWidth = Math.max(
    280,
    Math.min(900, Math.floor((usableWidth - collegeWidth - totalWidth) / yearCount)),
  );
  const widths = [collegeWidth, ...Array<number>(yearCount).fill(yearWidth), totalWidth];
  const tableWidth = Math.min(usableWidth, widths.reduce((sum, width) => sum + width, 0));
  const colWidth = (index: number) => widths[index] ?? 600;

  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: section.headers.map((header, index) =>
      matrixCell(header, {
        width: colWidth(index),
        fill: "5A0012",
        bold: true,
        color: "FFFFFF",
        align: index === 0 ? AlignmentType.LEFT : AlignmentType.CENTER,
      }),
    ),
  });

  const bodyRows = section.rows.map((row, rowIndex) => {
    const isTotalRow = rowIndex === section.rows.length - 1;
    return new TableRow({
      cantSplit: true,
      children: row.map((raw, columnIndex) => {
        const isZero = raw === "-";
        const isLast = columnIndex === row.length - 1;
        return matrixCell(raw, {
          width: colWidth(columnIndex),
          ...(isTotalRow || isLast ? { fill: "FEF3C7" } : {}),
          bold: isTotalRow || isLast || columnIndex === 0,
          ...(isZero && !isTotalRow ? { color: "A8A29E" } : {}),
          align: columnIndex === 0 ? AlignmentType.LEFT : AlignmentType.CENTER,
        });
      }),
    });
  });

  const result: (Paragraph | Table)[] = [
    new Paragraph({
      spacing: { after: 120 },
      children: [new TextRun({ text: section.title, bold: true, size: 20, color: "5A0012" })],
    }),
    new Table({
      width: { size: tableWidth, type: WidthType.DXA },
      rows: [headerRow, ...bodyRows],
    }),
    new Paragraph({
      spacing: { before: 160, after: 60 },
      children: [new TextRun({ text: "College Acronym Legend", bold: true, size: 16, color: "5A0012" })],
    }),
  ];

  for (let i = 0; i < section.legend.length; i += 2) {
    const pair = section.legend.slice(i, i + 2);
    result.push(
      new Paragraph({
        spacing: { after: 20 },
        children: [
          new TextRun({
            text: pair.map((item) => `${item.code} - ${item.name}`).join("     |     "),
            size: MATRIX_FONT,
            color: "444444",
          }),
        ],
      }),
    );
  }
  return result;
}

export async function renderOfficialDocx(opts: {
  title: string;
  subtitle?: string;
  filterSummary?: string[];
  sections: DocxSection[];
  filename: string;
}): Promise<void> {
  const intro: (Paragraph | Table)[] = [...(await headerChildren(opts.title))];
  if (opts.subtitle) intro.push(new Paragraph({ children: [new TextRun({ text: opts.subtitle, italics: true })] }));
  if (opts.filterSummary && opts.filterSummary.length > 0) {
    intro.push(new Paragraph({ children: [new TextRun({ text: "Active filters", bold: true })] }));
    for (const line of opts.filterSummary) intro.push(new Paragraph({ children: [new TextRun({ text: `• ${line}` })] }));
  }
  intro.push(new Paragraph({ children: [] }));

  const portraitChildren: (Paragraph | Table)[] = [];
  const matrixSections: MatrixLandscapeSection[] = [];

  for (const section of opts.sections) {
    if (section.kind === "matrixLandscape") {
      matrixSections.push(section);
    } else if (section.kind === "heading") {
      portraitChildren.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          children: [new TextRun({ text: section.text, bold: true, color: "5A0012" })],
        }),
      );
    } else if (section.kind === "paragraph") {
      portraitChildren.push(new Paragraph({ children: [new TextRun({ text: section.text })] }));
    } else if (section.kind === "table") {
      if (section.title) portraitChildren.push(new Paragraph({ children: [new TextRun({ text: section.title, bold: true })] }));
      portraitChildren.push(makeTable(section.headers, section.rows));
      portraitChildren.push(new Paragraph({ children: [] }));
    } else if (section.kind === "image") {
      if (section.title) portraitChildren.push(new Paragraph({ children: [new TextRun({ text: section.title, bold: true })] }));
      portraitChildren.push(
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
      portraitChildren.push(new Paragraph({ children: [] }));
    }
  }

  const sections: ISectionOptions[] = [];
  if (portraitChildren.length > 0) {
    sections.push({ children: [...intro, ...portraitChildren] });
  }
  matrixSections.forEach((matrix, index) => {
    const content = index === 0 && portraitChildren.length === 0 ? intro : [];
    sections.push({
      properties: {
        page: {
          size: {
            orientation: PageOrientation.LANDSCAPE,
            // `docx` swaps width/height when orientation is LANDSCAPE, so the
            // portrait arguments below emit w:pgSz w:w="15840" w:h="12240".
            width: LANDSCAPE_HEIGHT,
            height: LANDSCAPE_WIDTH,
          },
          margin: { top: 360, right: 720, bottom: 360, left: 720 },
        },
      },
      children: [...content, ...makeLandscapeMatrix(matrix)],
    });
  });

  const doc = new Document({ sections });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, opts.filename);
}
