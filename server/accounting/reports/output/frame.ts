import type ExcelJS from 'exceljs';

import type { OutColumn, OutFilter, OutSource } from './model.js';
import { linesIn, rowHeightFor } from './text-width.js';

/**
 * The frame every Excel and PDF report has, the way the paper form of a Thông tư is laid out (see
 * `.agents/rules/import-export.md`, "Mẫu xuất báo cáo"):
 *
 * - at the top left the company (name, address, tax code); at the top right, for a form of a Thông tư, "Mẫu số" and its issuing
 *   line; then the title in capitals, the lines under it (the period in italics) and, at the right, "Đơn vị tính";
 * - the table with a thin border on every cell, a bold centred header row (and the row of column numbers 1, 2, 3 of a form);
 * - under the table the date line and the three signatures, then the notes of the form.
 *
 * `buildFrame` is pure: it says what the rows above and below the table are, so a streaming sheet (which freezes its panes when it is
 * added) and a sheet built in memory draw the same thing. `drawTop` and `drawBottom` write them.
 */

export const FONT = 'Times New Roman';
const SIZE = 11;

const THIN = { style: 'thin', color: { argb: 'FF000000' } } as const;
export const BORDER: Partial<ExcelJS.Borders> = {
  top: THIN,
  left: THIN,
  bottom: THIN,
  right: THIN,
};

/** A cell range of one row of the frame. */
interface Span {
  readonly from: number;
  readonly to: number;
  readonly text: string;
  readonly font?: Partial<ExcelJS.Font>;
  readonly align?: Partial<ExcelJS.Alignment>;
  readonly border?: boolean;
  readonly fill?: boolean;
  /** The span goes down this many more rows (a vertical merge). */
  readonly down?: number;
}

interface FrameRow {
  readonly spans: readonly Span[];
  readonly height?: number;
}

export interface Frame {
  readonly columns: readonly OutColumn[];
  readonly widths: readonly number[];
  /** The rows above the table, then the header rows: the table's data starts under `top.length + head.length`. */
  readonly top: readonly FrameRow[];
  readonly head: readonly FrameRow[];
  readonly bottom: readonly FrameRow[];
  /** Rows above the first data row. */
  readonly above: number;
  /** The rows to repeat on every printed page (the header rows), 1-based from the sheet's first row of the frame. */
  readonly repeatFrom: number;
  readonly repeatTo: number;
}

const font = (extra: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => ({
  name: FONT,
  size: SIZE,
  ...extra,
});

/**
 * How many lines a text takes in `chars` of column width: the real width of the text in Times New Roman (text-width.ts), never a count
 * of characters. `size` is the font size of the cell.
 */
const linesOf = (
  text: string,
  chars: number,
  bold = false,
  size = SIZE,
  italic = false,
): number =>
  linesIn(text, chars, size, bold ? (italic ? 'bi' : 'b') : italic ? 'i' : 'r');

/** The height of a row of `lines` lines: `one` for a single line (every one-line row of a kind is the same height), else measured. */
const tall = (lines: number, size: number, one: number): number =>
  lines <= 1 ? one : rowHeightFor(lines, size);

const LINE = 15.5;

const widthOf = (column: OutColumn): number =>
  column.width ??
  Math.min(
    Math.max(
      column.label.length + 4,
      column.type === 'text' ? 16 : column.type === 'date' ? 12 : 16,
    ),
    50,
  );

const sum = (widths: readonly number[], from: number, to: number): number =>
  widths.slice(from - 1, to).reduce((total, width) => total + width, 0);

/** The three columns groups the signatures stand in: cut where a third of the width is passed. */
const thirds = (widths: readonly number[]): [number, number][] | undefined => {
  const n = widths.length;
  if (n < 3) return undefined;
  const total = sum(widths, 1, n);
  const first = Math.max(
    1,
    Math.min(
      n - 2,
      widths.findIndex((_, at) => sum(widths, 1, at + 1) >= total / 3) + 1,
    ),
  );
  const second = Math.max(
    first + 1,
    Math.min(
      n - 1,
      widths.findIndex((_, at) => sum(widths, 1, at + 1) >= (2 * total) / 3) +
        1,
    ),
  );
  return [
    [1, first],
    [first + 1, second],
    [second + 1, n],
  ];
};

/** The long date of the forms: `2026-12-31` as "31 tháng 12 năm 2026". */
export const longDay = (iso: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(iso);
  return match ? `${match[3]} tháng ${match[2]} năm ${match[1]}` : iso;
};

export const filterLine = (filters: readonly OutFilter[]): string =>
  filters.map((filter) => `${filter.label}: ${filter.value}`).join('; ');

/** Whether the file has a "Đơn vị tính" line: a form always, a report when one of its columns is money. */
const hasUnit = (source: OutSource, columns: readonly OutColumn[]): boolean =>
  !!source.form || columns.some((column) => column.type === 'money');

export function buildFrame(
  source: OutSource,
  columns: readonly OutColumn[],
  filters: readonly OutFilter[],
): Frame {
  const n = columns.length;
  const widths = columns.map(widthOf);
  const form = source.form;
  const company = source.company;
  const top: FrameRow[] = [];

  // --- the company at the left, the form's number at the right
  const left: string[] = [];
  if (company?.name) left.push(company.name);
  if (company?.address) left.push(company.address);
  if (company?.taxId)
    left.push(`${source.words?.taxId ?? 'MST'}: ${company.taxId}`);
  const rightSpan = form ? (n >= 6 ? 3 : n >= 4 ? 2 : 1) : 0;
  const leftTo = form ? Math.max(1, n - rightSpan) : n;
  const leftChars = sum(widths, 1, leftTo);
  const rightFrom = leftTo + 1;
  const rightChars = rightSpan ? sum(widths, rightFrom, n) : 0;
  if (left.length || form) {
    const rows = Math.max(left.length, form ? 3 : 0);
    const issuedLines = form
      ? linesOf(form.issued, rightChars, false, SIZE - 1, true)
      : 0;
    for (let at = 0; at < rows; at += 1) {
      const spans: Span[] = [];
      const text = left[at];
      let height: number | undefined;
      if (text !== undefined) {
        spans.push({
          from: 1,
          to: leftTo,
          text,
          font: font({ bold: at === 0 }),
          align: { vertical: 'middle', wrapText: true, horizontal: 'left' },
        });
        height = tall(linesOf(text, leftChars, at === 0), SIZE, LINE);
      }
      if (form && at === 0)
        spans.push({
          from: rightFrom,
          to: n,
          text: `Mẫu số: ${form.code}`,
          font: font({ bold: true }),
          align: { vertical: 'middle', horizontal: 'center', wrapText: true },
        });
      if (form && at === 1)
        spans.push({
          from: rightFrom,
          to: n,
          text: form.issued,
          font: font({ italic: true, size: SIZE - 1 }),
          align: { vertical: 'top', horizontal: 'center', wrapText: true },
          down: rows - 2,
        });
      const size = height ?? LINE;
      top.push({ spans, height: size });
    }
    // The issuing line spans the rows under "Mẫu số": they must be tall enough to hold its lines.
    if (form && rows >= 2) {
      const held = top
        .slice(1, rows)
        .reduce((total, row) => total + (row.height ?? LINE), 0);
      const need = issuedLines * (SIZE - 1) * 1.11 + 4;
      const lastRow = top[rows - 1];
      if (held < need)
        top[rows - 1] = {
          ...lastRow,
          height: (lastRow.height ?? LINE) + need - held,
        };
    }
    top.push({ spans: [], height: 8 });
  }

  // --- the title and the lines under it
  const title = (form?.title ?? source.title).toLocaleUpperCase('vi-VN');
  top.push({
    spans: [
      {
        from: 1,
        to: n,
        text: title,
        font: font({ bold: true, size: 16 }),
        align: { horizontal: 'center', vertical: 'middle', wrapText: true },
      },
    ],
    height: Math.max(
      26,
      tall(linesOf(title, sum(widths, 1, n), true, 16), 16, 26),
    ),
  });
  const under = form ? [...form.lines] : source.period ? [source.period] : [];
  for (const line of under)
    top.push({
      spans: [
        {
          from: 1,
          to: n,
          text: line,
          font: font({ italic: true, bold: !form }),
          align: { horizontal: 'center', vertical: 'middle', wrapText: true },
        },
      ],
      height: tall(
        linesOf(line, sum(widths, 1, n), !form, SIZE, true),
        SIZE,
        LINE,
      ),
    });
  const filter = filterLine(filters);
  if (filter)
    top.push({
      spans: [
        {
          from: 1,
          to: n,
          text: filter,
          font: font({ italic: true, size: SIZE - 2 }),
          align: { horizontal: 'center', vertical: 'middle', wrapText: true },
        },
      ],
      height: tall(
        linesOf(filter, sum(widths, 1, n), false, SIZE - 2, true),
        SIZE - 2,
        13.5,
      ),
    });
  if (hasUnit(source, columns)) {
    const unit = `${source.words?.unit ?? 'Đơn vị tính'}: ${company?.currency || 'VND'}`;
    const from = Math.max(1, n - (n >= 4 ? 1 : 0));
    top.push({
      spans: [
        {
          from,
          to: n,
          text: unit,
          font: font({ italic: true }),
          align: { horizontal: 'right', vertical: 'middle' },
        },
      ],
      height: LINE + 3,
    });
  } else top.push({ spans: [], height: 6 });

  // --- the header of the table: one line, two when a column has a group, and the numbers of a form
  const head: FrameRow[] = [];
  const grouped = columns.some((column) => column.group);
  const cell = (
    from: number,
    to: number,
    text: string,
    down?: number,
  ): Span => ({
    from,
    to,
    text,
    font: font({ bold: true }),
    align: { horizontal: 'center', vertical: 'middle', wrapText: true },
    border: true,
    fill: !form,
    ...(down ? { down } : {}),
  });
  const labelHeight = (labels: readonly string[]): number =>
    Math.max(
      24,
      ...labels.map(
        (label, at) =>
          tall(linesOf(label, widths[at] ?? 12, true), SIZE, LINE) + 6,
      ),
    );
  if (grouped) {
    const first: Span[] = [];
    let at = 0;
    while (at < n) {
      const column = columns[at];
      if (!column.group) {
        first.push(cell(at + 1, at + 1, column.label, 1));
        at += 1;
        continue;
      }
      let end = at;
      while (end + 1 < n && columns[end + 1]?.group === column.group) end += 1;
      first.push(cell(at + 1, end + 1, column.group));
      at = end + 1;
    }
    head.push({ spans: first, height: 22 });
    head.push({
      spans: columns
        .map((column, index) =>
          column.group ? cell(index + 1, index + 1, column.label) : undefined,
        )
        .filter((span): span is Span => !!span),
      height: labelHeight(columns.map((column) => column.label)),
    });
  } else
    head.push({
      spans: columns.map((column, index) =>
        cell(index + 1, index + 1, column.label),
      ),
      height: labelHeight(columns.map((column) => column.label)),
    });
  if (source.numberRow)
    head.push({
      spans: columns.map((_, index) =>
        cell(index + 1, index + 1, String(index + 1)),
      ),
      height: LINE + 3,
    });

  // --- under the table: the date line, the three signatures, the notes
  const bottom: FrameRow[] = [{ spans: [], height: 8 }];
  const words = source.words;
  const signOff = form?.signOff ?? words?.madeOn ?? '';
  const signers: readonly (readonly [string, string])[] = form
    ? form.signers
    : [
        [words?.preparer ?? '', words?.sign ?? ''],
        [words?.accountant ?? '', words?.sign ?? ''],
        [words?.director ?? '', words?.signStamp ?? ''],
      ];
  const groups = thirds(widths);
  if (groups) {
    const last = groups[2];
    // "Lập, ngày ... tháng ... năm ..." stays on one line: when the director's third is too narrow for it, the line takes
    // columns to its left and keeps to the right edge instead of breaking "năm ..." onto a line of its own (owner).
    let signFrom = last[0];
    while (
      signFrom > groups[1][0] &&
      linesOf(signOff, sum(widths, signFrom, last[1]), false, SIZE, true) > 1
    )
      signFrom -= 1;
    const widened = signFrom < last[0];
    if (signOff)
      bottom.push({
        spans: [
          {
            from: signFrom,
            to: last[1],
            text: signOff,
            font: font({ italic: true }),
            align: {
              horizontal: widened ? 'right' : 'center',
              vertical: 'middle',
              wrapText: true,
            },
          },
        ],
        height: tall(
          linesOf(signOff, sum(widths, signFrom, last[1]), false, SIZE, true),
          SIZE,
          LINE + 2,
        ),
      });
    bottom.push({
      spans: signers.map(([name], at) => ({
        from: groups[at][0],
        to: groups[at][1],
        text: name,
        font: font({ bold: true }),
        align: { horizontal: 'center', vertical: 'middle', wrapText: true },
      })),
      height: tall(
        Math.max(
          ...signers.map(([name], at) =>
            linesOf(name, sum(widths, groups[at][0], groups[at][1]), true),
          ),
        ),
        SIZE,
        LINE,
      ),
    });
    bottom.push({
      spans: signers.map(([, hint], at) => ({
        from: groups[at][0],
        to: groups[at][1],
        text: hint,
        font: font({ italic: true }),
        align: { horizontal: 'center', vertical: 'middle', wrapText: true },
      })),
      height: tall(
        Math.max(
          ...signers.map(([, hint], at) =>
            linesOf(
              hint,
              sum(widths, groups[at][0], groups[at][1]),
              false,
              SIZE,
              true,
            ),
          ),
        ),
        SIZE,
        LINE,
      ),
    });
    bottom.push({ spans: [], height: 64 });
  } else {
    if (signOff)
      bottom.push({
        spans: [
          {
            from: 1,
            to: n,
            text: signOff,
            font: font({ italic: true }),
            align: { horizontal: 'right' },
          },
        ],
        height: LINE + 2,
      });
    for (const [name, hint] of signers)
      bottom.push({
        spans: [
          {
            from: 1,
            to: n,
            text: `${name} ${hint}`.trim(),
            font: font({ bold: true }),
            align: { horizontal: 'center', wrapText: true },
          },
        ],
        height: LINE * 3,
      });
  }
  for (const note of form?.notes ?? [])
    bottom.push({
      spans: [
        {
          from: 1,
          to: n,
          text: note,
          font: font({
            size: SIZE - 1,
            italic: !/^\(\d\)|^\(\*\)|^Ghi chú/u.test(note),
            bold: /^Ghi chú:?$/u.test(note),
          }),
          align: { horizontal: 'left', vertical: 'top', wrapText: true },
        },
      ],
      height: tall(
        linesOf(
          note,
          sum(widths, 1, n),
          /^Ghi chú:?$/u.test(note),
          SIZE - 1,
          !/^\(\d\)|^\(\*\)|^Ghi chú/u.test(note),
        ),
        SIZE - 1,
        14.5,
      ),
    });

  const above = top.length + head.length;
  return {
    columns,
    widths,
    top,
    head,
    bottom,
    above,
    repeatFrom: top.length + 1,
    repeatTo: above,
  };
}

/**
 * Writes `rows` on `sheet`, the spans merged and styled, the rows kept uncommitted until every merge and style is set (a row of a
 * streaming sheet can no longer be changed once it is committed). Returns the sheet row number of the first row written.
 */
function drawRows(
  sheet: ExcelJS.Worksheet,
  rows: readonly FrameRow[],
  commit: (row: ExcelJS.Row) => void,
): number {
  const written: ExcelJS.Row[] = [];
  const merges: [number, number, number, number][] = [];
  for (const spec of rows) {
    const row = sheet.addRow([]);
    written.push(row);
    if (spec.height) row.height = spec.height;
  }
  rows.forEach((spec, at) => {
    for (const span of spec.spans) {
      const last = written[Math.min(written.length - 1, at + (span.down ?? 0))];
      for (
        let rowAt = at;
        rowAt <= Math.min(written.length - 1, at + (span.down ?? 0));
        rowAt += 1
      )
        for (let col = span.from; col <= span.to; col += 1) {
          const target = written[rowAt].getCell(col);
          if (span.font) target.font = span.font;
          if (span.align) target.alignment = span.align;
          if (span.border) target.border = BORDER;
          if (span.fill)
            target.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFF2F2F2' },
            };
        }
      written[at].getCell(span.from).value = span.text;
      if (span.to > span.from || last !== written[at])
        merges.push([written[at].number, span.from, last.number, span.to]);
    }
  });
  for (const merge of merges) sheet.mergeCells(...merge);
  for (const row of written) commit(row);
  return written[0]?.number ?? sheet.rowCount;
}

export const drawTop = (
  sheet: ExcelJS.Worksheet,
  frame: Frame,
  commit: (row: ExcelJS.Row) => void,
): void => {
  drawRows(sheet, [...frame.top, ...frame.head], commit);
};

export const drawBottom = (
  sheet: ExcelJS.Worksheet,
  frame: Frame,
  commit: (row: ExcelJS.Row) => void,
): void => {
  drawRows(sheet, frame.bottom, commit);
};
